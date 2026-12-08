const { createHash, randomBytes } = require("crypto");
const AppError = require("../lib/AppError");
const withTransaction = require("../lib/transaction");

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

class TeamService {
  constructor(prisma, access) {
    this.prisma = prisma;
    this.access = access;
  }

  async listTeams(uid) {
    const user = await this.access.getUser(uid);
    const memberships = await this.prisma.teamMember.findMany({
      where: { userId: user.id },
      include: { team: { include: { _count: { select: { members: true } } } } },
      orderBy: { joinedAt: "asc" },
    });

    return {
      userId: user.id,
      teams: memberships.map((membership) => ({
        id: membership.team.id,
        name: membership.team.name,
        role: membership.role,
        shareAvailability: membership.shareAvailability,
        memberCount: membership.team._count.members,
      })),
    };
  }

  async createTeam(uid, name) {
    const normalizedName = this.validateName(name);

    return withTransaction(this.prisma, async (tx) => {
      const user = await this.access.getUser(uid, tx);
      const team = await tx.team.create({
        data: {
          name: normalizedName,
          members: { create: { userId: user.id, role: "OWNER" } },
        },
      });

      return {
        team: {
          id: team.id,
          name: team.name,
          role: "OWNER",
          shareAvailability: true,
          memberCount: 1,
        },
      };
    });
  }

  async getTeam(uid, teamId) {
    const { user, membership } = await this.access.requireMember(uid, teamId);
    const members = await this.prisma.teamMember.findMany({
      where: { teamId },
      select: {
        userId: true,
        role: true,
        shareAvailability: true,
        joinedAt: true,
        user: { select: { id: true, displayName: true, email: true } },
      },
      orderBy: { joinedAt: "asc" },
    });

    return {
      team: {
        id: membership.team.id,
        name: membership.team.name,
        createdAt: membership.team.createdAt,
      },
      currentUserId: user.id,
      members,
    };
  }

  async updateTeam(uid, teamId, name) {
    const normalizedName = this.validateName(name);

    return withTransaction(this.prisma, async (tx) => {
      await this.access.requireOwner(uid, teamId, tx);
      const team = await tx.team.update({
        where: { id: teamId },
        data: { name: normalizedName },
        select: { id: true, name: true, createdAt: true },
      });
      return { team };
    });
  }

  async deleteTeam(uid, teamId) {
    return withTransaction(this.prisma, async (tx) => {
      await this.access.requireOwner(uid, teamId, tx);
      await tx.team.delete({ where: { id: teamId } });
      return { message: "Zespol usuniety" };
    });
  }

  async updateMembership(uid, teamId, shareAvailability) {
    if (typeof shareAvailability !== "boolean") {
      throw new AppError(400, "shareAvailability musi byc wartoscia logiczna");
    }

    return withTransaction(this.prisma, async (tx) => {
      const { user } = await this.access.requireMember(uid, teamId, tx);
      const membership = await tx.teamMember.update({
        where: { teamId_userId: { teamId, userId: user.id } },
        data: { shareAvailability },
        select: { userId: true, role: true, shareAvailability: true },
      });
      return { membership };
    });
  }

