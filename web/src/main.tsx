import {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import {
  ArrowRight, AudioLines, BookMarked, Check, ChevronRight, FileText, LockKeyhole,
  Mic, Plus, ReceiptIndianRupee, ReceiptText, RotateCcw, Sprout, Square, Volume2,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "@fontsource/dm-serif-text";
import "@fontsource-variable/noto-sans-devanagari";
import {record} from "./voice";
import {api, archiveHref, INSURANCE_QUESTION, type Memory, type Preferences} from "./client";
import {Footer} from "./footer";
import {InsuranceEvidence, InsuranceHandover, type InsuranceCard} from "./insurance";
import {Masthead} from "./masthead";
import {Accounts, Home, Memories, PageHeading, pages, type Page, Progress, Settings, Workflows} from "./workspace";
import "./style.css";

type Role = "mother" | "son";
type Account = {id: string; name: string; ending: string};
type Bill = {kind: string; property: string; account: string; period: string; amount: number; source: string; status: string};
type Household = {
  person: Role; scenario: string; accounts: Account[]; notes: Record<string, {text: string; shared: boolean}>;
  cards: InsuranceCard[]; gap: boolean; insurance_shared: boolean; insurance_rechecked: boolean;
};
type Draft = {id: string; text: string; account: string | null};
type Answer = {
  title: string; lines: string[]; speech: string; language: "hi" | "en"; code: string;
  reply_id: string; checked_at?: string; instruction?: string; records?: Bill[]; cards?: InsuranceCard[];
  next_action?: string; memories?: Memory[]; steps?: {label: string; state: string}[]; choices?: string[]; draft?: Draft;
};
type Phase = "ready" | "opening" | "recording" | "transcribing" | "checking";
const QUESTION = "Where are the household documents?";
const INSTRUCTION = "पुराने फ्लैट की रसीद में खाते के आख़िरी चार अंक और बिल का महीना मिला लेना।";
const BARS = [6, 14, 9, 27, 19, 36, 17, 44, 25, 51, 28, 63, 36, 50, 26, 39, 23, 31, 15, 23, 12, 16, 6];
const money = new Intl.NumberFormat("en-IN", {style: "currency", currency: "INR", maximumFractionDigits: 0});
const shortcuts = [
  {id: "documents", href: archiveHref("Documents"), label: "Documents", title: "Documents", detail: "Lease, registry & ID", icon: FileText},
  {id: "bills", href: archiveHref("Bills"), label: "Bills and utilities", title: "Bills & Utilities", detail: "Receipts & records", icon: ReceiptIndianRupee},
  {id: "accounts", href: "#accounts", label: "Bahi Khata", title: "Bahi Khata", detail: "(Accounts)", icon: BookMarked},
] as const;

function locationPage() {
  const [name, folder, record] = window.location.hash.slice(1).split("/");
  const page = name === "accounts" ? name : pages.find(item => item.id === name)?.id ?? "home";
  let category = "";
  let recordId = "";
  try {
    category = decodeURIComponent(folder ?? "");
    recordId = decodeURIComponent(record ?? "");
  } catch { /* Ignore an invalid route fragment. */ }
  return {page, category, recordId, insurance: page === "workflows" && category === "insurance"};
}

function offlineVoice(language: string) {
  return window.speechSynthesis?.getVoices().find(voice =>
    voice.localService && voice.lang.toLowerCase().startsWith(language));
}

function ReceiptCard({bill, differs}: {bill: Bill; differs: boolean}) {
  return <article className="receipt">
    <div className="receipt-label"><ReceiptText size={18}/> {bill.kind} <span className="receipt-status">{bill.status}</span></div>
    <h4>{bill.property}</h4>
    <dl>
      <dt>Account ending</dt><dd className={differs ? "emphasis" : ""}>{bill.account.slice(-4)}</dd>
      <dt>Billing month</dt><dd>{new Date(bill.period + "-01T12:00:00").toLocaleDateString("en-IN", {month: "long", year: "numeric"})}</dd>
      <dt>Amount</dt><dd>{money.format(bill.amount)}</dd>
    </dl>
    <small>{bill.source}</small>
  </article>;
}

function App() {
  const [route, setRoute] = useState(locationPage);
  const [home, setHome] = useState<Household>();
  const [memories, setMemories] = useState<Memory[]>([]);
  const [preferences, setPreferences] = useState<Preferences>();
  const [voiceTiming, setVoiceTiming] = useState<{seconds: number; engine: string}>();
  const [cloudTranscription, setCloudTranscription] = useState(false);
  const [hosted, setHosted] = useState(false);
  const [mode, setMode] = useState<"check" | "setup">("check");
  const [phase, setPhase] = useState<Phase>("ready");
  const [volume, setVolume] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [answer, setAnswer] = useState<Answer>();
  const [draft, setDraft] = useState<Draft>();
  const [account, setAccount] = useState("");
  const [share, setShare] = useState(false);
  const [audioSource, setAudioSource] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const stop = useRef<(() => Promise<Blob>) | undefined>(undefined);
  const captureAttempt = useRef(0);
  const cutoff = useRef<number | undefined>(undefined);
  const player = useRef<HTMLAudioElement>(null);
  const micButton = useRef<HTMLButtonElement>(null);
  const transcriptField = useRef<HTMLTextAreaElement>(null);
  const focusAfterVoiceStart = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const resultPanel = useRef<HTMLElement>(null);

  useEffect(() => {
    api<Household>("household").then(value => {
      setHome(value);
      return refreshProfile();
    }).catch(error => setFailure(error.message));
    api<{hosted: boolean; cloud_transcription: boolean}>("voice").then(value => {
      setHosted(value.hosted);
      setCloudTranscription(value.cloud_transcription);
    }).catch(() => {});
    window.speechSynthesis?.getVoices();
    const updateRoute = () => {
      const next = locationPage();
      if (next.page !== "ask") {
        captureAttempt.current++;
        focusAfterVoiceStart.current = false;
        window.speechSynthesis?.cancel();
        player.current?.pause();
        if (stop.current) {
          const finish = stop.current;
          stop.current = undefined;
          window.clearTimeout(cutoff.current);
          void finish();
        }
        setPhase(current => current === "opening" || current === "recording" ? "ready" : current);
        setVolume(0);
      }
      setRoute(next);
      window.scrollTo({top: 0, behavior: "instant"});
    };
    window.addEventListener("hashchange", updateRoute);
    return () => window.removeEventListener("hashchange", updateRoute);
  }, []);

  useEffect(() => {
    if (route.page !== "ask" || !focusAfterVoiceStart.current) return;
    const target = phase === "recording" ? micButton.current : phase === "ready" ? transcriptField.current : null;
    if (!target) return;
    target.focus({preventScroll: true});
    focusAfterVoiceStart.current = false;
  }, [route.page, phase]);

  async function refreshProfile() {
    const [nextMemories, nextPreferences] = await Promise.all([
      api<Memory[]>("memories"), api<Preferences>("preferences"),
    ]);
    setMemories(nextMemories);
    setPreferences(nextPreferences);
  }

  function navigate(page: Page, example?: string, setup = false) {
    if (phase !== "ready") return;
    if (page === "ask") {
      resetVoice();
      setMode(setup ? "setup" : "check");
      if (example) setTranscript(example);
    }
    window.location.hash = page;
    window.scrollTo({top: 0});
  }

  function stopSpeech() {
    window.speechSynthesis?.cancel();
    player.current?.pause();
    setSpeaking(false);
  }

  function play(reply: Answer) {
    stopSpeech();
    const voice = hosted ? undefined : offlineVoice(reply.language);
    if (voice) {
      setAudioSource("");
      const utterance = new SpeechSynthesisUtterance(reply.speech);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = 0.92;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = event => {
        setSpeaking(false);
        if (event.error !== "interrupted" && event.error !== "canceled") {
          useServerAudio(reply.reply_id);
        }
      };
      window.speechSynthesis.speak(utterance);
      return;
    }
    useServerAudio(reply.reply_id);
  }

  function useServerAudio(id: string, fallback = false) {
    const url = "/api/electricity/replies/" + id + (fallback ? "?local=true" : "");
    setAudioSource(url);
    const audio = player.current;
    if (audio) {
      if (audio.getAttribute("src") === url) audio.currentTime = 0;
      else audio.src = url;
      audio.play().catch(() => {});
    }
  }

  function resetVoice() {
    stopSpeech();
    setAudioSource("");
    setAnswer(undefined);
    setDraft(undefined);
    setVoiceTiming(undefined);
    setTranscript("");
    setFailure("");
    setNotice("");
  }

  async function updateHome(path: string, message = "", data: object = {}) {
    if (phase !== "ready") return;
    setPhase("checking");
    resetVoice();
    try {
      setHome(await api<Household>(path, data));
      await refreshProfile();
      setNotice(message);
      return true;
    } catch (error) {
      setFailure((error as Error).message);
    } finally {
      setPhase("ready");
    }
  }

  async function process(text: string, task = mode) {
    if (!text.trim()) {
      setFailure("Say or type something to continue.");
      setPhase("ready");
      return;
    }
    stopSpeech();
    setAudioSource("");
    setPhase("checking");
    setFailure("");
    setNotice("");
    try {
      const result = await api<Answer>(task === "setup" ? "electricity/draft" : "household/check", {text});
      setAnswer(result);
      if (result.code === "card" && home?.person === "son") {
        setHome({...home, insurance_rechecked: true});
      }
      if (result.draft) {
        setDraft(result.draft);
        setAccount(result.draft.account ?? "");
        setShare(result.draft.account ? Boolean(home?.notes[result.draft.account]?.shared) : false);
      }
      if (preferences?.auto_play !== false) play(result);
      if (matchMedia("(max-width: 790px)").matches) {
        window.requestAnimationFrame(() => resultPanel.current?.scrollIntoView({
          block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        }));
      }
    } catch (error) {
      setFailure((error as Error).message);
    } finally {
      setPhase("ready");
    }
  }

  async function finishRecording(task = mode) {
    const finish = stop.current;
    if (!finish) return;
    stop.current = undefined;
    window.clearTimeout(cutoff.current);
    setPhase("transcribing");
    setVolume(0);
    try {
      const startedAt = performance.now();
      const result = await api<{text: string; engine: string}>("transcribe", await finish());
      setVoiceTiming({seconds: (performance.now() - startedAt) / 1000, engine: result.engine});
      setTranscript(result.text);
      await process(result.text, task);
    } catch (error) {
      setFailure((error as Error).message);
      setPhase("ready");
    }
  }

  async function startRecording(task = mode) {
    if (phase !== "ready") return;
    const attempt = ++captureAttempt.current;
    resetVoice();
    setPhase("opening");
    try {
      const finish = await record(level => {
        if (attempt === captureAttempt.current) setVolume(level);
      });
      if (attempt !== captureAttempt.current || locationPage().page !== "ask") {
        await finish();
        return;
      }
      stop.current = finish;
      setPhase("recording");
      cutoff.current = window.setTimeout(() => { void finishRecording(task); }, 19800);
    } catch {
      if (attempt !== captureAttempt.current) return;
      setFailure("The mic is unavailable. Allow microphone access in your browser and try again, or type below.");
      setPhase("ready");
    }
  }

  function startHomeVoice() {
    if (!home || phase !== "ready") return;
    setMode("check");
    focusAfterVoiceStart.current = true;
    window.location.hash = "ask";
    void startRecording("check");
  }

  async function save() {
    if (phase !== "ready" || !draft || !account || !transcript.trim()) return;
    setPhase("checking");
    setFailure("");
    try {
      setHome(await api<Household>("electricity/save", {
        draft_id: draft.id, account, shared: share, text: transcript,
      }));
      resetVoice();
      setNotice(share ? "Instruction saved and shared with Arjun." : "Instruction saved in Meera’s file.");
    } catch (error) {
      setFailure((error as Error).message);
    } finally {
      setPhase("ready");
    }
  }

  const meera = home?.person === "mother";
  const selected = home?.accounts.find(item => item.id === account);
  const visibleNotes = home?.accounts.filter(item => home.notes[item.id]) ?? [];
  const status = {
    ready: speaking ? "Speaking · replay anytime" : "Tap to speak",
    opening: "Opening the microphone…",
    recording: "Listening · tap to finish",
    transcribing: "Turning your speech into text…",
    checking: "Checking the household file…",
  }[phase];
  const busy = phase !== "ready";
  const activePage = route.page === "memories" && ["Bills", "Documents"].includes(route.category)
    ? route.category.toLowerCase() : route.page;
  const navLinks = [
    ...pages.slice(0, 4).map(page => ({...page, href: "#" + page.id})),
    ...shortcuts.map(link => ({...link, compact: ""})),
    {...pages[4], href: "#settings"},
  ];
  const capturing = phase === "opening" || phase === "recording";
  const worksheetSteps = [
    {label: "Record", state: capturing ? "running" : (phase === "transcribing" || voiceTiming) ? "done" : "waiting"},
    {label: "Transcribe", state: phase === "transcribing" ? "running" : voiceTiming ? "done" : "waiting"},
    {label: mode === "setup" ? "Find account" : "Look up", state: phase === "checking" ? "running" : answer ? "done" : "waiting"},
  ];

  return <>
    <Masthead memories={memories} person={home?.person ?? "son"} disabled={busy || !home}
      hasRequest={Boolean(home?.gap)} cardShared={Boolean(home?.insurance_shared)} handoverComplete={Boolean(home?.insurance_rechecked)}
      onRole={role => {setMode("check"); void updateHome("role/" + role);}}
      onDemo={() => dialog.current?.showModal()}/>

    <div className="shell layout">
      <aside className="sidebar">
        <div className="sidebar-label"><span>Household index <Sprout size={19} aria-hidden="true"/></span><strong>The Sharma<br/>Household</strong></div>
        <nav aria-label="Household pages">{navLinks.map(({id, href, label, title, detail, compact, icon: Icon}) =>
          <a key={id} href={href} aria-label={label} aria-current={activePage === id ? "page" : undefined}
            className={compact ? undefined : "nav-desktop"}
            data-section-current={id === "memories" && (activePage === "bills" || activePage === "documents") || undefined}
            onClick={event => {
              if (busy) {event.preventDefault(); return;}
              stopSpeech();
              if (id === "ask") {event.preventDefault(); navigate("ask");}
              else if (location.hash === href) window.scrollTo({top: 0});
            }}><Icon size={21} aria-hidden="true"/><span className="nav-full"><strong>{title}</strong><small>{detail}</small></span>
            <span className="nav-compact">{compact}</span><ChevronRight className="nav-arrow" size={14} aria-hidden="true"/></a>)}</nav>
        <div className="sidebar-note"><FileText size={20} aria-hidden="true"/> <span><strong>Sample household</strong><small>Delhi NCR</small></span></div>
      </aside>

      <main className="content" data-page={route.page}>
        {!home && failure && route.page !== "ask" && !(route.page === "workflows" && route.insurance) &&
          <p role="alert" className="notice error">{failure}</p>}
        {route.page === "home" && <Home memories={memories} oldAccountEnding={home?.accounts.find(account => account.id === "old")?.ending}
          navigate={navigate} startVoice={startHomeVoice} voiceDisabled={busy || !home}/>}
        {route.page === "accounts" && home && <Accounts accounts={home.accounts} notes={home.notes} navigate={navigate}/>}
        {route.page === "memories" && <Memories key={home?.person} items={memories} role={home?.person ?? "son"}
          category={route.category} recordId={route.recordId} save={async memory => {
            const {title, body, shared, category} = memory;
            setMemories(await api<Memory[]>("memories" + (memory.id ? "/" + memory.id : ""), {title, body, shared, category}));
          }}/>}
        {route.page === "workflows" && (route.insurance ? <InsuranceHandover
          cards={home?.cards ?? []} meera={meera} gap={Boolean(home?.gap)} shared={Boolean(home?.insurance_shared)}
          rechecked={Boolean(home?.insurance_rechecked)} busy={busy || !home} notice={notice} error={failure}
          ask={() => navigate("ask", INSURANCE_QUESTION)}
          changeRole={() => { void updateHome(meera ? "role/son" : "role/mother"); }}
          share={() => { void updateHome("share", "The current card was shared with Arjun."); }}
        /> : <Workflows navigate={navigate}/>)}
        {route.page === "settings" && preferences && <Settings key={home?.person} role={home?.person ?? "son"}
          preferences={preferences} hosted={hosted} save={async values => setPreferences(await api<Preferences>("preferences", values))}/>}
        {route.page === "ask" && <>
          <PageHeading section="Household assistant" title="Ask the file" icon={AudioLines} detail="Ask about a bill, an insurance card, a document, or a household routine."/>
      <div className="workspace">
        <div className="request-activity">
          <Progress steps={worksheetSteps} compact label="Live request activity"/>
        </div>
        <section className="panel newspaper-frame console">
          <div className="tabs" aria-label="Assistant tasks">
            <button disabled={busy} aria-pressed={mode === "check"} className={mode === "check" ? "selected" : ""}
              onClick={() => {resetVoice(); setMode("check");}}><AudioLines size={17}/> Ask a question</button>
            <button disabled={busy} aria-pressed={mode === "setup"} className={mode === "setup" ? "selected" : ""}
              onClick={() => {resetVoice(); setMode("setup");}}><Plus size={17}/> Leave a bill instruction</button>
          </div>
          {mode === "setup" && !meera ? <div className="handover-gate">
            <FileText size={26}/><h2>Leave an instruction as Meera</h2>
            <p>Meera can link an electricity account and choose whether to share her instructions with Arjun.</p>
            <button className="primary" disabled={busy || !home}
              onClick={() => updateHome("role/mother")}>Switch to Meera <ArrowRight size={17}/></button>
          </div> : <>
            <div className={"voice " + (phase === "recording" ? "listening" : "")}>
              <h2>{mode === "setup" ? "How do you check this bill?" : "Ask in your own words"}</h2>
              <p>{mode === "setup" ? "Say what you usually do. Include which flat it’s for." : "Speak in Hindi, Hinglish, or English."}</p>
              <div className={"wave " + (speaking ? "speaking" : "")} aria-hidden="true">
                {BARS.map((bar, index) => <i key={index} style={{
                  height: phase === "recording" ? Math.max(4, bar * (.10 + volume)) : bar * .47,
                  animationDelay: (index % 7) * -85 + "ms",
                }}/>)}
              </div>
              <button ref={micButton} className="mic" disabled={busy && phase !== "recording"}
                onClick={() => { void (phase === "recording" ? finishRecording() : startRecording()); }}
                aria-label={phase === "recording" ? "Stop recording" : "Start microphone"}>
                {phase === "recording" ? <Square size={23} fill="currentColor"/> : <Mic size={27}/>}
              </button>
              <p className="status" role="status">{status}</p>
              {cloudTranscription && <small className="voice-service">Hosted transcription uses Google Cloud.</small>}
            </div>

            <form className="composer" onSubmit={event => {event.preventDefault(); void process(transcript);}}>
              <label htmlFor="transcript">{mode === "setup" ? "Instruction transcript" : "Question or transcript"}</label>
              <textarea ref={transcriptField} id="transcript" value={transcript} rows={2} maxLength={600} placeholder="Speak or type here…" disabled={busy}
                onChange={event => setTranscript(event.target.value)}/>
              <div className="composer-actions">
                <button type="button" className="quiet" disabled={busy} onClick={() => setTranscript(mode === "setup" ? INSTRUCTION : QUESTION)}>Show an example</button>
                <button className={draft ? "quiet" : "primary"} disabled={busy || !home || !transcript.trim()}>
                  {mode === "setup" ? (draft ? "Recheck account" : "Review instruction") : "Ask the file"} <ArrowRight size={16}/>
                </button>
              </div>
            </form>
          </>}
          {notice && <p role="status" className="notice">{notice}</p>}
          {failure && <p role="alert" className="notice error">{failure}</p>}
        </section>

        <section ref={resultPanel} className="panel newspaper-frame right" aria-live="polite">
          <div className="panel-heading">
            <div className="section-kicker"><ReceiptText size={16}/> {mode === "setup" ? "Account and access" : answer?.cards ? "Insurance lookup" : "Household lookup"}</div>
            {answer && <button aria-label="Replay spoken reply" className="quiet" disabled={busy}
              onClick={() => play(answer)}><Volume2 size={19}/> Replay</button>}
          </div>
          {voiceTiming && <p className="voice-time">{voiceTiming.engine === "google" ? "Google Cloud" : "On-device server"} transcription · {voiceTiming.seconds.toFixed(1)} s</p>}
          {draft ? <div className="draft">
            <h2>Review before saving</h2>
            <p>{answer?.lines[0]}</p>
            <label htmlFor="account">Link a demo electricity account</label>
            <select id="account" value={account} disabled={busy} onChange={event => setAccount(event.target.value)}>
              <option value="">Choose a flat</option>
              {home?.accounts.map(item => <option key={item.id} value={item.id}>{item.name} · {item.ending}</option>)}
            </select>
            {selected && <p className="account-detail">Sahyog Electricity · {selected.ending}</p>}
            <label className="access"><input type="checkbox" checked={share} disabled={busy} onChange={event => setShare(event.target.checked)}/> Share this instruction with Arjun</label>
            <button className="primary" disabled={busy || !selected || !transcript.trim()} onClick={save}><Check size={17}/> Save instruction</button>
          </div> : <>
            <h2>{answer?.title ?? "The evidence will appear here"}</h2>
            {answer ? answer.lines.map(line => <p key={line}>{line}</p>) :
              <p>{busy ? "Watch the current step while the file works on your request." : "Ask a question to see the result and where it came from."}</p>}
            {!answer && !busy && <div className="lookup-mark" aria-hidden="true"><FileText size={40} strokeWidth={1.15}/></div>}
            {answer?.cards && <>
              {answer.cards.map(card => <InsuranceEvidence key={card.id} card={card}/>)}
              <div className="insurance-actions">
                {answer.code === "expired" && !meera && !home?.gap && !home?.insurance_shared
                  ? <button className="primary" disabled={busy} onClick={async () => {
                    if (await updateHome("gap")) window.location.hash = "workflows/insurance";
                  }}>Request current card <ArrowRight size={16}/></button>
                  : <a className="secondary" href="#workflows/insurance">Open insurance handover <ArrowRight size={16}/></a>}
              </div>
            </>}
            {answer?.choices && <div className="choices">{answer.choices.map(choice =>
              <button key={choice} className="secondary" disabled={busy} onClick={() => {
                const reply = choice === "old" ? "Old flat" : "New flat";
                setTranscript(reply);
                void process(reply);
              }}>{choice === "old" ? "Old flat" : "New flat"}</button>)}</div>}
            {answer?.steps && <Progress steps={answer.steps} animate label="Completed household checks"/>}
            {answer?.memories && <div className="memory-links">{answer.memories.map(memory => <a href={archiveHref(memory.category, memory.id)} key={memory.id}>
              <FileText size={15}/> {memory.title} <small>{memory.author_name}</small>
            </a>)}</div>}
            {answer?.checked_at && <small>Last checked {new Date(answer.checked_at).toLocaleString("en-IN", {dateStyle: "medium", timeStyle: "short"})}</small>}
          </>}
          <audio ref={player} controls className={audioSource ? "player" : "hidden"}
            onPlay={() => setSpeaking(true)} onPause={() => setSpeaking(false)} onEnded={() => setSpeaking(false)}
            onError={() => {
              setSpeaking(false);
              if (hosted && answer && audioSource && !audioSource.endsWith("?local=true")) {
                useServerAudio(answer.reply_id, true);
              }
            }} aria-label="Spoken reply"/>
        </section>
      </div>

      {answer?.records?.length ? <section className="evidence" aria-label="Evidence comparison">
        <div className="evidence-head"><h2>Bill and receipt</h2><span>Fictional records · demo biller</span></div>
        <div className="receipts">{answer.records.map(bill => <ReceiptCard key={bill.kind} bill={bill}
          differs={answer.records!.length > 1 && answer.records![0].account !== answer.records![1].account}/>)}</div>
      </section> : null}
      {answer?.next_action && <div className="next-step"><strong>What to do next</strong><p>{answer.next_action}</p></div>}

      {(mode === "setup" || answer?.records) && <section className="family-file" aria-label="Saved electricity instructions">
        <div className="section-kicker"><FileText size={16}/> From the family file</div>
        {visibleNotes.length ? visibleNotes.map(item => {
          const note = home!.notes[item.id];
          return <article className="saved panel" key={item.id}>
            <div className="saved-icon"><FileText size={23}/></div>
            <div><h3>{item.name} · {item.ending}</h3><p>{note.text}</p></div>
            <span className="file-status">{note.shared ? <Check size={16}/> : <LockKeyhole size={16}/>}
            {note.shared ? "Shared with Arjun" : "Visible to Meera"}</span>
          </article>;
        }) : <p className="saved panel">There are no electricity instructions shared with this profile.</p>}
      </section>}
        </>}
      <Footer/>
      </main>
    </div>

    <dialog ref={dialog} aria-labelledby="demo-heading">
      <h2 id="demo-heading">Demo controls</h2>
      <p>Change the simulated biller or reset this household.</p>
      <label htmlFor="scenario">Biller response</label>
      <select id="scenario" value={home?.scenario ?? "mismatch"} disabled={busy || !home}
        onChange={event => updateHome("scenario/" + event.target.value, "Biller updated. Ask again to check the result.")}>
        <option value="mismatch">Receipt for the other flat</option>
        <option value="paid">Matching receipt and paid bill</option>
        <option value="wrong_month">Receipt from another month</option>
        <option value="outage">Biller unavailable</option>
      </select>
      <div className="dialog-actions">
        <button className="secondary" disabled={busy} onClick={() => {
          setMode("check");
          void updateHome("reset", "Sample household reset.");
          dialog.current?.close();
        }}><RotateCcw size={16}/> Reset sample</button>
        <button className="primary" onClick={() => dialog.current?.close()}>Done</button>
      </div>
    </dialog>
  </>;
}

createRoot(document.getElementById("root")!).render(<App/>);
