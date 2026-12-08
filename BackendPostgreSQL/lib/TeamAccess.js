const AppError = require("./AppError");

class TeamAccess {
  constructor(prisma) {
    this.prisma = prisma;
  }

  async getUser(uid, db = this.prisma) {
    if (!uid) throw new AppError(401, "Zaloguj się, aby kontynuować.");
    const user = await db.user.findUnique({ where: { firebaseUid: uid } });
    if (!user) {
      throw new AppError(404, "Nie znaleziono konta. Zaloguj się ponownie.");
    }
    return user;
  }

  async requireMember(uid, teamId, db = this.prisma) {
    const user = await this.getUser(uid, db);
    const membership = await db.teamMember.findUnique({
      where: { teamId_userId: { teamId, userId: user.id } },
      include: { team: true },
    });
    if (!membership) throw new AppError(403, "Nie jesteś członkiem tego zespołu.");
    return { user, membership };
  }

  async requireOwner(uid, teamId, db = this.prisma) {
    const access = await this.requireMember(uid, teamId, db);
    if (access.membership.role !== "OWNER") {
      throw new AppError(403, "Ta czynność wymaga uprawnień założyciela zespołu.");
    }
    return access;
  }
}

module.exports = TeamAccess;
