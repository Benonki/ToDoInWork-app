import { apiFetch } from "../services/api";

const teamPath = (id) => `/teams/${encodeURIComponent(id)}`;
const write = (method, body) => ({ method, ...(body ? { body: JSON.stringify(body) } : {}) });

export const getTeams = (signal) => apiFetch("/teams", { signal });
export const createTeam = (name) => apiFetch("/teams", write("POST", { name }));
export const getTeam = (id, signal) => apiFetch(teamPath(id), { signal });
export const renameTeam = (id, name) => apiFetch(teamPath(id), write("PATCH", { name }));
export const deleteTeam = (id) => apiFetch(teamPath(id), write("DELETE"));
export const setAvailabilitySharing = (id, shareAvailability) =>
  apiFetch(`${teamPath(id)}/members/me`, write("PATCH", { shareAvailability }));
export const removeMember = (id, userId) =>
  apiFetch(`${teamPath(id)}/members/${encodeURIComponent(userId)}`, write("DELETE"));
export const transferOwnership = (id, userId) =>
  apiFetch(`${teamPath(id)}/owner`, write("POST", { userId }));
export const createInvitation = (id) => apiFetch(`${teamPath(id)}/invitations`, write("POST"));
export const getInvitation = (token, signal) =>
  apiFetch(`/invitations/${encodeURIComponent(token)}`, { signal });
export const acceptInvitation = (token) =>
  apiFetch(`/invitations/${encodeURIComponent(token)}/accept`, write("POST"));
export const getAvailability = (id, from, to, signal) =>
  apiFetch(`${teamPath(id)}/availability?${new URLSearchParams({ from, to })}`, { signal });
