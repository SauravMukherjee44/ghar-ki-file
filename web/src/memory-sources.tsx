import {useEffect, useState} from "react";
import {ArrowRight, Check, FileText, Link2, PhoneCall, RefreshCw, X} from "lucide-react";
import {api, type Memory, type SourceDraft, type SourceKind, type SourceLanguage} from "./client";
import {WisprImport} from "./wispr-import";
import "./memory-sources.css";

type WhatsAppStatus = {enabled: boolean; connected: boolean; number: string; code?: string};
type ImportStatus = {gemini: boolean; whatsapp: WhatsAppStatus};
type InboxItem = {id: string; preview: string; media: boolean; received_at: string};
export type ReviewedSource = {draft: SourceDraft; selected: string[]};
const kinds = {
  wispr: {label: "Wispr Notetaker", detail: "Connect and pick a note"},
  whatsapp: {label: "WhatsApp", detail: "Open a chat or import an export"},
  document: {label: "Document", detail: "PDF, Word, text, or photo"},
  call: {label: "Call recording", detail: "Audio file or transcript"},
};
const fileTypes = {
  wispr: ".txt",
  whatsapp: ".txt,.zip,.wav,.mp3,.m4a,.mp4,.ogg,.opus,.webm,.aac,.amr",
  document: ".txt,.pdf,.docx,.png,.jpg,.jpeg",
  call: ".txt,.wav,.mp3,.m4a,.mp4,.ogg,.opus,.webm,.aac,.amr",
};

function SourceMark({kind}: {kind: SourceKind}) {
  return <span className="source-mark" data-kind={kind} aria-hidden="true">
    {kind === "wispr" ? <img src="/wispr-flow-mark.png" alt=""/>
      : kind === "whatsapp" ? <img src="/whatsapp-mark.webp" alt=""/>
        : kind === "document" ? <FileText size={23}/> : <PhoneCall size={22}/>}
  </span>;
}

function useImportStatus() {
  const [status, setStatus] = useState<ImportStatus>();
  const [statusError, setStatusError] = useState("");
  useEffect(() => {
    let active = true;
    api<ImportStatus>("imports/status").then(result => {if (active) setStatus(result);})
      .catch(failure => {if (active) setStatusError(failure.message);});
    return () => {active = false;};
  }, []);
  return {status, statusError};
}

export function ConnectedSources() {
  const {status, statusError} = useImportStatus();
  return <section className="panel source-settings" aria-labelledby="source-settings-title">
    <div className="section-heading"><h2 id="source-settings-title">Connected apps</h2>
      <a href="#memories/new">Add a memory <ArrowRight size={15}/></a></div>
    <WisprImport settings/>
    <WhatsAppConnection initial={status?.whatsapp}/>
    {statusError && <p className="error-text" role="alert">{statusError}</p>}
  </section>;
}

function WhatsAppConnection({initial, update}: {initial?: WhatsAppStatus; update?: (status: WhatsAppStatus) => void}) {
  const [whatsApp, setWhatsApp] = useState<WhatsAppStatus>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const connection = whatsApp ?? initial;

  async function whatsapp(action: "connect" | "disconnect" | "refresh") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action === "refresh") {
        const {whatsapp: updated} = await api<ImportStatus>("imports/status");
        setWhatsApp({...updated, code: connection?.code});
        update?.(updated);
        setNotice(updated.connected ? "WhatsApp forwarding is connected." : "Send the connection code in WhatsApp, then check again.");
      } else {
        const result = await api<WhatsAppStatus>("imports/whatsapp/" + action, {});
        setWhatsApp(result);
        update?.(result);
        if (action === "disconnect") setNotice("WhatsApp forwarding is disconnected.");
      }
    } catch (failure) {setError((failure as Error).message);}
    finally {setBusy(false);}
  }

  return <div className="source-setting">
      <h3><SourceMark kind="whatsapp"/> WhatsApp</h3>
      <p>{connection?.enabled
        ? "Connect your own WhatsApp account to forward selected messages and attachments to your private import inbox."
        : "Sign in on WhatsApp Web. Copy the messages you want to import, then paste them here. You can also upload a chat export or voice note."}</p>
      {!connection?.enabled && <div className="source-actions">
        <a className="secondary" href="https://web.whatsapp.com/" target="_blank" rel="noopener noreferrer">Open WhatsApp Web <ArrowRight size={15}/></a>
        <a href="https://faq.whatsapp.com/1180414079177245/" target="_blank" rel="noopener noreferrer">How to export a chat</a>
      </div>}
      {connection?.enabled && <div className="source-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => void whatsapp("connect")}>
          <Link2 size={16}/> {connection.connected ? "New connection code" : "Connect WhatsApp"}</button>
        {(connection.connected || connection.code) && <button type="button" className="quiet" disabled={busy} onClick={() => void whatsapp("disconnect")}>Disconnect</button>}
      </div>}
      {connection?.code && <div className="source-pairing">
        <label>Send this code to the Ghar Ki File WhatsApp number <input value={connection.code} readOnly onFocus={event => event.currentTarget.select()}/></label>
        <p>The code is valid for 24 hours. Once paired, forward only the items you want to review here.</p>
        <div className="source-actions">
          <a className="secondary" href={`https://wa.me/${connection.number}?text=${encodeURIComponent(connection.code)}`} target="_blank" rel="noopener noreferrer">Open WhatsApp <ArrowRight size={15}/></a>
          <button type="button" className="quiet" disabled={busy} onClick={() => void whatsapp("refresh")}><RefreshCw size={15}/> Check connection</button>
        </div>
      </div>}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="error-text" role="alert">{error}</p>}
    </div>;
}

