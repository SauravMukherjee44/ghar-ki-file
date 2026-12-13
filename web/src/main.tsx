import {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import {
  ArrowRight, AudioLines, Check, ChevronRight, Ellipsis, FileText, LockKeyhole,
  Mic, Plus, ReceiptText, RotateCcw, Sprout, Square, Volume2,
} from "lucide-react";
import "@fontsource-variable/archivo/standard.css";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/inter";
import "@fontsource-variable/inter-tight";
import "@fontsource/dm-serif-text";
import "@fontsource-variable/noto-sans-devanagari";
import {MicrophoneBusy, record} from "./voice";
import {api, archiveHref, householdName, INSURANCE_QUESTION, type Access, type Member, type Memory, type Preferences, type VoiceLanguage} from "./client";
import {AccessPicker} from "./access-picker";
import {SourceProof} from "./memory-sources";
import {FamilyInvite, FamilyWorkspace, leaveFamily} from "./family-workspace";
import {Footer} from "./footer";
import {checkedLabel, ReceiptCard} from "./evidence";
import {InsuranceEvidence, InsuranceHandover, type InsuranceCard} from "./insurance";
import {useLiveConversation} from "./live-conversation";
import {Masthead} from "./masthead";
import {LandingPage} from "./landing-page";
import {MotionClip, VocariArt} from "./motion-art";
import {Home, Memories, PageHeading, pages, type Page, Progress, Settings, Workflows} from "./workspace";
import {Accounts} from "./utilities";
import {Research} from "./research";
import {Companion, companionDestination, type CompanionAnswer} from "./companion";
import "./style.css";
import "./finale.css";

type Account = {id: string; name: string; ending: string};
type Household = {
  name: string; person: string; members: Member[]; joined: boolean;
  scenario: string; accounts: Account[]; notes: Record<string, {text: string; shared: boolean; access?: Access}>;
  cards: InsuranceCard[]; gap: boolean; insurance_shared: boolean; insurance_rechecked: boolean;
};
type Draft = {id: string; text: string; account: string | null};
type Answer = CompanionAnswer & {
  speech: string; language: "hi" | "en"; reply_id: string; checked_at?: string; instruction?: string;
  next_action?: string;
  steps?: {label: string; state: string}[]; choices?: string[]; draft?: Draft;
};
type Phase = "ready" | "opening" | "recording" | "transcribing" | "checking";
type VoiceSurface = "ask" | "companion";
const QUESTION = "Where are the household documents?";
const INSTRUCTION = "पुराने फ्लैट की रसीद में खाते के आख़िरी चार अंक और बिल का महीना मिला लेना।";
const PRIVATE: Access = {mode: "private", recipients: []};
const BARS = [6, 14, 9, 27, 19, 36, 17, 44, 25, 51, 28, 63, 36, 50, 26, 39, 23, 31, 15, 23, 12, 16, 6];
function locationPage() {
  const [name, folder, record] = window.location.hash.slice(1).split("/");
  const page = pages.find(item => item.id === name)?.id ?? "home";
  let category = "";
  let recordId = "";
  try {
    category = decodeURIComponent(folder ?? "");
    recordId = decodeURIComponent(record ?? "");
  } catch { /* Ignore an invalid route fragment. */ }
  const compose = page === "memories" && category === "new";
  const memoryIndex = page === "memories" && category === "index";
  return {page, category: compose || memoryIndex ? "" : category, recordId, compose, memoryIndex,
    insurance: page === "workflows" && category === "insurance"};
}

function offlineVoice(language: string) {
  return window.speechSynthesis?.getVoices().find(voice =>
    voice.localService && voice.lang.toLowerCase().startsWith(language));
}

function App() {
  const [route, setRoute] = useState(locationPage);
  const [home, setHome] = useState<Household>();
  const [memories, setMemories] = useState<Memory[]>([]);
  const [preferences, setPreferences] = useState<Preferences>();
  const [voiceTiming, setVoiceTiming] = useState<{seconds: number; engine: string}>();
  const [cloudTranscription, setCloudTranscription] = useState(false);
  const [hosted, setHosted] = useState(false);
  const [liveVoice, setLiveVoice] = useState<boolean>();
  const [liveLanguages, setLiveLanguages] = useState<VoiceLanguage[]>([]);
  const [mode, setMode] = useState<"check" | "setup">("check");
  const [phase, setPhase] = useState<Phase>("ready");
  const [volume, setVolume] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [answer, setAnswer] = useState<Answer>();
  const [draft, setDraft] = useState<Draft>();
  const [account, setAccount] = useState("");
  const [instructionAccess, setInstructionAccess] = useState<Access>(PRIVATE);
  const [audioSource, setAudioSource] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [hasPlayed, setHasPlayed] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [companionOpen, setCompanionOpen] = useState(false);
  const [companionFailure, setCompanionFailure] = useState("");
  const voiceSurface = useRef<VoiceSurface>("ask");
  const stop = useRef<(() => Promise<Blob>) | undefined>(undefined);
  const captureAttempt = useRef(0);
  const cutoff = useRef<number | undefined>(undefined);
  const player = useRef<HTMLAudioElement>(null);
  const companionPlayer = useRef<HTMLAudioElement>(null);
  const micButton = useRef<HTMLButtonElement>(null);
  const transcriptField = useRef<HTMLTextAreaElement>(null);
  const focusAfterVoiceStart = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const resetDialog = useRef<HTMLDialogElement>(null);
  const more = useRef<HTMLDetailsElement>(null);
  const resultPanel = useRef<HTMLElement>(null);
  const live = useLiveConversation<Answer>({
    onStart: resetVoice,
    autoPlay: preferences?.auto_play !== false,
    onLevel: setVolume,
    onTranscript: setTranscript,
    onAnswer: presentAnswer,
  });

  useEffect(() => {
    void loadHousehold();
    api<{hosted: boolean; cloud_transcription: boolean; live?: boolean; live_languages?: VoiceLanguage[]}>("voice").then(value => {
      setHosted(value.hosted);
      setCloudTranscription(value.cloud_transcription);
      setLiveVoice(Boolean(value.live));
      setLiveLanguages(value.live_languages ?? []);
    }).catch(() => setLiveVoice(false));
    window.speechSynthesis?.getVoices();
    let previousRoute = locationPage();
    const updateRoute = () => {
      const next = locationPage();
      const turningChapter = next.page === "memories" && previousRoute.page === next.page
        && next.category === previousRoute.category && Boolean(next.recordId);
      previousRoute = next;
      if (next.page !== "ask" && voiceSurface.current !== "companion") {
        live.end();
        captureAttempt.current++;
        focusAfterVoiceStart.current = false;
        window.speechSynthesis?.cancel();
        player.current?.pause();
        window.clearTimeout(cutoff.current);
        if (stop.current) {
          const finish = stop.current;
          stop.current = undefined;
          void finish();
        }
        setPhase(current => current === "opening" || current === "recording" ? "ready" : current);
        setVolume(0);
      }
      setRoute(next);
      if (more.current) more.current.open = false;
      if (!turningChapter) window.scrollTo({top: 0, behavior: "instant"});
    };
    window.addEventListener("hashchange", updateRoute);
    return () => window.removeEventListener("hashchange", updateRoute);
  }, []);

  useEffect(() => {
    if (route.page !== "ask" || !focusAfterVoiceStart.current) return;
    const target = phase === "recording" || live.active ? micButton.current : phase === "ready" ? transcriptField.current : null;
    if (!target) return;
    target.focus({preventScroll: true});
    focusAfterVoiceStart.current = false;
  }, [route.page, phase, live.active]);

  async function loadHousehold() {
    setFailure("");
    try {
      setHome(await api<Household>("household"));
      await refreshProfile();
    } catch (error) {
      setFailure((error as Error).message);
    }
  }

  async function refreshProfile() {
    const [nextMemories, nextPreferences] = await Promise.all([
      api<Memory[]>("memories"), api<Preferences>("preferences"),
    ]);
    setMemories(nextMemories);
    setPreferences(nextPreferences);
  }

  function navigate(page: Page, example?: string, setup = false) {
    if (phase !== "ready") return;
    if (page === "ask" && (voiceSurface.current === "ask" || example || setup)) {
      live.end();
      voiceSurface.current = "ask";
      setCompanionOpen(false);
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
    companionPlayer.current?.pause();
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
      utterance.onstart = () => {setSpeaking(true); setHasPlayed(true);};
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
    const audio = voiceSurface.current === "companion" ? companionPlayer.current : player.current;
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
    setHasPlayed(false);
    setTranscript("");
    setFailure("");
    setCompanionFailure("");
    setNotice("");
  }

  function presentAnswer(result: Answer, synthesize = false) {
    setAnswer(result);
    if (result.code === "card" && result.cards?.some(card => card.id === "current")) {
      setHome(current => current?.person === "son" ? {...current, insurance_rechecked: true} : current);
    }
    const destination = companionDestination(result);
    if (destination) {
      voiceSurface.current = "companion";
      setCompanionOpen(true);
      setMode("check");
      if (window.location.hash !== destination.href) window.location.hash = destination.href;
      else if (result.code === "navigation") window.scrollTo({top: 0, behavior: "instant"});
    }
    if (synthesize) play(result);
  }

  function voiceFailure(message: string) {
    (voiceSurface.current === "companion" ? setCompanionFailure : setFailure)(message);
  }

  function retryVoice() {
    return voiceSurface.current === "companion" ? "Tap the mic to retry." : "Try again or type your question.";
  }

  function openCompanion() {
    if (mode === "setup") {
      if (phase !== "ready") return;
      resetVoice();
      setMode("check");
    }
    focusAfterVoiceStart.current = false;
    voiceSurface.current = "companion";
    setCompanionOpen(true);
  }

  function closeCompanion() {
    live.end();
    if (phase === "opening" || phase === "recording") cancelOpening();
    if (stop.current) {
      const finish = stop.current;
      stop.current = undefined;
      void finish().catch(() => {});
    }
    stopSpeech();
    setVolume(0);
    setCompanionOpen(false);
  }

  async function updateHome(path: string, message = "", data: object = {}) {
    if (phase !== "ready") return;
    setPhase("checking");
    resetVoice();
    try {
      const nextHome = await api<Household>(path, data);
      if (nextHome.person !== home?.person || path === "reset") {
        setMemories([]);
        setPreferences(undefined);
      }
      setHome(nextHome);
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
      voiceFailure(voiceSurface.current === "companion" ? "I didn’t hear anything. Tap the mic and try again." : "Say or type something to continue.");
      setPhase("ready");
      return;
    }
    stopSpeech();
    setAudioSource("");
    setHasPlayed(false);
    setPhase("checking");
    voiceFailure("");
    setNotice("");
    try {
      const result = await api<Answer>(task === "setup" ? "electricity/draft" : "household/check", {text});
      presentAnswer(result);
      if (result.draft) {
        setDraft(result.draft);
        setAccount(result.draft.account ?? "");
        setInstructionAccess(home?.notes[result.draft.account ?? ""]?.access ?? PRIVATE);
      }
      if (preferences?.auto_play !== false) play(result);
      if (voiceSurface.current === "ask" && matchMedia("(max-width: 790px)").matches) {
        window.requestAnimationFrame(() => resultPanel.current?.scrollIntoView({
          block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        }));
      }
    } catch (error) {
      voiceFailure((error as Error).message);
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
      voiceFailure((error as Error).message);
      setPhase("ready");
    }
  }

  async function startRecording(task = mode) {
    if (phase !== "ready") return;
    const attempt = ++captureAttempt.current;
    resetVoice();
    setPhase("opening");
    cutoff.current = window.setTimeout(() => {
      cancelOpening();
      voiceFailure("Microphone access is taking longer than expected. " + retryVoice());
    }, 12000);
    try {
      const finish = await record(level => {
        if (attempt === captureAttempt.current) setVolume(level);
      });
      if (attempt !== captureAttempt.current || (voiceSurface.current === "ask" && locationPage().page !== "ask")) {
        await finish();
        return;
      }
      window.clearTimeout(cutoff.current);
      stop.current = finish;
      setPhase("recording");
      cutoff.current = window.setTimeout(() => { void finishRecording(task); }, 19800);
    } catch (error) {
      if (attempt !== captureAttempt.current) return;
      window.clearTimeout(cutoff.current);
      voiceFailure(error instanceof MicrophoneBusy ? error.message
        : "The mic is unavailable. Check microphone access in your browser. " + retryVoice());
      setPhase("ready");
    }
  }

  function cancelOpening() {
    captureAttempt.current++;
    window.clearTimeout(cutoff.current);
    setPhase("ready");
  }

  function startHomeVoice() {
    if (!home || phase !== "ready" || liveVoice === undefined || live.active) return;
    voiceSurface.current = "ask";
    setCompanionOpen(false);
    setMode("check");
    focusAfterVoiceStart.current = true;
    window.location.hash = "ask";
    if (liveVoice) void live.start();
    else void startRecording("check");
  }

  async function save() {
    if (phase !== "ready" || !draft || !account || !transcript.trim()) return;
    setPhase("checking");
    setFailure("");
    try {
      setHome(await api<Household>("electricity/save", {
        draft_id: draft.id, account, shared: instructionAccess.mode !== "private", access: instructionAccess, text: transcript,
      }));
      resetVoice();
      setNotice(instructionAccess.mode === "private" ? "Instruction saved with restricted access." : "Instruction saved and shared.");
    } catch (error) {
      setFailure((error as Error).message);
    } finally {
      setPhase("ready");
    }
  }

  const meera = home?.person === "mother";
  const member = home?.members.find(person => person.id === home?.person);
  const familyName = home?.name ?? householdName;
  const familyMembers = home?.members ?? [];
  const acceptingInvite = route.page === "family" && route.category === "join" && route.recordId;
  const selected = home?.accounts.find(item => item.id === account);
  const visibleNotes = home?.accounts.filter(item => home.notes[item.id]) ?? [];
  const status = {
    ready: speaking ? "Speaking · replay anytime" : "Tap to speak",
    opening: "Opening the microphone · tap to cancel",
    recording: "Listening · tap to finish",
    transcribing: "Turning your speech into text…",
    checking: "Checking the household file…",
  }[phase];
  const useLive = liveVoice && mode === "check";
  const busy = phase !== "ready" || live.active;
  const recording = phase === "recording";
  const canStop = useLive ? live.active : recording || phase === "opening";
  const canType = phase === "ready" || phase === "opening";
  const companionStatus = live.active || (liveVoice && !companionFailure && live.status !== "Tap to speak")
    ? live.status : phase !== "ready" || speaking ? status : "Ready";
  const secondaryPages = ["family", "settings", "research"];
  const navLinks = pages.map(page => ({...page, href: "#" + page.id, secondary: secondaryPages.includes(page.id)}));
  const capturing = phase === "opening" || recording || live.active;
  const liveAt = ["opening", "listening", "transcript", "lookup", "evidence", "speaking", "complete"].indexOf(live.phase);
  const activeStage = live.active ? liveAt : phase === "opening" ? 0 : phase === "recording" ? 1
    : phase === "transcribing" ? 2 : phase === "checking" ? 3 : speaking ? 5 : answer ? 6 : -1;
  const stages = [
    "Connect", "Listen", "Transcript", mode === "setup" ? "Find account" : "Check records", "Evidence", "Playback",
  ];
  const worksheetSteps = stages.map((label, index) => ({
    label,
    state: index < 3 && !capturing && !voiceTiming && !live.active && activeStage >= 3
      ? "waiting" : index < activeStage ? (index === 5 && !hasPlayed && !live.hasPlayed ? "waiting" : "done")
        : index === activeStage ? "running" : "waiting",
  }));

  return <>
    <a className="skip-link" href="#workspace-content" onClick={event => {
      event.preventDefault(); document.getElementById("workspace-content")?.focus();
    }}>Skip to content</a>
    <Masthead memories={memories} person={home?.person ?? "son"} familyName={familyName} members={familyMembers}
      joined={Boolean(home?.joined)} disabled={busy || !home}
      hasRequest={Boolean(home?.gap)} cardShared={Boolean(home?.insurance_shared)} handoverComplete={Boolean(home?.insurance_rechecked)}
      onRole={role => {live.end(); setMode("check"); void updateHome("role/" + role);}}
      onDemo={() => dialog.current?.showModal()}/>

    <div className="shell layout">
      <aside className="sidebar">
        <div className="sidebar-label"><span>Household index <Sprout size={13} aria-hidden="true"/></span><strong>{familyName}</strong></div>
        <nav aria-label="Household pages">{navLinks.map(({id, href, label, title, detail, compact, icon: Icon, secondary}) =>
          <a key={id} href={href} data-secondary={secondary || undefined} aria-label={label} aria-current={route.page === id ? "page" : undefined}
            onClick={event => {
              if (phase !== "ready") {event.preventDefault(); return;}
              if (voiceSurface.current === "ask") {
                live.end();
                stopSpeech();
              }
              if (id === "ask") {event.preventDefault(); navigate("ask");}
              else if (location.hash === href) window.scrollTo({top: 0});
            }}><Icon size={19} aria-hidden="true"/><span className="nav-full"><strong>{title}</strong><small>{detail}</small></span>
            <span className="nav-compact">{compact}</span><ChevronRight className="nav-arrow" size={13} aria-hidden="true"/></a>)}
          <details className="mobile-more" ref={more} data-active={secondaryPages.includes(route.page) || undefined}>
            <summary aria-label="More pages"><Ellipsis size={21}/> More</summary>
            <div>{navLinks.filter(item => item.secondary).map(({id, label, href, icon: Icon}) =>
              <a key={id} href={href} aria-current={route.page === id ? "page" : undefined} onClick={() => {
                if (more.current) more.current.open = false;
              }}><Icon size={18}/> {label}</a>)}</div>
          </details>
        </nav>
        <div className="sidebar-note"><FileText size={20} aria-hidden="true"/> <span><strong>{member?.name ?? "Family profile"}</strong>
          <small>{home?.joined ? "Invited member" : "Sample profile"}</small></span></div>
      </aside>

      <main className="content" data-page={route.page} id="workspace-content" tabIndex={-1}>
        {!home && failure && route.page !== "welcome" && route.page !== "ask" && route.page !== "memories" && !(route.page === "workflows" && route.insurance) &&
          <p role="alert" className="notice error">{failure}</p>}
        {route.page === "welcome" && <LandingPage/>}
        {route.page === "family" && (acceptingInvite ? <FamilyInvite code={acceptingInvite}/>
          : home ? <FamilyWorkspace key={home.person} name={familyName} person={home.person} joined={home.joined}
            members={familyMembers} memberId={route.category} refresh={loadHousehold}
            preparation={answer?.assignment_draft ? answer : undefined}
            switchProfile={role => {live.end(); void updateHome("role/" + role);}}/>
          : failure ? <button className="secondary" onClick={() => void leaveFamily().catch(error => setFailure(error.message))}>Return to sample household</button>
          : <p role="status">Loading the family workspace…</p>)}
        {route.page === "home" && <Home key={home?.person} memories={memories}
          gap={Boolean(home?.gap)} cardShared={Boolean(home?.insurance_shared)} rechecked={Boolean(home?.insurance_rechecked)}
          navigate={navigate} startVoice={startHomeVoice} voiceDisabled={busy || !home || liveVoice === undefined}/>}
        {route.page === "accounts" && home && <Accounts key={home.person + ":" + home.scenario}
          person={home.person} members={familyMembers} selected={route.category} navigate={navigate}/>}
        {route.page === "memories" && (!preferences ? <section className="panel newspaper-frame folio-load">
          <h1>Family memories</h1>
          <p role={failure ? "alert" : "status"}>{failure || "Loading the family file…"}</p>
          {failure && <button type="button" className="secondary" onClick={() => void loadHousehold()}><RotateCcw size={16}/> Try again</button>}
        </section> : <Memories key={home?.person} items={memories} role={home?.person ?? "son"} authorName={member?.name ?? "Family member"} members={familyMembers}
          category={route.category} recordId={route.recordId} compose={route.compose} index={route.memoryIndex}
          preparation={answer?.memory_draft ? answer : undefined} save={async memory => {
            const {title, body, shared, category, access, source_selections, share_proof, remove_proof} = memory;
            const next = await api<Memory[]>("memories" + (memory.id ? "/" + memory.id : ""),
              {title, body, shared, category, access, source_selections, share_proof, remove_proof});
            setMemories(next);
            return next.find(item => memory.id ? item.id === memory.id : !memories.some(previous => previous.id === item.id));
          }}/>)}
        {route.page === "workflows" && (route.insurance && home && (meera || home.person === "son") ? <InsuranceHandover
          cards={home?.cards ?? []} meera={meera} gap={Boolean(home?.gap)} shared={Boolean(home?.insurance_shared)}
          rechecked={Boolean(home?.insurance_rechecked)} busy={busy || !home} notice={notice} error={failure}
          ask={() => navigate("ask", INSURANCE_QUESTION)}
          changeRole={() => { void updateHome(meera ? "role/son" : "role/mother"); }}
          share={() => { void updateHome("share", "The current card was shared with Arjun."); }}
        /> : route.insurance && home ? <section className="panel family-invite"><h1>Insurance cards</h1>
          <p>Check which insurance cards are available to your profile.</p><a className="secondary" href="#accounts">Open cards & utilities</a></section>
          : <Workflows key={home?.person} person={home?.person ?? "son"} members={familyMembers} navigate={navigate}/>)}
        {route.page === "settings" && preferences && <Settings key={home?.person} name={member?.name ?? "Family member"}
          preferences={preferences} hosted={hosted} live={Boolean(liveVoice)} liveLanguages={liveLanguages}
          onReset={home?.joined ? undefined : () => resetDialog.current?.showModal()}
          save={async values => setPreferences(await api<Preferences>("preferences", values))}/>}
        {route.page === "settings" && notice && <p role="status" className="notice">{notice}</p>}
        {route.page === "settings" && failure && <p role="alert" className="notice error">{failure}</p>}
        {route.page === "research" && <Research/>}
        {route.page === "ask" && <>
          <PageHeading section="Household assistant" title="Ask the file" icon={AudioLines} detail="Ask about a bill, an insurance card, a document, or a household routine."/>
      <div className="workspace finale-voice-workspace">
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
            <div className={"voice voice-desk " + (recording || live.listening ? "listening" : "")}>
              <VocariArt/>
              <h2>{mode === "setup" ? "How do you check this bill?" : "Ask in your own words"}</h2>
              <p>{mode === "setup" ? "Say what you usually do. Include which flat it’s for." : useLive
                ? "Try English, Hindi, Hinglish, Bengali, Tamil, Telugu, or another supported language."
                : "For recorded questions, speak in Hindi, Hinglish, or English."}</p>
              <div className={"wave " + (speaking || live.phase === "speaking" ? "speaking" : "")} aria-hidden="true">
                {BARS.map((bar, index) => <i key={index} style={{
                  height: recording || live.listening ? Math.max(4, bar * (.10 + volume)) : bar * .47,
                  animationDelay: (index % 7) * -85 + "ms",
                }}/>)}
              </div>
              {!companionOpen && <button type="button" ref={micButton} className="mic"
                disabled={liveVoice === undefined || !home || (busy && !canStop)}
                onClick={() => {
                  voiceSurface.current = "ask";
                  if (useLive) {
                    if (live.active) live.end();
                    else void live.start();
                  } else {
                    if (phase === "opening") cancelOpening();
                    else void (recording ? finishRecording() : startRecording());
                  }
                }}
                aria-label={useLive ? (live.active ? "End conversation" : "Start conversation")
                  : (phase === "opening" ? "Cancel opening microphone" : recording ? "Stop recording" : "Start microphone")}>
                {canStop ? <Square size={23} fill="currentColor"/> : <Mic size={27}/>}
              </button>}
              <p className="status" role="status">{useLive ? live.status : status}</p>
              {!useLive && cloudTranscription && <small className="voice-service">Hosted transcription uses Google Cloud.</small>}
            </div>

            <form className="composer" onSubmit={event => {
              event.preventDefault();
              if (!canType) return;
              voiceSurface.current = "ask";
              setCompanionOpen(false);
              if (phase === "opening") cancelOpening();
              live.end();
              void process(transcript);
            }}>
              <label htmlFor="transcript">{mode === "setup" ? "Instruction transcript" : "Question or transcript"}</label>
              <textarea ref={transcriptField} id="transcript" value={transcript} rows={2} maxLength={600} placeholder="Speak or type here…" disabled={!canType}
                onChange={event => setTranscript(event.target.value)}/>
              <div className="composer-actions">
                <button type="button" className="quiet" disabled={busy} onClick={() => setTranscript(mode === "setup" ? INSTRUCTION : QUESTION)}>Show an example</button>
                <button className={draft ? "quiet" : "primary"} disabled={!canType || !home || !transcript.trim()}>
                  {mode === "setup" ? (draft ? "Recheck account" : "Review instruction") : "Ask the file"} <ArrowRight size={16}/>
                </button>
              </div>
            </form>
          </>}
          {notice && <p role="status" className="notice">{notice}</p>}
          {failure && <p role="alert" className="notice error">{failure}</p>}
        </section>

        <section className="request-activity atlas-activity" aria-labelledby="activity-heading">
          <MotionClip clip="echoid" loop/>
          <div className="request-details">
            <h2 id="activity-heading">How your request is handled</h2>
            <Progress steps={worksheetSteps} compact label="Live request activity"/>
          </div>
        </section>

        <section ref={resultPanel} className="panel newspaper-frame right" aria-live="polite">
          <div className="panel-heading">
            <div className="section-kicker"><ReceiptText size={16}/> {mode === "setup" ? "Account and access" : answer?.cards ? "Insurance lookup" : "Household lookup"}</div>
            {answer && <button aria-label="Replay spoken reply" className="quiet" disabled={phase !== "ready"}
              onClick={() => {if (!companionOpen) voiceSurface.current = "ask"; live.end(); play(answer);}}><Volume2 size={19}/> Replay</button>}
          </div>
          {voiceTiming && <p className="voice-time">{voiceTiming.engine === "google" ? "Google Cloud" : "On-device server"} transcription · {voiceTiming.seconds.toFixed(1)} s</p>}
          {draft ? <div className="draft">
            <h2>Review before saving</h2>
            <p>{answer?.lines[0]}</p>
            <label htmlFor="account">Link a demo electricity account</label>
            <select id="account" value={account} disabled={busy} onChange={event => {
              setAccount(event.target.value);
              setInstructionAccess(home?.notes[event.target.value]?.access ?? PRIVATE);
            }}>
              <option value="">Choose a flat</option>
              {home?.accounts.map(item => <option key={item.id} value={item.id}>{item.name} · {item.ending}</option>)}
            </select>
            {selected && <p className="account-detail">Sahyog Electricity · {selected.ending}</p>}
            <AccessPicker members={familyMembers} exclude="mother" value={instructionAccess} privateLabel="Meera and the household admin"
              onChange={setInstructionAccess}/>
            <button className="primary" disabled={busy || !selected || !transcript.trim() || (instructionAccess.mode === "selected" && !instructionAccess.recipients.length)}
              onClick={save}><Check size={17}/> Save instruction</button>
          </div> : <>
            <h2>{answer?.title ?? "The evidence will appear here"}</h2>
            {answer ? answer.lines.map(line => <p key={line}>{line}</p>) :
              <p>{busy ? "Watch the current step while the file works on your request." : "Ask a question to see the result and where it came from."}</p>}
            {answer && useLive && live.replyTranscript && <details className="voice-time">
              <summary>Live reply transcript</summary>
              <p dir="auto">{live.replyTranscript}</p>
            </details>}
            {answer?.cards && <>
              {answer.cards.map(card => <InsuranceEvidence key={card.id} card={card}/>)}
              <div className="insurance-actions">
                {answer.code === "expired" && home?.person === "son" && !home.gap && !home.insurance_shared
                  ? <button className="primary" disabled={phase !== "ready"} onClick={async () => {
                    live.end();
                    if (await updateHome("gap")) window.location.hash = "workflows/insurance";
                  }}>Request current card <ArrowRight size={16}/></button>
                  : <a className="secondary" href="#workflows/insurance">Open insurance handover <ArrowRight size={16}/></a>}
              </div>
            </>}
            {answer?.choices && <div className="choices">{answer.choices.map(choice =>
              <button key={choice} className="secondary" disabled={phase !== "ready"} onClick={() => {
                live.end();
                if (!companionOpen) voiceSurface.current = "ask";
                const reply = choice === "old" ? "Old flat" : "New flat";
                setTranscript(reply);
                void process(reply);
              }}>{choice === "old" ? "Old flat" : "New flat"}</button>)}</div>}
            {answer?.steps && <Progress steps={answer.steps} label="Completed household checks"/>}
            {!!answer?.memories?.length && <>
              <div className="memory-links">{answer.memories.map(memory => <a href={archiveHref(memory.category, memory.id)} key={memory.id}>
                <FileText size={15}/> {memory.title} <small>{memory.author_name}</small>
              </a>)}</div>
              <SourceProof memory={answer.memories[0]}/>
            </>}
            {answer?.checked_at && <p className="source-time">Last successful check {checkedLabel(answer.checked_at)}</p>}
            {answer?.utility_account && <a className="secondary utility-evidence-link"
              href={"#accounts/" + (answer.code === "utility_unlinked" ? "" : answer.utility_account)}>Open Cards &amp; Utilities <ArrowRight size={16}/></a>}
          </>}
          <audio ref={player} controls className={audioSource ? "player" : "hidden"}
            onPlaying={() => {setSpeaking(true); setHasPlayed(true);}} onPause={() => setSpeaking(false)} onEnded={() => setSpeaking(false)}
            onError={() => {
              setSpeaking(false);
              if (hosted && answer && audioSource && !audioSource.endsWith("?local=true")) {
                useServerAudio(answer.reply_id, true);
              }
            }} aria-label="Spoken reply"/>
        </section>
      </div>

      {answer?.records?.length ? <section className="evidence" aria-label="Evidence comparison">
        <div className="evidence-head"><h2>{answer.records.length > 1 ? "Bill and receipt" : "Source statement"}</h2><span>Fictional records · demo provider</span></div>
        <div className="receipts">{answer.records.map(bill => <ReceiptCard key={bill.kind} bill={bill}
          differs={answer.records!.length > 1 && answer.records![0].account !== answer.records![1].account}/>)}</div>
      </section> : null}
      {answer?.next_action && <div className="next-step"><strong>What to do next</strong><p>{answer.next_action}</p></div>}

      {(mode === "setup" || answer?.instruction) && <section className="family-file" aria-label="Saved electricity instructions">
        <div className="section-kicker"><FileText size={16}/> From the family file</div>
        {visibleNotes.length ? visibleNotes.map(item => {
          const note = home!.notes[item.id];
          return <article className="saved panel" key={item.id}>
            <div className="saved-icon"><FileText size={23}/></div>
            <div><h3>{item.name} · {item.ending}</h3><p>{note.text}</p></div>
            <span className="file-status">{note.shared ? <Check size={16}/> : <LockKeyhole size={16}/>}
            {note.access?.mode === "selected" ? "Selected members" : note.shared ? "Shared with household" : "Meera and admin"}</span>
          </article>;
        }) : <p className="saved panel">There are no electricity instructions shared with this profile.</p>}
      </section>}
        </>}
      <Footer/>
      </main>
    </div>

    {!acceptingInvite && <Companion open={companionOpen} profile={member?.name ?? "Household"} transcript={transcript}
      answer={mode === "check" ? answer : undefined} failure={companionFailure} status={companionStatus}
      activity={speaking || live.phase === "speaking" ? "speaking"
        : recording || live.phase === "listening" || live.phase === "complete" ? "listening"
          : busy ? "working" : "idle"}
      micLabel={liveVoice ? (live.active ? "End voice conversation" : "Start voice conversation")
        : (recording ? "Stop recording" : phase === "opening" ? "Cancel microphone" : "Start microphone")}
      micDisabled={!home || liveVoice === undefined || (busy && !live.active && !recording && phase !== "opening")}
      canReplay={Boolean(home) && phase === "ready"} onOpen={openCompanion} onClose={closeCompanion}
      onMic={() => {
        voiceSurface.current = "companion";
        if (liveVoice) {
          if (live.active) live.end();
          else void live.start(true);
        } else if (phase === "opening") cancelOpening();
        else void (recording ? finishRecording("check") : startRecording("check"));
      }}
      onReplay={answer ? () => {live.end(); play(answer);} : undefined}/>}
    <audio ref={companionPlayer} hidden onPlaying={() => {setSpeaking(true); setHasPlayed(true);}}
      onPause={() => setSpeaking(false)} onEnded={() => setSpeaking(false)}
      onError={() => {
        setSpeaking(false);
        if (hosted && answer && audioSource && !audioSource.endsWith("?local=true")) useServerAudio(answer.reply_id, true);
      }}/>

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
          dialog.current?.close();
          resetDialog.current?.showModal();
        }}><RotateCcw size={16}/> Reset sample</button>
        <button className="primary" onClick={() => dialog.current?.close()}>Done</button>
      </div>
    </dialog>
    <dialog ref={resetDialog} aria-labelledby="reset-heading">
      <h2 id="reset-heading">Reset this sample household?</h2>
      <p>This restores its starting memories, accounts, handovers and voice preferences in this browser.</p>
      <div className="dialog-actions">
        <button className="secondary" autoFocus onClick={() => resetDialog.current?.close()}>Cancel</button>
        <button className="primary" disabled={busy} onClick={() => {
          resetDialog.current?.close();
          setMode("check");
          void updateHome("reset", "Sample household reset.");
        }}><RotateCcw size={16}/> Confirm reset</button>
      </div>
    </dialog>
  </>;
}

createRoot(document.getElementById("root")!).render(<App/>);
