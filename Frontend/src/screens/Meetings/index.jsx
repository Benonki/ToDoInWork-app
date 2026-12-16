import { useCallback, useId, useState } from "react";
import { getTeams, getTeam } from "../../api/Teams";
import { getMeetings, suggestMeetings, createMeeting, answerMeeting, cancelMeeting, getMeetingNotifications, readMeetingNotifications, clearReadMeetingNotifications, getMeetingPolls, createMeetingPoll, voteMeetingPoll, finishMeetingPoll, cancelMeetingPoll } from "../../api/Meetings";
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
  const [optionalIds, setOptionalIds] = useState([]);
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState(60);
  const [fromDay, setFromDay] = useState(dateInput());
  const [toDay, setToDay] = useState(dateInput());
  const [fromTime, setFromTime] = useState("08:00");
  const [toTime, setToTime] = useState("18:00");
  const [slots, setSlots] = useState(null);
  const [selected, setSelected] = useState([]);
  const [maxParts, setMaxParts] = useState(4);
  const [showAllSlots, setShowAllSlots] = useState(false);
  const [allOptionalOnly, setAllOptionalOnly] = useState(false);
  const [slotType, setSlotType] = useState("all");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  function invalidate() { setSlots(null); setSelected([]); setShowAllSlots(false); setFailure(""); }
  function changeFilter(setter, value) { setter(value); setShowAllSlots(false); }
  function change(setter, value) { setter(value); invalidate(); }
  function toggle(id) {
    if (ids.includes(id)) {
      setIds(ids.filter(x => x !== id));
      setOptionalIds(optionalIds.filter(x => x !== id));
    } else setIds([...ids, id]);
    invalidate();
  }
  function toggleOptional(id) {
    change(setOptionalIds, optionalIds.includes(id) ? optionalIds.filter(x => x !== id) : [...optionalIds, id]);
  }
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
    return { teamId, participantIds: ids, optionalIds, duration: Number(duration), maxParts: Number(maxParts), from: dailyWindows[0].from, to: dailyWindows.at(-1).to, dailyWindows };
  }
  async function search(event) {
    event.preventDefault(); invalidate(); setAllOptionalOnly(false); setSlotType("all"); setBusy(true);
    try { setSlots((await suggestMeetings(payload())).slots); }
    catch (e) { setFailure(e.message); }
    finally { setBusy(false); }
  }
  async function book() {
    const chosen = selected.map(id => slots.find(s => s.id === id)).filter(Boolean);
    if (!chosen.length || chosen.length > 3 || !title.trim() || busy) return;
    setBusy(true); setFailure("");
    try {
      if (chosen.length === 1) {
        await createMeeting({ ...payload(), parts: chosen[0].parts, title: title.trim() });
        onCreated(chosen[0].parts.length, false);
      } else {
        await createMeetingPoll({ ...payload(), options: chosen.map(slot => ({ parts: slot.parts })), title: title.trim() });
        onCreated(chosen.length, true);
      }
      setTitle(""); invalidate();
    } catch (e) { setFailure(e.message); setSlots(null); setSelected([]); setShowAllSlots(false); }
    finally { setBusy(false); }
  }
  if (loading) return <p>Ładowanie członków zespołu…</p>;
  if (error) return <p role="alert" className="meeting-error">{error} <button type="button" onClick={refresh}>Ponów</button></p>;
  const members = data.members.filter(m => m.userId !== data.currentUserId);
  const filteredSlots = (slots || []).filter(slot => (!allOptionalOnly || slot.allOptional) && (slotType === "all" || (slotType === "single" ? slot.parts.length === 1 : slot.parts.length > 1)));
  const visibleSlots = showAllSlots ? filteredSlots : filteredSlots.slice(0, INITIAL_SLOT_COUNT);
  return <>
    <form className="meeting-form" onSubmit={search}>
      <fieldset disabled={busy}>
        <legend>Uczestnicy</legend>
        <p>Twój plan jest uwzględniany automatycznie.</p>
        {members.length === 0 && <p>W zespole nie ma innych członków.</p>}
        {members.map(m => <div className="meeting-member-choice" key={m.userId}>
          <label className="meeting-check">
            <input type="checkbox" disabled={!m.shareAvailability} checked={ids.includes(m.userId)} onChange={() => toggle(m.userId)} />
            {displayName(m.user)} {!m.shareAvailability && "(nie udostępnia planu)"}
          </label>
          <label className="meeting-check meeting-optional-check">
            <input type="checkbox" disabled={!ids.includes(m.userId) || !m.shareAvailability} checked={optionalIds.includes(m.userId)} onChange={() => toggleOptional(m.userId)} /> Opcjonalny
          </label>
        </div>)}
        <p className="meeting-muted">Zaznaczone osoby są wymagane, chyba że zaznaczysz „Opcjonalny”. Organizator zawsze uczestniczy. Osoby opcjonalne otrzymają zaproszenie tylko na części, w których są dostępne.</p>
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
        <label>Maksymalna liczba części<select value={maxParts} onChange={e => change(setMaxParts, Number(e.target.value))} disabled={busy}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n === 1 ? "1 (bez podziału)" : n}</option>)}</select></label>
      </div>
      <p className="meeting-muted">Wybrane godziny obowiązują osobno w każdym dniu. Każda część musi zmieścić się w tym przedziale i trwać co najmniej 15 minut. Maksymalnie 31 dni. Pierwsza część może rozpocząć się najwcześniej za 30 minut.</p>
      <button disabled={busy || !ids.length || !title.trim()}>{busy ? "Przetwarzanie…" : "Znajdź wolne terminy"}</button>
    </form>
    {failure && <p className="meeting-error" role="alert">{failure}</p>}
    {slots && <div className="meeting-slots">
      <h3>Proponowane terminy</h3>
      <p className="meeting-muted">Wybierz jeden termin, aby go zarezerwować, lub 2–3 propozycje, aby rozpocząć głosowanie.</p>
      {slots.length === 0 ? <p>Brak planu o wybranym łącznym czasie z udziałem wszystkich wymaganych osób. Zmień zakres, czas trwania lub uczestników.</p> : <div className="meeting-results-layout">
        <div className="meeting-results-main">
        <div className="meeting-more-slots">
          <p className="meeting-muted" aria-live="polite">{`Wyświetlono ${visibleSlots.length} z ${filteredSlots.length} propozycji`}{!showAllSlots && filteredSlots.length > INITIAL_SLOT_COUNT && ` · +${filteredSlots.length - INITIAL_SLOT_COUNT} więcej możliwych terminów`}</p>
          {filteredSlots.length > INITIAL_SLOT_COUNT && <button type="button" className="meeting-more-button" disabled={busy} aria-expanded={showAllSlots} aria-controls="meeting-slot-list" onClick={() => {
            setShowAllSlots(previous => !previous);
          }}>{showAllSlots ? "Pokaż mniej" : "Pokaż więcej terminów"}</button>}
        </div>
        {filteredSlots.length === 0 && <p>Brak propozycji pasujących do wybranych filtrów.</p>}
        <div id="meeting-slot-list" className="meeting-slot-list">
          {visibleSlots.map(slot => <label key={slot.id} className="meeting-slot meeting-plan-option">
            <input type="checkbox" checked={selected.includes(slot.id)} onChange={() => setSelected(previous => previous.includes(slot.id) ? previous.filter(id => id !== slot.id) : previous.length < 3 ? [...previous, slot.id] : previous)} disabled={busy || (selected.length >= 3 && !selected.includes(slot.id))} />
            <span className="meeting-plan-details">
              <strong>{slot.parts.length === 1 ? "Jeden termin" : `Podział na ${slot.parts.length} części`} · {slot.allOptional ? "Wszyscy uczestnicy" : `Nieobecni opcjonalni: ${slot.missingOptional ?? optionalIds.filter(id => slot.parts.some(p => !p.optionalIds.includes(id))).length}`}</strong>
              {slot.parts.map((part, index) => <span key={part.startTime} className="meeting-plan-part">
                <span>{slot.parts.length > 1 ? `${index + 1}. ` : ""}{dateTime(part.startTime)} – {dateTime(part.endTime)} ({part.duration} min)</span>
                {optionalIds.length > 0 && <small className="meeting-muted">Opcjonalni obecni: {part.optionalIds.length ? part.optionalIds.map(id => displayName(members.find(m => m.userId === id)?.user)).join(", ") : "brak"}</small>}
                {optionalIds.some(id => !part.optionalIds.includes(id)) && <small className="meeting-muted">Bez: {optionalIds.filter(id => !part.optionalIds.includes(id)).map(id => displayName(members.find(m => m.userId === id)?.user)).join(", ")}</small>}
              </span>)}
            </span>
          </label>)}
        </div>
        <div className="meeting-selection-summary">
          <p>Wybrano {selected.length} z 3 propozycji.</p>
          {selected.map((id, i) => { const slot = slots.find(s => s.id === id); return slot && <div className="meeting-chosen-slot" key={id}><span>{i + 1}. {slot.parts.map(p => `${dateTime(p.startTime)} (${p.duration} min)`).join("; ")}</span><button type="button" className="meeting-more-button" disabled={busy} onClick={() => setSelected(previous => previous.filter(x => x !== id))}>Usuń</button></div>; })}
          <button type="button" disabled={!selected.length || !title.trim() || busy} onClick={book}>{selected.length > 1 ? "Rozpocznij głosowanie" : "Zarezerwuj i wyślij zaproszenia"}</button>
        </div>
        </div>
        <aside className="meeting-result-filters" aria-label="Filtry propozycji">
          <h3>Filtry terminów</h3>
          <label className="meeting-check"><input type="checkbox" checked={allOptionalOnly} onChange={e => changeFilter(setAllOptionalOnly, e.target.checked)} disabled={busy || optionalIds.length === 0} /> Wszyscy opcjonalni na spotkaniu</label>
          <fieldset disabled={busy}>
            <legend>Rodzaj terminu</legend>
            {[ ["all", "Wszystkie terminy"], ["single", "Tylko pojedyncze"], ["split", "Tylko podzielone"] ].map(([value, label]) => <label key={value} className="meeting-check"><input type="radio" name="meeting-slot-type" checked={slotType === value} onChange={() => changeFilter(setSlotType, value)} /> {label}</label>)}
          </fieldset>
          <button type="button" className="meeting-more-button" disabled={busy || (!allOptionalOnly && slotType === "all")} onClick={() => { setAllOptionalOnly(false); setSlotType("all"); setShowAllSlots(false); }}>Wyczyść filtry</button>
          <p className="meeting-muted">Pasuje {filteredSlots.length} z {slots.length} propozycji.</p>
        </aside>
      </div>}
    </div>}
  </>;
}

