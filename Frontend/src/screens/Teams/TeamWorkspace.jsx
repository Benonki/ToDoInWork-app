import { useCallback, useState } from "react";
import { getTeam } from "../../api/Teams";
import useRemoteData from "../../hooks/useRemoteData";
import { dateInput } from "../../utils/dates";
import TeamManagement from "./TeamManagement";
import TeamInvitations from "./TeamInvitations";
import TeamPlan from "./TeamPlan";

export default function TeamWorkspace({ teamId, onTeamsChange }) {
  const loader = useCallback((signal) => getTeam(teamId, signal), [teamId]);
  const { data, loading, error, reload } = useRemoteData(loader);
  const [day, setDay] = useState(dateInput());
  const refresh = useCallback(() => {
    reload();
    onTeamsChange();
  }, [reload, onTeamsChange]);

  if (loading) return <section className="team-panel" role="status">Ładowanie zespołu…</section>;
  if (error) return <section className="team-panel"><p className="team-error" role="alert">{error}</p><button type="button" onClick={reload}>Spróbuj ponownie</button></section>;

  const me = data.members.find((member) => member.userId === data.currentUserId);
  if (!me) return <section className="team-panel">Nie jesteś członkiem tego zespołu.</section>;
  return (
    <div className="team-workspace">
      <section className="team-panel team-heading">
        <div><h2>{data.team.name}</h2><p>Zespół widzi w planie tylko przedziały godzinowe, bez tytułów i opisów prywatnych zadań.</p></div>
        <label className="team-date">Dzień planu<input type="date" value={day} onChange={(event) => event.target.value && setDay(event.target.value)} required /></label>
      </section>
      <TeamPlan teamId={teamId} day={day} currentUserId={data.currentUserId} />
      <TeamManagement team={data.team} members={data.members} me={me} onChange={refresh} onTeamsChange={onTeamsChange} />
      {me.role === "OWNER" && <TeamInvitations teamId={teamId} />}
    </div>
  );
}
