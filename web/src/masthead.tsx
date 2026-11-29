import {useEffect, useRef, useState} from "react";
import {ArrowRight, Bell, BookOpen, ChevronDown, House, Search, Settings2, Sprout, Users, X} from "lucide-react";
import {archiveHref, type Memory} from "./client";

export function ArchiveSeal({photo = false}: {photo?: boolean}) {
  return <span className={photo ? "archive-seal photo-seal" : "archive-seal brand-seal"} aria-hidden="true">
    <span>{photo ? "Family record" : "Digital bahi khata"}</span>
    {photo ? <b lang="hi">घर की फ़ाइल</b> : <House size={29} strokeWidth={1.4}/>}
    <span>{photo ? "Home archive" : "Ghar Ki File"}</span>
  </span>;
}

const searchLinks = [
  {title: "Insurance handover", detail: "Workflow", href: "#workflows/insurance"},
  {title: "Electricity accounts", detail: "Bahi Khata", href: "#accounts"},
  {title: "Family memories", detail: "Household archive", href: "#memories"},
];

function ArchiveSearch({memories, disabled}: {memories: Memory[]; disabled: boolean}) {
  const [query, setQuery] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.repeat || disabled) return;
      event.preventDefault();
      if (!dialog.current?.open) opener.current?.click();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [disabled]);

  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const results = terms.length ? [
    ...memories.filter(item => {
      const searchable = `${item.title} ${item.body} ${item.hindi ?? ""} ${item.category}`.toLowerCase();
      return terms.every(term => searchable.includes(term));
    })
      .map(item => ({title: item.title, detail: item.category, href: archiveHref(item.category, item.id)})),
    ...searchLinks.filter(link => terms.every(term => `${link.title} ${link.detail}`.toLowerCase().includes(term))),
  ].slice(0, 8) : searchLinks;

  return <>
    <button ref={opener} className="archive-search" aria-label="Search the household file" aria-keyshortcuts="Meta+K Control+K"
      disabled={disabled} onClick={() => {setQuery(""); dialog.current?.showModal();}}>
      <Search size={22}/><span>Search receipts, insurance, gas bills, paperwork…</span><kbd>⌘K</kbd>
    </button>
    <dialog className="archive-search-dialog" aria-labelledby="archive-search-title" ref={dialog}>
      <div className="search-dialog-heading">
        <h2 id="archive-search-title">Search the household file</h2>
        <button className="quiet" onClick={() => dialog.current?.close()} aria-label="Close search"><X size={20}/></button>
      </div>
      <form onSubmit={event => {
        event.preventDefault();
        if (results[0]) {dialog.current?.close(); window.location.hash = results[0].href;}
      }}>
        <label className="search-dialog-field">
          <Search size={19}/><input type="search" aria-label="Search household records" autoFocus
            placeholder="Search by record or folder" value={query} onChange={event => setQuery(event.target.value)}/>
        </label>
      </form>
      <ul className="search-results">
        {results.map(item => <li key={item.href}>
          <a href={item.href} onClick={() => dialog.current?.close()}><BookOpen size={17}/>
            <span><strong>{item.title}</strong><small>{item.detail}</small></span><ArrowRight size={16}/>
          </a>
        </li>)}
      </ul>
      {!results.length && <p>No matching records.</p>}
    </dialog>
  </>;
}

export function Masthead({memories, person, disabled, hasRequest, cardShared, handoverComplete, onRole, onDemo}: {
  memories: Memory[];
  person: "mother" | "son";
  disabled: boolean;
  hasRequest: boolean;
  cardShared: boolean;
  handoverComplete: boolean;
  onRole: (role: string) => void;
  onDemo: () => void;
}) {
  const updates = useRef<HTMLDetailsElement>(null);
  const insuranceUpdate = hasRequest ? "Current insurance card requested"
    : cardShared ? "Current insurance card shared" : "Check the hospital card";

  return <header className="topbar">
    <div className="shell topbar-inner">
      <div className="masthead-brand">
        <a href="#home" className="brand">
          <span className="brand-mark"><Sprout className="brand-leaf leaf-left" size={18}/><House size={23} strokeWidth={1.7}/><Sprout className="brand-leaf leaf-right" size={18}/></span>
          <div><strong>Ghar Ki File</strong><small lang="hi">घर की फ़ाइल</small></div>
        </a>
        <ArchiveSeal/>
      </div>
      <ArchiveSearch memories={memories} disabled={disabled}/>
      <div className="top-actions">
        <button className="quiet icon-button" aria-label="Demo controls" onClick={onDemo}><Settings2 size={20}/><span>Demo controls</span></button>
        <span className="household-postmark"><span><Users size={17}/></span><span><strong>The Sharma Family</strong><small>New Delhi</small></span></span>
        <details className="household-updates" ref={updates}>
          <summary aria-label="Household updates"><Bell size={21}/>{!handoverComplete && <i aria-hidden="true"/>}</summary>
          <div className="update-sheet">
            <h2>Household updates</h2>
            <a href="#workflows/insurance" onClick={() => {if (updates.current) updates.current.open = false;}}>
              {handoverComplete ? "Insurance handover complete" : insuranceUpdate}<ArrowRight size={16}/>
            </a>
            <a href="#accounts" onClick={() => {if (updates.current) updates.current.open = false;}}>Review linked accounts<ArrowRight size={16}/></a>
          </div>
        </details>
        <label className="profile">
          <span className="avatar">{person === "mother" ? "M" : "A"}</span>
          <select aria-label="Active family member" disabled={disabled} value={person} onChange={event => onRole(event.target.value)}>
            <option value="son">Arjun</option><option value="mother">Meera</option>
          </select><ChevronDown size={14}/>
        </label>
      </div>
    </div>
  </header>;
}
