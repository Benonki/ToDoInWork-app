const express = require("express");
const verifyFirebaseToken = require("../middleware/auth");
module.exports = function createMeetingRoutes(controller) {
  const router = express.Router();
  router.use(verifyFirebaseToken);
  router.get("/", controller.list);
  router.post("/suggestions", controller.suggest);
  router.post("/", controller.create);
  router.get("/notifications", controller.notifications);
  router.patch("/notifications/read", controller.markRead);
  router.patch("/:meetingId/response", controller.answer);
  router.patch("/:meetingId/cancel", controller.cancel);
  return router;
};