import {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import {
  ArrowDown, AudioLines, BadgeCheck, ChevronDown, CircleHelp, ClipboardCheck,
  FileText, FolderOpen, House, Mic, Play, Plus, RotateCcw, Settings2, ShieldCheck,
  Square, Volume2, Zap,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "@fontsource/dm-serif-text";
import "@fontsource-variable/noto-sans-devanagari";
import {record} from "./voice";
import "./style.css";

type Role = "mother" | "son";
type Account = {id: string; name: string; ending: string};
type Card = {id: string; name: string; issuer: string; holder: string; member: string; expires: string; expired: boolean};
type Bill = {kind: string; property: string; account: string; period: string; amount: number; source: string; status: string};
type Household = {
  person: Role; scenario: string; gap: boolean; accounts: Account[];
  notes: Record<string, {text: string; shared: boolean}>; cards: Card[];
};
type Answer = {
  title: string; lines: string[]; speech: string; language: "hi" | "en"; code: string;
  checked_at?: string; instruction?: string; records?: Bill[]; cards?: Card[];
};
type Phase = "idle" | "opening" | "recording" | "transcribing" | "checking" | "speaking";

const BILL_EXAMPLE = "पुराने फ्लैट का बिजली बिल भर गया है क्या?";
const CARD_EXAMPLE = "अस्पताल के लिए कौन सा बीमा कार्ड ले जाऊँ?";
const NOTE_EXAMPLE = "पुराने फ्लैट की रसीद में खाते के आख़िरी चार अंक और बिल का महीना मिला लेना।";
const BARS = [4, 8, 19, 12, 24, 35, 17, 45, 27, 52, 34, 62, 40, 30, 54, 34, 43, 23, 29, 17, 21, 12, 15, 7, 4];
const money = new Intl.NumberFormat("en-IN", {style: "currency", currency: "INR", maximumFractionDigits: 0});

async function api<T>(path: string, data?: unknown): Promise<T> {
  const response = await fetch("/api/" + path, data === undefined ? undefined : {
    method: "POST",
    headers: {"Content-Type": data instanceof Blob ? "audio/wav" : "application/json"},
    body: data instanceof Blob ? data : JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(typeof error.detail === "string" ? error.detail : "This request failed. Please try again.");
  }
  return (response.headers.get("Content-Type")?.includes("audio/") ? await response.blob() : await response.json()) as T;
}

function InsuranceCard({card}: {card: Card}) {
  return <article className="record">
    <div className="record-top"><ShieldCheck size={20}/><span className={card.expired ? "tag warn" : "tag good"}>{card.expired ? "Expired" : "Current"}</span></div>
    <h4>{card.name}</h4>
    <dl><dt>Member</dt><dd>{card.holder} · {card.member}</dd><dt>Valid through</dt>
      <dd>{card.expires}</dd></dl>
    <small>{card.issuer}</small>
  </article>;
}

function BillCard({bill, mismatch}: {bill: Bill; mismatch: boolean}) {
  return <article className="record">
    <div className="record-top"><FileText size={18}/><span className={bill.status === "Due" ? "tag warn" : "tag"}>{bill.status}</span></div>
    <h4>{bill.kind} · {bill.property}</h4>
    <dl><dt>Account</dt><dd className={mismatch ? "mismatch" : ""}>{bill.account}</dd>
      <dt>Billing month</dt><dd>{bill.period}</dd><dt>Amount</dt><dd>{money.format(bill.amount)}</dd></dl>
    <small>{bill.source}</small>
  </article>;
}

function App() {
  const [home, setHome] = useState<Household>();
  const [phase, setPhase] = useState<Phase>("idle");
  const [volume, setVolume] = useState(0);
  const [mode, setMode] = useState<"ask" | "note">("ask");
  const [transcript, setTranscript] = useState("");
  const [answer, setAnswer] = useState<Answer>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [account, setAccount] = useState("old");
  const [shared, setShared] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [manualPlayback, setManualPlayback] = useState("");
  const answerArea = useRef<HTMLElement>(null);
  const latestPlayback = useRef(0);
  const stop = useRef<(() => Promise<Blob>) | undefined>(undefined);
  const cutoff = useRef<number | undefined>(undefined);
  const speaker = useRef<HTMLAudioElement | undefined>(undefined);
  const openDialog = useRef<HTMLDialogElement>(null);
  const voiceArea = useRef<HTMLElement>(null);

  useEffect(() => {
    api<Household>("household").then(setHome).catch(failure => setError(failure.message));
  }, []);

  useEffect(() => {
    if (answer?.code && answer.code !== "retry") {
      answerArea.current?.scrollIntoView({block: "nearest", behavior:
        matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
    }
  }, [answer]);

  useEffect(() => {
    return () => { if (manualPlayback) URL.revokeObjectURL(manualPlayback); };
  }, [manualPlayback]);

  const busy = phase === "opening" || phase === "recording" || phase === "transcribing" || phase === "checking" || submitting;

  async function play(text: string, language: "en" | "hi") {
    const playback = ++latestPlayback.current;
    speaker.current?.pause();
    setManualPlayback("");
    setPhase("speaking");
    try {
      const blob = await api<Blob>("speak", {text, language});
      if (playback !== latestPlayback.current) return;
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      speaker.current = audio;
      const clean = () => {
        URL.revokeObjectURL(url);
        if (speaker.current === audio) {
          speaker.current = undefined;
          setPhase(value => value === "speaking" ? "idle" : value);
        }
      };
      audio.onended = audio.onerror = audio.onpause = clean;
      try {
        await audio.play();
      } catch {
        speaker.current = undefined;
        setPhase("idle");
        setManualPlayback(url);
      }
    } catch (failure) {
      setError((failure as Error).message);
      setPhase("idle");
    }
  }

  async function stopRecording() {
    const finish = stop.current;
    if (!finish) return;
    stop.current = undefined;
    window.clearTimeout(cutoff.current);
    setPhase("transcribing");
    setVolume(0);
    try {
      const recording = await finish();
      const output = await api<{text: string}>("transcribe", recording);
      setTranscript(output.text);
      setMessage("Check your transcript, then continue.");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setPhase("idle");
    }
  }

  async function toggleMic() {
    if (phase === "recording") {
      await stopRecording();
      return;
    }
    if (busy) return;
    latestPlayback.current++;
    setManualPlayback("");
    speaker.current?.pause();
    setPhase("opening");
    setError("");
    setMessage("");
    try {
      stop.current = await record(setVolume);
      setPhase("recording");
      cutoff.current = window.setTimeout(stopRecording, 19800);
    } catch {
      setError("Microphone unavailable. Allow access in your browser or use the text field.");
      setPhase("idle");
    }
  }

  async function submit(text = transcript, followup = answer?.code === "clarify") {
    if (!text.trim() || busy) return;
    setError("");
    setMessage("");
    if (mode === "note") {
      await change("instructions", {text, account, shared}, "Instruction saved.");
      return;
    }
    setPhase("checking");
    try {
      const value = await api<Answer>("ask", {text, followup});
      setAnswer(value);
      void play(value.speech, value.language);
    } catch (failure) {
      setError((failure as Error).message);
      setPhase("idle");
    }
  }

  async function change(path: string, data: unknown = {}, success = "") {
    if (busy) return;
    latestPlayback.current++;
    setManualPlayback("");
    speaker.current?.pause();
    setSubmitting(true);
    setError("");
    try {
      setHome(await api<Household>(path, data));
      setMessage(success);
      setAnswer(undefined);
      if (path.startsWith("role/") || path === "reset") {
        setMode("ask");
        setTranscript("");
      }
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  function example(value: string) {
    setMode("ask");
    setAnswer(undefined);
    setTranscript(value);
    setError("");
    void play(value, "hi");
    voiceArea.current?.scrollIntoView({block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
  }

  const mother = home?.person === "mother";
  const status = {
    idle: mode === "ask" ? "Tap the mic to speak" : "Tap to record an instruction",
    opening: "Opening microphone…", recording: "Listening · tap to stop",
    transcribing: "Transcribing on this server…", checking: "Checking household records…", speaking: "Playing audio…",
  }[phase];

  return <>
    <header className="header">
      <div className="shell header-inner">
        <div className="brand"><span className="brand-mark"><House size={23} strokeWidth={1.65}/></span>
          <div><strong>Ghar Ki File</strong><span lang="hi">घर की फ़ाइल</span></div>
        </div>
        <div className="header-actions">
          <button className="outline icon-button" aria-label="Demo controls" onClick={() => openDialog.current?.showModal()}>
            <Settings2 size={18}/><span>Demo controls</span>
          </button>
          <label className="profile"><span className="avatar">{mother ? "M" : "A"}</span>
            <select aria-label="Active demo family member" value={home?.person ?? "son"} disabled={busy || !home}
              onChange={event => change("role/" + event.target.value)}>
              <option value="son">Arjun · Son</option><option value="mother">Meera · माँ</option>
            </select><ChevronDown size={14}/></label>
        </div>
      </div>
    </header>
    <main className="shell">
      <section className="hero">
        <div className="hero-content">
          <div className="eyebrow"><span/>THE SHARMA FAMILY FILE</div>
          <h1>How we run<br/>our home<span>.</span></h1>
          <p>Leave the details in your own words. Help someone in the family pick up where you left off.</p>
          <a href="#voice" className="hero-link">Try a handover <ArrowDown size={15}/></a>
        </div>
        <div className="hero-art"><img src="/household.webp" alt="A mother and her adult son look through a family folder at home"/></div>
      </section>

      <div className="section-label"><h2>Family playbook</h2><span><FolderOpen size={16}/> Sample household</span></div>
      <div className="workspace">
        <section className="panel voice-panel" id="voice" ref={voiceArea}>
          <div className="tabs" aria-label="Voice task">
            <button className={mode === "ask" ? "selected" : ""} disabled={busy}
              onClick={() => {setMode("ask"); setTranscript(""); setAnswer(undefined);}}><AudioLines size={17}/> Ask the file</button>
            <button className={mode === "note" ? "selected" : ""} disabled={busy}
              onClick={() => {setMode("note"); setTranscript(""); setAnswer(undefined);}}><Plus size={17}/> Leave an instruction</button>
          </div>
          {mode === "note" && !mother ? <div className="note-gate">
            <h3>Leave an instruction as Meera</h3>
            <p>Meera manages the household accounts and decides which instructions Arjun can see.</p>
            <button className="solid" disabled={busy || !home} onClick={() => change("role/mother").then(() => setMode("note"))}>Switch to Meera</button>
          </div> : <>
            <div className="voice-stage">
              <h3>{mode === "ask" ? "Ask in your own words" : "How do you do it?"}</h3>
              <p>{mode === "ask" ? "Try Hindi, Hinglish, or English." : "Record a detail that someone else should know."}</p>
              <div className={"wave " + (phase === "recording" ? "live" : "")} aria-hidden="true">
                {BARS.map((bar, index) => <i key={index} style={{height: phase === "recording" ? Math.max(4, bar * (.10 + volume)) : bar * .55}}/>)}
              </div>
              <button className={"mic " + (phase === "recording" ? "recording" : "")}
                aria-label={phase === "recording" ? "Stop recording" : "Start microphone"}
                disabled={busy && phase !== "recording"} onClick={toggleMic}>
                {phase === "recording" ? <Square size={25} fill="currentColor"/> : <Mic size={28}/>}
              </button>
              <p className="status" role="status">{status}</p>
            </div>
            <form onSubmit={event => {event.preventDefault(); void submit();}} className="composer">
              <label htmlFor="transcript">{mode === "ask" ? "Question or transcript" : "Instruction transcript"}</label>
              <textarea id="transcript" value={transcript} onChange={event => setTranscript(event.target.value)}
                placeholder="Speak or type here…" maxLength={600} rows={2} disabled={busy}/>
              {mode === "note" && <div className="link-account">
                <label htmlFor="linked-account">Link this electricity account</label>
                <select id="linked-account" value={account} onChange={event => setAccount(event.target.value)}>
                  {home?.accounts.map(item => <option value={item.id} key={item.id}>{item.name} · {item.ending}</option>)}
                </select>
                <label className="checkbox"><input type="checkbox" checked={shared} onChange={event => setShared(event.target.checked)}/> Share with Arjun</label>
              </div>}
              <div className="composer-actions">
                {mode === "note" ? <button type="button" className="plain" onClick={() => setTranscript(NOTE_EXAMPLE)} disabled={busy}>Use example</button>
                  : <span className="hint">You can edit the transcript before sending.</span>}
                <button className="solid" disabled={busy || !transcript.trim() || !home}>{mode === "ask" ? "Check the file" : "Save instruction"}</button>
              </div>
            </form>
          </>}
          {manualPlayback && <audio className="manual-audio" controls src={manualPlayback} aria-label="Play the spoken response"/>}
          {message && <p className="message" role="status">{message}</p>}
          {error && <p className="message error" role="alert">{error}</p>}
        </section>

        <aside className="panel tasks">
          <div className="tasks-heading"><h3>Practise a handover</h3><p>Hear an example, then ask it yourself.</p></div>
          <button className="task" disabled={busy} onClick={() => example(BILL_EXAMPLE)}>
            <span className="task-icon bill"><Zap size={23}/></span><span><strong>Electricity bill</strong><small>Check if the old flat’s bill was paid</small></span><Play size={17}/>
          </button>
          <button className="task" disabled={busy} onClick={() => example(CARD_EXAMPLE)}>
            <span className="task-icon insurance"><ShieldCheck size={23}/></span><span><strong>Health insurance</strong><small>Find the card for a hospital visit</small></span><Play size={17}/>
          </button>
          <div className="task-divider"/>
          <div className="saved-note">
            <span className="eyebrow"><ClipboardCheck size={17}/> FROM THE FAMILY FILE</span>
            {home?.notes.old ? <><blockquote>{home.notes.old.text}</blockquote><small>Meera · Old flat electricity</small></>
              : <p>No old-flat instruction shared with this profile.</p>}
            {mother && home?.gap && <p className="gap">Arjun requested a current insurance card.</p>}
            {mother && home?.cards.some(card => card.id === "current") &&
              <button className="outline share" onClick={() => change("share", {}, "Current card shared with Arjun.")} disabled={busy}><ShieldCheck size={16}/> Share current card with Arjun</button>}
          </div>
        </aside>
      </div>

      {answer && <section className="panel answer" aria-live="polite" ref={answerArea}>
        <div className="answer-head">
          <div><div className="eyebrow"><BadgeCheck size={16}/> HOUSEHOLD CHECK</div><h3>{answer.title}</h3></div>
          <button className="outline" disabled={busy} onClick={() => play(answer.speech, answer.language)}><Volume2 size={16}/> Replay</button>
        </div>
        {answer.lines.map(line => <p key={line}>{line}</p>)}
        {answer.checked_at && <p className="hint">Last biller check · {new Date(answer.checked_at).toLocaleString("en-IN")}</p>}
        {answer.code === "clarify" && <div className="clarify">
          {["Old flat", "New flat"].map(flat => <button key={flat} className="outline" disabled={busy} onClick={() => {
            setTranscript(flat); void submit(flat, true);
          }}>{flat}</button>)}</div>}
        <div className="records">{answer.records?.map(bill => <BillCard key={bill.kind} bill={bill}
          mismatch={answer.records?.length === 2 && answer.records[0].account !== answer.records[1].account}/>)}
          {answer.cards?.map(card => <InsuranceCard key={card.id} card={card}/>)}
        </div>
        {answer.instruction && <p className="instruction"><strong>Meera’s instruction</strong> {answer.instruction}</p>}
        {answer.code === "expired" && !mother && <button className="solid" disabled={busy || home?.gap}
          onClick={async () => {await change("gap", {}, "Handover gap saved. Switch to Meera to share the current card.");}}>
          {home?.gap ? "Request recorded" : "Record missing current card"}</button>}
      </section>}

      <footer><span>Ghar Ki File</span><span>Fictional records for practising a household handover</span></footer>
    </main>
    <dialog ref={openDialog} aria-labelledby="demo-heading">
      <h2 id="demo-heading">Demo controls</h2>
      <p><CircleHelp size={16}/> Change the simulated biller response for this household.</p>
      <label htmlFor="scenario">Biller response</label>
      <select id="scenario" disabled={busy || !home} value={home?.scenario ?? "mismatch"} onChange={event => change("scenario/" + event.target.value, {}, "Demo biller updated. Ask the question again.")}>
        <option value="mismatch">Receipt belongs to the other flat</option>
        <option value="paid">Old flat paid, matching receipt</option>
        <option value="wrong_month">Old flat receipt from last month</option>
        <option value="outage">Biller unavailable</option>
      </select>
      <div className="dialog-actions">
        <button className="outline" disabled={busy} onClick={() => change("reset", {}, "Sample household reset.").then(() => openDialog.current?.close())}><RotateCcw size={16}/> Reset sample</button>
        <button className="solid" onClick={() => openDialog.current?.close()}>Done</button>
      </div>
    </dialog>
  </>;
}

createRoot(document.getElementById("root")!).render(<App/>);
