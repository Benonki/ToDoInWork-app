const AppError = require("../lib/AppError");

class TeamController {
  constructor(teamService, availabilityService) {
    this.teamService = teamService;
    this.availabilityService = availabilityService;
  }

  respond = async (res, operation, status = 200) => {
    try {
      return res.status(status).json(await operation());
    } catch (error) {
      if (error instanceof AppError) {
        return res.status(error.status).json({ message: error.message });
      }
      console.error("Team request failed", error?.code || error?.name || "UnknownError");
      return res.status(500).json({ message: "Nie udalo sie wykonac operacji zespolu" });
    }
  };

  listTeams = (req, res) => this.respond(res, () =>
    this.teamService.listTeams(req.firebaseUser.uid));

  createTeam = (req, res) => this.respond(res, () =>
    this.teamService.createTeam(req.firebaseUser.uid, req.body?.name), 201);

  getTeam = (req, res) => this.respond(res, () =>
    this.teamService.getTeam(req.firebaseUser.uid, req.params.teamId));

  availability = (req, res) => this.respond(res, () =>
    this.availabilityService.getTeamAvailability(req.firebaseUser.uid, req.params.teamId, req.query));

  updateTeam = (req, res) => this.respond(res, () =>
    this.teamService.updateTeam(req.firebaseUser.uid, req.params.teamId, req.body?.name));

  deleteTeam = (req, res) => this.respond(res, () =>
    this.teamService.deleteTeam(req.firebaseUser.uid, req.params.teamId));

  updateMembership = (req, res) => this.respond(res, () =>
    this.teamService.updateMembership(req.firebaseUser.uid, req.params.teamId, req.body?.shareAvailability));

  removeMember = (req, res) => this.respond(res, () =>
    this.teamService.removeMember(req.firebaseUser.uid, req.params.teamId, req.params.userId));

  transferOwner = (req, res) => this.respond(res, () =>
    this.teamService.transferOwner(req.firebaseUser.uid, req.params.teamId, req.body?.userId));

  createInvitation = (req, res) => this.respond(res, () =>
    this.teamService.createInvitation(req.firebaseUser.uid, req.params.teamId), 201);

  getInvitation = (req, res) => this.respond(res, () =>
    this.teamService.getInvitation(req.firebaseUser.uid, req.params.token));

  acceptInvitation = (req, res) => this.respond(res, () =>
    this.teamService.acceptInvitation(req.firebaseUser.uid, req.params.token));
}

module.exports = TeamController;
