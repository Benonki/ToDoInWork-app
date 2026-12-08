const express = require("express");
const verifyFirebaseToken = require("../middleware/auth");

function createInvitationRoutes(teamController) {
  const router = express.Router();
  router.use(verifyFirebaseToken);
  router.get("/:token", teamController.getInvitation);
  router.post("/:token/accept", teamController.acceptInvitation);
  return router;
}

module.exports = createInvitationRoutes;
