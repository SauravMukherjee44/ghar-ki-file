import {useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent as ReactPointerEvent, type RefObject} from "react";
import {ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, List, LockKeyhole, Maximize2, PencilLine, Plus, Search, Users, type LucideIcon} from "lucide-react";
import {archiveHref, type Memory} from "./client";
import {SourceProof} from "./memory-sources";
import "./memory-books.css";

export type MemoryBook = {key: string; title: string; icon: LucideIcon; chapters: Memory[]};
const chapterDate = new Intl.DateTimeFormat("en-IN", {dateStyle: "medium", timeZone: "Asia/Kolkata"});
const chapterCount = (value: number) => value === 1 ? "1 chapter" : `${value} chapters`;
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const coverArt: Partial<Record<string, string>> = {
  Bills: "page",
  Documents: "grid",
  "Health & insurance": "shaping",
  "Home care": "marks",
  Routines: "weather",
  Contacts: "systems",
};
const spineTitles: Partial<Record<string, string>> = {"Health & insurance": "Health", "Home care": "Home care"};
type ExpandRoom = {button: RefObject<HTMLButtonElement | null>; open: () => void};

function Hardcover({book, open = false}: {book: MemoryBook; open?: boolean}) {
  const {icon: Icon} = book;
  const art = coverArt[book.key];
  return <span className="folio-cover" data-book={book.key} data-open={open || undefined} aria-hidden="true">
    <span className="folio-binding">
      <span className="folio-book-back"/>
      <span className="folio-book-spine"/>
      <span className="folio-book-pages"/>
      <span className="folio-book-front">
        <small><Icon size={13} strokeWidth={1.6}/> Ghar Ki File</small>
        {art && <span className="folio-cover-art"><img src={`/motion/book-${art}.webp`} alt="" draggable={false}/></span>}
        <strong>{book.title}</strong>
      </span>
    </span>
  </span>;
}

