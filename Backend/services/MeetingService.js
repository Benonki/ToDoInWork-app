const { randomUUID } = require("crypto");
const { suggestPlans } = require("./MeetingPlanner");
const AppError = require("../lib/AppError");
const withTransaction = require("../lib/transaction");

const MINUTE = 60_000;
const AUTO_DELAY = 30 * MINUTE;
const userSelect = { id: true, displayName: true, email: true, firstName: true, lastName: true };
const meetingLabel = meeting => meeting.partCount > 1 ? `${meeting.title} (część ${meeting.partNumber}/${meeting.partCount})` : meeting.title;
const meetingInclude = {
  organizer: { select: userSelect },
  team: { select: { id: true, name: true } },
  participants: { include: { user: { select: userSelect } }, orderBy: { userId: "asc" } },
};

class MeetingService {
  constructor(prisma, access, availability) {
    this.prisma = prisma;
    this.access = access;
    this.availability = availability;
  }

  async selectedUsers(uid, input, db) {
    if (typeof input.teamId !== "string" || !input.teamId.trim()) throw new AppError(400, "Wybierz zespół.");
    if (!Array.isArray(input.participantIds) || input.participantIds.length < 1 || input.participantIds.length > 100 || input.participantIds.some(id => typeof id !== "string" || !id.trim())) {
      throw new AppError(400, "Wybierz od 1 do 100 uczestników.");
    }
    const { user } = await this.access.requireMember(uid, input.teamId, db);
    const invitedIds = [...new Set(input.participantIds)].filter(id => id !== user.id);
    if (!invitedIds.length) throw new AppError(400, "Wybierz przynajmniej jednego innego uczestnika.");
    const members = await db.teamMember.findMany({ where: { teamId: input.teamId, userId: { in: invitedIds } } });
    if (members.length !== invitedIds.length) throw new AppError(400, "Wszyscy uczestnicy muszą należeć do wybranego zespołu.");
    const optionalInput = input.optionalIds ?? [];
    if (!Array.isArray(optionalInput) || optionalInput.some(id => !invitedIds.includes(id))) throw new AppError(400, "Nieprawidłowi uczestnicy opcjonalni.");
    const optionalIds = [...new Set(optionalInput)];
    const requiredIds = [user.id, ...invitedIds.filter(id => !optionalIds.includes(id))];
    if (members.some(m => !m.shareAvailability)) throw new AppError(409, "Nie wszyscy uczestnicy udostępniają swój plan.");
    return { user, invitedIds, requiredIds, optionalIds, ids: [user.id, ...invitedIds] };
  }

  duration(value) {
    if (!Number.isInteger(value) || value < 15 || value > 480) throw new AppError(400, "Czas spotkania musi wynosić od 15 do 480 minut.");
    return value;
  }

  dailyWindows(input, from, to) {
    if (!Array.isArray(input.dailyWindows) || input.dailyWindows.length < 1 || input.dailyWindows.length > 31) {
      throw new AppError(400, "Wybierz zakres od 1 do 31 dni i podaj godziny każdego dnia.");
    }
    const windows = input.dailyWindows.map(window => {
      if (!window || typeof window !== "object") throw new AppError(400, "Nieprawidłowy zakres godzin.");
      const range = this.availability.parseRange(window);
      if (range.from < from || range.to > to || range.to <= range.from || range.to - range.from > 25 * 60 * MINUTE) {
        throw new AppError(400, "Nieprawidłowy dzienny zakres godzin.");
      }
      return range;
    });
    for (let i = 1; i < windows.length; i++) {
      if (windows[i].from < windows[i - 1].to) throw new AppError(400, "Dzienne zakresy godzin nie mogą się nakładać.");
    }
    if (+windows[0].from !== +from || +windows.at(-1).to !== +to) {
      throw new AppError(400, "Dzienne zakresy nie odpowiadają wybranemu przedziałowi dat.");
    }
    return windows;
  }

  async suggest(uid, input = {}) {
    const duration = this.duration(input.duration);
    const { from, to } = this.availability.parseRange(input);
    const windows = this.dailyWindows(input, from, to);
    return withTransaction(this.prisma, async db => {
      const { ids, requiredIds, optionalIds } = await this.selectedUsers(uid, input, db);
      const busy = await this.availability.getBusyIntervals(ids, from, to, db);
      return { slots: suggestPlans(busy, requiredIds, optionalIds, windows, duration, Date.now() + AUTO_DELAY) };
    });
  }

