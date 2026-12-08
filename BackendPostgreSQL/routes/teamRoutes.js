const express = require("express");
const verifyFirebaseToken = require("../middleware/auth");

function createTeamRoutes(teamController) {
  const router = express.Router();
  router.use(verifyFirebaseToken);

  router.get("/", teamController.listTeams);
  router.post("/", teamController.createTeam);
  router.get("/:teamId", teamController.getTeam);
  router.get("/:teamId/availability", teamController.availability);
  router.patch("/:teamId", teamController.updateTeam);
  router.delete("/:teamId", teamController.deleteTeam);
  router.patch("/:teamId/members/me", teamController.updateMembership);
  router.delete("/:teamId/members/:userId", teamController.removeMember);
  router.post("/:teamId/owner", teamController.transferOwner);
  router.post("/:teamId/invitations", teamController.createInvitation);

  return router;
}

module.exports = createTeamRoutes;
