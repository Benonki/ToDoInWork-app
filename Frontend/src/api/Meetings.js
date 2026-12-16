import { apiFetch } from "./api";
const write = (method, body) => ({ method, ...(body ? { body: JSON.stringify(body) } : {}) });
export const getMeetings = (signal) => apiFetch("/meetings", { signal });
export const getDayMeetings = (from, to, signal) => apiFetch(`/meetings?${new URLSearchParams({ from, to })}`, { signal });
export const suggestMeetings = (data) => apiFetch("/meetings/suggestions", write("POST", data));
export const createMeeting = (data) => apiFetch("/meetings", write("POST", data));
export const answerMeeting = (id, status) => apiFetch(`/meetings/${encodeURIComponent(id)}/response`, write("PATCH", { status }));
export const cancelMeeting = (id) => apiFetch(`/meetings/${encodeURIComponent(id)}/cancel`, write("PATCH"));
export const getMeetingNotifications = (signal) => apiFetch("/meetings/notifications", { signal });
export const readMeetingNotifications = () => apiFetch("/meetings/notifications/read", write("PATCH"));
export const clearReadMeetingNotifications = () => apiFetch("/meetings/notifications/read", write("DELETE"));

export const getMeetingPolls = (signal) => apiFetch("/meetings/polls", { signal });
export const createMeetingPoll = (data) => apiFetch("/meetings/polls", write("POST", data));
export const voteMeetingPoll = (id, choice) => apiFetch(`/meetings/polls/${encodeURIComponent(id)}/vote`, write("PATCH", { choice }));
export const finishMeetingPoll = (id, choice) => apiFetch(`/meetings/polls/${encodeURIComponent(id)}/finish`, write("PATCH", { choice }));
export const cancelMeetingPoll = (id) => apiFetch(`/meetings/polls/${encodeURIComponent(id)}/cancel`, write("PATCH"));