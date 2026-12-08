const AppError = require("../lib/AppError");

const MINUTE = 60 * 1000;
const MAX_RANGE = 31 * 24 * 60 * MINUTE;

class AvailabilityService {
  constructor(prisma, access, storageMode = process.env.TASK_STORAGE_MODE) {
    this.prisma = prisma;
    this.access = access;
    this.storageMode = String(storageMode || "jsonb").trim().toLowerCase();
    if (!["jsonb", "relational"].includes(this.storageMode)) {
      throw new Error("Nieprawidłowy TASK_STORAGE_MODE. Użyj jsonb albo relational.");
    }
  }

  parseTimestamp(value, field) {
    const parts = typeof value === "string" && value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2}))$/i);
    if (!parts) {
      throw new AppError(400, `${field}: podaj datę i godzinę ze strefą czasową.`);
    }
    const [, year, month, day, hour, minute, second = "0", offsetHour = "0", offsetMinute = "0"] = parts.map((part) => part === undefined ? undefined : Number(part));
    const monthEnd = new Date(0);
    monthEnd.setUTCFullYear(year, month, 0);
    if (month < 1 || month > 12 || day < 1 || day > monthEnd.getUTCDate() || hour > 23 || minute > 59 || Number(second) > 59 || Number(offsetHour) > 23 || Number(offsetMinute) > 59) {
      throw new AppError(400, `${field}: nieprawidłowa data.`);
    }
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) {
      throw new AppError(400, `${field}: nieprawidłowa data.`);
    }
    return date;
  }

  parseRange(query = {}) {
    const from = this.parseTimestamp(query.from, "Początek zakresu");
    const to = this.parseTimestamp(query.to, "Koniec zakresu");
    if (to <= from || to - from > MAX_RANGE) {
      throw new AppError(400, "Zakres musi mieć dodatnią długość i obejmować najwyżej 31 dni.");
    }
    return { from, to };
  }

  mergeIntervals(intervals, from, to) {
    const normalized = intervals.flatMap((interval) => {
      if (!interval || !interval.startTime || !interval.endTime) return [];
      const start = new Date(interval.startTime).getTime();
      const end = new Date(interval.endTime).getTime();
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end <= from.getTime() || start >= to.getTime()) return [];
      return [{ startTime: new Date(Math.max(start, from.getTime())), endTime: new Date(Math.min(end, to.getTime())) }];
    }).sort((left, right) => left.startTime - right.startTime);

    const merged = [];
    for (const interval of normalized) {
      const previous = merged.at(-1);
      if (previous && interval.startTime <= previous.endTime) {
        if (interval.endTime > previous.endTime) previous.endTime = interval.endTime;
      } else {
        merged.push(interval);
      }
    }
    return merged;
  }

  async getBusyIntervals(userIds, from, to) {
    const ids = [...new Set(userIds)];
    const result = new Map(ids.map((id) => [id, []]));
    if (ids.length === 0) return result;

    const tasks = await (this.storageMode === "relational"
      ? this.prisma.taskItem.findMany({
          where: { userId: { in: ids }, startTime: { lt: to }, endTime: { gt: from } },
          select: { userId: true, startTime: true, endTime: true },
        })
      : this.prisma.task.findMany({
          where: { userId: { in: ids } },
          select: { userId: true, tasks: true },
        }));

    for (const record of tasks) {
      const busy = result.get(record.userId);
      if (!busy) continue;
      if (this.storageMode === "relational") busy.push(record);
      else if (Array.isArray(record.tasks)) busy.push(...record.tasks);
    }
    for (const id of ids) {
      result.set(id, this.mergeIntervals(result.get(id), from, to));
    }
    return result;
  }

  async getTeamAvailability(uid, teamId, query) {
    const { user } = await this.access.requireMember(uid, teamId);
    const { from, to } = this.parseRange(query);
    const members = await this.prisma.teamMember.findMany({
      where: { teamId },
      select: {
        userId: true,
        shareAvailability: true,
        user: { select: { displayName: true, email: true } },
      },
      orderBy: [{ joinedAt: "asc" }, { userId: "asc" }],
    });
    const visibleIds = members.filter((member) => member.shareAvailability || member.userId === user.id).map((member) => member.userId);
    const busy = await this.getBusyIntervals(visibleIds, from, to);
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      members: members.map((member) => ({
        userId: member.userId,
        displayName: member.user.displayName || member.user.email,
        shareAvailability: member.shareAvailability,
        busy: busy.has(member.userId)
          ? busy.get(member.userId).map((interval) => ({ startTime: interval.startTime.toISOString(), endTime: interval.endTime.toISOString() }))
          : null,
      })),
    };
  }

}

module.exports = AvailabilityService;
