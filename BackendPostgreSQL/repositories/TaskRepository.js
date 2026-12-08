class TaskRepository {
  constructor(prisma) {
    this.prisma = prisma;
  }

  async findByUserAndDateRange(userId, startOfDay, endOfDay) {
    return this.prisma.task.findFirst({
      where: {
        userId,
        date: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
    });
  }

  async findByUserAndDate(userId, date) {
    return this.prisma.task.findFirst({
      where: { userId, date },
    });
  }

  async findManyByUser(userId) {
    return this.prisma.task.findMany({
      where: { userId },
    });
  }

  async create(data) {
    return this.prisma.task.create({ data });
  }

  async updateTasks(id, tasks) {
    return this.prisma.task.update({
      where: { id },
      data: { tasks },
    });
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
    return this.prisma.taskItem.create({ data });
  }

  async updateTaskItemByIdAndUser(userId, taskId, data) {
    const taskItem = await this.prisma.taskItem.findFirst({
      where: { id: taskId, userId },
    });

    if (!taskItem) {
      return null;
    }

    return this.prisma.taskItem.update({
      where: { id: taskId },
      data,
    });
  }

  async deleteTaskItemByIdAndUser(userId, taskId) {
    return this.prisma.taskItem.deleteMany({
      where: { id: taskId, userId },
    });
  }
}

module.exports = TaskRepository;
