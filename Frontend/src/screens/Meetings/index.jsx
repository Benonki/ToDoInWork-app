import { useCallback, useState } from "react";
import { getTeams, getTeam } from "../../api/Teams";
import { getMeetings, suggestMeetings, createMeeting, answerMeeting, cancelMeeting, getMeetingNotifications, readMeetingNotifications } from "../../api/Meetings";
import { dateInput } from "../../utils/dates";
import useMeetingData from "./useMeetingData";
import "./index.css";

const INITIAL_SLOT_COUNT = 8;
const statusText = { PENDING: "Oczekuje", ACCEPTED: "Zaakceptowano", DECLINED: "Odrzucono" };
const displayName = user => user?.displayName || user?.email || "Użytkownik";
const dateTime = value => new Date(value).toLocaleString("pl-PL", { dateStyle: "medium", timeStyle: "short" });

function MeetingPlanner({ teamId, onCreated }) {
  const loader = useCallback(signal => getTeam(teamId, signal), [teamId]);
  const { data, loading, error, refresh } = useMeetingData(loader);
  const [ids, setIds] = useState([]);
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState(60);
  const [fromDay, setFromDay] = useState(dateInput());
  const [toDay, setToDay] = useState(dateInput());
  const [fromTime, setFromTime] = useState("08:00");
  const [toTime, setToTime] = useState("18:00");
  const [slots, setSlots] = useState(null);
  const [selected, setSelected] = useState("");
  const [showAllSlots, setShowAllSlots] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  function invalidate() { setSlots(null); setSelected(""); setShowAllSlots(false); setFailure(""); }
  function change(setter, value) { setter(value); invalidate(); }
  function toggle(id) { change(setIds, ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]); }
  function payload() {
    if (!fromDay || !toDay || fromDay > toDay || !fromTime || !toTime || fromTime >= toTime) {
      throw new Error("Wybierz prawidłowy przedział dat i godzin. Godzina końcowa musi być późniejsza od początkowej.");
    }
    const [y, m, d] = fromDay.split("-").map(Number);
    const [ey, em, ed] = toDay.split("-").map(Number);
    const [h, min] = fromTime.split(":").map(Number);
    const [eh, emin] = toTime.split(":").map(Number);
    const last = new Date(ey, em - 1, ed, 12);
    const dailyWindows = [];
    for (const day = new Date(y, m - 1, d, 12); day <= last; day.setDate(day.getDate() + 1)) {
      if (dailyWindows.length >= 31) throw new Error("Możesz wybrać najwyżej 31 dni.");
      const parts = [day.getFullYear(), day.getMonth(), day.getDate()];
      const from = new Date(...parts, h, min);
      const to = new Date(...parts, eh, emin);
      if (to <= from) throw new Error("Nieprawidłowy zakres godzin w wybranym dniu.");
      dailyWindows.push({ from: from.toISOString(), to: to.toISOString() });
    }
    if (!dailyWindows.length) throw new Error("Wybierz prawidłowy przedział dat.");
    return { teamId, participantIds: ids, duration: Number(duration), from: dailyWindows[0].from, to: dailyWindows.at(-1).to, dailyWindows };
  }
  async function search(event) {
    event.preventDefault(); invalidate(); setBusy(true);
    try { setSlots((await suggestMeetings(payload())).slots); }
    catch (e) { setFailure(e.message); }
    finally { setBusy(false); }
  }
  async function book() {
    const slot = slots?.find(s => s.startTime === selected);
    if (!slot || !title.trim() || busy) return;
    setBusy(true); setFailure("");
    try {
      await createMeeting({ ...payload(), ...slot, title: title.trim() });
      setTitle(""); invalidate(); onCreated();
    } catch (e) { setFailure(e.message); setSlots(null); setSelected(""); setShowAllSlots(false); }
    finally { setBusy(false); }
  }
  if (loading) return <p>Ładowanie członków zespołu…</p>;
  if (error) return <p role="alert" className="meeting-error">{error} <button type="button" onClick={refresh}>Ponów</button></p>;
  const members = data.members.filter(m => m.userId !== data.currentUserId);
  return <>
    <form className="meeting-form" onSubmit={search}>
      <fieldset disabled={busy}>
        <legend>Uczestnicy</legend>
        <p>Twój plan jest uwzględniany automatycznie.</p>
        {members.length === 0 && <p>W zespole nie ma innych członków.</p>}
        {members.map(m => <label className="meeting-check" key={m.userId}>
          <input type="checkbox" disabled={!m.shareAvailability} checked={ids.includes(m.userId)} onChange={() => toggle(m.userId)} />
          {displayName(m.user)} {!m.shareAvailability && "(nie udostępnia planu)"}
        </label>)}
      </fieldset>
      <label>Tytuł spotkania<input type="text" maxLength={150} value={title} onChange={e => setTitle(e.target.value)} required disabled={busy} /></label>
      <div className="meeting-fields">
        <label>Czas trwania (min)<input type="number" min="15" max="480" step="1" value={duration} onChange={e => change(setDuration, e.target.value)} required disabled={busy} /></label>
        <label>Od dnia<input type="date" min={dateInput()} value={fromDay} onChange={e => { setFromDay(e.target.value); if (e.target.value > toDay) setToDay(e.target.value); invalidate(); }} required disabled={busy} /></label>
        <label>Do dnia<input type="date" min={fromDay} value={toDay} onChange={e => change(setToDay, e.target.value)} required disabled={busy} /></label>
      </div>
      <div className="meeting-fields">
        <label>Najwcześniej o godzinie<input type="time" value={fromTime} onChange={e => change(setFromTime, e.target.value)} required disabled={busy} /></label>
        <label>Najpóźniej do godziny<input type="time" value={toTime} onChange={e => change(setToTime, e.target.value)} required disabled={busy} /></label>
      </div>
      <p className="meeting-muted">Wybrane godziny obowiązują osobno w każdym dniu. Spotkanie musi w całości zmieścić się w tym przedziale. Maksymalnie 31 dni.</p>
      <button disabled={busy || !ids.length || !title.trim()}>{busy ? "Przetwarzanie…" : "Znajdź wolne terminy"}</button>
    </form>
    {failure && <p className="meeting-error" role="alert">{failure}</p>}
    {slots && <div className="meeting-slots">
      <h3>Proponowane terminy</h3>
      {slots.length === 0 ? <p>Brak wspólnego wolnego terminu. Zmień zakres, czas trwania lub uczestników.</p> : <>
        <div id="meeting-slot-list" className={`meeting-slot-list${showAllSlots ? " expanded" : ""}`}>
          {(showAllSlots ? slots : slots.slice(0, INITIAL_SLOT_COUNT)).map(slot => <label key={slot.startTime} className="meeting-slot"><input type="radio" name="meeting-slot" value={slot.startTime} checked={selected === slot.startTime} onChange={() => setSelected(slot.startTime)} disabled={busy} /> {dateTime(slot.startTime)} – {dateTime(slot.endTime)}</label>)}
        </div>
        {slots.length > INITIAL_SLOT_COUNT && <div className="meeting-more-slots">
          <p className="meeting-muted">{showAllSlots ? `Wszystkie możliwe terminy: ${slots.length}` : `+${slots.length - INITIAL_SLOT_COUNT} więcej możliwych terminów`}</p>
          <button type="button" className="meeting-more-button" disabled={busy} aria-expanded={showAllSlots} aria-controls="meeting-slot-list" onClick={() => {
            if (showAllSlots && !slots.slice(0, INITIAL_SLOT_COUNT).some(slot => slot.startTime === selected)) setSelected("");
            setShowAllSlots(!showAllSlots);
          }}>{showAllSlots ? "Pokaż mniej" : "Pokaż więcej terminów"}</button>
        </div>}
        <button type="button" disabled={!selected || !title.trim() || busy} onClick={book}>Zarezerwuj i wyślij zaproszenia</button>
      </>}
    </div>}
  </>;
}

