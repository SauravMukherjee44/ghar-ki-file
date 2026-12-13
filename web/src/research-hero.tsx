import {useEffect, useState} from "react";
import {domAnimation, LazyMotion, m, useReducedMotion} from "motion/react";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import {MotionClip} from "./motion-art";
import "./research-hero.css";

const messages = ["Ma, bill receipt?", "Blue folder.", "Found it, Ma."];
const ease = [0.16, 1, 0.3, 1] as const;

function TypingMessages({playing, reduce}: {playing: boolean; reduce: boolean}) {
  const [message, setMessage] = useState(0);
  const [count, setCount] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const text = messages[message];

  useEffect(() => {
    if (!playing || reduce) return;
    const atEnd = count === text.length;
    const timer = window.setTimeout(() => {
      if (!deleting) {
        if (atEnd) setDeleting(true);
        else setCount(count + 1);
      } else if (count > 0) {
        setCount(count - 1);
      } else {
        setMessage((message + 1) % messages.length);
        setDeleting(false);
      }
    }, deleting ? 50 : atEnd ? 2_000 : 100);
    return () => window.clearTimeout(timer);
  }, [count, deleting, message, playing, reduce, text.length]);

  return <div className="research-phone-screen dot:pointer-events-none" role="img"
    aria-label="Family handover. Arjun asks Ma for the bill receipt. She points him to the blue folder and he finds it.">
    <span aria-hidden="true">{reduce ? messages[1] : text.slice(0, count)}</span>
    <m.span aria-hidden="true" className="research-phone-cursor" animate={{opacity: playing && !reduce ? [0, 1, 0] : 1}}
      transition={playing && !reduce ? {duration: 0.8, repeat: Infinity, ease: "linear"} : {duration: 0}}/>
  </div>;
}

function jumpTo(id: string) {
  const heading = document.getElementById(id);
  heading?.focus({preventScroll: true});
  heading?.scrollIntoView({block: "start"});
}

function Navbar({onMethod}: {onMethod: () => void}) {
  return <nav className="research-phone-nav dot:flex dot:items-center dot:justify-between" aria-label="Research sections">
    <span className="research-phone-brand">Ghar Ki File</span>
    <div className="research-phone-links dot:hidden dot:sm:flex dot:items-center">
      <button type="button" onClick={() => jumpTo("research-india")}>Context</button>
      <button type="button" onClick={onMethod}>Method</button>
      <button type="button" onClick={() => jumpTo("research-next")}>Roadmap</button>
    </div>
    <button type="button" className="research-phone-linkup dot:relative dot:inline-flex dot:items-center"
      onClick={() => jumpTo("product-results")}><span>See test results</span></button>
  </nav>;
}

export function ResearchHero({onMethod}: {onMethod: () => void}) {
  const [playing, setPlaying] = useState(false);
  const reduce = useReducedMotion() === true;

  return <LazyMotion features={domAnimation} strict><section className="research-phone dot:relative dot:isolate dot:overflow-hidden" aria-labelledby="research-title">
    <Navbar onMethod={onMethod}/>
    <header className="research-phone-intro dot:relative dot:pointer-events-none dot:text-center">
      <m.h1 id="research-title" initial={reduce ? false : {opacity: 0, scale: 0.95}}
        animate={{opacity: 1, scale: 1}} transition={{duration: reduce ? 0 : 1.5, ease}}>
        Ghar Ki File.<br/>Pass it on.
      </m.h1>
      <m.p initial={reduce ? false : {opacity: 0, y: 20}} animate={{opacity: 1, y: 0}}
        transition={{duration: reduce ? 0 : 1.2, delay: reduce ? 0 : 0.3, ease}}>
        See how Ghar Ki File handles bills, records, and handovers when someone else needs to take over.
      </m.p>
    </header>
    <MotionClip clip="dot" loop onPlaybackChange={setPlaying}/>
    <TypingMessages playing={playing} reduce={reduce}/>
  </section></LazyMotion>;
}
