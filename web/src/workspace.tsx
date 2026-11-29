import {useEffect, useRef, useState, type ReactNode} from "react";
import {
  ArrowRight, AudioLines, BookOpen, CalendarClock, Check, CheckCircle2, Circle, CircleAlert, FileText,
  FolderOpen, HeartPulse, House, HousePlug, LockKeyhole, Mic, NotebookTabs, PencilLine, Plus, Search, Settings2, Sprout, Users, Workflow, Wrench, Zap,
  type LucideIcon,
} from "lucide-react";
import {api, archiveHref, categories, type Memory, type Preferences} from "./client";
import {ArchiveSeal} from "./masthead";
import {record} from "./voice";

export const pages = [
  {id: "home", label: "Household", title: "Household Overview", detail: "Your family file at a glance", compact: "Home", icon: House},
  {id: "ask", label: "Ask the file", title: "Ask the File / फ़ाइल से पूछें", detail: "Voice assistant", compact: "Ask", icon: AudioLines},
  {id: "memories", label: "Family memories", title: "Family Memories", detail: "& Archives", compact: "Memories", icon: BookOpen},
  {id: "workflows", label: "Workflows", title: "Workflows", detail: "& Handovers", compact: "Workflows", icon: Workflow},
  {id: "settings", label: "Settings", title: "Settings", detail: "& Access", compact: "Settings", icon: Settings2},
] as const;
export type Page = typeof pages[number]["id"] | "accounts";
type Role = "mother" | "son";
type Step = {label: string; state: string};
type Navigate = (page: Page, example?: string, setup?: boolean) => void;
const exampleQuestion = "पुराने फ्लैट का बिजली बिल भर गया क्या?";
const folders = {
  Bills: {icon: Zap, title: "Bills & Utilities", detail: "Bijli, gas, broadband"},
  Documents: {icon: FileText, title: "Documents & ID", detail: "Lease, registry, warranties"},
  "Health & insurance": {icon: HeartPulse, title: "Health & Insurance", detail: "Mediclaim, cards, clinics"},
  "Home care": {icon: HousePlug, title: "Home & Property", detail: "Repairs, water, maintenance"},
  Routines: {icon: CalendarClock, title: "Routines & Kamkaj", detail: "Milk, plants, recycling"},
  Contacts: {icon: NotebookTabs, title: "Family Contacts", detail: "Plumber, electrician, society"},
};

function ChronicleLine({edition}: {edition: string}) {
  return <div className="chronicle">
    <Sprout className="flourish top-left" size={24} aria-hidden="true"/><Sprout className="flourish top-right" size={24} aria-hidden="true"/>
    <span>The Sharma Chronicle <span aria-hidden="true">•</span> {edition}</span>
    <Sprout className="flourish bottom-left" size={24} aria-hidden="true"/><Sprout className="flourish bottom-right" size={24} aria-hidden="true"/>
  </div>;
}

export function PageHeading({section, title, detail, icon: Icon, action}: {
  section: string; title: string; detail: string; icon: LucideIcon; action?: ReactNode;
}) {
  return <header className="page-heading newspaper-frame">
    <ChronicleLine edition={section}/>
    <div className="edition-headline">
      <div><h1>{title}</h1><p>{detail}</p></div>
      {action ?? <span className="edition-mark" aria-hidden="true"><Icon size={30} strokeWidth={1.55}/></span>}
    </div>
  </header>;
}