export function MemoryShelf({books, total, query, onQuery, matches, onAdd, expand, expanded, selection}: {
  books: MemoryBook[]; total: number; query: string; onQuery: (query: string) => void; matches: Memory[]; onAdd: () => void;
  expand?: ExpandRoom; expanded: boolean; selection: RefObject<string>;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const [center, setCenter] = useState(() => Math.max(0, books.findIndex(item => item.key === selection.current)));
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{pointer: number; x: number; left: number; moved: boolean} | undefined>(undefined);
  const ignoreClick = useRef(false);
  const book = books[center];

  function centerOn(index: number, behavior: ScrollBehavior = reduceMotion() ? "instant" : "smooth") {
    const viewport = rail.current;
    const destination = viewport?.querySelectorAll<HTMLAnchorElement>(".folio-shelf-book")[index];
    if (!viewport || !destination) return;
    viewport.scrollTo({
      left: destination.offsetLeft - (viewport.clientWidth - destination.offsetWidth) / 2,
      behavior,
    });
  }

  useLayoutEffect(() => {
    const viewport = rail.current;
    if (!viewport) return;
    const observer = new ResizeObserver(() => centerOn(Math.max(0, books.findIndex(item => item.key === selection.current)), "instant"));
    centerOn(center, "instant");
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [books, selection]);

  function trackCenter() {
    const viewport = rail.current;
    if (!viewport) return;
    const middle = viewport.scrollLeft + viewport.clientWidth / 2;
    const distances = [...viewport.querySelectorAll<HTMLAnchorElement>(".folio-shelf-book")]
      .map(cover => Math.abs(cover.offsetLeft + cover.offsetWidth / 2 - middle));
    const nearest = distances.indexOf(Math.min(...distances));
    if (nearest >= 0) {
      selection.current = books[nearest].key;
      setCenter(nearest);
    }
  }

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    ignoreClick.current = false;
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    drag.current = {pointer: event.pointerId, x: event.clientX, left: event.currentTarget.scrollLeft, moved: false};
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.pointer !== event.pointerId) return;
    const shift = event.clientX - start.x;
    if (!start.moved && Math.abs(shift) < 7) return;
    if (!start.moved) {
      event.currentTarget.setPointerCapture(event.pointerId);
      start.moved = true;
      ignoreClick.current = true;
      setDragging(true);
    }
    event.currentTarget.scrollLeft = start.left - shift;
  }

  function finishDrag() {
    drag.current = undefined;
    setDragging(false);
  }

  return <>
    <section className="folio-room" data-expanded={expanded || undefined} aria-labelledby="folio-library-title">
      <div className="folio-room-intro">
        <h1 id="folio-library-title">The family bookshelf</h1>
        <p>{books.length} books <span aria-hidden="true">·</span> {total} saved memories</p>
        <div className="folio-room-actions">
          {expand && <button type="button" className="primary" ref={expand.button} onClick={expand.open}><Maximize2 size={17}/> Expand room</button>}
          <button type="button" className="secondary" onClick={onAdd}><Plus size={17}/> Add a memory</button>
          <a className="secondary" href="#memories/index"><List size={17}/> Record index</a>
        </div>
      </div>
      <div className="folio-stage">
        <div className="folio-rail" ref={rail} role="group" aria-label="Scroll through the books" data-dragging={dragging || undefined}
          onScroll={trackCenter} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={finishDrag}
          onPointerCancel={finishDrag} onLostPointerCapture={finishDrag}
          onPointerLeave={() => {if (!drag.current?.moved) finishDrag();}}
          onClickCapture={event => {
            if (ignoreClick.current && event.detail !== 0) event.preventDefault();
            ignoreClick.current = false;
          }}
          onKeyDown={event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const covers = [...event.currentTarget.querySelectorAll<HTMLAnchorElement>(".folio-shelf-book")];
            const focused = covers.findIndex(cover => cover === document.activeElement);
            const next = Math.max(0, Math.min(books.length - 1, (focused < 0 ? center : focused) + (event.key === "ArrowRight" ? 1 : -1)));
            covers[next]?.focus({preventScroll: true});
            centerOn(next);
          }}>
          {books.map((item, index) => {
            const offset = Math.max(-2, Math.min(2, index - center));
            return <a key={item.key} className="folio-shelf-book" href={archiveHref(item.key)} draggable={false}
              aria-label={`Open ${item.title}, ${chapterCount(item.chapters.length)}`} data-focused={center === index || undefined}
              style={{"--folio-tilt": `${-offset * 11}deg`, "--folio-rise": `${Math.abs(offset) * 8}px`} as CSSProperties}>
              <Hardcover book={item}/>
            </a>;
          })}
        </div>
        <div className="folio-carousel-controls">
          <button type="button" className="folio-arrow" aria-label="Previous book on shelf" disabled={center === 0}
            onClick={() => centerOn(center - 1)}><ChevronLeft size={20}/></button>
          {book && <a href={archiveHref(book.key)}><strong>{book.title}</strong><small>{chapterCount(book.chapters.length)} · Open book</small></a>}
          <button type="button" className="folio-arrow" aria-label="Next book on shelf" disabled={center === books.length - 1}
            onClick={() => centerOn(center + 1)}><ChevronRight size={20}/></button>
        </div>
      </div>
      <nav className="folio-spines" aria-label="Book spines">
        {books.map((item, index) => <a key={item.key} href={archiveHref(item.key)} data-book={item.key} title={item.title}
          data-focused={index === center || undefined}
          aria-label={`Pull ${item.title} from the shelf`}>
          <item.icon size={15} aria-hidden="true"/><span>{expanded ? spineTitles[item.key] ?? item.key : item.title}</span>
        </a>)}
      </nav>
    </section>
    {!expanded && <section className="folio-search panel newspaper-frame" aria-label="Find a chapter">
      <label htmlFor="folio-search">Find a chapter</label>
      <div className="folio-search-input"><Search size={18} aria-hidden="true"/>
        <input id="folio-search" type="search" placeholder="Search titles, details or contributors" value={query}
          onChange={event => onQuery(event.target.value)}/>
      </div>
      {query.trim() && <>
        <p role="status">{matches.length} {matches.length === 1 ? "chapter found" : "chapters found"}</p>
        <ul className="folio-search-results">
          {matches.map(entry => <li key={entry.id}>
            <a href={archiveHref(entry.category, entry.id)}><span><strong>{entry.title}</strong><small>{entry.category} · {entry.author_name}</small></span>
              <ArrowRight size={16}/></a>
          </li>)}
        </ul>
      </>}
    </section>}
  </>;
}