  async create(uid, input = {}) {
    if (typeof input.title !== "string" || !input.title.trim() || input.title.trim().length > 150) throw new AppError(400, "Podaj tytuł spotkania (maksymalnie 150 znaków).");
    const duration = this.duration(input.duration);
    const { from, to } = this.availability.parseRange(input);
    const windows = this.dailyWindows(input, from, to);
    const raw = input.parts ?? [{ startTime: input.startTime, endTime: input.endTime, optionalIds: input.optionalIds ?? [] }];
    if (!Array.isArray(raw) || !raw.length || raw.length > Math.floor(duration / 15)) throw new AppError(400, "Nieprawidłowa liczba części spotkania.");
    const parts = raw.map(p => {
      if (!p || typeof p !== "object") throw new AppError(400, "Nieprawidłowa część spotkania.");
      const startTime = this.availability.parseTimestamp(p.startTime, "Początek spotkania");
      const endTime = this.availability.parseTimestamp(p.endTime, "Koniec spotkania");
      const length = (endTime - startTime) / MINUTE;
      if (length < 15 || !Number.isInteger(length) || +startTime % MINUTE !== 0 || !windows.some(w => startTime >= w.from && endTime <= w.to)) throw new AppError(400, "Każda część musi trwać co najmniej 15 minut i mieścić się w dziennym zakresie godzin.");
      if (!Array.isArray(p.optionalIds)) throw new AppError(400, "Nieprawidłowa lista uczestników opcjonalnych.");
      return { startTime, endTime, length, optionalIds: [...new Set(p.optionalIds)] };
    }).sort((a, b) => a.startTime - b.startTime);
    if (parts.reduce((sum, p) => sum + p.length, 0) !== duration || parts.some((p, i) => i > 0 && p.startTime < parts[i - 1].endTime)) throw new AppError(400, "Części nie mogą się nakładać i muszą mieć łączny wybrany czas trwania.");
    return withTransaction(this.prisma, async db => {
      const { user, ids, requiredIds, optionalIds } = await this.selectedUsers(uid, input, db);
      const busy = await this.availability.getBusyIntervals(ids, parts[0].startTime, parts.at(-1).endTime, db);
      const now = new Date();
      const respondBy = new Date(+now + AUTO_DELAY);
      const seriesId = parts.length > 1 ? randomUUID() : null;
      const meetings = [];
      for (const [index, p] of parts.entries()) {
        if (p.startTime < respondBy) throw new AppError(409, "Spotkanie musi zaczynać się za co najmniej 30 minut. Wyszukaj nowy termin.");
        if (p.optionalIds.some(id => !optionalIds.includes(id))) throw new AppError(400, "Nieprawidłowi uczestnicy opcjonalni.");
        const free = id => !(busy.get(id) || []).some(x => x.startTime < p.endTime && x.endTime > p.startTime);
        if (requiredIds.some(id => !free(id)) || p.optionalIds.some(id => !free(id))) throw new AppError(409, "Termin nie jest już dostępny. Wyszukaj nowe propozycje.");
        const invited = [...requiredIds.filter(id => id !== user.id), ...p.optionalIds];
        const meeting = await db.meeting.create({
          data: {
            teamId: input.teamId, organizerId: user.id, title: input.title.trim(), startTime: p.startTime, endTime: p.endTime, createdAt: now, respondBy,
            seriesId, partNumber: index + 1, partCount: parts.length,
            participants: { create: [{ userId: user.id, status: "ACCEPTED", respondedAt: now }, ...invited.map(userId => ({ userId, optional: optionalIds.includes(userId) }))] },
          }, include: meetingInclude,
        });
        if (invited.length) await db.meetingNotification.createMany({ data: invited.map(userId => ({ userId, meetingId: meeting.id, message: `Nowe zaproszenie: ${meetingLabel(meeting)}` })) });
        meetings.push(meeting);
      }
      return { meeting: meetings[0], meetings };
    });
  }

  async list(uid, query = {}) {
    const user = await this.access.getUser(uid);
    const where = { participants: { some: { userId: user.id } } };
    if (query.from !== undefined || query.to !== undefined) {
      const { from, to } = this.availability.parseRange(query);
      Object.assign(where, { startTime: { lt: to }, endTime: { gt: from }, cancelledAt: null,
        participants: { some: { userId: user.id, status: { in: ["PENDING", "ACCEPTED"] } } } });
    }
    const meetings = await this.prisma.meeting.findMany({ where, include: meetingInclude, orderBy: { startTime: "asc" } });
    return { currentUserId: user.id, meetings };
  }

