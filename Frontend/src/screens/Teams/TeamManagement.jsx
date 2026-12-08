import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { deleteTeam, removeMember, renameTeam, setAvailabilitySharing, transferOwnership } from "../../api/Teams";

export default function TeamManagement({ team, members, me, onChange, onTeamsChange }) {
  const [name, setName] = useState(team.name);
  const [nextOwner, setNextOwner] = useState("");
  const [sharing, setSharing] = useState(me.shareAvailability);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const isOwner = me.role === "OWNER";

  async function perform(action, leaving = false, rollback) {
    setBusy(true);
    setError("");
    try {
      await action();
      if (leaving) {
        onTeamsChange();
        navigate("/teams", { replace: true });
      } else onChange();
    } catch (failure) {
      rollback?.();
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="team-panel">
      <h2>Członkowie i ustawienia</h2>
      {error && <p className="team-error" role="alert">{error}</p>}
      <label className="team-checkbox">
        <input type="checkbox" checked={sharing} disabled={busy} onChange={(event) => {
          const previous = sharing;
          const next = event.target.checked;
          setSharing(next);
          perform(() => setAvailabilitySharing(team.id, next), false, () => setSharing(previous));
        }} />
        Udostępniaj mój plan temu zespołowi
      </label>
      <p className="team-help">Po wyłączeniu inni zobaczą „Brak danych” zamiast Twojego planu.</p>
      <ul className="team-members">
        {members.map((member) => (
          <li key={member.userId}>
            <div><strong>{member.user.displayName || member.user.email}</strong>{member.userId === me.userId && " (Ty)"}<small>{member.role === "OWNER" ? "Właściciel" : "Członek"} · {member.shareAvailability ? "Udostępnia plan" : "Brak danych o planie"}</small></div>
            {isOwner && member.userId !== me.userId && <button className="team-danger team-button-small" type="button" disabled={busy} onClick={() => {
              if (window.confirm(`Usunąć ${member.user.displayName || member.user.email} z zespołu?`)) perform(() => removeMember(team.id, member.userId));
            }}>Usuń</button>}
          </li>
        ))}
      </ul>
      {isOwner ? (
        <div className="team-owner-settings">
          <form className="team-form" onSubmit={(event) => { event.preventDefault(); perform(() => renameTeam(team.id, name.trim())); }}>
            <label htmlFor="rename-team">Nazwa zespołu</label>
            <div className="team-inline"><input id="rename-team" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required disabled={busy} /><button disabled={busy || !name.trim() || name.trim() === team.name}>Zapisz nazwę</button></div>
          </form>
          <form className="team-form" onSubmit={(event) => {
            event.preventDefault();
            if (window.confirm("Przekazać własność zespołu? Stracisz uprawnienia właściciela.")) perform(() => transferOwnership(team.id, nextOwner));
          }}>
            <label htmlFor="next-owner">Przekaż własność</label>
            <div className="team-inline"><select id="next-owner" value={nextOwner} onChange={(event) => setNextOwner(event.target.value)} disabled={busy} required>
              <option value="">Wybierz członka</option>
              {members.filter((member) => member.userId !== me.userId).map((member) => <option key={member.userId} value={member.userId}>{member.user.displayName || member.user.email}</option>)}
            </select><button disabled={busy || !nextOwner}>Przekaż własność</button></div>
          </form>
          <p className="team-help">Aby opuścić zespół, najpierw przekaż jego własność innemu członkowi.</p>
          <button type="button" className="team-danger" disabled={busy} onClick={() => {
            if (window.confirm("Usunąć cały zespół? Tej operacji nie można cofnąć.")) perform(() => deleteTeam(team.id), true);
          }}>Usuń zespół</button>
        </div>
      ) : <button type="button" className="team-danger" disabled={busy} onClick={() => {
        if (window.confirm("Opuścić ten zespół?")) perform(() => removeMember(team.id, me.userId), true);
      }}>Opuść zespół</button>}
      {busy && <p role="status">Zapisywanie zmian…</p>}
    </section>
  );
}