export function SourcePicker({add, sources, remove, disabled, remaining}: {
  add: (source: ReviewedSource) => void;
  sources: ReviewedSource[];
  remove: (id: string) => void;
  disabled: boolean;
  remaining: number;
}) {
  const {status} = useImportStatus();
  const [kind, setKind] = useState<SourceKind>(() => new URLSearchParams(location.search).has("wispr") ? "wispr" : "whatsapp");
  const [open, setOpen] = useState(() => new URLSearchParams(location.search).has("wispr"));
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File>();
  const [language, setLanguage] = useState<SourceLanguage>("original");
  const [useGemini, setUseGemini] = useState(false);
  const [review, setReview] = useState<ReviewedSource>();
  const [inbox, setInbox] = useState<InboxItem[]>();
  const [whatsApp, setWhatsApp] = useState<WhatsAppStatus>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const useCloud = useGemini && Boolean(status?.gemini);
  const forwarding = whatsApp ?? status?.whatsapp;

  function reviewSource(draft: SourceDraft) {
    setReview({draft, selected: [...new Set(draft.claims.flatMap(claim => claim.evidence_ids))].slice(0, 4)});
    setError("");
  }

  async function load(mode: "sample" | "source" | "inbox", item?: string) {
    setError("");
    setBusy(true);
    try {
      if (mode === "inbox") {
        setInbox(await api<InboxItem[]>("imports/whatsapp/inbox"));
      } else {
        const settings = {language, use_gemini: useCloud};
        const query = new URLSearchParams({kind, filename: file?.name ?? "", language, use_gemini: String(useCloud)});
        const draft = item
          ? await api<SourceDraft>("imports/whatsapp/inbox", {id: item, ...settings})
          : file && mode === "source"
            ? await api<SourceDraft>("imports/upload?" + query, file)
            : await api<SourceDraft>("imports/text", {kind, title, text, sample: mode === "sample", ...settings});
        reviewSource(draft);
      }
    } catch (failure) {setError((failure as Error).message);}
    finally {setBusy(false);}
  }

  useEffect(() => {
    if (!open || kind !== "whatsapp" || !forwarding?.enabled) return;
    let active = true;
    api<InboxItem[]>("imports/whatsapp/inbox").then(result => {if (active) setInbox(result);})
      .catch(failure => {if (active) setError(failure.message);});
    return () => {active = false;};
  }, [open, kind, forwarding?.enabled, forwarding?.connected]);

  return <div className="memory-sources">
    <div className="source-picker-heading"><h3>Add from a source</h3>
      {open && <button type="button" className="quiet" disabled={busy} onClick={() => setOpen(false)}><X size={16}/> Close source</button>}
    </div>
    <div className="source-kind-grid" role="group" aria-label="Source type">
      {(Object.keys(kinds) as SourceKind[]).map(value => <button key={value} type="button" className="secondary"
        aria-label={kinds[value].label} aria-pressed={open && kind === value} disabled={busy || disabled || sources.length >= remaining}
        onClick={() => {
          setOpen(true);
          if (kind !== value) {setKind(value); setReview(undefined); setError(""); setText(""); setTitle(""); setFile(undefined);}
        }}>
        <SourceMark kind={value}/><span><strong>{kinds[value].label}</strong><small>{kinds[value].detail}</small></span>
      </button>)}
    </div>
    {sources.length > 0 && <ul className="attached-sources">{sources.map(source => <li key={source.draft.id}>
      <span><strong>{source.draft.source_name}</strong> · {source.draft.source_title} · {source.selected.length} excerpts</span>
      <button type="button" className="quiet" disabled={disabled} aria-label={"Remove " + source.draft.source_title}
        onClick={() => remove(source.draft.id)}><X size={16}/></button>
    </li>)}</ul>}
    {open && !review && <>
      {status?.gemini && <div className="source-ai-choice">
        <label><input type="checkbox" checked={useGemini} onChange={event => setUseGemini(event.target.checked)}/>
          Use Gemini to draft from excerpts</label>
        {useCloud && <label>Draft language <select value={language} onChange={event => setLanguage(event.target.value as SourceLanguage)}>
          <option value="original">Keep source language</option><option value="en">English</option><option value="hi">Hindi</option>
          <option value="bn">Bengali</option><option value="ta">Tamil</option>
        </select></label>}
      </div>}
      {kind === "wispr" && <WisprImport showOnMount useGemini={useCloud} language={language}
        onImport={summary => {if (summary.source) {reviewSource(summary.source); return true;} return false;}}/>}
      {kind === "whatsapp" && <WhatsAppConnection initial={forwarding} update={setWhatsApp}/>}
      {kind === "whatsapp" && forwarding?.enabled && <div className="source-inbox">
        <div className="source-actions"><strong>WhatsApp inbox</strong>
          <button type="button" className="quiet" disabled={busy || disabled} onClick={() => void load("inbox")}>
            <RefreshCw size={15}/> Refresh</button><a href="#settings">Manage in Settings</a></div>
        {inbox?.length === 0 && <p>Forward an item once WhatsApp is connected.</p>}
        {inbox?.map(item => <button type="button" className="secondary" key={item.id} disabled={busy || disabled}
          onClick={() => void load("source", item.id)}>{item.media ? "Review attachment" : "Review message"} · {item.preview}</button>)}
      </div>}
      <div key={kind} className="source-inputs">
        <p>{kind === "call" ? "Upload an authorized recording up to 90 seconds or paste its transcript."
          : kind === "whatsapp" ? "Paste selected messages, upload a TXT or ZIP chat export, or add an authorized voice note."
            : kind === "document" ? "Add a PDF with selectable text, DOCX, plain text, PNG, or JPEG."
              : "You can also paste or upload a Notetaker summary."}</p>
        <label>Source title <input value={title} maxLength={90} placeholder="Optional" onChange={event => setTitle(event.target.value)}/></label>
        <label>{kind === "call" ? "Paste transcript" : kind === "whatsapp" ? "Paste WhatsApp messages" : "Paste source text"}
          <textarea value={text} rows={3} maxLength={10000} disabled={Boolean(file)} onChange={event => setText(event.target.value)}/></label>
        <label>Choose source file <input type="file" accept={fileTypes[kind]} onChange={event => setFile(event.target.files?.[0])}/></label>
      </div>
      {useCloud && <p className="source-note">Gemini receives the extracted excerpts to draft the memory. If local transcription is unavailable, it also receives the selected recording.</p>}
      <div className="source-actions">
        <button type="button" className="quiet" disabled={busy || disabled} onClick={() => void load("sample")}>Try a sample</button>
        <button type="button" className="secondary" disabled={busy || disabled || (!file && !text.trim())}
          onClick={() => void load("source")}>{busy ? "Extracting…" : "Review import"} <ArrowRight size={16}/></button>
      </div>
    </>}
    {open && review && <section className="source-review" aria-label="Review source and evidence">
      <h3>{review.draft.source_title}{review.draft.sample ? " · Sample" : ""}</h3>
      <p className="source-note">{review.draft.engine} · Select up to four excerpts to keep with this memory.</p>
      {review.draft.note && <p>{review.draft.note}</p>}
      {!!review.draft.claims.length && <ul className="source-claims">
        {review.draft.claims.map((claim, index) => <li key={index}>
          <strong>{claim.text}</strong>
          <small>{claim.evidence_ids.map(id => review.draft.excerpts.find(excerpt => excerpt.id === id)?.locator).filter(Boolean).join(" · ")}</small>
        </li>)}
      </ul>}
      <div className="source-snippets">
        {review.draft.excerpts.map(item => <label key={item.id}>
          <input type="checkbox" checked={review.selected.includes(item.id)}
            disabled={!review.selected.includes(item.id) && review.selected.length >= 4} onChange={event => {
            const selected = event.target.checked ? [...review.selected, item.id] : review.selected.filter(id => id !== item.id);
            setReview({...review, selected});
          }}/>
          <span><strong>{item.locator}</strong><span>{item.quote}</span></span>
        </label>)}
      </div>
      <div className="source-actions">
        <button type="button" className="quiet" onClick={() => setReview(undefined)}>Back</button>
        <button type="button" className="primary" disabled={!review.selected.length || disabled || sources.length >= remaining} onClick={() => {
          add(review);
          setReview(undefined);
          setOpen(false);
          setText("");
          setTitle("");
          setFile(undefined);
        }}><Check size={17}/> Use selected evidence</button>
      </div>
    </section>}
    {error && <p className="error-text" role="alert">{error}</p>}
  </div>;
}

export function SourceProof({memory}: {memory: Memory}) {
  if (!memory.sources?.length) return memory.has_proof ? <small className="source-note">The contributor kept the source excerpts private.</small> : null;
  return <details className="memory-proof">
    <summary><FileText size={15}/> Source evidence ({memory.sources.length})</summary>
    <div>{memory.sources.map((source, index) => <section key={source.title + index}>
      <strong>{source.source_name} · {source.title}{source.sample ? " · Sample" : ""}</strong>
      {!!source.claims?.length && <ul className="source-claims">{source.claims.map((claim, claimIndex) =>
        <li key={claimIndex}>{claim.text}<small>{claim.evidence_ids.map(id =>
          source.excerpts.find(item => item.id === id)?.locator).filter(Boolean).join(" · ")}</small></li>)}</ul>}
      {source.excerpts.map(item => <blockquote key={item.id}><small>{item.locator}</small><p>{item.quote}</p></blockquote>)}
    </section>)}</div>
  </details>;
}
