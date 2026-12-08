class TaskService {
  constructor(userRepository, taskRepository) {
    this.userRepository = userRepository;
    this.taskRepository = taskRepository;
  }

  async getTasksByDate(uid, date) {
    const user = await this.findUser(uid);
    const { startOfDay, endOfDay } = this.getDateRange(date);
    const taskItems = await this.taskRepository.findTaskItemsByUserAndDateRange(
      user.id,
      startOfDay,
      endOfDay,
    );

    return taskItems.map((taskItem) => this.toResponseTask(taskItem));
  }

  async createTask(uid, taskData) {
    const user = await this.findUser(uid);
    const taskPayload = this.buildTaskPayload(user.id, taskData);
    const taskItem = await this.taskRepository.createTaskItem(taskPayload);

    return this.toResponseTask(taskItem);
  }

  async updateTask(uid, taskId, updateData) {
    const user = await this.findUser(uid);
    const updateFields = this.buildUpdateFields(updateData);

    if (Object.keys(updateFields).length === 0) {
      const taskItem = await this.taskRepository.findTaskItemByIdAndUser(
        user.id,
        taskId,
      );

      return this.toResponseTask(taskItem);
    }

    const taskItem = await this.taskRepository.updateTaskItemByIdAndUser(
      user.id,
      taskId,
      updateFields,
    );

    return this.toResponseTask(taskItem);
  }

  async deleteTask(uid, _date, taskId) {
    const user = await this.findUser(uid);
    const result = await this.taskRepository.deleteTaskItemByIdAndUser(
      user.id,
      taskId,
    );
    return result.count > 0;
  }

  async findUser(uid) {
    const user = await this.userRepository.findByFirebaseUid(uid);

    if (!user) {
      throw new Error("Uzytkownik nie znaleziony");
    }

    return user;
  }

  buildTaskPayload(userId, taskData) {
    return {
      userId,
      date: this.getTaskDate(taskData.date),
      startTime: this.parseDateObject(taskData.startTime),
      endTime: this.parseDateObject(taskData.endTime),
      title: taskData.title || "",
      description: taskData.description || "",
      color: taskData.color || "#4A90E2",
    };
  }

  buildUpdateFields(updateData) {
    return {
      ...(updateData.date && { date: this.getTaskDate(updateData.date) }),
      ...(updateData.startTime && {
        startTime: this.parseDateObject(updateData.startTime),
      }),
      ...(updateData.endTime && {
        endTime: this.parseDateObject(updateData.endTime),
      }),
      ...(updateData.title !== undefined && { title: updateData.title }),
      ...(updateData.description !== undefined && {
        description: updateData.description,
      }),
      ...(updateData.color !== undefined && { color: updateData.color }),
    };
  }

  toResponseTask(taskItem) {
    if (!taskItem) return null;

    return {
      _id: taskItem.id,
      date: taskItem.date,
      startTime: taskItem.startTime,
      endTime: taskItem.endTime,
      title: taskItem.title,
      description: taskItem.description,
      color: taskItem.color,
    };
  }

  getDateRange(date) {
    const { year, month, day } = this.parseDateParts(date);

    return {
      startOfDay: new Date(Date.UTC(year, month - 1, day, 0, 0, 0)),
      endOfDay: new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999)),
    };
  }

  getTaskDate(date) {
    const { year, month, day } = this.parseDateParts(date);
    return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  }

  parseDateParts(value) {
    const parsedDate = new Date(value);

    if (!Number.isNaN(parsedDate.getTime())) {
      return {
        year: parsedDate.getUTCFullYear(),
        month: parsedDate.getUTCMonth() + 1,
        day: parsedDate.getUTCDate(),
      };
    }

    const [year, month, day] = String(value).split("-").map(Number);

    if (!year || !month || !day) {
      throw new Error("Nieprawidlowy format daty");
    }

    return { year, month, day };
  }

  parseDateObject(value) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      throw new Error("Nieprawidlowy format daty");
    }

    return date;
  }
}

module.exports = TaskService;
