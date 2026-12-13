import {useEffect, useRef} from "react";
import {ArrowRight, AudioLines, FileText, Mic, Square, Volume2, X} from "lucide-react";
import {archiveHref, type Memory, type SpokenAssignmentDraft, type SpokenMemoryDraft} from "./client";
import type {Bill} from "./evidence";
import type {InsuranceCard} from "./insurance";
import "./companion.css";

const destinations = {
  welcome: {href: "#welcome", title: "Home"},
  home: {href: "#home", title: "Today"},
  ask: {href: "#ask", title: "Ask the File"},
  memories: {href: "#memories", title: "Family Memories"},
  accounts: {href: "#accounts", title: "Cards & Utilities"},
  workflows: {href: "#workflows", title: "Handovers"},
  family: {href: "#family", title: "Family Workspace"},
  settings: {href: "#settings", title: "Settings"},
  research: {href: "#research", title: "Research & Results"},
  new_memory: {href: "#memories/new", title: "Add a memory"},
  insurance: {href: "#workflows/insurance", title: "Insurance handover"},
  documents: {href: "#memories/Documents", title: "Documents folder"},
  link_account: {href: "#accounts/link", title: "Link a card or account"},
} as const;

export type CompanionAnswer = {
  title: string; lines: string[]; code: string; destination?: string; memories?: Memory[];
  utility_account?: string; cards?: InsuranceCard[]; records?: Bill[];
  memory_draft?: SpokenMemoryDraft; assignment_draft?: SpokenAssignmentDraft;
};

export function companionDestination(answer: CompanionAnswer) {
  const id = answer.destination;
  return ["navigation", "memory_review", "assignment_review"].includes(answer.code) && id && Object.hasOwn(destinations, id)
    ? destinations[id as keyof typeof destinations] : undefined;
}

type Props = {
  open: boolean; profile: string; transcript: string; answer?: CompanionAnswer; failure: string;
  status: string; activity: "idle" | "working" | "listening" | "speaking";
  micLabel: string; micDisabled: boolean; canReplay: boolean;
  onOpen: () => void; onClose: () => void; onMic: () => void;
  onReplay?: () => void;
};

export function Companion(props: Props) {
  const {open, profile, transcript, answer, failure, status, activity, micLabel, micDisabled, canReplay,
    onOpen, onClose, onMic, onReplay} = props;
  const dismiss = useRef<HTMLButtonElement>(null);
  const launch = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const destination = answer && companionDestination(answer);
  const microphoneOn = /^(End|Stop|Cancel)/.test(micLabel);

  useEffect(() => {
    if (open) dismiss.current?.focus({preventScroll: true});
    else if (wasOpen.current) launch.current?.focus({preventScroll: true});
    wasOpen.current = open;
  }, [open]);

  const portrait = <img className="mitra-pet" src="/mitra-pet.png" width="84" height="84" alt=""/>;
  return <div className="mitra-dock" data-activity={activity}>
    {open ? <section className="mitra-panel" id="mitra-panel" role="dialog" aria-labelledby="mitra-title"
      onKeyDown={event => { if (event.key === "Escape") {event.stopPropagation(); onClose();} }}>
      <header className="mitra-header">
        <div className="mitra-portrait">{portrait}</div>
        <div className="mitra-identity"><h2 id="mitra-title">Mitra</h2><p>Household companion</p></div>
        <button type="button" className="mitra-icon mitra-dismiss" ref={dismiss} onClick={onClose} aria-label="Close Mitra">
          <X size={20}/>
        </button>
      </header>
      <div className="mitra-feed">
        <p className="mitra-context"><span aria-hidden="true"/> {profile}<span aria-hidden="true"> / </span><span role="status">{status}</span></p>
        {failure && <p className="mitra-error" role="alert">{failure}</p>}
        {transcript && <div className="mitra-transcript"><strong>You</strong><p dir="auto">{transcript}</p></div>}
        {answer ? <div className="mitra-answer" aria-live="polite">
          <div className="mitra-answer-title"><h3>{answer.title}</h3>{onReplay &&
            <button type="button" className="mitra-icon mitra-replay" aria-label="Replay Mitra’s answer"
              onClick={onReplay} disabled={!canReplay}><Volume2 size={17}/></button>}</div>
          {answer.lines.map((line, index) => <p key={index} dir="auto">{line}</p>)}
          {destination && <a href={destination.href} className="mitra-go"
            onClick={answer.code !== "navigation" ? onClose : undefined}>
            {answer.code === "navigation" ? destination.title : "Review on the page"}<ArrowRight size={15}/>
          </a>}
          {answer.code === "today" && <>
            <a href="#family" className="mitra-record" onClick={onClose}>Open responsibilities <ArrowRight size={15}/></a>
            <a href="#workflows" className="mitra-record" onClick={onClose}>Open handovers <ArrowRight size={15}/></a>
          </>}
          {answer.memories?.slice(0, 3).map(memory => <a className="mitra-record" key={memory.id}
            href={archiveHref(memory.category, memory.id)} onClick={onClose}><FileText size={15}/> {memory.title}</a>)}
          {!destination && (Boolean(answer.cards?.length) || Boolean(answer.records?.length)) &&
            <a href="#ask" className="mitra-go" onClick={onClose}>View full evidence <ArrowRight size={15}/></a>}
          {answer.utility_account && answer.code !== "utility_unlinked" &&
            <a href={"#accounts/" + encodeURIComponent(answer.utility_account)} className="mitra-record" onClick={onClose}>
              Open linked account <ArrowRight size={15}/>
            </a>}
        </div> : <div className="mitra-welcome">
          <h3>What can I help you do?</h3>
          <p>Try “Open Family Memories,” “What do I need to do today?” or “Remember that the spare key is in the top drawer.”</p>
        </div>}
      </div>
      <div className="mitra-controls">
          <button type="button" onClick={onMic} disabled={micDisabled} className="mitra-voice"
            aria-label={micLabel} aria-pressed={microphoneOn}>
            {microphoneOn ? <Square size={15} fill="currentColor"/> : <Mic size={18}/>}
            <span>{microphoneOn ? "Stop" : "Talk to Mitra"}</span>
          </button>
      </div>
    </section> : <button type="button" className="mitra-launch" ref={launch} onClick={onOpen} aria-label="Open Mitra"
      aria-haspopup="dialog">
      <span className="mitra-portrait">{portrait}</span><span className="mitra-launch-copy"><strong>Ask Mitra</strong><AudioLines size={17}/></span>
    </button>}
  </div>;
}
