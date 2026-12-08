import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { createTeam, getTeams } from "../../api/Teams";
import useRemoteData from "../../hooks/useRemoteData";
import TeamWorkspace from "./TeamWorkspace";
import "./index.css";

export default function Teams() {
  const { teamId } = useParams();
  const navigate = useNavigate();
  const loader = useCallback((signal) => getTeams(signal), []);
  const { data, loading, error, reload } = useRemoteData(loader);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [invitationLink, setInvitationLink] = useState("");
  const [joinError, setJoinError] = useState("");

  function handleJoin(event) {
    event.preventDefault();
    setJoinError("");
    const value = invitationLink.trim();
    try {
      if (!/^https?:\/\//i.test(value) && !value.startsWith("/join/")) {
        throw new Error();
      }
      const url = new URL(value, window.location.origin);
      const match = url.pathname.match(/^\/join\/([a-f0-9]{64})\/?$/);
      if (!["http:", "https:"].includes(url.protocol) || !match) {
        throw new Error();
      }
      navigate(`/join/${match[1]}`);
    } catch {
      setJoinError("Wklej poprawny link zaproszenia do zespołu.");
    }
  }

  async function handleCreate(event) {
    event.preventDefault();
    setSaving(true);
    setActionError("");
    try {
      const result = await createTeam(name.trim());
      setName("");
      reload();
      navigate(`/teams/${result.team.id}`);
    } catch (failure) {
      setActionError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="teams-page">
      <header className="teams-page-header">
        <h1>Zespoły</h1>
        <p>Utwórz zespół, zaproś członków i sprawdź ich plany.</p>
      </header>
      <div className="teams-layout">
        <aside className="team-sidebar">
          <section className="team-panel">
            <h2>Moje zespoły</h2>
            {loading && <p role="status">Ładowanie zespołów…</p>}
            {error && <p className="team-error" role="alert">{error} <button type="button" onClick={reload}>Ponów</button></p>}
            {data && <nav aria-label="Lista zespołów" className="team-list">
              {data.teams.map((team) => (
                <Link key={team.id} to={`/teams/${team.id}`} className={team.id === teamId ? "team-list-link selected" : "team-list-link"}>
                  <strong>{team.name}</strong>
                  <span>{team.role === "OWNER" ? "Właściciel" : "Członek"} · Osób: {team.memberCount}</span>
                </Link>
              ))}
              {data.teams.length === 0 && <p>Nie należysz jeszcze do żadnego zespołu. Utwórz zespół albo wklej link zaproszenia poniżej.</p>}
            </nav>}
          </section>
          <form className="team-panel team-form" onSubmit={handleJoin}>
            <h2>Dołącz do zespołu</h2>
            <label htmlFor="join-team-link">Link zaproszenia</label>
            <input
              id="join-team-link"
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="Wklej link zaproszenia"
              value={invitationLink}
              onChange={(event) => { setInvitationLink(event.target.value); setJoinError(""); }}
              maxLength={2048}
              required
              aria-invalid={Boolean(joinError)}
              aria-describedby={joinError ? "join-team-error" : undefined}
            />
            <button type="submit" disabled={!invitationLink.trim()}>Dołącz do zespołu</button>
            {joinError && <p id="join-team-error" className="team-error" role="alert">{joinError}</p>}
          </form>
          <form className="team-panel team-form" onSubmit={handleCreate}>
            <h2>Nowy zespół</h2>
            <label htmlFor="new-team-name">Nazwa zespołu</label>
            <input id="new-team-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required disabled={saving} />
            <button type="submit" disabled={saving || !name.trim()}>{saving ? "Tworzenie…" : "Utwórz zespół"}</button>
            {actionError && <p className="team-error" role="alert">{actionError}</p>}
          </form>
        </aside>
        {teamId ? (
          <TeamWorkspace key={teamId} teamId={teamId} onTeamsChange={reload} />
        ) : (
          <section className="team-panel team-empty"><h2>Twój wspólny plan</h2><p>Wybierz zespół, aby zobaczyć wspólny plan dnia.</p></section>
        )}
      </div>
    </div>
  );
}
