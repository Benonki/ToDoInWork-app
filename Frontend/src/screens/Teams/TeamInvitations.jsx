import { useRef, useState } from "react";
import { createInvitation } from "../../api/Teams";

export default function TeamInvitations({ teamId }) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const inputRef = useRef(null);

  async function generate() {
    setBusy(true);
    setActionError("");
    setCopyStatus("");
    try {
      const result = await createInvitation(teamId);
      setLink(`${window.location.origin}/join/${result.token}`);
    } catch (failure) { setActionError(failure.message); }
    finally { setBusy(false); }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopyStatus("Link skopiowany.");
    } catch {
      inputRef.current?.focus();
      inputRef.current?.select();
      setCopyStatus("Zaznaczony link możesz skopiować ręcznie (Ctrl+C lub przytrzymanie tekstu).");
    }
  }

  return (
    <section className="team-panel">
      <div className="team-section-heading"><h2>Zaproszenia do zespołu</h2><button type="button" disabled={busy} onClick={generate}>{busy ? "Zapisywanie…" : "Utwórz link zaproszenia"}</button></div>
      <p className="team-help">Link jest jednorazowy. Wyślij go wybranej osobie. Każdy nowy członek świadomie potwierdza dołączenie.</p>
      {actionError && <p className="team-error" role="alert">{actionError}</p>}
      {link && <div className="team-form team-invite-link"><label htmlFor="invitation-link">Skopiuj link zaproszenia.</label><div className="team-inline"><input id="invitation-link" ref={inputRef} readOnly value={link} onFocus={(event) => event.target.select()} /><button type="button" onClick={copy}>Kopiuj</button></div><p role="status">{copyStatus}</p></div>}
    </section>
  );
}
