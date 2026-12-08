import { useCallback } from "react";
import { getAvailability } from "../../api/Teams";
import useMeetingData from "../Meetings/useMeetingData";
import { dayBounds } from "../../utils/dates";
import AvailabilityPlan from "./AvailabilityPlan";

export default function TeamPlan({ teamId, day, currentUserId }) {
  const loader = useCallback((signal) => {
    const { from, to } = dayBounds(day);
    return getAvailability(teamId, from, to, signal);
  }, [teamId, day]);
  const { data, loading, error, refresh: reload } = useMeetingData(loader, 5000);

  return <section className="team-panel">
    <h2>Wspólny plan dnia</h2>
    {loading && <p role="status">Ładowanie planu…</p>}
    {error && <p className="team-error" role="alert">{error} <button type="button" onClick={reload}>Ponów</button></p>}
    {data && <AvailabilityPlan members={data.members} day={day} currentUserId={currentUserId} />}
  </section>;
}