  async removeMember(uid, teamId, userId) {
    this.validateUserId(userId);

    return withTransaction(this.prisma, async (tx) => {
      const { user, membership } = await this.access.requireMember(uid, teamId, tx);

      if (user.id !== userId && membership.role !== "OWNER") {
        throw new AppError(403, "Tylko zalozyciel moze usuwac innych czlonkow");
      }

      const target = await tx.teamMember.findUnique({
        where: { teamId_userId: { teamId, userId } },
      });

      if (!target) {
        throw new AppError(404, "Nie znaleziono czlonka zespolu");
      }

      if (target.role === "OWNER") {
        throw new AppError(409, "Przekaz role zalozyciela lub usun zespol przed odejsciem");
      }

      const now = new Date();
      await tx.teamInvitation.updateMany({
        where: {
          teamId,
          createdById: userId,
          usedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
      await tx.teamMember.delete({
        where: { teamId_userId: { teamId, userId } },
      });

      return { message: "Czlonek opuscil zespol" };
    });
  }

  async transferOwner(uid, teamId, userId) {
    this.validateUserId(userId);

    return withTransaction(this.prisma, async (tx) => {
      const { user } = await this.access.requireOwner(uid, teamId, tx);

      if (user.id === userId) {
        throw new AppError(409, "Ten uzytkownik jest juz zalozycielem");
      }

      const target = await tx.teamMember.findUnique({
        where: { teamId_userId: { teamId, userId } },
      });

      if (!target) {
        throw new AppError(404, "Nowy zalozyciel musi nalezec do zespolu");
      }

      await tx.teamMember.update({
        where: { teamId_userId: { teamId, userId: user.id } },
        data: { role: "MEMBER" },
      });
      await tx.teamMember.update({
        where: { teamId_userId: { teamId, userId } },
        data: { role: "OWNER" },
      });

      return { message: "Rola zalozyciela przekazana" };
    });
  }

  async createInvitation(uid, teamId) {
    const token = randomBytes(32).toString("hex");
    const tokenHash = this.hashToken(token);

    return withTransaction(this.prisma, async (tx) => {
      const { user } = await this.access.requireOwner(uid, teamId, tx);
      const invitation = await tx.teamInvitation.create({
        data: {
          teamId,
          createdById: user.id,
          tokenHash,
          expiresAt: new Date(Date.now() + INVITATION_LIFETIME_MS),
        },
        select: { id: true, expiresAt: true },
      });

      return { invitation, token };
    });
  }

  async getInvitation(uid, token) {
    const tokenHash = this.hashToken(token);
    const user = await this.access.getUser(uid);
    const invitation = await this.prisma.teamInvitation.findUnique({
      where: { tokenHash },
      include: { team: { select: { id: true, name: true } } },
    });
    this.requireValidInvitation(invitation);
    const membership = await this.prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId: invitation.teamId, userId: user.id } },
    });

    return {
      team: invitation.team,
      expiresAt: invitation.expiresAt,
      alreadyMember: Boolean(membership),
    };
  }

  async acceptInvitation(uid, token) {
    const tokenHash = this.hashToken(token);

    try {
      return await withTransaction(this.prisma, async (tx) => {
        const user = await this.access.getUser(uid, tx);
        const invitation = await tx.teamInvitation.findUnique({
          where: { tokenHash },
          include: { team: { select: { id: true, name: true } } },
        });
        this.requireValidInvitation(invitation);

        const membership = await tx.teamMember.findUnique({
          where: { teamId_userId: { teamId: invitation.teamId, userId: user.id } },
        });

        if (membership) {
          throw new AppError(409, "Nalezysz juz do tego zespolu");
        }

        const now = new Date();
        const claim = await tx.teamInvitation.updateMany({
          where: {
            id: invitation.id,
            tokenHash,
            usedAt: null,
            revokedAt: null,
            expiresAt: { gt: now },
          },
          data: { usedAt: now },
        });

        if (claim.count !== 1) {
          throw new AppError(409, "Zaproszenie nie jest juz dostepne");
        }

        await tx.teamMember.create({
          data: { teamId: invitation.teamId, userId: user.id, role: "MEMBER" },
        });

        return { team: invitation.team };
      });
    } catch (error) {
      if (error.code === "P2002") {
        throw new AppError(409, "Nalezysz juz do tego zespolu");
      }
      throw error;
    }
  }

  validateName(name) {
    if (typeof name !== "string" || !name.trim() || name.trim().length > 100) {
      throw new AppError(400, "Nazwa zespolu musi miec od 1 do 100 znakow");
    }
    return name.trim();
  }

  validateUserId(userId) {
    if (typeof userId !== "string" || !userId.trim()) {
      throw new AppError(400, "Wskaz uzytkownika");
    }
  }

  hashToken(token) {
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
      throw new AppError(400, "Nieprawidlowy token zaproszenia");
    }
    return createHash("sha256").update(token).digest("hex");
  }

  requireValidInvitation(invitation) {
    if (!invitation) {
      throw new AppError(404, "Nie znaleziono zaproszenia");
    }
    if (invitation.usedAt) {
      throw new AppError(409, "Zaproszenie zostalo juz wykorzystane");
    }
    if (invitation.revokedAt || new Date(invitation.expiresAt) <= new Date()) {
      throw new AppError(410, "Zaproszenie wygaslo lub zostalo uniewaznione");
    }
  }
}

module.exports = TeamService;
