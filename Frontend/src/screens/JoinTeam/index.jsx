import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { acceptInvitation, getInvitation } from "../../api/Teams";
import useRemoteData from "../../hooks/useRemoteData";
import { dateTimeLabel } from "../../utils/dates";
import "../Teams/index.css";

export default function JoinTeam() {
  const { token } = useParams();
  const loader = useCallback((signal) => getInvitation(token, signal), [token]);
  const { data, loading, error, reload } = useRemoteData(loader);
  const [accepting, setAccepting] = useState(false);
  const [actionError, setActionError] = useState("");
  const navigate = useNavigate();

  async function accept() {
    setAccepting(true);
    setActionError("");
    try {
      const result = await acceptInvitation(token);
      navigate(`/teams/${result.team.id}`, { replace: true });
    } catch (failure) { setActionError(failure.message); }
    finally { setAccepting(false); }
  }

  return <div className="teams-page"><section className="team-panel team-join">
    <h1>Zaproszenie do zespołu</h1>
    {loading && <p role="status">Sprawdzanie zaproszenia…</p>}
    {error && <><p className="team-error" role="alert">{error}</p><p>Link mógł wygasnąć, zostać wykorzystany lub unieważniony. Poproś właściciela o nowe zaproszenie.</p><button type="button" onClick={reload}>Sprawdź ponownie</button></>}
    {data && <>
      <h2>{data.team.name}</h2>
      {data.alreadyMember ? <><p>Już należysz do tego zespołu.</p><Link className="team-link-button" to={`/teams/${data.team.id}`}>Otwórz zespół</Link></> : <>
        <p>Dołączając, udostępnisz zespołowi swój plan dnia. Członkowie zobaczą tylko przedziały godzinowe, bez tytułów i opisów Twoich prywatnych zadań.</p>
        <p>Udostępnianie możesz później wyłączyć w ustawieniach tego zespołu.</p>
        <p className="team-help">Zaproszenie ważne do {dateTimeLabel(data.expiresAt)}.</p>
        <button type="button" onClick={accept} disabled={accepting}>{accepting ? "Dołączanie…" : "Akceptuję i dołączam do zespołu"}</button>
      </>}
    </>}
    {actionError && <p className="team-error" role="alert">{actionError}</p>}
    <Link to="/teams">Przejdź do moich zespołów</Link>
  </section></div>;
}
