import {useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from "react";
import {
  ArrowRight, AudioLines, BookOpen, CalendarClock, ChartNoAxesCombined, Check, CheckCircle2, Circle, CircleAlert, FileText,
  FolderOpen, HeartPulse, House, HousePlug, LayoutPanelTop, Mic, Minimize2, NotebookTabs, PencilLine, Plus, RotateCcw, Search, Settings2, Sprout, Users, Workflow, Wrench, Zap,
  type LucideIcon,
} from "lucide-react";
import {api, archiveHref, categories, type Member, type Memory, type Overview, type Preferences, type SpokenMemoryDraft, type VoiceLanguage} from "./client";
import {AccessPicker} from "./access-picker";
import {money} from "./evidence";
import {HandoverBoard} from "./handover";
import {MemoryReader, MemoryShelf} from "./memory-books";
import {MemoryRecords} from "./memory-records";
import {MetricCard} from "./metric-card";
import {GrassArt, HalftoneArt, KindredArt, MotionClip, SkyTearArt, SolarHouse} from "./motion-art";
import {MicrophoneBusy, record} from "./voice";
import {ConnectedSources, SourcePicker, SourceProof, type ReviewedSource} from "./memory-sources";

export const pages = [
  {id: "welcome", label: "Home", title: "Home", detail: "About Ghar Ki File", compact: "Home", icon: LayoutPanelTop},
  {id: "home", label: "Today", title: "Today", detail: "Household overview", compact: "Today", icon: House},
  {id: "ask", label: "Ask the file", title: "Ask the File / फ़ाइल से पूछें", detail: "Voice assistant", compact: "Ask", icon: AudioLines},
  {id: "memories", label: "Family memories", title: "Family Memories", detail: "& Archives", compact: "Memories", icon: BookOpen},
  {id: "accounts", label: "Cards and utilities", title: "Cards & Utilities", detail: "Linked household accounts", compact: "Utilities", icon: NotebookTabs},
  {id: "workflows", label: "Handovers", title: "Handovers", detail: "Tasks and shared records", compact: "Handovers", icon: Workflow},
  {id: "family", label: "Family workspace", title: "Family Workspace", detail: "Members & access", compact: "Family", icon: Users},
  {id: "settings", label: "Settings", title: "Settings", detail: "& Access", compact: "Settings", icon: Settings2},
  {id: "research", label: "Research and results", title: "Research & Results", detail: "Evidence and roadmap", compact: "Research", icon: ChartNoAxesCombined},
] as const;
export type Page = typeof pages[number]["id"];
type Step = {label: string; state: string};
type Navigate = (page: Page, example?: string, setup?: boolean) => void;
const exampleQuestion = "पुराने फ्लैट का बिजली बिल भर गया क्या?";
const folders = {
  Bills: {icon: Zap, title: "Bills & Utilities", detail: "Bijli, gas, broadband", cover: "weather"},
  Documents: {icon: FileText, title: "Documents & ID", detail: "Lease, registry, warranties", cover: "grid"},
  "Health & insurance": {icon: HeartPulse, title: "Health & Insurance", detail: "Mediclaim, cards, clinics", cover: "page"},
  "Home care": {icon: HousePlug, title: "Home & Property", detail: "Repairs, water, maintenance", cover: "shaping"},
  Routines: {icon: CalendarClock, title: "Routines & Kamkaj", detail: "Milk, plants, recycling", cover: "marks"},
  Contacts: {icon: NotebookTabs, title: "Family Contacts", detail: "Plumber, electrician, society", cover: "systems"},
};

export function PageHeading({section, title, detail, icon: Icon, action}: {
  section: string; title: string; detail: string; icon: LucideIcon; action?: ReactNode;
}) {
  return <header className="page-heading newspaper-frame">
    <div className="chronicle">
      <Sprout size={14} aria-hidden="true"/><span>Ghar Ki File <span aria-hidden="true">·</span> {section}</span>
    </div>
    <div className="edition-headline">
      <div><h1>{title}</h1><p>{detail}</p></div>
      {action ?? <span className="edition-mark" aria-hidden="true"><Icon size={30} strokeWidth={1.55}/></span>}
    </div>
  </header>;
}

function MemoryBooks({items, category = "", compact = false}: {items: Memory[]; category?: string; compact?: boolean}) {
  return <nav className={compact ? "bookcase bookcase-compact" : "bookcase"} aria-label="Memory collections">
    {categories.map(folder => {
      const {title, cover} = folders[folder];
      const count = items.filter(item => item.category === folder).length;
      return <a className="memory-book" key={folder} href={archiveHref(folder)} data-folder={folder}
        aria-current={category === folder ? "page" : undefined}>
        <span className="book-object">
          <span className="book-pages" aria-hidden="true"/>
          <span className="book-cover">
            <img src={"/motion/book-" + cover + ".webp"} alt="" loading={compact ? "lazy" : "eager"}/>
          </span>
        </span>
        <strong className="book-label">{title}</strong>
        <small>{count} {count === 1 ? "record" : "records"}</small>
      </a>;
    })}
  </nav>;
}

export function Home({memories, gap, cardShared, rechecked, navigate, startVoice, voiceDisabled}: {
  memories: Memory[]; gap: boolean; cardShared: boolean; rechecked: boolean;
  navigate: Navigate; startVoice: () => void; voiceDisabled: boolean;
}) {
  const [overview, setOverview] = useState<Overview>();
  const [overviewError, setOverviewError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    api<Overview>("overview").then(value => { if (active) setOverview(value); })
      .catch(failure => { if (active) setOverviewError(failure.message); });
    return () => { active = false; };
  }, [retry]);
  const updated = memories.filter(item => item.updated_at)
    .sort((first, second) => (second.updated_at ?? "").localeCompare(first.updated_at ?? ""));
  const recent = (updated.length ? updated : memories).slice(0, 3);
  const insuranceState = rechecked ? "Card checked" : cardShared ? "Card shared" : gap ? "Card requested" : "Ready to review";
  const recentCheck = overview?.accounts.filter(item => item.statement && item.checked_at)
    .sort((first, second) => (second.checked_at ?? "").localeCompare(first.checked_at ?? ""))[0];
  const featuredMemory = recent[0];
  return <div className="today-page">
    <div className="today-heading">
      <div className="today-date">
        <span lang="hi">आज</span>
        <time>{new Intl.DateTimeFormat("en-IN", {weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata"}).format(new Date())}</time>
      </div>
    </div>
    <section className="today-cover" aria-labelledby="today-title">
      <div className="today-cover-copy">
        <h1 id="today-title">Home, in good hands.</h1>
        <p>Bills, paperwork and the things only your family knows. Keep them together and pass them on when someone else needs to take over.</p>
        <div className="today-actions">
          <button className="primary" onClick={startVoice} disabled={voiceDisabled} aria-label="Ask the file by voice"><Mic size={18}/> Ask the file</button>
          <a className="secondary" href="#memories/new"><Plus size={18}/> Add a memory</a>
        </div>
        <button className="today-example" onClick={() => navigate("ask", exampleQuestion)}>
          <span lang="hi">{exampleQuestion}</span><ArrowRight size={15} aria-hidden="true"/>
        </button>
      </div>
      <SolarHouse/>
    </section>
    <section className="today-brief" aria-labelledby="today-pick-up">
      <div className="section-heading"><h2 id="today-pick-up">Pick up today</h2>
        {overview?.open_responsibilities ? <a href="#family">
          {overview.open_responsibilities} {overview.open_responsibilities === 1 ? "responsibility" : "responsibilities"} assigned to you <ArrowRight size={15}/>
        </a> : <a href="#workflows">{overview?.open_handovers ? `${overview.open_handovers} handovers assigned to you` : "Open handovers"} <ArrowRight size={15}/></a>}
      </div>
      {overviewError && <p className="notice error" role="alert">{overviewError} <button className="quiet" onClick={() => {
        setOverviewError(""); setRetry(value => value + 1);
      }}>Retry</button></p>}
      <div className="metric-grid">
        <MetricCard visual="connections" eyebrow="Bills & utilities" title="Linked accounts" icon={<Zap size={16}/>}
          figure={overview ? String(overview.accounts.length) : "—"} caption={recentCheck?.statement ? <>
            <span>{recentCheck.property || recentCheck.name} · {recentCheck.kind}</span>
            <small>{money.format(recentCheck.statement.amount)} · {recentCheck.statement.code === "unconfirmed"
              ? "Payment unconfirmed" : recentCheck.statement.status} at last check</small>
          </> : <span>Accounts available to this profile</span>}>
          <a className="metric-action" href={recentCheck ? "#accounts/" + recentCheck.id : "#accounts"}>Review accounts <ArrowRight size={15}/></a>
        </MetricCard>
        <MetricCard visual="dial" eyebrow="Health & insurance" title="Insurance handover" icon={<HeartPulse size={16}/>}
          figure={rechecked ? "3/3" : cardShared ? "2/3" : gap ? "1/3" : "0/3"}
          caption={<><span>{insuranceState}</span><small>Request, share and recheck the card</small></>}>
          <a className="metric-action" href="#workflows/insurance">Open insurance handover <ArrowRight size={15}/></a>
        </MetricCard>
        <MetricCard visual="window" eyebrow="Family archive" title="Household memories" icon={<BookOpen size={16}/>}
          figure={String(memories.length)}
          caption={<><span>Records available to this profile</span>{featuredMemory && <small>{featuredMemory.title}</small>}</>}>
          <a className="metric-action" href={featuredMemory ? archiveHref(featuredMemory.category, featuredMemory.id) : "#memories"}>
            {featuredMemory ? "Open memory" : "Open archive"} <ArrowRight size={15}/>
          </a>
        </MetricCard>
      </div>
    </section>
    <div className="today-library">
      <section aria-labelledby="today-shelf">
        <div className="section-heading"><h2 id="today-shelf">The family bookshelf</h2><a href="#memories">View library <ArrowRight size={15}/></a></div>
        <MemoryBooks items={memories} compact/>
      </section>
      <section aria-labelledby="today-memories">
        <div className="section-heading"><h2 id="today-memories">{updated.length ? "Recently updated" : "From the archive"}</h2></div>
        <div className="today-editorial-list">
          {recent.length ? recent.map(item => <a key={item.id} href={archiveHref(item.category, item.id)}>
            <span><strong>{item.title}</strong><small>{item.author_name} · {item.category}</small></span><ArrowRight size={15} aria-hidden="true"/>
          </a>) : <p>Your saved memories will appear here.</p>}
        </div>
      </section>
    </div>
    <a className="today-research panel newspaper-frame" href="#research"><span><strong>Research &amp; results</strong>
      <small>See the evidence behind the household workspace.</small></span><ArrowRight size={22}/></a>
  </div>;
}

export function Progress({steps, label = "Workflow activity", compact = false}: {
  steps: Step[]; label?: string; compact?: boolean;
}) {
  return <ol className={compact ? "flow-steps flow-compact" : "flow-steps"} aria-label={label}>{steps.map(({label, state}) =>
    <li key={label} data-state={state}>
      {state === "done" ? <CheckCircle2 size={18}/> : state === "running" ? <span className="spinner"/> : state === "blocked" ? <CircleAlert size={18}/> : <Circle size={18}/>}
      <span>{label}</span><small>{state === "blocked" ? "Needs attention" : state === "running" ? "In progress" : state === "done" ? "Done" : "Waiting"}</small>
    </li>
  )}</ol>;
}

export function Workflows({person, members, navigate}: {person: string; members: Member[]; navigate: Navigate}) {
  const gust = useRef<number | null>(null);
  return <>
    <div className="handover-cover newspaper-frame">
      <PageHeading section="Household handovers" title="Handovers" icon={Workflow} detail="Take over a bill, find paperwork, or pass on the instructions that keep home running."/>
      <SkyTearArt/>
    </div>
    <HandoverBoard key={person} person={person} members={members}/>
    <section className="handover-landscape panel newspaper-frame" aria-label="Household routines">
      <GrassArt gust={gust}/>
      <div><h2>Pass on a home routine</h2>
      <a className="secondary" href={archiveHref("Routines")}>Open household routines <ArrowRight size={16}/></a></div>
    </section>
    <section className="panel newspaper-frame workflow-guide" aria-labelledby="workflow-guide-title">
      <h2 id="workflow-guide-title">How a handover works</h2>
      <KindredArt/>
      <div className="handover-explainer">
        <ol className="handover-preview">
          <li><span className="guide-icon"><Search size={21}/></span><div><h3>Find the record</h3><p>Look up what the family has shared.</p></div></li>
          <li><span className="guide-icon"><CheckCircle2 size={21}/></span><div><h3>Check the details</h3><p>Compare dates, accounts or card expiry.</p></div></li>
          <li><span className="guide-icon"><Users size={21}/></span><div><h3>Pass it on</h3><p>Share the current record or leave a next step.</p></div></li>
        </ol>
        <MotionClip clip="ai-runtime"/>
      </div>
    </section>
    <div className="section-heading"><h2>Open a workflow</h2></div>
    <div className="entry-grid workflow-index">
      <article className="panel entry featured-workflow"><span className="entry-icon"><HeartPulse size={20}/></span><div>
        <h3>Hand over an insurance card</h3><p>Follow Arjun and Meera through checking an expired card, requesting a replacement, and sharing the current card.</p>
      </div><a className="primary" href="#workflows/insurance">Open insurance handover <ArrowRight size={16}/></a></article>
      <article className="panel entry"><span className="entry-icon"><Zap size={20}/></span><h3>Check a bill</h3><p>Identify the property, check the demo biller and compare account endings and billing months.</p><button className="quiet" onClick={() => navigate("ask", "Was the old flat electricity bill paid?")}>Open bill check <ArrowRight size={16}/></button></article>
      <article className="panel entry">
        <span className="entry-icon"><FolderOpen size={20}/></span><h3>Locate a document</h3><p>Search family memories you can access for the folder, cupboard or person that has the document.</p><button className="quiet" onClick={() => navigate("ask", "Where is the lease?")}>Open document lookup <ArrowRight size={16}/></button>
      </article>
      <article className="panel entry"><span className="entry-icon"><Wrench size={20}/></span><h3>Hand over a home task</h3><p>Find instructions for things like shutting off the water or looking after the plants.</p><button className="quiet" onClick={() => navigate("ask", "Where is the water valve?")}>Open home-care lookup <ArrowRight size={16}/></button></article>
      <article className="panel entry">
        <span className="entry-icon"><PencilLine size={20}/></span><h3>Leave a linked instruction</h3><p>Record a bill instruction, link the property, and choose who can see it.</p><button className="quiet" onClick={() => navigate("ask", undefined, true)}>Open instruction setup <ArrowRight size={16}/></button>
      </article>
    </div>
  </>;
}

export function Memories({items, role, authorName, members, category, recordId, compose, index, preparation, save}: {
  items: Memory[]; role: string; authorName: string; members: Member[]; category: string; recordId: string; compose: boolean; index: boolean;
  save: (item: Memory) => Promise<Memory | undefined>;
  preparation?: {reply_id: string; memory_draft?: SpokenMemoryDraft};
}) {
  const [query, setQuery] = useState("");
  const [author, setAuthor] = useState("all");
  const [draft, setDraft] = useState<Memory>();
  const [reviewed, setReviewed] = useState<ReviewedSource[]>([]);
  const [importNotice, setImportNotice] = useState("");
  const [pendingPreparation, setPendingPreparation] = useState<SpokenMemoryDraft>();
  const lastPreparation = useRef("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [voice, setVoice] = useState<"ready" | "opening" | "recording" | "processing">("ready");
  const stop = useRef<(() => Promise<Blob>) | undefined>(undefined);
  const voiceAttempt = useRef(0);
  const timeout = useRef<number | undefined>(undefined);
  const mounted = useRef(true);
  const editorTitle = useRef<HTMLHeadingElement>(null);
  const [expanded, setExpanded] = useState(false);
  const room = useRef<HTMLDialogElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const restoreRoomFocus = useRef(false);
  const shelfSelection = useRef<string>("Health & insurance");
  const editing = Boolean(draft);
  useLayoutEffect(() => {
    const dialog = room.current;
    if (expanded && dialog) {
      dialog.showModal();
      return () => dialog.close();
    }
    if (restoreRoomFocus.current) {
      restoreRoomFocus.current = false;
      expandButton.current?.focus({preventScroll: true});
    }
  }, [expanded]);
  useEffect(() => {
    if (!editing) return;
    editorTitle.current?.scrollIntoView({block: "start"});
    editorTitle.current?.focus({preventScroll: true});
  }, [editing, expanded]);
  useEffect(() => {
    setQuery("");
    setAuthor("all");
  }, [category, index]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(timeout.current);
      if (stop.current) void stop.current();
    };
  }, []);
  function start(entry?: Memory, spoken?: SpokenMemoryDraft) {
    setError("");
    setSaved("");
    setImportNotice("");
    setReviewed([]);
    setPendingPreparation(undefined);
    setDraft(entry ?? {id: "", title: spoken?.title ?? "", category: categories.find(value => value === category) ?? "Home care",
      author: role, author_name: authorName, shared: false, body: spoken?.body ?? "", updated_at: null});
  }
  useEffect(() => {
    if (compose && !preparation?.memory_draft) start();
  }, [compose]);
  useEffect(() => {
    const spoken = preparation?.memory_draft;
    if (!compose || !spoken || preparation.reply_id === lastPreparation.current) return;
    lastPreparation.current = preparation.reply_id;
    if (draft?.title || draft?.body || reviewed.length) setPendingPreparation(spoken);
    else start(undefined, spoken);
  }, [compose, preparation]);
  async function finish() {
    const action = stop.current;
    if (!action) return;
    stop.current = undefined;
    window.clearTimeout(timeout.current);
    setVoice("processing");
    try {
      const {text} = await api<{text: string}>("transcribe?purpose=memory", await action());
      setDraft(current => current ? {...current, body: [current.body, text].filter(Boolean).join("\n").slice(0, 2000)} : current);
    } catch (failure) {setError((failure as Error).message);}
    finally {setVoice("ready");}
  }
  async function recordMemory() {
    if (voice === "recording") return finish();
    if (voice === "opening") {
      voiceAttempt.current++;
      window.clearTimeout(timeout.current);
      setVoice("ready");
      return;
    }
    const attempt = ++voiceAttempt.current;
    setError("");
    setVoice("opening");
    timeout.current = window.setTimeout(() => {
      voiceAttempt.current++;
      setVoice("ready");
      setError("Microphone access is taking longer than expected. Try again or type your memory.");
    }, 12000);
    try {
      const stopRecording = await record(() => {});
      if (!mounted.current || attempt !== voiceAttempt.current) {
        await stopRecording();
        return;
      }
      window.clearTimeout(timeout.current);
      stop.current = stopRecording;
      setVoice("recording");
      timeout.current = window.setTimeout(() => void finish(), 19800);
    } catch (error) {
      if (!mounted.current || attempt !== voiceAttempt.current) return;
      window.clearTimeout(timeout.current);
      setError(error instanceof MicrophoneBusy ? error.message : "Microphone unavailable. Try again or type your memory.");
      setVoice("ready");
    }
  }
  async function saveDraft() {
    if (!draft || busy) return;
    setBusy(true);
    setError("");
    try {
      const savedMemory = await save({...draft, source_selections: reviewed.map(source => ({
        draft_id: source.draft.id, excerpt_ids: source.selected,
      }))});
      setDraft(undefined);
      setSaved("Memory saved in the family file.");
      if (savedMemory) window.location.hash = archiveHref(savedMemory.category, savedMemory.id);
    } catch (failure) {setError((failure as Error).message);}
    finally {setBusy(false);}
  }
  const visible = useMemo(() => {
    const search = query.toLowerCase().trim();
    return items.filter(item => (author === "all" || item.author === author) &&
      `${item.title} ${item.body} ${item.author_name} ${item.category} ${item.hindi ?? ""}`.toLowerCase().includes(search));
  }, [items, author, query]);
  const books = useMemo(() => categories.map(key => ({
    key, title: folders[key].title, icon: folders[key].icon, chapters: items.filter(entry => entry.category === key),
  })), [items]);
  const book = books.find(item => item.key === category);
  useLayoutEffect(() => {
    if (book) shelfSelection.current = book.key;
  }, [book]);
  useLayoutEffect(() => {
    if (room.current) room.current.scrollTop = 0;
  }, [category, index]);
  const expand = expanded ? undefined : {button: expandButton, open: () => setExpanded(true)};
  function closeRoom() {
    restoreRoomFocus.current = true;
    setExpanded(false);
  }
  const contents = <>
    {saved && <p className="inline-notice" role="status">{saved}</p>}
    {draft && <form className="panel newspaper-frame memory-editor" onSubmit={event => {event.preventDefault(); void saveDraft();}}>
      <div className="memory-editor-title">
        <h2 ref={editorTitle} tabIndex={-1}>{draft.id ? "Edit memory" : "Add a memory"}</h2>
        <p>{draft.author_name} · {draft.access?.mode === "selected" ? "Selected members" : draft.shared ? "Shared with household" : "Private"}</p>
      </div>
      <SourcePicker sources={reviewed} disabled={busy || voice !== "ready"}
        remaining={3 - (draft.remove_proof ? 0 : draft.sources?.length ?? 0)}
        remove={id => setReviewed(reviews => reviews.filter(source => source.draft.id !== id))}
        add={source => {
          const claims = source.draft.claims.filter(claim => claim.evidence_ids.every(id => source.selected.includes(id)));
          const body = (claims.length ? claims.map(claim => claim.text)
            : source.draft.excerpts.filter(item => source.selected.includes(item.id)).map(item => item.quote)).join("\n");
          setReviewed(reviews => [...reviews, source]);
          setDraft(current => current && {...current, title: current.title || source.draft.title,
            category: current.title ? current.category : source.draft.category,
            body: [current.body, body].filter(Boolean).join("\n\n").slice(0, 2000)});
          setImportNotice("Source attached. Review the details and sharing choice before saving.");
        }}/>
      {draft.sources?.length ? <div>
        {!draft.remove_proof && <SourceProof memory={draft}/>}
        <button type="button" className="quiet" onClick={() => setDraft({...draft, remove_proof: !draft.remove_proof})}>
          {draft.remove_proof ? "Keep existing excerpts" : "Remove existing excerpts on save"}
        </button>
      </div> : null}
      {importNotice && <p className="inline-notice" role="status">{importNotice}</p>}
      {pendingPreparation && <div className="inline-notice">
        <p>Mitra prepared another memory. Your current edits are still here.</p>
        <button type="button" className="secondary" onClick={() => start(undefined, pendingPreparation)}>Use Mitra’s draft</button>
      </div>}
      <div className="editor-fields"><label>Title<input value={draft.title} maxLength={90} required onChange={event => setDraft({...draft, title: event.target.value})}/></label>
        <label>Folder<select value={draft.category} onChange={event => setDraft({...draft, category: event.target.value})}>{categories.map(value => <option key={value}>{value}</option>)}</select></label></div>
      <div className="memory-label"><label htmlFor="memory-body">Details</label><button className="quiet" type="button" disabled={voice === "processing"} onClick={recordMemory}><Mic size={16}/>
        {voice === "recording" ? "Finish recording" : voice === "processing" ? "Transcribing…" : voice === "opening" ? "Cancel opening microphone" : "Record by voice"}</button></div>
      <textarea id="memory-body" value={draft.body} placeholder="Write or dictate what someone else needs to know." required rows={6} maxLength={2000} onChange={event => setDraft({...draft, body: event.target.value})}/>
      <small className="dictation-note">Record by voice uses the configured speech service. For Wispr Flow dictation, focus Details and use your Flow shortcut.</small>
      <div className="memory-sharing">
        <AccessPicker members={members} exclude={role} value={draft.access ?? {mode: draft.shared ? "everyone" : "private", recipients: []}}
          onChange={access => setDraft({...draft, access, shared: access.mode !== "private"})}/>
        {Boolean(reviewed.length || (!draft.remove_proof && draft.sources?.length)) && <label className="access source-share-proof">
          <input type="checkbox" checked={Boolean(draft.share_proof)} onChange={event => setDraft({...draft, share_proof: event.target.checked})}/>
          Include source excerpts when sharing this memory
        </label>}
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="memory-actions"><button className="secondary" type="button" disabled={busy || voice !== "ready"} onClick={() => setDraft(undefined)}>Cancel</button>
        <button className="primary" disabled={busy || voice !== "ready" || (draft.access?.mode === "selected" && !draft.access.recipients.length)}><Check size={16}/> {busy ? "Saving…" : draft.shared ? "Save and share memory" : "Save memory"}</button></div>
    </form>}
    {book && <MemoryReader key={book.key} book={book} books={books} recordId={recordId} role={role}
      editing={editing} edit={start} onAdd={() => start()} expand={expand}/>}
    {!book && !index && <MemoryShelf books={books} total={items.length} query={query} onQuery={setQuery}
      matches={visible} onAdd={() => { if (!draft) start(); }} expand={expand} expanded={expanded} selection={shelfSelection}/>}
    {index && <section className="memory-lab" aria-labelledby="memory-records-heading">
      <header className="memory-lab-header">
        <h1 id="memory-records-heading"><em>All</em> records</h1>
        <div className="memory-lab-header-actions">
          <button type="button" className="memory-lab-button" data-tone="light" onClick={() => start()} disabled={Boolean(draft)}>
            <Plus size={15}/> Add a memory
          </button>
          <a className="memory-lab-button" href="#memories">Back to bookshelf <ArrowRight size={15}/></a>
        </div>
      </header>
      <div className="memory-lab-tools">
        <label className="search"><Search size={18}/><input aria-label="Search memories" placeholder="Search memories"
          value={query} onChange={event => setQuery(event.target.value)}/></label>
        <select aria-label="Filter by author" value={author} onChange={event => setAuthor(event.target.value)}>
          <option value="all">All contributors</option>
          {members.filter(member => items.some(item => item.author === member.id))
            .map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
        <span className="memory-lab-count" role="status">{visible.length} {visible.length === 1 ? "record" : "records"}</span>
      </div>
      <MemoryRecords entries={visible} recordId={recordId} role={role} icons={folders} editing={editing} edit={start}/>
      {!visible.length && <p className="memory-lab-empty">No memories match these filters.</p>}
    </section>}
  </>;
  if (!expanded) return contents;
  return <dialog className="folio-room-dialog" ref={room} aria-labelledby="folio-room-dialog-title" data-view={book || index || editing ? "reading" : "shelf"}
    onCancel={event => { event.preventDefault(); closeRoom(); }}>
    <header className="folio-room-toolbar">
      <div id="folio-room-dialog-title"><BookOpen size={19} aria-hidden="true"/> Family archive</div>
      <button type="button" className="secondary" onClick={closeRoom}><Minimize2 size={16}/> Exit room</button>
    </header>
    <div className="folio-room-content">{contents}</div>
  </dialog>;
}

export function Settings({name, preferences, save, hosted, live, liveLanguages, onReset}: {
  name: string; preferences: Preferences; save: (item: Preferences) => Promise<void>;
  hosted: boolean; live: boolean; liveLanguages: VoiceLanguage[]; onReset?: () => void;
}) {
  const [draft, setDraft] = useState(preferences);
  useEffect(() => setDraft(preferences), [preferences]);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  return <>
    <PageHeading section="Your profile" title="Settings" icon={Settings2} detail={`Choose how Ghar Ki File listens and replies when you’re using ${name}’s profile.`}/>
    <form className="panel newspaper-frame settings-form" onSubmit={async event => {
      event.preventDefault();
      setPending(true);
      try {await save(draft); setStatus("Preferences saved.");}
      catch (failure) {setStatus((failure as Error).message);}
      finally {setPending(false);}
    }}>
      <div className="settings-sheet">
        <div>
          <h2>Voice &amp; Language</h2>
          {!!liveLanguages.length && <label>Live conversation language<select value={draft.live_language ?? "auto"}
            onChange={event => setDraft({...draft, live_language: event.target.value})}>
            {liveLanguages.map(language => <option key={language.code} value={language.code}>{language.label}</option>)}
          </select></label>}
          <label>Recording language<select value={draft.language} onChange={event => setDraft({...draft, language: event.target.value as Preferences["language"]})}>
            <option value="auto">Automatic · Hindi and English</option><option value="hi">Hindi</option><option value="en">English</option>
          </select></label>
          {live && <p className="dictation-note">Choose a Live language if automatic detection mixes up languages. Start a new conversation after saving.</p>}
          <label className="access"><input type="checkbox" checked={draft.auto_play} onChange={event => setDraft({...draft, auto_play: event.target.checked})}/> Play spoken replies automatically</label>
        </div>
        <aside className="playback-note" aria-label="Speech playback">
          <MotionClip clip="signal-id"/>
          <p><strong>{live ? "Google Live conversation" : hosted ? "Google Cloud recording" : "Bundled Whisper recording"}</strong></p>
          <p>{live ? "Spoken replies stream from Gemini Live." : hosted ? "Text and replay are available on each result." : "Replies use an offline device voice or the bundled local voice."}</p>
        </aside>
      </div>
      <div className="settings-actions">
        <button className="primary" disabled={pending}><Check size={16}/> {pending ? "Saving…" : "Save preferences"}</button>{status && <p role="status">{status}</p>}
      </div>
    </form>
    <div className="settings-management">
      <section className="panel newspaper-frame"><h2>Household &amp; Access</h2>
        <p>Active profile <strong>{name}</strong>.</p>
        <a href="#family">Open the Family Workspace <ArrowRight size={15}/></a></section>
      {onReset && <section className="panel newspaper-frame"><h2>Demo Data</h2>
        <p>Reset this browser’s fictional household to its starting records and preferences.</p>
        <button className="secondary" type="button" onClick={onReset}><RotateCcw size={17}/> Reset sample</button></section>}
    </div>
    <ConnectedSources/>
    <section className="household-help" aria-labelledby="household-help-title">
      <HalftoneArt/>
      <div className="household-help-content">
        <h2 id="household-help-title">Using the household file</h2>
        <details name="household-help">
          <summary>Who can see a memory?</summary>
          <p>Keep a memory private, share it with selected members, or give the whole household access.</p>
        </details>
        <details name="household-help">
          <summary>What does a bill check verify?</summary>
          <p>The demo compares the linked account and billing month against the sample receipt. Ghar Ki File does not pay the bill.</p>
        </details>
        <details name="household-help">
          <summary>What if I can’t use the microphone?</summary>
          <p>Type into the question field on Ask the File. You can still check bills, find paperwork, and ask about household routines.</p>
        </details>
      </div>
    </section>
  </>;
}