export function Home({memories, oldAccountEnding, navigate, startVoice, voiceDisabled}: {
  memories: Memory[]; oldAccountEnding?: string; navigate: Navigate; startVoice: () => void; voiceDisabled: boolean;
}) {
  return <>
    <section className="cover">
      <div className="cover-copy">
        <ChronicleLine edition="Sunday Edition"/>
        <h1>Everything that keeps<br className="chronicle-break"/> an Indian home running.</h1>
        <p>Keep bills, essential family paperwork, and the routines that run your home together. Pass them on when someone else needs to take over.</p>
        <div className="cover-actions">
          <div className="cover-voice">
            <button type="button" className="cover-mic" onClick={startVoice} disabled={voiceDisabled} aria-label="Ask the file by voice">
              <span className="cover-mic-icon"><Mic size={23} aria-hidden="true"/></span>
              <span className="cover-mic-label"><strong>Ask the file</strong><small>Tap to speak</small></span>
              <span className="cover-mic-wave" aria-hidden="true">
                {[5, 10, 7, 16, 23, 14, 19, 9, 12, 5].map((height, index) => <i key={index} style={{height}}/>)}
              </span>
            </button>
            <button type="button" className="cover-example" onClick={() => navigate("ask", exampleQuestion)}>
              <span><small>Try a question</small><span lang="hi">{exampleQuestion}</span></span><ArrowRight size={17} aria-hidden="true"/>
            </button>
          </div>
          <button className="secondary" onClick={() => navigate("memories")} aria-label="Open family memories">
            <BookOpen size={19}/><span className="wide-label">Open family memories</span><span className="narrow-label">Family memories</span>
          </button></div>
      </div>
      <figure className="cover-image">
        <img src="/household.webp" alt="Meera and Arjun looking through their household file"/>
        <figcaption><strong>Featured family photo</strong><span>Meera &amp; Arjun reviewing the home file · New Delhi</span></figcaption>
        <span className="photo-corner upper-left" aria-hidden="true"/><span className="photo-corner upper-right" aria-hidden="true"/>
        <span className="photo-corner lower-left" aria-hidden="true"/><span className="photo-corner lower-right" aria-hidden="true"/>
        <ArchiveSeal photo/>
      </figure>
    </section>
    <div className="section-heading front-heading"><h2>Household Folders</h2><a href="#memories" aria-label="Explore complete archive">
      <span className="wide-label">Explore complete archive</span><span className="narrow-label">View archive</span><ArrowRight size={16}/>
    </a></div>
    <div className="folder-grid">{categories.map(category => {
      const {icon: Icon, title, detail} = folders[category];
      const count = memories.filter(item => item.category === category).length;
      return <a className="folder-card ticket-frame" key={category} data-folder={category} href={archiveHref(category)}>
        <Icon size={29}/><span><strong>{title}</strong><small>{count} {count === 1 ? "memory" : "memories"}</small><small>{detail}</small></span>
      </a>;
    })}</div>
    <div className="section-heading front-heading today-heading"><h2>Pick up where they left off <span lang="hi">· आज का काम</span></h2><a href="#workflows">All workflows <ArrowRight size={15}/></a></div>
    <div className="entry-grid home-entries">
      <article className="panel task-card"><div><h3>Electricity Bill</h3><p>{oldAccountEnding ? "Old flat · " + oldAccountEnding : "Check the old flat bill"}</p></div>
        <div><span>Bill check</span><button className="task-action task-primary" onClick={() => navigate("ask", "Was the old flat electricity bill paid?")}>Check bill <ArrowRight size={13}/></button></div></article>
      <article className="panel task-card"><div><h3>Water Purifier Service</h3><p>Service history and contact</p></div>
        <div><span>Routine task</span><a className="task-action" href={archiveHref("Home care", "water-filter")}>Open record <ArrowRight size={13}/></a></div></article>
      <article className="panel task-card"><div><h3>Household Paperwork</h3><p>Where to find the home file</p></div>
        <div><span>Document task</span><a className="task-action" href={archiveHref("Documents", "emergency-documents")}>Find papers <ArrowRight size={13}/></a></div></article>
    </div>
  </>;
}

export function Accounts({accounts, notes, navigate}: {
  accounts: {id: string; name: string; ending: string}[];
  notes: Record<string, {text: string; shared: boolean}>;
  navigate: Navigate;
}) {
  return <>
    <PageHeading section="Linked accounts" title="Bahi Khata" icon={NotebookTabs} detail="Review the electricity accounts and filing instructions available to your profile."/>
    <div className="entry-grid workflow-index">
      {accounts.map(account => <article className="panel entry" key={account.id}>
        <div className="section-kicker"><Zap size={17}/> Sahyog Electricity</div>
        <h3>{account.name} · {account.ending}</h3>
        <p>{notes[account.id]?.text ?? "No instruction saved for this account."}</p>
        <button className="quiet" onClick={() => navigate("ask", `Was the ${account.name.toLowerCase()} electricity bill paid?`)}>Check this bill <ArrowRight size={16}/></button>
      </article>)}
    </div>
    {!accounts.length && <p className="panel empty">There are no linked accounts available to this profile.</p>}
    <div className="insurance-actions"><a className="secondary" href={archiveHref("Bills")}>Open bill memories <ArrowRight size={16}/></a></div>
  </>;
}