  async respond(uid, meetingId, status) {
    if (!["ACCEPTED", "DECLINED"].includes(status)) throw new AppError(400, "Nieprawidłowa odpowiedź.");
    return withTransaction(this.prisma, async db => {
      const user = await this.access.getUser(uid, db);
      const p = await db.meetingParticipant.findUnique({ where: { meetingId_userId: { meetingId, userId: user.id } }, include: { meeting: true } });
      if (!p) throw new AppError(404, "Nie znaleziono zaproszenia.");
      const m = p.meeting;
      if (m.organizerId === user.id) throw new AppError(403, "Organizator może anulować spotkanie.");
      const now = new Date();
      if (m.cancelledAt || m.startTime <= now) throw new AppError(409, "Spotkanie jest anulowane lub już się rozpoczęło.");
      if (p.status === status) return { status };
      if (p.status === "DECLINED") throw new AppError(409, "Odrzucone zaproszenie nie jest już aktywne.");
      await db.meetingParticipant.update({ where: { meetingId_userId: { meetingId, userId: user.id } }, data: { status, respondedAt: now, automatic: false } });
      const name = user.displayName || user.email;
      await db.meetingNotification.create({ data: { userId: m.organizerId, meetingId, message: `${name}: ${status === "ACCEPTED" ? "zaakceptowano" : "odrzucono"} zaproszenie „${meetingLabel(m)}”.` } });
      return { status };
    });
  }

  async cancel(uid, meetingId) {
    return withTransaction(this.prisma, async db => {
      const user = await this.access.getUser(uid, db);
      const m = await db.meeting.findFirst({ where: { id: meetingId, organizerId: user.id }, include: { participants: true } });
      if (!m) throw new AppError(404, "Nie znaleziono spotkania organizatora.");
      if (m.cancelledAt) return { message: "Spotkanie jest już anulowane." };
      if (m.startTime <= new Date()) throw new AppError(409, "Nie można anulować rozpoczętego spotkania.");
      await db.meeting.update({ where: { id: meetingId }, data: { cancelledAt: new Date() } });
      await db.meetingNotification.createMany({ data: m.participants.filter(p => p.userId !== user.id).map(p => ({ userId: p.userId, meetingId, message: `Anulowano spotkanie „${meetingLabel(m)}”.` })) });
      return { message: "Spotkanie anulowane. Terminy zostały zwolnione." };
    });
  }

  async notifications(uid) {
    const user = await this.access.getUser(uid);
    const [notifications, unreadCount] = await Promise.all([
      this.prisma.meetingNotification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 100 }),
      this.prisma.meetingNotification.count({ where: { userId: user.id, readAt: null } }),
    ]);
    return { notifications, unreadCount };
  }

  async markRead(uid) {
    const user = await this.access.getUser(uid);
    await this.prisma.meetingNotification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
    return { message: "Powiadomienia oznaczono jako przeczytane." };
  }

  async acceptExpired() {
    const now = new Date();
    return withTransaction(this.prisma, async db => {
      const due = await db.meetingParticipant.findMany({
        where: { status: "PENDING", meeting: { cancelledAt: null, respondBy: { lte: now } } },
        include: { meeting: true, user: { select: userSelect } }, take: 100,
        orderBy: [{ meetingId: "asc" }, { userId: "asc" }],
      });
      for (const p of due) {
        const changed = await db.meetingParticipant.updateMany({ where: { meetingId: p.meetingId, userId: p.userId, status: "PENDING", meeting: { cancelledAt: null } }, data: { status: "ACCEPTED", automatic: true, respondedAt: p.meeting.respondBy } });
        if (changed.count) await db.meetingNotification.create({ data: { userId: p.meeting.organizerId, meetingId: p.meetingId, message: `${p.user.displayName || p.user.email}: automatycznie zaakceptowano zaproszenie „${meetingLabel(p.meeting)}”.` } });
      }
      return due.length;
    });
  }

  startAutoAcceptance() {
    let running = false;
    const tick = async () => {
      if (running) return;
      running = true;
      try { while (await this.acceptExpired() === 100) {} }
      catch (error) { console.error("Meeting auto-accept failed:", error.code || error.name); }
      finally { running = false; }
    };
    tick();
    const timer = setInterval(tick, 5000);
    timer.unref?.();
    return timer;
  }
}

module.exports = MeetingService;
