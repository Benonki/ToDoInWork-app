const AppError = require("../lib/AppError");
const withTransaction = require("../lib/transaction");

const MINUTE = 60_000;
const AUTO_DELAY = 30 * MINUTE;
const STEP = 15 * MINUTE;
const userSelect = { id: true, displayName: true, email: true, firstName: true, lastName: true };
const meetingInclude = {
  organizer: { select: userSelect },
  team: { select: { id: true, name: true } },
  participants: { include: { user: { select: userSelect } }, orderBy: { userId: "asc" } },
};

function findFreeSlots(busy, from, to, duration, now = Date.now()) {
  const start = Math.max(+from, now + AUTO_DELAY);
  const end = +to;
  const length = duration * MINUTE;
  const slots = [];
  const intervals = busy.map(x => ({ start: +new Date(x.startTime), end: +new Date(x.endTime) }))
    .filter(x => Number.isFinite(x.start) && Number.isFinite(x.end) && x.end > x.start)
    .sort((a, b) => a.start - b.start);
  let cursor = Math.ceil(start / STEP) * STEP;
  for (const interval of intervals) {
    if (interval.end <= cursor) continue;
    while (cursor + length <= Math.min(interval.start, end)) {
      slots.push({ startTime: new Date(cursor).toISOString(), endTime: new Date(cursor + length).toISOString() });
      cursor += STEP;
    }
    cursor = Math.max(cursor, Math.ceil(interval.end / STEP) * STEP);
    if (cursor + length > end) return slots;
  }
  while (cursor + length <= end) {
    slots.push({ startTime: new Date(cursor).toISOString(), endTime: new Date(cursor + length).toISOString() });
    cursor += STEP;
  }
  return slots;
}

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
    if (members.some(m => !m.shareAvailability)) throw new AppError(409, "Nie wszyscy uczestnicy udostępniają swój plan.");
    return { user, invitedIds, ids: [user.id, ...invitedIds] };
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
      const { ids } = await this.selectedUsers(uid, input, db);
      const busy = await this.availability.getBusyIntervals(ids, from, to, db);
      const intervals = [...busy.values()].flat();
      const now = Date.now();
      const slots = windows.flatMap(window => findFreeSlots(intervals, window.from, window.to, duration, now));
      return { slots };
    });
  }

  async create(uid, input = {}) {
    if (typeof input.title !== "string" || !input.title.trim() || input.title.trim().length > 150) throw new AppError(400, "Podaj tytuł spotkania (maksymalnie 150 znaków).");
    const startTime = this.availability.parseTimestamp(input.startTime, "Początek spotkania");
    const endTime = this.availability.parseTimestamp(input.endTime, "Koniec spotkania");
    const duration = this.duration(input.duration);
    if (endTime - startTime !== duration * MINUTE || +startTime % STEP !== 0) throw new AppError(400, "Termin nie odpowiada wybranemu czasowi trwania lub siatce 15 minut.");
    const { from, to } = this.availability.parseRange(input);
    const windows = this.dailyWindows(input, from, to);
    if (!windows.some(window => startTime >= window.from && endTime <= window.to)) {
      throw new AppError(400, "Spotkanie musi w całości mieścić się w wybranych godzinach jednego dnia.");
    }
    return withTransaction(this.prisma, async db => {
      const { user, invitedIds, ids } = await this.selectedUsers(uid, input, db);
      const busy = await this.availability.getBusyIntervals(ids, startTime, endTime, db);
      if ([...busy.values()].some(list => list.length)) throw new AppError(409, "Termin nie jest już dostępny. Wyszukaj nowe propozycje.");
      const now = new Date();
      const respondBy = new Date(+now + AUTO_DELAY);
      if (startTime < respondBy) throw new AppError(409, "Spotkanie musi zaczynać się za co najmniej 30 minut. Wyszukaj nowy termin.");
      const meeting = await db.meeting.create({
        data: {
          teamId: input.teamId, organizerId: user.id, title: input.title.trim(), startTime, endTime, createdAt: now, respondBy,
          participants: { create: [{ userId: user.id, status: "ACCEPTED", respondedAt: now }, ...invitedIds.map(userId => ({ userId }))] },
        }, include: meetingInclude,
      });
      await db.meetingNotification.createMany({ data: invitedIds.map(userId => ({ userId, meetingId: meeting.id, message: `Nowe zaproszenie: ${meeting.title}` })) });
      return { meeting };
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
      await db.meetingNotification.create({ data: { userId: m.organizerId, meetingId, message: `${name}: ${status === "ACCEPTED" ? "zaakceptowano" : "odrzucono"} zaproszenie „${m.title}”.` } });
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
      await db.meetingNotification.createMany({ data: m.participants.filter(p => p.userId !== user.id).map(p => ({ userId: p.userId, meetingId, message: `Anulowano spotkanie „${m.title}”.` })) });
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
        if (changed.count) await db.meetingNotification.create({ data: { userId: p.meeting.organizerId, meetingId: p.meetingId, message: `${p.user.displayName || p.user.email}: automatycznie zaakceptowano zaproszenie „${p.meeting.title}”.` } });
      }
      return due.length;
    });
  }

  startAutoAcceptance() {
    let running = false;
    const tick = async () => {
      if (running) return;
      running = true;
      try { while (await this.acceptExpired() === 100) { /* następna partia */ } }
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
module.exports.findFreeSlots = findFreeSlots;