export function Progress({steps, animate = false, label = "Workflow activity", compact = false}: {
  steps: Step[]; animate?: boolean; label?: string; compact?: boolean;
}) {
  const [visible, setVisible] = useState(() => animate && !matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : steps.length);
  useEffect(() => {
    if (!animate || !steps.length || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVisible(steps.length);
      return;
    }
    setVisible(0);
    const timers = steps.map((_, index) => window.setTimeout(() => setVisible(index + 1), 220 * (index + 1)));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [steps, animate]);
  return <ol className={compact ? "flow-steps flow-compact" : "flow-steps"} aria-label={label}>{steps.map((step, index) => {
    const state = animate && index >= visible && step.state !== "waiting"
      ? (index === visible ? "running" : "waiting") : step.state;
    return <li key={step.label} data-state={state}>
      {state === "done" ? <CheckCircle2 size={18}/> : state === "running" ? <span className="spinner"/> : state === "blocked" ? <CircleAlert size={18}/> : <Circle size={18}/>}
      <span>{step.label}</span><small>{state === "blocked" ? "Needs attention" : state === "running" ? "In progress" : state === "done" ? "Done" : "Waiting"}</small>
    </li>;
  })}</ol>;
}

export function Workflows({navigate}: {navigate: Navigate}) {
  return <>
    <PageHeading section="Household handovers" title="Workflows" icon={Workflow} detail="Take over a bill, find paperwork, or pass on the instructions that keep home running."/>
    <section className="panel newspaper-frame workflow-guide" aria-labelledby="workflow-guide-title">
      <h2 id="workflow-guide-title">How a handover works</h2>
      <ol className="handover-preview">
        <li><span className="guide-icon"><Search size={21}/></span><div><h3>Find the record</h3><p>Look up what the family has shared.</p></div></li>
        <li><span className="guide-icon"><CheckCircle2 size={21}/></span><div><h3>Check the details</h3><p>Compare dates, accounts or card expiry.</p></div></li>
        <li><span className="guide-icon"><Users size={21}/></span><div><h3>Pass it on</h3><p>Share the current record or leave a next step.</p></div></li>
      </ol>
    </section>
    <div className="section-heading"><h2>Open a workflow</h2></div>
    <div className="entry-grid workflow-index">
      <article className="panel entry featured-workflow"><span className="entry-icon"><HeartPulse size={20}/></span><div>
        <h3>Hand over an insurance card</h3><p>Follow Arjun and Meera through checking an expired card, requesting a replacement, and sharing the current card.</p>
      </div><a className="primary" href="#workflows/insurance">Open insurance handover <ArrowRight size={16}/></a></article>
      <article className="panel entry"><span className="entry-icon"><Zap size={20}/></span><h3>Check a bill</h3><p>Identify the property, check the demo biller and compare account endings and billing months.</p><button className="quiet" onClick={() => navigate("ask", "Was the old flat electricity bill paid?")}>Open bill check <ArrowRight size={16}/></button></article>
      <article className="panel entry"><span className="entry-icon"><FolderOpen size={20}/></span><h3>Locate a document</h3><p>Search family memories you can access for the folder, cupboard or person that has the document.</p><button className="quiet" onClick={() => navigate("ask", "Where is the lease?")}>Open document lookup <ArrowRight size={16}/></button></article>
      <article className="panel entry"><span className="entry-icon"><Wrench size={20}/></span><h3>Hand over a home task</h3><p>Find instructions for things like shutting off the water or looking after the plants.</p><button className="quiet" onClick={() => navigate("ask", "Where is the water valve?")}>Open home-care lookup <ArrowRight size={16}/></button></article>
      <article className="panel entry"><span className="entry-icon"><PencilLine size={20}/></span><h3>Leave a linked instruction</h3><p>Record a bill instruction, link the property, and choose who can see it.</p><button className="quiet" onClick={() => navigate("ask", undefined, true)}>Open instruction setup <ArrowRight size={16}/></button></article>
    </div>
  </>;
}

export function Memories({items, role, category, recordId, save}: {
  items: Memory[]; role: Role; category: string; recordId: string; save: (item: Memory) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [author, setAuthor] = useState("all");
  const [draft, setDraft] = useState<Memory>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [voice, setVoice] = useState<"ready" | "opening" | "recording" | "processing">("ready");
  const stop = useRef<(() => Promise<Blob>) | undefined>(undefined);
  const timeout = useRef<number | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => {
    if (recordId) {setQuery(""); setAuthor("all");}
  }, [recordId]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(timeout.current);
      if (stop.current) void stop.current();
    };
  }, []);
  function start(entry?: Memory) {
    setError("");
    setSaved("");
    setDraft(entry ?? {id: "", title: "", category: categories.find(value => value === category) ?? "Home care",
      author: role, author_name: role === "mother" ? "Meera" : "Arjun", shared: false, body: "", updated_at: null});
  }
  async function finish() {
    const action = stop.current;
    if (!action) return;
    stop.current = undefined;
    window.clearTimeout(timeout.current);
    setVoice("processing");
    try {
      const {text} = await api<{text: string}>("transcribe", await action());
      setDraft(current => current ? {...current, body: [current.body, text].filter(Boolean).join("\n").slice(0, 2000)} : current);
    } catch (failure) {setError((failure as Error).message);}
    finally {setVoice("ready");}
  }
  async function recordMemory() {
    if (voice === "recording") return finish();
    setError("");
    setVoice("opening");
    try {
      const finish = await record(() => {});
      if (!mounted.current) {
        await finish();
        return;
      }
      stop.current = finish;
      setVoice("recording");
      timeout.current = window.setTimeout(finish, 19800);
    } catch {setError("Microphone unavailable. Try again or type your memory."); setVoice("ready");}
  }
  async function saveDraft() {
    if (!draft || busy) return;
    setBusy(true);
    setError("");
    try {
      await save(draft);
      setDraft(undefined);
      setSaved("Memory saved in the family file.");
    } catch (failure) {setError((failure as Error).message);}
    finally {setBusy(false);}
  }
  const visible = items.filter(item => (!category || item.category === category) &&
    (author === "all" || item.author === author) &&
    `${item.title} ${item.body} ${item.author_name}`.toLowerCase().includes(query.toLowerCase().trim()))
    .sort((first, second) => Number(second.id === recordId) - Number(first.id === recordId));
  return <>
    <PageHeading section="Household archive" title="Family memories" icon={BookOpen}
      detail="Keep instructions, routines and the details someone else might need."
      action={<button className="primary" onClick={() => start()} disabled={Boolean(draft)}><Plus size={18}/> Add a memory</button>}/>
    {saved && <p className="inline-notice" role="status">{saved}</p>}
    {draft && <form className="panel newspaper-frame memory-editor" onSubmit={event => {event.preventDefault(); void saveDraft();}}>
      <h2>{draft.id ? "Edit memory" : "Add a memory"}</h2>
      <div className="editor-fields"><label>Title<input value={draft.title} maxLength={90} required onChange={event => setDraft({...draft, title: event.target.value})}/></label>
        <label>Folder<select value={draft.category} onChange={event => setDraft({...draft, category: event.target.value})}>{categories.map(value => <option key={value}>{value}</option>)}</select></label></div>
      <div className="memory-label"><label htmlFor="memory-body">Details</label><button className="quiet" type="button" disabled={voice === "processing" || voice === "opening"} onClick={recordMemory}><Mic size={16}/>
        {voice === "recording" ? "Finish recording" : voice === "processing" ? "Transcribing…" : voice === "opening" ? "Opening mic…" : "Record by voice"}</button></div>
      <textarea id="memory-body" value={draft.body} placeholder="Write or record what someone else needs to know." required rows={4} maxLength={2000} onChange={event => setDraft({...draft, body: event.target.value})}/>
      <label className="access"><input type="checkbox" checked={draft.shared} onChange={event => setDraft({...draft, shared: event.target.checked})}/> Share with the household</label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="memory-actions"><button className="secondary" type="button" disabled={busy || voice !== "ready"} onClick={() => setDraft(undefined)}>Cancel</button>
        <button className="primary" disabled={busy || voice !== "ready"}><Check size={16}/> {busy ? "Saving…" : "Save memory"}</button></div>
    </form>}
    <section className="archive-index" aria-label="Find a memory">
      <div className="filters"><label className="search"><Search size={18}/><input aria-label="Search memories" placeholder="Search memories" value={query} onChange={event => setQuery(event.target.value)}/></label>
        <select aria-label="Filter by author" value={author} onChange={event => setAuthor(event.target.value)}><option value="all">All contributors</option><option value="mother">Meera</option><option value="son">Arjun</option></select></div>
      <nav className="folder-tabs" aria-label="Memory folders"><a aria-current={!category ? "page" : undefined} href="#memories">All folders</a>
        {categories.map(value => <a key={value} aria-current={category === value ? "page" : undefined} href={archiveHref(value)}>{value}</a>)}</nav>
    </section>
    <div className="memory-grid">{visible.map(entry => {
      const Icon = folders[entry.category as keyof typeof folders]?.icon ?? FileText;
      return <article className="panel memory-card ticket-frame" data-folder={entry.category} data-selected={entry.id === recordId || undefined} key={entry.id}>
        <div className="memory-card-top">
          <div className="section-kicker"><Icon size={17}/> {entry.category}</div>
          <span className="memory-access" data-shared={entry.shared}>{entry.shared ? <Users size={13}/> : <LockKeyhole size={13}/>}
            {entry.shared ? "Shared" : "Private"}</span>
        </div>
        <h3>{entry.title}</h3><p>{entry.body}</p>
        <div className="memory-meta"><span>{entry.author_name}</span>
          {entry.author === role && <button className="quiet" aria-label={"Edit " + entry.title} disabled={Boolean(draft)} onClick={() => start(entry)}><PencilLine size={16}/> Edit</button>}</div>
      </article>;
    })}</div>
    {!visible.length && <p className="panel empty">No memories match these filters.</p>}
  </>;
}