export function MemoryReader({book, books, recordId, role, editing, edit, onAdd, expand}: {
  book: MemoryBook; books: MemoryBook[]; recordId: string; role: Memory["author"];
  editing: boolean; edit: (entry: Memory) => void; onAdd: () => void;
  expand?: ExpandRoom;
}) {
  const leaves = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(recordId || book.chapters[0]?.id || "");
  const activeIndex = Math.max(0, book.chapters.findIndex(item => item.id === active));
  const bookIndex = books.findIndex(item => item.key === book.key);
  const unavailable = Boolean(recordId && !book.chapters.some(chapter => chapter.id === recordId));

  useEffect(() => {
    if (editing || !leaves.current) return;
    const viewport = leaves.current;
    const page = book.chapters.find(item => item.id === recordId) ?? book.chapters[0];
    const article = page ? document.getElementById("memory-" + page.id) : null;
    setActive(page?.id ?? "");
    viewport.scrollTop = article?.offsetTop ?? 0;
    if (article && recordId && page?.id === recordId) article.focus({preventScroll: true});
  }, [book, recordId, editing]);

  function trackChapter() {
    const viewport = leaves.current;
    if (!viewport) return;
    const pages = [...viewport.querySelectorAll<HTMLElement>("[data-chapter]")];
    const limit = viewport.scrollTop + Math.min(viewport.clientHeight / 3, 80);
    const atEnd = viewport.scrollHeight > viewport.clientHeight && viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 2;
    const page = atEnd ? pages.at(-1) : pages.reverse().find(item => item.offsetTop <= limit);
    if (page?.dataset.chapter) setActive(page.dataset.chapter);
  }

  function chapterLink(position: number) {
    const chapter = book.chapters[position];
    return chapter ? archiveHref(book.key, chapter.id) : undefined;
  }

  function goToChapter(href: string) {
    if (window.location.hash !== href) {
      window.location.hash = href;
      return;
    }
    const chapter = book.chapters.find(item => archiveHref(book.key, item.id) === href);
    const article = chapter && document.getElementById("memory-" + chapter.id);
    if (!article || !leaves.current) return;
    leaves.current.scrollTop = article.offsetTop;
    article.focus({preventScroll: true});
    setActive(chapter.id);
  }

  function followChapter(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goToChapter(event.currentTarget.hash);
  }

  return <section className="folio-reader" aria-labelledby="folio-reader-title">
    <header className="folio-reader-header">
      <div>
        <a className="folio-back" href="#memories"><ArrowLeft size={17}/> Back to bookshelf</a>
        <h1 id="folio-reader-title">{book.title}</h1>
        <p>{chapterCount(book.chapters.length)}</p>
      </div>
      <div className="folio-reader-actions">
        {expand && <button type="button" className="secondary" ref={expand.button} onClick={expand.open}><Maximize2 size={16}/> Expand room</button>}
        <button type="button" className="secondary" disabled={editing} onClick={onAdd}><Plus size={16}/> Add a chapter</button>
      </div>
    </header>
    <div className="folio-spread">
      <aside className="folio-contents">
        <Hardcover book={book} open/>
        <h2>Contents</h2>
        <nav aria-label="Chapters in this book">
          <ol>{book.chapters.map((entry, index) => <li key={entry.id}>
            <a href={archiveHref(book.key, entry.id)} onClick={followChapter} aria-current={entry.id === active ? "location" : undefined}>
              <span>{String(index + 1).padStart(2, "0")}</span>{entry.title}
            </a>
          </li>)}</ol>
        </nav>
      </aside>
      <div className="folio-reading">
        {book.chapters.length > 0 && <>
          <div className="folio-chapter-toolbar">
            <label>Go to chapter<select value={book.chapters[activeIndex]?.id ?? ""} onChange={event => {
              goToChapter(archiveHref(book.key, event.target.value));
            }}>
              {book.chapters.map((entry, index) => <option key={entry.id} value={entry.id}>{index + 1}. {entry.title}</option>)}
            </select></label>
            <div className="folio-chapter-count" role="status">Chapter {activeIndex + 1} of {book.chapters.length}</div>
          </div>
          {unavailable && <p className="folio-chapter-notice" role="status">This chapter is unavailable to the current profile.</p>}
          <div className="folio-leaves" tabIndex={0} role="region" aria-label="Scroll through chapters" ref={leaves} onScroll={trackChapter}
            onKeyDown={event => {
              if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) return;
              const href = event.key === "ArrowLeft" ? chapterLink(activeIndex - 1)
                : event.key === "ArrowRight" ? chapterLink(activeIndex + 1) : undefined;
              if (href) {
                event.preventDefault();
                goToChapter(href);
              }
            }}>
            {book.chapters.map((entry, index) => <article key={entry.id} className="folio-leaf" data-chapter={entry.id}
              id={"memory-" + entry.id} tabIndex={-1} aria-labelledby={"folio-title-" + entry.id}>
              <header><span>Chapter {String(index + 1).padStart(2, "0")}</span>
                <span className="folio-access" data-shared={entry.shared}>{entry.shared ? <Users size={14}/> : <LockKeyhole size={14}/>}
                  {entry.shared ? "Shared" : "Private"}</span>
              </header>
              <h2 id={"folio-title-" + entry.id}>{entry.title}</h2>
              <p>{entry.body}</p>
              <SourceProof memory={entry}/>
              <footer>
                <div><strong>{entry.author_name}</strong>
                  {entry.updated_at && <time dateTime={entry.updated_at}>Updated {chapterDate.format(new Date(entry.updated_at))}</time>}</div>
                {entry.author === role && <button className="quiet" type="button" aria-label={"Edit " + entry.title}
                  disabled={editing} onClick={() => edit(entry)}><PencilLine size={16}/> Edit</button>}
              </footer>
            </article>)}
          </div>
          <nav className="folio-page-turn" aria-label="Turn chapters">
            {chapterLink(activeIndex - 1)
              ? <a className="secondary" href={chapterLink(activeIndex - 1)} onClick={followChapter}><ChevronLeft size={18}/> Previous chapter</a>
              : <button className="secondary" disabled><ChevronLeft size={18}/> Previous chapter</button>}
            {chapterLink(activeIndex + 1)
              ? <a className="secondary" href={chapterLink(activeIndex + 1)} onClick={followChapter}>Next chapter <ChevronRight size={18}/></a>
              : <button className="secondary" disabled>Next chapter <ChevronRight size={18}/></button>}
          </nav>
        </>}
        {!book.chapters.length && <p className="folio-chapter-notice" role="status">
          {recordId ? "This chapter is unavailable to the current profile." : "No chapters are available in this book yet."}
        </p>}
      </div>
    </div>
    <nav className="folio-book-turn" aria-label="Switch to another book">
      {books[bookIndex - 1] && <a href={archiveHref(books[bookIndex - 1].key)}><ChevronLeft size={17}/>
        <span><small>Previous book</small><strong>{books[bookIndex - 1].title}</strong></span></a>}
      {books[bookIndex + 1] && <a href={archiveHref(books[bookIndex + 1].key)}><span><small>Next book</small>
        <strong>{books[bookIndex + 1].title}</strong></span><ChevronRight size={17}/></a>}
    </nav>
  </section>;
}
