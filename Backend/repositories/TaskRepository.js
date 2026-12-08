const AppError = require("../lib/AppError");
const withTransaction = require("../lib/transaction");

class TaskRepository {
  constructor(prisma) {
    this.prisma = prisma;
  }

  async findTaskItemsByUserAndDateRange(userId, startOfDay, endOfDay) {
    return this.prisma.taskItem.findMany({
      where: {
        userId,
        date: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
      orderBy: { startTime: "asc" },
    });
  }

  async findTaskItemByIdAndUser(userId, taskId) {
    return this.prisma.taskItem.findFirst({
      where: { id: taskId, userId },
    });
  }

  async createTaskItem(data) {
    return withTransaction(this.prisma, async db => {
      await this.requireFreeMeetingTime(db, data.userId, data.startTime, data.endTime);
      return db.taskItem.create({ data });
    });
  }

  async updateTaskItemByIdAndUser(userId, taskId, data) {
    return withTransaction(this.prisma, async db => {
      const taskItem = await db.taskItem.findFirst({ where: { id: taskId, userId } });
      if (!taskItem) return null;
      await this.requireFreeMeetingTime(db, userId, data.startTime ?? taskItem.startTime, data.endTime ?? taskItem.endTime);
      return db.taskItem.update({ where: { id: taskId }, data });
    });
  }

  async requireFreeMeetingTime(db, userId, startTime, endTime) {
    if (!Number.isFinite(+startTime) || !Number.isFinite(+endTime) || endTime <= startTime) {
      throw new AppError(400, "Koniec zadania musi być późniejszy niż początek.");
    }
    const conflict = await db.meetingParticipant.findFirst({ where: {
      userId, status: { in: ["PENDING", "ACCEPTED"] },
      meeting: { cancelledAt: null, startTime: { lt: endTime }, endTime: { gt: startTime } },
    } });
    if (conflict) throw new AppError(409, "Ten termin jest zarezerwowany na spotkanie.");
  }

  async deleteTaskItemByIdAndUser(userId, taskId) {
    return this.prisma.taskItem.deleteMany({
      where: { id: taskId, userId },
    });
  }
}

module.exports = TaskRepository;