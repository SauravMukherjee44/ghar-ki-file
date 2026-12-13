import {useEffect, useState} from "react";
import {ArrowRight, Link2, RefreshCw} from "lucide-react";
import {api, type SourceDraft, type SourceLanguage} from "./client";

type Summary = {title: string; body: string; truncated: boolean; source?: SourceDraft};
type Connection = {enabled: boolean; connected: boolean};
type RecentNote = {id: string; title: string; date: string | null};
type Notes = {notes: RecentNote[]};
const dateFormat = new Intl.DateTimeFormat("en-IN", {dateStyle: "medium"});

function noteDate(value: string | null) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.valueOf()) ? dateFormat.format(date) : null;
}

export function WisprImport({onImport, hasText = false, settings = false, showOnMount = false, useGemini = false, language = "original"}: {
  onImport?: (source: Summary) => boolean; hasText?: boolean; settings?: boolean; showOnMount?: boolean;
  useGemini?: boolean; language?: SourceLanguage;
}) {
  const [returned] = useState(() => new URLSearchParams(window.location.search).get("wispr"));
  const [open, setOpen] = useState(showOnMount || Boolean(returned));
  const [connection, setConnection] = useState<Connection>();
  const [error, setError] = useState(returned === "unavailable" ? "Wispr did not complete the connection. You can try again." : "");
  const [working, setWorking] = useState<"connect" | "import" | "disconnect">();
  const [link, setLink] = useState("");
  const [notes, setNotes] = useState<RecentNote[]>();
  const [listError, setListError] = useState("");
  const [selected, setSelected] = useState("");

  useEffect(() => {
    if (returned) {
      const url = new URL(window.location.href);
      url.searchParams.delete("wispr");
      window.history.replaceState(window.history.state, "", url);
    }
    let active = true;
    void api<Connection>("wispr/status").then(result => {
      if (!active) return;
      setConnection(result);
      if (result.connected) setOpen(true);
      if (returned === "connected" && !result.connected) {
        setError("The Wispr session ended. Connect again to load your notes.");
      }
    }).catch(() => {
      if (active && returned) setError("The Wispr connection could not be checked. Reopen the memory editor to try again.");
    });
    return () => { active = false; };
  }, [returned]);

  useEffect(() => {
    if (settings || !connection?.connected || !open || notes || listError) return;
    let active = true;
    void api<Notes>("wispr/recent", {}).then(result => {
      if (active) setNotes(result.notes);
    }).catch(async failure => {
      if (!active) return;
      const status = await api<Connection>("wispr/status").catch(() => null);
      if (!active) return;
      if (status && !status.connected) {
        setConnection(status);
        setError("The Wispr session ended. Connect again to load your notes.");
      } else setListError((failure as Error).message);
    });
    return () => { active = false; };
  }, [connection?.connected, open, notes, listError, settings]);

  async function connect() {
    setError("");
    setWorking("connect");
    try {
      const {authorize} = await api<{authorize: string}>("wispr/connect", {destination: settings ? "settings" : "memory"});
      window.location.assign(authorize);
    } catch (failure) {
      setError((failure as Error).message);
      setWorking(undefined);
    }
  }

  async function importNote(input: {link: string} | {id: string}) {
    setError("");
    setWorking("import");
    setSelected("id" in input ? input.id : "");
    try {
      const source = await api<Summary>("wispr/import", {...input, evidence: true, use_gemini: useGemini, language});
      if (onImport?.(source)) {
        setLink("");
        setOpen(false);
      } else {
        setError("Your draft changed while loading. Open a blank memory to import the summary.");
      }
    } catch (failure) {
      setError((failure as Error).message);
      void api<Connection>("wispr/status").then(setConnection).catch(() => {});
    } finally {
      setWorking(undefined);
      setSelected("");
    }
  }

  async function disconnect() {
    setError("");
    setWorking("disconnect");
    try {
      await api("wispr/disconnect", {});
      setConnection({enabled: true, connected: false});
      setLink("");
      setNotes(undefined);
      setListError("");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setWorking(undefined);
    }
  }

  if (!connection?.enabled) return connection || error ? <p>{error || "Direct Wispr sign-in is unavailable on this site. You can still paste a summary for review."}</p> : null;
  return <details className="wispr-import" open={open} onToggle={event => {
    if (event.target === event.currentTarget) setOpen(event.currentTarget.open);
  }}>
    <summary>
      <img src="/wispr-flow-mark.png" alt="" width={30} height={30}/>
      <span><strong>Wispr Flow</strong><small>Import from Notetaker</small></span>
      {connection.connected && <span className="wispr-connected">Connected</span>}
    </summary>
    {hasText && <p>Open a blank memory to import a summary.</p>}
    {connection.connected && settings ? <div className="wispr-import-actions">
      <a className="secondary" href="#memories/new">Open memory editor</a>
      <button type="button" className="quiet" disabled={Boolean(working)} onClick={disconnect}>Disconnect Wispr</button>
    </div> : connection.connected ? <>
      <div className="wispr-recent-heading">
        <h3>Recent Notetaker notes</h3>
        <button type="button" className="quiet" disabled={Boolean(working) || (!notes && !listError)} onClick={() => {
          setNotes(undefined);
          setListError("");
        }}><RefreshCw size={15}/> Refresh</button>
      </div>
      {!notes && !listError && <p role="status">Fetching recent notes from Wispr Flow…</p>}
      {listError && <p className="error-text" role="alert">{listError}</p>}
      {notes?.length === 0 && <p>No recent notes were found. You can also use a shared Notetaker link.</p>}
      {Boolean(notes?.length) && <ul className="wispr-note-list">
        {notes?.map(note => {
          const date = noteDate(note.date);
          return <li key={note.id}>
            <button type="button" disabled={hasText || Boolean(working)} onClick={() => importNote({id: note.id})}
              aria-label={`Use summary for ${note.title}`}>
              <span><strong>{note.title}</strong>{date && <small>{date}</small>}</span>
              <span>{selected === note.id ? "Loading…" : "Use summary"}<ArrowRight size={16} aria-hidden="true"/></span>
            </button>
          </li>;
        })}
      </ul>}
      <footer className="wispr-import-actions">
        <details className="wispr-link">
          <summary><Link2 size={15} aria-hidden="true"/> Paste a note link</summary>
          <label>Notetaker note link
            <input inputMode="url" value={link} maxLength={700} onChange={event => setLink(event.target.value)}
              placeholder="https://notes.wisprflow.ai/shared/…" autoComplete="off" disabled={hasText || Boolean(working)}/>
          </label>
          <button type="button" className="secondary" disabled={hasText || !link.trim() || Boolean(working)}
            onClick={() => importNote({link})}>{working === "import" && !selected ? "Loading summary…" : "Use linked summary"}</button>
        </details>
        <button type="button" className="quiet" disabled={Boolean(working)} onClick={disconnect}>
          {working === "disconnect" ? "Disconnecting…" : "Disconnect Wispr"}
        </button>
      </footer>
    </> : <>
      <p>Connect your Notetaker account to find recent meeting notes and bring a summary into this memory.</p>
      <button type="button" className="secondary" disabled={hasText || Boolean(working)} onClick={connect}>
        {working === "connect" ? "Opening Wispr…" : "Connect Wispr Flow"}
      </button>
    </>}
    {error && <p className="error-text" role="alert">{error}</p>}
  </details>;
}
