import { dayBounds, timeLabel } from "../../utils/dates";

function mergeBusy(busy, from, to) {
  const start = new Date(from).getTime();
  const end = new Date(to).getTime();
  const sorted = busy.map((interval) => ({
    start: Math.max(start, new Date(interval.startTime).getTime()),
    end: Math.min(end, new Date(interval.endTime).getTime()),
  })).filter((interval) => interval.end > interval.start).sort((a, b) => a.start - b.start);
  return sorted.reduce((merged, interval) => {
    const previous = merged[merged.length - 1];
    if (previous && interval.start <= previous.end) previous.end = Math.max(previous.end, interval.end);
    else merged.push({ ...interval });
    return merged;
  }, []);
}

export default function AvailabilityPlan({ members, day, currentUserId }) {
  const { from, to } = dayBounds(day);
  const start = new Date(from).getTime();
  const end = new Date(to).getTime();
  const axis = [0, 0.25, 0.5, 0.75, 1].map((fraction) => (
    fraction === 1 ? "24:00" : timeLabel(start + (end - start) * fraction)
  ));
  return (
    <div className="availability-plan">
      <div className="availability-axis" aria-hidden="true">{axis.map((label, index) => <span key={index}>{label}</span>)}</div>
      <ul className="availability-rows">
        {members.map((member) => {
          const known = Array.isArray(member.busy);
          const intervals = known ? mergeBusy(member.busy, from, to) : [];
          return <li key={member.userId}>
            <strong>{member.displayName || "Członek zespołu"}{member.userId === currentUserId && " (Ty)"}</strong>
            {known ? <>
              <div className="availability-track" aria-hidden="true">
                {intervals.map((interval) => <span key={interval.start} style={{ left: `${(interval.start - start) / (end - start) * 100}%`, width: `${(interval.end - interval.start) / (end - start) * 100}%` }} />)}
              </div>
              <p className="team-help">{intervals.length ? `Plan: ${intervals.map((interval) => `${timeLabel(interval.start)}–${interval.end === end ? "24:00" : timeLabel(interval.end)}`).join(", ")}` : "Brak zadań w planie na ten dzień."}</p>
            </> : <div className="availability-unknown">Brak danych, plan nie jest udostępniany.</div>}
          </li>;
        })}
      </ul>
    </div>
  );
}
