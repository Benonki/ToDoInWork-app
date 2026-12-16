const { randomUUID } = require("crypto");
const { suggestPlans } = require("./MeetingPlanner");
const AppError = require("../lib/AppError");
const withTransaction = require("../lib/transaction");

const MINUTE = 60_000;
const AUTO_DELAY = 30 * MINUTE;
const userSelect = { id: true, displayName: true, email: true, firstName: true, lastName: true };
const groupWhere = m => m.seriesId ? { seriesId: m.seriesId, organizerId: m.organizerId } : { id: m.id };
const pollInclude = { organizer: { select: userSelect }, team: { select: { id: true, name: true } }, voters: { include: { user: { select: userSelect } } } };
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

  maxParts(value = 4) {
    if (!Number.isInteger(value) || value < 1 || value > 4) throw new AppError(400, "Maksymalna liczba części musi wynosić od 1 do 4.");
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
      return { slots: suggestPlans(busy, requiredIds, optionalIds, windows, duration, Date.now() + AUTO_DELAY, this.maxParts(input.maxParts)) };
    });
  }

  parsePlan(input) {
    if (typeof input.title !== "string" || !input.title.trim() || input.title.trim().length > 150) throw new AppError(400, "Podaj tytuł spotkania (maksymalnie 150 znaków).");
    const duration = this.duration(input.duration);
    const { from, to } = this.availability.parseRange(input);
    const windows = this.dailyWindows(input, from, to);
    const raw = input.parts ?? [{ startTime: input.startTime, endTime: input.endTime, optionalIds: input.optionalIds ?? [] }];
    if (!Array.isArray(raw) || !raw.length || raw.length > Math.min(this.maxParts(input.maxParts), Math.floor(duration / 15))) throw new AppError(400, "Nieprawidłowa liczba części spotkania.");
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
    return parts;
  }

  async validatePlan(uid, input, db) {
    const parts = this.parsePlan(input);
    const selected = await this.selectedUsers(uid, input, db);
    const { ids, requiredIds, optionalIds } = selected;
    const busy = await this.availability.getBusyIntervals(ids, parts[0].startTime, parts.at(-1).endTime, db);
    const now = new Date();
    const respondBy = new Date(+now + AUTO_DELAY);
    for (const p of parts) {
      if (p.startTime < respondBy) throw new AppError(409, "Spotkanie musi zaczynać się za co najmniej 30 minut. Wyszukaj nowy termin.");
      if (p.optionalIds.some(id => !optionalIds.includes(id))) throw new AppError(400, "Nieprawidłowi uczestnicy opcjonalni.");
      const free = id => !(busy.get(id) || []).some(x => +new Date(x.startTime) < +p.endTime && +new Date(x.endTime) > +p.startTime);
      if (requiredIds.some(id => !free(id)) || p.optionalIds.some(id => !free(id))) throw new AppError(409, "Termin nie jest już dostępny. Wyszukaj nowe propozycje.");
      p.optionalIds = optionalIds.filter(free);
    }
    return { ...selected, parts, now, respondBy };
  }

  async reserve(uid, input, db) {
    const { user, requiredIds, optionalIds, parts, now, respondBy } = await this.validatePlan(uid, input, db);
    const seriesId = parts.length > 1 ? randomUUID() : null;
    const meetings = [];
    const invitees = new Map();
    for (const [index, p] of parts.entries()) {
      const invited = [...requiredIds.filter(id => id !== user.id), ...p.optionalIds];
      const meeting = await db.meeting.create({
        data: {
          teamId: input.teamId, organizerId: user.id, title: input.title.trim(), startTime: p.startTime, endTime: p.endTime, createdAt: now, respondBy,
          seriesId, partNumber: index + 1, partCount: parts.length,
          participants: { create: [{ userId: user.id, status: "ACCEPTED", respondedAt: now }, ...invited.map(userId => ({ userId, optional: optionalIds.includes(userId) }))] },
        }, include: meetingInclude,
      });
      for (const userId of invited) if (!invitees.has(userId)) invitees.set(userId, meeting.id);
      meetings.push(meeting);
    }
    if (invitees.size) await db.meetingNotification.createMany({ data: [...invitees].map(([userId, meetingId]) => ({ userId, meetingId, message: `Nowe zaproszenie: ${input.title.trim()}${parts.length > 1 ? ` (${parts.length} części)` : ""}` })) });
    return { meeting: meetings[0], meetings };
  }

  async create(uid, input = {}) {
    return withTransaction(this.prisma, db => this.reserve(uid, input, db));
  }

  async createPoll(uid, input = {}) {
    if (!Array.isArray(input.options) || input.options.length < 2 || input.options.length > 3) throw new AppError(400, "Wybierz 2 lub 3 propozycje do głosowania.");
    return withTransaction(this.prisma, async db => {
      const options = [];
      const seen = new Set();
      let selected;
      for (const option of input.options) {
        if (!option || !Array.isArray(option.parts)) throw new AppError(400, "Nieprawidłowa propozycja.");
        selected = await this.validatePlan(uid, { ...input, parts: option.parts }, db);
        const parts = selected.parts.map(p => ({ startTime: p.startTime.toISOString(), endTime: p.endTime.toISOString(), duration: p.length, optionalIds: p.optionalIds }));
        const key = parts.map(p => `${p.startTime}/${p.endTime}`).join("|");
        if (seen.has(key)) throw new AppError(400, "Propozycje muszą się różnić.");
        seen.add(key);
        options.push({ parts });
      }
      const { user, invitedIds } = selected;
      const payload = { teamId: input.teamId, participantIds: invitedIds, optionalIds: selected.optionalIds, duration: input.duration, maxParts: this.maxParts(input.maxParts), from: input.from, to: input.to, dailyWindows: input.dailyWindows, title: input.title.trim() };
      const poll = await db.meetingPoll.create({ data: { teamId: input.teamId, organizerId: user.id, title: payload.title, payload, options, voters: { create: invitedIds.map(userId => ({ userId })) } } });
      await db.meetingNotification.createMany({ data: invitedIds.map(userId => ({ userId, pollId: poll.id, message: `Głosowanie na termin spotkania „${poll.title}”.` })) });
      return { pollId: poll.id };
    });
  }

  async listPolls(uid) {
    const user = await this.access.getUser(uid);
    const polls = await this.prisma.meetingPoll.findMany({ where: { OR: [{ organizerId: user.id }, { voters: { some: { userId: user.id } } }] }, include: pollInclude, orderBy: { createdAt: "desc" } });
    return { currentUserId: user.id, polls: polls.map(poll => {
      const mine = poll.voters.find(v => v.userId === user.id);
      return { id: poll.id, title: poll.title, team: poll.team, organizer: poll.organizer, organizerId: poll.organizerId, createdAt: poll.createdAt, closedAt: poll.closedAt, winningOption: poll.winningOption, myChoice: mine?.choice ?? null, votedCount: poll.voters.filter(v => v.choice !== null).length, voterCount: poll.voters.length, options: poll.options.map((option, index) => ({ ...option, parts: option.parts.map(p => ({ ...p, participating: !poll.payload.optionalIds.includes(user.id) || p.optionalIds.includes(user.id), missingOptional: poll.payload.optionalIds.length - p.optionalIds.length })), votes: poll.voters.filter(v => v.choice === index).length, eligible: poll.organizerId === user.id || this.canVote(poll, user.id, index), expired: +new Date(option.parts[0].startTime) < Date.now() + AUTO_DELAY })), voters: poll.organizerId === user.id ? poll.voters.map(v => ({ userId: v.userId, user: v.user, choice: v.choice })) : [] };
    }) };
  }

  canVote(poll, userId, choice) {
    return !poll.payload.optionalIds.includes(userId) || poll.options[choice].parts.some(p => p.optionalIds.includes(userId));
  }

  async vote(uid, pollId, choice) {
    return withTransaction(this.prisma, async db => {
      const user = await this.access.getUser(uid, db);
      const poll = await db.meetingPoll.findFirst({ where: { id: pollId, voters: { some: { userId: user.id } } } });
      if (!poll) throw new AppError(404, "Nie znaleziono głosowania.");
      if (poll.closedAt) throw new AppError(409, "Głosowanie zostało zakończone.");
      if (!Number.isInteger(choice) || choice < -1 || choice >= poll.options.length) throw new AppError(400, "Nieprawidłowy głos.");
      if (choice >= 0 && (+new Date(poll.options[choice].parts[0].startTime) < Date.now() + AUTO_DELAY || !this.canVote(poll, user.id, choice))) throw new AppError(409, "Ten termin nie jest dostępny dla Ciebie.");
      await db.meetingPollVoter.update({ where: { pollId_userId: { pollId, userId: user.id } }, data: { choice, votedAt: new Date() } });
      return { choice };
    });
  }

  async finishPoll(uid, pollId, choice) {
    return withTransaction(this.prisma, async db => {
      const user = await this.access.getUser(uid, db);
      const poll = await db.meetingPoll.findFirst({ where: { id: pollId, organizerId: user.id }, include: { voters: true } });
      if (!poll) throw new AppError(404, "Nie znaleziono głosowania organizatora.");
      if (poll.closedAt) throw new AppError(409, "Głosowanie zostało zakończone.");
      if (!Number.isInteger(choice) || choice < 0 || choice >= poll.options.length) throw new AppError(400, "Wybierz termin.");
      const result = await this.reserve(uid, { ...poll.payload, parts: poll.options[choice].parts }, db);
      await db.meetingPoll.update({ where: { id: pollId }, data: { closedAt: new Date(), winningOption: choice } });
      const invited = new Set(result.meetings.flatMap(m => m.participants.map(p => p.userId)));
      const excluded = poll.voters.filter(v => !invited.has(v.userId));
      if (excluded.length) await db.meetingNotification.createMany({ data: excluded.map(v => ({ userId: v.userId, pollId, message: `Zakończono głosowanie „${poll.title}”. Wybrany termin nie obejmuje Twojego udziału.` })) });
      return result;
    });
  }

  async cancelPoll(uid, pollId) {
    return withTransaction(this.prisma, async db => {
      const user = await this.access.getUser(uid, db);
      const poll = await db.meetingPoll.findFirst({ where: { id: pollId, organizerId: user.id }, include: { voters: true } });
      if (!poll) throw new AppError(404, "Nie znaleziono głosowania organizatora.");
      if (poll.closedAt) throw new AppError(409, "Głosowanie zostało zakończone.");
      await db.meetingPoll.update({ where: { id: pollId }, data: { closedAt: new Date() } });
      if (poll.voters.length) await db.meetingNotification.createMany({ data: poll.voters.map(v => ({ userId: v.userId, pollId, message: `Anulowano głosowanie „${poll.title}”.` })) });
      return { message: "Głosowanie anulowane." };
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
    let meetings = await this.prisma.meeting.findMany({ where, include: meetingInclude, orderBy: { startTime: "asc" } });
    if (query.from === undefined && query.to === undefined) {
      const series = [...new Set(meetings.map(m => m.seriesId).filter(Boolean))];
      if (series.length) {
        const allParts = await this.prisma.meeting.findMany({ where: { seriesId: { in: series } }, include: meetingInclude, orderBy: { startTime: "asc" } });
        meetings = [...meetings.filter(m => !m.seriesId), ...allParts].sort((a, b) => a.startTime - b.startTime);
      }
    }
    const visibleMeetings = meetings.map(meeting => {
      if (meeting.organizerId === user.id) return meeting;
      return {
        ...meeting,
        participants: meeting.participants.map(({ optional, ...participant }) => participant),
      };
    });
    return { currentUserId: user.id, meetings: visibleMeetings };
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
      const parts = await db.meeting.findMany({ where: { ...groupWhere(m), cancelledAt: null, participants: { some: { userId: user.id } } }, orderBy: { startTime: "asc" } });
      if (!parts.length || parts[0].startTime <= now) throw new AppError(409, "Spotkanie jest anulowane lub już się rozpoczęło.");
      const changed = await db.meetingParticipant.updateMany({ where: { meetingId: { in: parts.map(x => x.id) }, userId: user.id, status: status === "ACCEPTED" ? "PENDING" : { in: ["PENDING", "ACCEPTED"] } }, data: { status, respondedAt: now, automatic: false } });
      if (changed.count) await db.meetingNotification.create({ data: { userId: m.organizerId, meetingId: parts[0].id, message: `${user.displayName || user.email}: ${status === "ACCEPTED" ? "zaakceptowano" : "odrzucono"} zaproszenie „${m.title}”.` } });
      return { status };
    });
  }

  async cancel(uid, meetingId) {
    return withTransaction(this.prisma, async db => {
      const user = await this.access.getUser(uid, db);
      const m = await db.meeting.findFirst({ where: { id: meetingId, organizerId: user.id } });
      if (!m) throw new AppError(404, "Nie znaleziono spotkania organizatora.");
      const parts = await db.meeting.findMany({ where: { ...groupWhere(m), cancelledAt: null }, include: { participants: true }, orderBy: { startTime: "asc" } });
      if (!parts.length) return { message: "Spotkanie jest już anulowane." };
      if (parts[0].startTime <= new Date()) throw new AppError(409, "Nie można anulować rozpoczętego spotkania.");
      await db.meeting.updateMany({ where: { id: { in: parts.map(x => x.id) } }, data: { cancelledAt: new Date() } });
      const invitees = new Map();
      for (const part of parts) for (const p of part.participants) if (p.userId !== user.id && !invitees.has(p.userId)) invitees.set(p.userId, part.id);
      if (invitees.size) await db.meetingNotification.createMany({ data: [...invitees].map(([userId, meetingId]) => ({ userId, meetingId, message: `Anulowano spotkanie „${m.title}”.` })) });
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

  async clearRead(uid) {
    const user = await this.access.getUser(uid);
    const result = await this.prisma.meetingNotification.deleteMany({ where: { userId: user.id, readAt: { not: null } } });
    return { deletedCount: result.count };
  }

  async acceptExpired() {
    const now = new Date();
    return withTransaction(this.prisma, async db => {
      const due = await db.meetingParticipant.findMany({
        where: { status: "PENDING", meeting: { cancelledAt: null, respondBy: { lte: now } } },
        include: { meeting: true, user: { select: userSelect } }, take: 100,
        orderBy: [{ meetingId: "asc" }, { userId: "asc" }],
      });
      const seen = new Set();
      for (const p of due) {
        const key = `${p.meeting.seriesId || p.meetingId}/${p.userId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const changed = await db.meetingParticipant.updateMany({ where: { userId: p.userId, status: "PENDING", meeting: { ...groupWhere(p.meeting), cancelledAt: null, respondBy: { lte: now } } }, data: { status: "ACCEPTED", automatic: true, respondedAt: p.meeting.respondBy } });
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