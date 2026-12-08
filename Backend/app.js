require("dotenv").config();
const express = require("express");
const cors = require("cors");
const prisma = require("./lib/prismaClient");
const UserRepository = require("./repositories/UserRepository");
const TaskRepository = require("./repositories/TaskRepository");
const AuthService = require("./services/AuthService");
const UserService = require("./services/UserService");
const TaskService = require("./services/TaskService");
const TeamService = require("./services/TeamService");
const AvailabilityService = require("./services/AvailabilityService");
const AuthController = require("./controllers/AuthController");
const UserController = require("./controllers/UserController");
const TaskController = require("./controllers/TaskController");
const TeamController = require("./controllers/TeamController");
const MeetingService = require("./services/MeetingService");
const MeetingController = require("./controllers/MeetingController");
const createMeetingRoutes = require("./routes/meetingRoutes");
const TeamAccess = require("./lib/TeamAccess");
const createAuthRoutes = require("./routes/authRoutes");
const createUserRoutes = require("./routes/userRoutes");
const createTaskRoutes = require("./routes/taskRoutes");
const createTeamRoutes = require("./routes/teamRoutes");
const createInvitationRoutes = require("./routes/invitationRoutes");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173" }));
app.use(express.json({ limit: "100kb" }));

const users = new UserRepository(prisma);
const tasks = new TaskRepository(prisma);
const access = new TeamAccess(prisma);
const teams = new TeamService(prisma, access);
const availability = new AvailabilityService(prisma, access);
const teamController = new TeamController(teams, availability);
const meetings = new MeetingService(prisma, access, availability);

app.get("/", (_req, res) => res.json({ message: "hello world!" }));
app.use("/auth", createAuthRoutes(new AuthController(new AuthService(users))));
app.use("/users", createUserRoutes(new UserController(new UserService(users))));
app.use("/tasks", createTaskRoutes(new TaskController(new TaskService(users, tasks))));
app.use("/teams", createTeamRoutes(teamController));
app.use("/invitations", createInvitationRoutes(teamController));
app.use("/meetings", createMeetingRoutes(new MeetingController(meetings)));

app.use((error, _req, res, _next) => {
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Nieprawidłowy format JSON." });
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ message: "Przesłane dane są zbyt duże." });
  }
  console.error("Request failed:", error.code || error.name);
  return res.status(500).json({ message: "Nie udało się obsłużyć żądania." });
});

app.listen(PORT, () => {
  console.log(`Server running on port: ${PORT}`);
  meetings.startAutoAcceptance();
});
