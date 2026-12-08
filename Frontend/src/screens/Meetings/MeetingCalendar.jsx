import { useCallback } from "react";
import { Link } from "react-router-dom";
import { dayBounds, timeLabel } from "../../utils/dates";
import { getDayMeetings } from "../../api/Meetings";
import useMeetingData from "./useMeetingData";
import "./index.css";

export default function MeetingCalendar({ day }) {
  const loader = useCallback(signal => {
    const { from, to } = dayBounds(day);
    return getDayMeetings(from, to, signal);
  }, [day]);
  const { data, error, loading, refresh } = useMeetingData(loader, 5000);
  const { from, to } = dayBounds(day);
  return <section className="meeting-panel meeting-calendar">
    <div className="meeting-card-heading"><h2>Zarezerwowane spotkania w tym dniu</h2><Link to="/meetings">Przejdź do spotkań</Link></div>
    {loading && <p>Ładowanie spotkań…</p>}
    {error && <p role="alert" className="meeting-error">{error} <button onClick={refresh}>Ponów</button></p>}
    {data && !data.meetings.length && <p>Brak zarezerwowanych spotkań.</p>}
    {data?.meetings.map(m => {
      const mine = m.participants.find(p => p.userId === data.currentUserId);
      const start = Math.max(+new Date(from), +new Date(m.startTime));
      const end = Math.min(+new Date(to), +new Date(m.endTime));
      return <div className="meeting-day-item" key={m.id}><strong>{m.title}</strong><span>{timeLabel(start)} – {end === +new Date(to) ? "24:00" : timeLabel(end)} · {mine?.status === "PENDING" ? "Oczekuje na odpowiedź" : "Zaakceptowane"}</span></div>;
    })}
  </section>;
}