export function Settings({role, preferences, save, hosted}: {role: Role; preferences: Preferences; save: (item: Preferences) => Promise<void>; hosted: boolean}) {
  const [draft, setDraft] = useState(preferences);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  return <>
    <PageHeading section="Your profile" title="Settings" icon={Settings2} detail={`Choose how Ghar Ki File listens and replies when you’re using ${role === "mother" ? "Meera’s" : "Arjun’s"} profile.`}/>
    <form className="panel newspaper-frame settings-form" onSubmit={async event => {
      event.preventDefault();
      setPending(true);
      try {await save(draft); setStatus("Preferences saved.");}
      catch (failure) {setStatus((failure as Error).message);}
      finally {setPending(false);}
    }}>
      <div className="settings-sheet">
        <div>
          <h2>Voice and playback</h2>
          <label>Recognition language<select value={draft.language} onChange={event => setDraft({...draft, language: event.target.value as Preferences["language"]})}>
            <option value="auto">Automatic · Hindi and English</option><option value="hi">Hindi</option><option value="en">English</option>
          </select></label>
          <label className="access"><input type="checkbox" checked={draft.auto_play} onChange={event => setDraft({...draft, auto_play: event.target.checked})}/> Play spoken replies automatically</label>
        </div>
        <aside className="playback-note" aria-label="Speech playback">
          <AudioLines size={22} aria-hidden="true"/>
          <p>{hosted ? "Voice replies use Google Cloud. Text and replay are available on each result." : "Voice replies use an offline device voice or the bundled local voice."}</p>
        </aside>
      </div>
      <div className="settings-actions">
        <button className="primary" disabled={pending}><Check size={16}/> {pending ? "Saving…" : "Save preferences"}</button>{status && <p role="status">{status}</p>}
      </div>
    </form>
  </>;
}