function groupMeetings(meetings) {
  const groups = new Map();
  for (const meeting of meetings) {
    const key = meeting.seriesId || meeting.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(meeting);
  }
  return [...groups.entries()].map(([key, parts]) => ({ key, parts: parts.sort((a, b) => +new Date(a.startTime) - +new Date(b.startTime)) }));
}

function MeetingCard({ group, currentUserId, onChange }) {
  const { parts } = group;
  const meeting = parts[0];
  const organizer = meeting.organizerId === currentUserId;
  const liveParts = parts.filter(p => !p.cancelledAt);
  const myParts = liveParts.filter(p => p.participants.some(person => person.userId === currentUserId));
  const active = (organizer ? liveParts : myParts).length > 0 && new Date((organizer ? liveParts : myParts)[0].startTime) > new Date();
  const people = new Map();
  for (const part of parts) for (const person of part.participants) {
    if (!people.has(person.userId)) people.set(person.userId, { ...person, entries: [] });
    people.get(person.userId).entries.push({ part, person });
  }
  function personStatus(person) {
    const relevant = person?.entries.filter(e => !e.part.cancelledAt).map(e => e.person) || [];
    const statuses = new Set(relevant.map(p => p.status));
    return statuses.has("PENDING") ? "PENDING" : statuses.has("ACCEPTED") ? "ACCEPTED" : "DECLINED";
  }
  const mine = people.get(currentUserId);
  const myStatus = personStatus(mine);
  const responseId = myParts[0]?.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function perform(action) {
    setBusy(true); setError("");
    try { await action(); onChange(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <article className="meeting-card">
    <div className="meeting-card-heading"><h3>{meeting.title}{parts.length > 1 && ` (${parts.length} części)`}</h3><span className="meeting-status">{!liveParts.length ? "Anulowane" : !active ? "Termin rozpoczęty / miniony" : organizer ? "Organizujesz" : statusText[myStatus]}</span></div>
    <p>Organizator: {displayName(meeting.organizer)} · {meeting.team?.name || "Zespół usunięty"}</p>
    <div className="meeting-group-parts">{parts.map((part, i) => <div key={part.id} className="meeting-group-part"><strong>{parts.length > 1 ? `Część ${i + 1}/${parts.length} · ` : ""}{dateTime(part.startTime)} – {dateTime(part.endTime)}</strong>{part.cancelledAt ? <small>Anulowana</small> : !part.participants.some(p => p.userId === currentUserId) ? <small>Nie bierzesz udziału w tej części</small> : null}</div>)}</div>
    {liveParts.some(p => p.participants.some(person => person.status === "PENDING")) && <p className="meeting-muted">Automatyczna akceptacja: {dateTime(liveParts[0].respondBy)}</p>}
    <ul className="meeting-people">{[...people.values()].map(person => {
      const status = personStatus(person);
      const entries = person.entries.filter(e => !e.part.cancelledAt);
      const mixed = new Set(entries.map(e => e.person.status)).size > 1;
      return <li key={person.userId}><span>{displayName(person.user)}{person.userId === currentUserId ? " (Ty)" : ""}{organizer && (person.optional ? " · opcjonalny" : " · wymagany")}{parts.length > 1 && person.entries.length < parts.length && ` · części ${person.entries.map(e => e.part.partNumber).join(", ")}`}</span><span className={`meeting-${status.toLowerCase()}`}>{!entries.length ? "Anulowane" : mixed ? "Różne odpowiedzi (starsze spotkanie)" : statusText[status]}{entries.length > 0 && entries.every(e => e.person.automatic) && " (automatycznie)"}</span></li>;
    })}</ul>
    {organizer && active && liveParts.some(p => p.participants.some(person => !person.optional && person.status === "DECLINED")) && <p className="meeting-error">Wymagany uczestnik odrzucił zaproszenie.</p>}
    {error && <p role="alert" className="meeting-error">{error}</p>}
    {active && <div className="meeting-actions">
      {organizer ? <button className="meeting-danger" disabled={busy} onClick={() => { if (window.confirm("Anulować całe spotkanie i zwolnić wszystkie części?")) perform(() => cancelMeeting(liveParts[0].id)); }}>Anuluj spotkanie</button> : myStatus !== "DECLINED" && <>
        {myStatus === "PENDING" && <button disabled={busy} onClick={() => perform(() => answerMeeting(responseId, "ACCEPTED"))}>Akceptuj spotkanie</button>}
        <button className="meeting-danger" disabled={busy} onClick={() => { if (window.confirm("Odrzucić całe zaproszenie? Wszystkie Twoje terminy zostaną zwolnione.")) perform(() => answerMeeting(responseId, "DECLINED")); }}>Odrzuć spotkanie</button>
      </>}
    </div>}
  </article>;
}

function PollCard({ poll, currentUserId, onChange }) {
  const organizer = poll.organizerId === currentUserId;
  const [choice, setChoice] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const valid = poll.options.map((o, i) => ({ ...o, index: i })).filter(o => !o.expired);
  const highest = valid.length ? Math.max(...valid.map(o => o.votes)) : 0;
  const leaders = valid.filter(o => o.votes === highest);
  const finalChoice = choice !== null && valid.some(o => o.index === choice) ? choice : leaders[0]?.index;
  async function perform(action) {
    setBusy(true); setError("");
    try { await action(); onChange(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <article className={`meeting-card meeting-poll ${poll.closedAt ? "meeting-poll-closed" : "meeting-poll-active"}`}>
    <div className="meeting-card-heading"><h3>{poll.title}</h3><div className="meeting-poll-heading-actions"><span className="meeting-status">{poll.closedAt ? poll.winningOption === null ? "Anulowane" : "Zakończone" : "Głosowanie otwarte"}</span>{poll.closedAt && <button type="button" className="meeting-poll-toggle" aria-expanded={expanded} aria-controls={detailsId} aria-label={expanded ? "Zwiń głosowanie" : "Rozwiń głosowanie"} onClick={() => setExpanded(v => !v)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={expanded ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} /></svg></button>}</div></div>
    {(!poll.closedAt || expanded) && <div id={detailsId} className="meeting-poll-details">
    <p>Organizator: {displayName(poll.organizer)} · {poll.team?.name || "Zespół usunięty"}</p>
    <p>Odpowiedzi: {poll.votedCount} z {poll.voterCount} uczestników</p>
    {!poll.closedAt && <p className="meeting-muted">Terminy nie są jeszcze zarezerwowane. {organizer ? "Po głosowaniu zatwierdź wybraną propozycję." : "Wybierz jeden preferowany plan. Możesz zmienić głos do zamknięcia głosowania."}</p>}
    {poll.options.map((option, i) => <div key={i} className={`meeting-poll-option ${poll.winningOption === i && poll.closedAt ? "meeting-poll-winner" : ""}`}>
      <div className="meeting-card-heading"><strong>Propozycja {i + 1} · {option.parts.length === 1 ? "Jeden termin" : `${option.parts.length} części`}</strong><span>{option.votes} gł.</span></div>
      {option.parts.map(p => <p key={p.startTime}>{dateTime(p.startTime)} – {dateTime(p.endTime)} ({p.duration} min){organizer ? p.missingOptional > 0 && <small className="meeting-muted"> · Nieobecni opcjonalni: {p.missingOptional}</small> : !p.participating && <small className="meeting-muted"> · Nie bierzesz udziału w tej części</small>}</p>)}
      <div className="meeting-vote-track"><span style={{ width: `${poll.voterCount ? option.votes / poll.voterCount * 100 : 0}%` }} /></div>
      {poll.closedAt && poll.winningOption === i && <p className="meeting-accepted">Wybrany termin</p>}
      {!poll.closedAt && option.expired && <p className="meeting-muted">Termin nie może już zostać zarezerwowany.</p>}
      {!poll.closedAt && !option.expired && (organizer ? <label className="meeting-check"><input type="radio" name={`finish-${poll.id}`} checked={finalChoice === i} onChange={() => setChoice(i)} disabled={busy} /> Wybierz do rezerwacji {option.votes === highest && highest > 0 && "· Najwięcej głosów"}</label> : <button type="button" disabled={busy || !option.eligible || poll.myChoice === i} onClick={() => perform(() => voteMeetingPoll(poll.id, i))}>{poll.myChoice === i ? "Twój głos" : option.eligible ? "Głosuj na ten termin" : "Nie uczestniczysz w tej propozycji"}</button>)}
    </div>)}
    {organizer && <ul className="meeting-people">{poll.voters.map(v => <li key={v.userId}><span>{displayName(v.user)}</span><span>{v.choice === null ? "Nie odpowiedział" : v.choice === -1 ? "Żaden termin" : `Propozycja ${v.choice + 1}`}</span></li>)}</ul>}
    {error && <p className="meeting-error" role="alert">{error}</p>}
    {!poll.closedAt && <div className="meeting-actions">{organizer ? <>
      <button disabled={busy || finalChoice === undefined} onClick={() => { if (window.confirm(poll.votedCount < poll.voterCount ? "Nie wszyscy odpowiedzieli. Zakończyć głosowanie i wysłać zaproszenia?" : "Zatwierdzić termin i wysłać zaproszenia?")) perform(() => finishMeetingPoll(poll.id, finalChoice)); }}>Zatwierdź termin i wyślij zaproszenia</button>
      <button className="meeting-danger" disabled={busy} onClick={() => { if (window.confirm("Anulować głosowanie?")) perform(() => cancelMeetingPoll(poll.id)); }}>Anuluj głosowanie</button>
    </> : <button className="meeting-more-button" disabled={busy || poll.myChoice === -1} onClick={() => perform(() => voteMeetingPoll(poll.id, -1))}>{poll.myChoice === -1 ? "Twój głos: żaden termin" : "Żaden termin mi nie pasuje"}</button>}</div>}
    </div>}
  </article>;
}

export default function Meetings() {
  const teams = useMeetingData(getTeams);
  const list = useMeetingData(getMeetings, 5000);
  const polls = useMeetingData(getMeetingPolls, 5000);
  const notifications = useMeetingData(getMeetingNotifications, 5000);
  const [teamId, setTeamId] = useState("");
  const [filter, setFilter] = useState("upcoming");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  function refresh() { list.refresh(); notifications.refresh(); polls.refresh(); }
  const records = groupMeetings(list.data?.meetings || []).filter(group => filter === "all" || group.parts.some(m => !m.cancelledAt && (filter === "upcoming" ? new Date(m.endTime) > new Date() && m.participants.some(p => p.userId === list.data.currentUserId) : m.organizerId !== list.data.currentUserId && m.participants.some(p => p.userId === list.data.currentUserId && p.status === "PENDING"))));
  async function updateNotifications(action) {
    if (reading) return;
    setReading(true); setError("");
    try { await action(); notifications.refresh(); }
    catch (e) { setError(e.message); }
    finally { setReading(false); }
  }
  const hasRead = notifications.data?.notifications.some(n => n.readAt) || false;
  return <div className="meetings-page">
    <h1>Spotkania</h1>
    {message && <p className="meeting-success" role="status">{message}</p>}
    <section className="meeting-panel">
      <h2>Automatyczne planowanie spotkania</h2>
      {teams.loading && <p>Ładowanie zespołów…</p>}
      {teams.error && <p role="alert" className="meeting-error">{teams.error} <button onClick={teams.refresh}>Ponów</button></p>}
      {teams.data && <label>Zespół<select value={teamId} onChange={e => { setTeamId(e.target.value); setMessage(""); }}><option value="">Wybierz zespół</option>{teams.data.teams.map(t => <option value={t.id} key={t.id}>{t.name}</option>)}</select></label>}
      {teams.data?.teams.length === 0 && <p>Najpierw utwórz zespół lub dołącz do istniejącego.</p>}
      {teamId && <MeetingPlanner key={teamId} teamId={teamId} onCreated={(count, voting) => { setMessage(voting ? "Rozpoczęto głosowanie. Uczestnicy otrzymali powiadomienia." : count > 1 ? `Zarezerwowano ${count} części spotkania. Zaproszenia zostały wysłane.` : "Spotkanie zarezerwowane. Zaproszenia zostały wysłane."); refresh(); }} />}
    </section>
    <section className="meeting-panel">
      <div className="meeting-card-heading"><h2>Powiadomienia ({notifications.data?.unreadCount || 0})</h2><div className="meeting-notification-actions"><button type="button" disabled={reading || !notifications.data?.unreadCount} onClick={() => updateNotifications(readMeetingNotifications)}>Oznacz jako przeczytane</button><button type="button" className="meeting-more-button" disabled={reading || !hasRead} onClick={() => updateNotifications(clearReadMeetingNotifications)}>Wyczyść przeczytane</button></div></div>
      {(error || notifications.error) && <p className="meeting-error" role="alert">{error || notifications.error}</p>}
      {notifications.loading && <p>Ładowanie powiadomień…</p>}
      {notifications.data?.notifications.length === 0 && <p>Brak powiadomień.</p>}
      <ul className="meeting-notifications">{notifications.data?.notifications.map(n => <li key={n.id} className={n.readAt ? "" : "meeting-unread"}><span>{n.message}</span><small>{dateTime(n.createdAt)}</small></li>)}</ul>
    </section>
    <section className="meeting-panel">
      <h2>Głosowania na terminy</h2>
      {polls.loading && <p>Ładowanie głosowań…</p>}
      {polls.error && <p className="meeting-error" role="alert">{polls.error} <button onClick={polls.refresh}>Ponów</button></p>}
      {polls.data && !polls.data.polls.length && <p>Brak głosowań.</p>}
      {polls.data && [...polls.data.polls].sort((a, b) => Number(Boolean(a.closedAt)) - Number(Boolean(b.closedAt))).map(poll => <PollCard key={poll.id} poll={poll} currentUserId={polls.data.currentUserId} onChange={refresh} />)}
    </section>
    <section className="meeting-panel">
      <div className="meeting-card-heading"><h2>Moje spotkania i zaproszenia</h2><select aria-label="Filtr spotkań" value={filter} onChange={e => setFilter(e.target.value)}><option value="upcoming">Nadchodzące</option><option value="pending">Oczekujące zaproszenia</option><option value="all">Wszystkie (w tym anulowane)</option></select></div>
      {list.loading && <p>Ładowanie spotkań…</p>}
      {list.error && <p className="meeting-error" role="alert">{list.error} <button onClick={list.refresh}>Ponów</button></p>}
      {list.data && !records.length && <p>Brak spotkań w tej kategorii.</p>}
      {records.map(group => <MeetingCard key={group.key} group={group} currentUserId={list.data.currentUserId} onChange={refresh} />)}
    </section>
  </div>;
}