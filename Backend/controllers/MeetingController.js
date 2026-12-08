const AppError = require("../lib/AppError");

class MeetingController {
  constructor(meetings) { this.meetings = meetings; }
  respond = async (res, operation, status = 200) => {
    try { return res.status(status).json(await operation()); }
    catch (error) {
      if (error instanceof AppError) return res.status(error.status).json({ message: error.message });
      console.error("Meeting request failed:", error.code || error.name);
      return res.status(500).json({ message: "Nie udało się wykonać operacji spotkania." });
    }
  };
  suggest = (req, res) => this.respond(res, () => this.meetings.suggest(req.firebaseUser.uid, req.body || {}));
  create = (req, res) => this.respond(res, () => this.meetings.create(req.firebaseUser.uid, req.body || {}), 201);
  list = (req, res) => this.respond(res, () => this.meetings.list(req.firebaseUser.uid, req.query));
  answer = (req, res) => this.respond(res, () => this.meetings.respond(req.firebaseUser.uid, req.params.meetingId, req.body?.status));
  cancel = (req, res) => this.respond(res, () => this.meetings.cancel(req.firebaseUser.uid, req.params.meetingId));
  notifications = (req, res) => this.respond(res, () => this.meetings.notifications(req.firebaseUser.uid));
  markRead = (req, res) => this.respond(res, () => this.meetings.markRead(req.firebaseUser.uid));
}
module.exports = MeetingController;