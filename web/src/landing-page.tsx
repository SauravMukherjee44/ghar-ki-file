import {ArrowRight} from "lucide-react";
import {MotionClip} from "./motion-art";
import "./landing-page.css";

const features = [
  {href: "#ask", title: "Ask by voice", nav: "Voice"},
  {href: "#memories", title: "Keep family records", nav: "Memories"},
  {href: "#workflows", title: "Hand over a task", nav: "Handovers"},
];

export function LandingPage() {
  return <section className="landing-page" aria-labelledby="landing-title">
    <div className="landing-scene">
      <header className="landing-header">
        <a className="landing-brand" href="#welcome"><img src="/favicon.svg" alt="" width="24" height="24"/> Ghar Ki File</a>
        <nav aria-label="Explore Ghar Ki File">
          {features.map(({href, nav}) => <a key={href} href={href}>{nav}</a>)}
          <a href="#research">Research</a>
        </nav>
        <a className="landing-cta" href="#home">Open Today <ArrowRight size={15} aria-hidden="true"/></a>
      </header>
      <div className="landing-stage">
        <div className="landing-intro">
          <h1 id="landing-title">Keep home running.<br/>Together.</h1>
          <p>Ask about a bill, find the right document, or pass a task to someone in the family. Ghar Ki File keeps the details in one place.</p>
          <a className="landing-cta" href="#home">Explore the sample household <ArrowRight size={17} aria-hidden="true"/></a>
        </div>
        <MotionClip clip="boomerang-home" loop/>
      </div>
    </div>

    <div className="landing-overview">
      <div className="landing-overview-copy">
        <div>
          <p className="landing-kicker">What Ghar Ki File does</p>
          <h2>One file for the whole family.</h2>
        </div>
        <p>Ask in English, Hindi, Bengali, Tamil, and more with Live voice. See the source behind an answer, save instructions, and share the next step.</p>
      </div>
      <nav className="landing-features" aria-label="Try a household workflow">
        {features.map(({href, title}) => <a key={href} href={href}>{title}<ArrowRight size={16} aria-hidden="true"/></a>)}
      </nav>
    </div>
  </section>;
}