function MeetingCard({ meeting, currentUserId, onChange }) {
  const mine = meeting.participants.find(p => p.userId === currentUserId);
  const organizer = meeting.organizerId === currentUserId;
  const active = !meeting.cancelledAt && new Date(meeting.startTime) > new Date();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function perform(action) {
    setBusy(true); setError("");
    try { await action(); onChange(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <article className="meeting-card">
    <div className="meeting-card-heading"><h3>{meeting.title}</h3><span className="meeting-status">{meeting.cancelledAt ? "Anulowane" : !active ? "Termin rozpoczęty / miniony" : organizer ? "Organizujesz" : statusText[mine?.status]}</span></div>
    <p>{dateTime(meeting.startTime)} – {dateTime(meeting.endTime)}</p>
    <p>Organizator: {displayName(meeting.organizer)} · {meeting.team?.name || "Zespół usunięty"}</p>
    {!meeting.cancelledAt && meeting.participants.some(p => p.status === "PENDING") && <p className="meeting-muted">Automatyczna akceptacja: {dateTime(meeting.respondBy)}</p>}
    <ul className="meeting-people">{meeting.participants.map(p => <li key={p.userId}><span>{displayName(p.user)}{p.userId === currentUserId ? " (Ty)" : ""}</span><span className={`meeting-${p.status.toLowerCase()}`}>{meeting.cancelledAt ? "Anulowane" : statusText[p.status]}{!meeting.cancelledAt && p.automatic && " (automatycznie)"}</span></li>)}</ul>
    {error && <p role="alert" className="meeting-error">{error}</p>}
    {active && <div className="meeting-actions">
      {organizer ? <button className="meeting-danger" disabled={busy} onClick={() => { if (window.confirm("Anulować spotkanie i zwolnić termin wszystkim uczestnikom?")) perform(() => cancelMeeting(meeting.id)); }}>Anuluj spotkanie</button> : mine?.status !== "DECLINED" && <>
        {mine?.status === "PENDING" && <button disabled={busy} onClick={() => perform(() => answerMeeting(meeting.id, "ACCEPTED"))}>Akceptuj</button>}
        <button className="meeting-danger" disabled={busy} onClick={() => { if (window.confirm("Odrzucić zaproszenie? Twój termin zostanie zwolniony.")) perform(() => answerMeeting(meeting.id, "DECLINED")); }}>Odrzuć</button>
      </>}
    </div>}
  </article>;
}

export default function Meetings() {
  const teams = useMeetingData(getTeams);
  const list = useMeetingData(getMeetings, 5000);
  const notifications = useMeetingData(getMeetingNotifications, 5000);
  const [teamId, setTeamId] = useState("");
  const [filter, setFilter] = useState("upcoming");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  function refresh() { list.refresh(); notifications.refresh(); }
  const records = (list.data?.meetings || []).filter(m => filter === "all" || (filter === "upcoming" ? !m.cancelledAt && new Date(m.endTime) > new Date() : !m.cancelledAt && m.organizerId !== list.data.currentUserId && m.participants.some(p => p.userId === list.data.currentUserId && p.status === "PENDING")));
  async function readAll() { setReading(true); setError(""); try { await readMeetingNotifications(); notifications.refresh(); } catch (e) { setError(e.message); } finally { setReading(false); } }
  return <div className="meetings-page">
    <h1>Spotkania</h1>
    {message && <p className="meeting-success" role="status">{message}</p>}
    <section className="meeting-panel">
      <h2>Automatyczne planowanie spotkania</h2>
      {teams.loading && <p>Ładowanie zespołów…</p>}
      {teams.error && <p role="alert" className="meeting-error">{teams.error} <button onClick={teams.refresh}>Ponów</button></p>}
      {teams.data && <label>Zespół<select value={teamId} onChange={e => { setTeamId(e.target.value); setMessage(""); }}><option value="">Wybierz zespół</option>{teams.data.teams.map(t => <option value={t.id} key={t.id}>{t.name}</option>)}</select></label>}
      {teams.data?.teams.length === 0 && <p>Najpierw utwórz zespół lub dołącz do istniejącego.</p>}
      {teamId && <MeetingPlanner key={teamId} teamId={teamId} onCreated={() => { setMessage("Spotkanie zarezerwowane. Zaproszenia zostały wysłane."); refresh(); }} />}
    </section>
    <section className="meeting-panel">
      <div className="meeting-card-heading"><h2>Powiadomienia ({notifications.data?.unreadCount || 0})</h2><button disabled={reading || !notifications.data?.unreadCount} onClick={readAll}>Oznacz jako przeczytane</button></div>
      {(error || notifications.error) && <p className="meeting-error" role="alert">{error || notifications.error}</p>}
      {notifications.loading && <p>Ładowanie powiadomień…</p>}
      {notifications.data?.notifications.length === 0 && <p>Brak powiadomień.</p>}
      <ul className="meeting-notifications">{notifications.data?.notifications.map(n => <li key={n.id} className={n.readAt ? "" : "meeting-unread"}><span>{n.message}</span><small>{dateTime(n.createdAt)}</small></li>)}</ul>
    </section>
    <section className="meeting-panel">
      <div className="meeting-card-heading"><h2>Moje spotkania i zaproszenia</h2><select aria-label="Filtr spotkań" value={filter} onChange={e => setFilter(e.target.value)}><option value="upcoming">Nadchodzące</option><option value="pending">Oczekujące zaproszenia</option><option value="all">Wszystkie (w tym anulowane)</option></select></div>
      {list.loading && <p>Ładowanie spotkań…</p>}
      {list.error && <p className="meeting-error" role="alert">{list.error} <button onClick={list.refresh}>Ponów</button></p>}
      {list.data && !records.length && <p>Brak spotkań w tej kategorii.</p>}
      {records.map(meeting => <MeetingCard key={meeting.id} meeting={meeting} currentUserId={list.data.currentUserId} onChange={refresh} />)}
    </section>
  </div>;
}