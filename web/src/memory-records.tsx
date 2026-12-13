import {useEffect, useRef} from "react";
import {FileText, LockKeyhole, PencilLine, Users, type LucideIcon} from "lucide-react";
import "@fontsource/jetbrains-mono/latin-500.css";
import type {Memory} from "./client";
import {SourceProof} from "./memory-sources";
import "./memory-records.css";

const diagrams: Record<string, string> = {
  Bills: "ledger",
  Documents: "file",
  "Health & insurance": "stack",
  "Home care": "loop",
  Routines: "loop",
  Contacts: "stack",
};
const recordDate = new Intl.DateTimeFormat("en-IN", {day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata"});

function MemoryDiagram({category, icon: Icon}: {category: string; icon: LucideIcon}) {
  const diagram = diagrams[category] ?? "file";
  return <div className="memory-diagram" data-diagram={diagram} aria-hidden="true">
    <svg viewBox="0 0 320 176" fill="none">
      {diagram === "loop" ? <>
        <path className="memory-draw" pathLength="1" d="M160 24 271 88 160 152 49 88Z"/>
        <path className="memory-diagram-faint" d="M160 36 250 88 160 140 70 88ZM34 88h252M160 11v154"/>
        <g className="memory-node">
          <rect x="151" y="15" width="18" height="18" rx="4"/><rect x="262" y="79" width="18" height="18" rx="4"/>
          <rect x="151" y="143" width="18" height="18" rx="4"/><rect x="40" y="79" width="18" height="18" rx="4"/>
        </g>
      </> : diagram === "ledger" ? <>
        <path className="memory-diagram-faint" d="M34 130h252M34 150h252M58 20v136M262 20v136"/>
        <path className="memory-draw" pathLength="1" d="M68 127h23c10 0 10-21 20-21h14m127 21h-23c-10 0-10-21-20-21h-14M68 47h23c10 0 10 21 20 21h14m127-21h-23c-10 0-10 21-20 21h-14"/>
        <g className="memory-node"><circle cx="68" cy="47" r="4"/><circle cx="68" cy="127" r="4"/><circle cx="252" cy="47" r="4"/><circle cx="252" cy="127" r="4"/></g>
      </> : diagram === "stack" ? <>
        <rect className="memory-diagram-faint" x="53" y="33" width="214" height="39" rx="7"/>
        <rect className="memory-diagram-faint" x="53" y="65" width="214" height="46" rx="7"/>
        <rect className="memory-diagram-faint" x="53" y="104" width="214" height="39" rx="7"/>
        <path className="memory-draw" pathLength="1" d="M70 51h34m113 0h31m-178 37h34m113 0h31m-178 36h34m113 0h31"/>
        <g className="memory-node"><circle cx="80" cy="51" r="3"/><circle cx="80" cy="88" r="3"/><circle cx="80" cy="124" r="3"/></g>
      </> : <>
        <path className="memory-diagram-faint" d="M88 34h130l15 15v92H88zM105 42V25h127l13 12v91h-13M76 107V50h13"/>
        <path className="memory-draw" pathLength="1" d="M101 60h22m-22 12h20m-20 33h20m-20 12h32m66-57h21m-21 12h21m-21 33h21m-29 12h29"/>
        <path className="memory-diagram-faint" d="M68 34h10m-5-5v10m168 100h10m-5-5v10"/>
      </>}
      <rect className="memory-icon-holder" x="127" y="55" width="66" height="66" rx="14"/>
      <Icon x={142} y={70} size={36} strokeWidth={1.35}/>
    </svg>
  </div>;
}

export function MemoryRecords({entries, recordId, role, icons, editing, edit}: {
  entries: Memory[];
  recordId: string;
  role: Memory["author"];
  icons: Readonly<Record<string, {icon: LucideIcon}>>;
  editing: boolean;
  edit: (entry: Memory) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = grid.current;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    if (!list || preference.matches) return;

    const animations = new Set<Animation>();
    const observer = new IntersectionObserver(changes => {
      for (const change of changes) {
        if (!change.isIntersecting) continue;
        const card = change.target as HTMLElement;
        observer.unobserve(card);
        card.dataset.revealed = "true";
        if (card.id === "memory-" + recordId || preference.matches) continue;
        const animation = card.animate([{opacity: .12, transform: "translateY(12px)"}, {opacity: 1, transform: "translateY(0)"}], {
          duration: 400, delay: Number(card.dataset.stagger) * 90, easing: "cubic-bezier(.2,.8,.3,1)", fill: "backwards",
        });
        animations.add(animation);
        animation.onfinish = () => animations.delete(animation);
      }
    }, {threshold: 0, rootMargin: "0px 0px -24px"});

    for (const card of list.querySelectorAll(".memory-record:not([data-revealed])")) observer.observe(card);
    const stopMotion = () => {
      if (preference.matches) for (const animation of animations) animation.cancel();
    };
    preference.addEventListener("change", stopMotion);
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", stopMotion);
      for (const animation of animations) animation.cancel();
    };
  }, [entries, recordId]);

  return <div className="memory-records" ref={grid}>
    {entries.map((entry, index) => {
      const titleId = "memory-title-" + entry.id;
      return <article className="memory-record" key={entry.id} id={"memory-" + entry.id} tabIndex={-1}
        aria-labelledby={titleId} data-selected={entry.id === recordId || undefined} data-stagger={index % 4}>
        <MemoryDiagram category={entry.category} icon={icons[entry.category]?.icon ?? FileText}/>
        <div className="memory-record-copy">
          <header className="memory-record-meta">
            <span>{entry.category}</span>
            <span className="memory-record-access" data-shared={entry.shared}>
              {entry.shared ? <Users size={14}/> : <LockKeyhole size={13}/>}
              {entry.shared ? "Shared" : "Private"}
            </span>
          </header>
          <h3 id={titleId}>{entry.title}</h3>
          <p>{entry.body}</p>
          <SourceProof memory={entry}/>
          <footer className="memory-record-footer">
            <div className="memory-record-author">
              <span className="memory-record-initial" aria-hidden="true">{entry.author_name.slice(0, 1)}</span>
              <div><strong>{entry.author_name}</strong>
                {entry.updated_at && <time dateTime={entry.updated_at}>Updated {recordDate.format(new Date(entry.updated_at))}</time>}
              </div>
            </div>
            {entry.author === role && <button type="button" className="memory-lab-button" aria-label={"Edit " + entry.title}
              disabled={editing} onClick={() => edit(entry)}><PencilLine size={15}/> Edit</button>}
          </footer>
        </div>
      </article>;
    })}
  </div>;
}
