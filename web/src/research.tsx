import {useRef} from "react";
import {ArrowRight, AudioLines, Check, ExternalLink, FileText, HeartPulse, ShieldCheck, Zap} from "lucide-react";
import {MetricCard} from "./metric-card";
import {ResearchHero} from "./research-hero";
import reportData from "./benchmark-results.json";
import "./research-results.css";

type Timing = {median: number; p90: number; n: number};
type Coverage = {attempts: number; correct: number; missing_evidence: number; missing_audio: number};
type Benchmark = Coverage & {
  id: "hosted" | "preview" | "mitra";
  repeats: number; languages: (Coverage & {language: string})[];
  transcript: Timing | null; evidence: Timing | null; audio: Timing | null; setup: Timing | null;
};
type WorkflowCheck = {key: string; title: string; passed: boolean};
type WorkflowRun = {id: "hosted" | "preview"; checks: WorkflowCheck[]};
type Report = {measured_on: string; public_revision?: string; public_findings?: string; runs: Benchmark[]; workflows: WorkflowRun[]};
const report = reportData as Report;
const labels = {hosted: "Public demo", preview: "Finale release rehearsal", mitra: "Mitra action suite"} as const;
const audioTarget = 3;
const researchDate = (value: string) => new Intl.DateTimeFormat("en-IN", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
}).format(new Date(value + "T00:00:00Z"));

function timingLabel(timing: Timing | null) {
  return timing === null ? "—" : `${timing.median.toFixed(2)} s / ${timing.p90.toFixed(2)} s`;
}

const impact = [
  {icon: Zap, key: "wrong_account", title: "Verify the right bill", href: "#accounts", action: "Open Cards & Utilities",
    detail: "The demo checks the account and billing month. A receipt with the same amount can still leave payment unconfirmed."},
  {icon: HeartPulse, key: "insurance", title: "Carry the current card", href: "#workflows/insurance", action: "Try the insurance handover",
    detail: "Arjun sees the expired card first. After Meera shares the replacement, he can recheck and see the current card."},
  {icon: FileText, key: "private_source", title: "Keep the original source", href: "#memories/new", action: "Open the memory editor",
    detail: "A WhatsApp export can become a private draft with a reference to the original message. The author's sharing choice controls access."},
] as const;

function BenchmarkDetail({hosted, preview, mitra}: {hosted?: Benchmark; preview?: Benchmark; mitra?: Benchmark}) {
  const rows = [hosted, preview].filter((run): run is Benchmark => Boolean(run));
  return <div className="research-breakdown">
    <section className="panel result-detail" aria-labelledby="benchmark-comparison">
      <h3 id="benchmark-comparison">Voice benchmark by build</h3>
      <p className="result-subtext">Scripted audio · median / p90 shown in seconds</p>
      <div className="research-table-wrap" tabIndex={0} role="region" aria-label="Scrollable comparison of voice benchmarks">
        <table className="research-table">
          <thead><tr><th scope="col">Build</th><th scope="col">Correct evidence</th><th scope="col">Last transcript</th>
            <th scope="col">Evidence received</th><th scope="col">First audio</th></tr></thead>
          <tbody>{rows.map(run => <tr key={run.id}>
            <th scope="row">{labels[run.id]}</th>
            <td>{run.correct}/{run.attempts}</td>
            <td>{timingLabel(run.transcript)}</td>
            <td>{timingLabel(run.evidence)}</td>
            <td>{timingLabel(run.audio)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="result-subtext">Both runs use Google Live with the same household questions and follow-ups.</p>
    </section>
    {hosted && <section className="panel result-detail" aria-labelledby="language-results">
      <h3 id="language-results">Public demo by language</h3>
      <p className="result-subtext">Turns with the expected outcome and source</p>
      <div className="research-language-bars">
        {hosted.languages.map(language => <div key={language.language} className="research-language-row">
          <span>{language.language}</span><strong>{language.correct}/{language.attempts}</strong>
          <div aria-hidden="true"><i style={{width: `${100 * language.correct / language.attempts}%`}}/></div>
        </div>)}
      </div>
      {report.public_findings && <p className="result-subtext">{report.public_findings}</p>}
    </section>}
    {mitra && <section className="panel research-mitra-result" aria-labelledby="mitra-benchmark">
      <div className="research-mitra-icon"><AudioLines size={25} aria-hidden="true"/></div>
      <div>
        <h3 id="mitra-benchmark">What Mitra can do by voice</h3>
        <p>Open a page, summarize pending tasks, prepare a private memory, draft an assignment, or open the card linking form.</p>
      </div>
      <div className="research-mitra-score"><strong>{mitra.correct}/{mitra.attempts}</strong>
        <small>Correct actions in release tests</small></div>
    </section>}
  </div>;
}

export function Research() {
  const hosted = report.runs.find(run => run.id === "hosted");
  const preview = report.runs.find(run => run.id === "preview");
  const mitra = report.runs.find(run => run.id === "mitra");
  const workflow = report.workflows.find(run => run.id === "hosted");
  const workflowPasses = workflow?.checks.filter(check => check.passed).length ?? 0;
  const methodology = useRef<HTMLDetailsElement>(null);
  function showMethod() {
    if (!methodology.current) return;
    methodology.current.open = true;
    methodology.current.scrollIntoView({block: "start"});
    methodology.current.querySelector("summary")?.focus({preventScroll: true});
  }

  return <div className="research-page">
    <ResearchHero onMethod={showMethod}/>
    <section className="research-section research-results" aria-labelledby="product-results">
      <div className="section-heading">
        <div><h2 id="product-results" tabIndex={-1}>How Ghar Ki File performs</h2>
          {report.measured_on && <p className="research-deck">Measured {researchDate(report.measured_on)} with fictional household records.</p>}</div>
        <button type="button" className="secondary" onClick={showMethod}>Methodology <ArrowRight size={15}/></button>
      </div>
      <div className="metric-grid">
        {hosted && <>
          <MetricCard visual="connections" eyebrow="Public demo · accuracy" title="Correct evidence" figure={`${hosted.correct}/${hosted.attempts}`}
            caption={<><span>Expected outcomes and sources</span><small>Hindi, Hinglish and English</small></>}>
            <button type="button" className="metric-action" onClick={showMethod}>How we score <ArrowRight size={15}/></button>
          </MetricCard>
          <MetricCard visual="dial" eyebrow="Public demo · latency" title="First reply audio"
            figure={hosted.audio?.median.toFixed(2) ?? "—"} unit={hosted.audio ? "s" : undefined}
            caption={<><span>{hosted.audio ? `Median · p90 ${hosted.audio.p90.toFixed(2)} s` : "Audio timing unavailable"}</span>
              <small>{hosted.audio?.n ?? 0}/{hosted.attempts} audio samples · {audioTarget}-second median target
                {hosted.audio && hosted.audio.median <= audioTarget ? " met" : ""}</small></>}>
            <button type="button" className="metric-action" onClick={showMethod}>How we time <ArrowRight size={15}/></button>
          </MetricCard>
        </>}
        {workflow && <MetricCard visual="window" eyebrow="Public demo · safeguards" title="Workflow checks"
          figure={`${workflowPasses}/${workflow.checks.length}`}
          caption={<><span>Demo workflows passed</span><small>Bills, insurance, documents, sharing and more</small></>}>
          <button type="button" className="metric-action" onClick={() => document.getElementById("research-proof")?.scrollIntoView()}>See the checks <ArrowRight size={15}/></button>
        </MetricCard>}
      </div>
      <BenchmarkDetail hosted={hosted} preview={preview} mitra={mitra}/>
      <details className="panel research-method research-method-card" ref={methodology}>
        <summary>How we measured</summary>
        <p>We streamed synthesized speech in real time over Google Live. The household suite uses 24 questions and follow-ups per run, eight each in Hindi, Hinglish and English. Expected outcomes and source IDs were fixed before playback. The release rehearsal and Mitra action suite ran on a development machine using the finale build.</p>
        <p>Turn timings start at the end of each clip in an open conversation. Audio timing ends when the client receives its first audio packet. Session setup is timed separately from WebSocket connect to ready. Microphone permission and speaker playback time are outside these timings.</p>
        <ul className="research-sample-list">{report.runs.map(run => <li key={run.id}>
          <strong>{labels[run.id]}</strong> · {run.repeats} runs, {run.attempts} turns · transcript {run.transcript?.n ?? 0}, evidence {run.evidence?.n ?? 0},
          audio {run.audio?.n ?? 0} · {run.missing_evidence} without evidence, {run.missing_audio} without audio
          {run.setup && <> · session setup {timingLabel(run.setup)} median / p90 across {run.setup.n} sessions</>}
        </li>)}</ul>
        <p>Workflow checks use fresh visitor sessions on the public API and during the release rehearsal. All bills, insurance cards, and messages in those checks are fictional.</p>
        {report.public_revision && <p>Public demo revision <code>{report.public_revision}</code>. <a
          href="https://ghar-ki-file-603623668823.asia-south1.run.app/">Open the public demo</a></p>}
      </details>
    </section>

    <section className="research-section" aria-labelledby="research-proof">
      <div className="section-heading"><h2 id="research-proof" tabIndex={-1}>What the checks prove</h2></div>
      <div className="research-proof-grid">
        {impact.map(({icon: Icon, key, title, detail, href, action}) => {
          const passed = workflow?.checks.find(check => check.key === key)?.passed;
          return <article className="panel research-proof-card" key={key}>
            <div className="research-proof-icon"><Icon size={20} aria-hidden="true"/></div>
            <h3>{title}</h3><p>{detail}</p>
            <a href={href}>{action} <ArrowRight size={15}/></a>
            {passed && <span className="research-pass"><Check size={14}/> Verified on the public demo</span>}
          </article>;
        })}
      </div>
      <details className="panel research-method research-method-card">
        <summary>All workflow checks</summary>
        <div className="research-table-wrap" tabIndex={0} role="region" aria-label="Scrollable workflow check results">
          <table className="research-table">
            <thead><tr><th scope="col">Scenario</th>{report.workflows.map(run => <th key={run.id} scope="col">{labels[run.id]}</th>)}</tr></thead>
            <tbody>{workflow?.checks.map(check => <tr key={check.key}><th scope="row">{check.title}</th>
              {report.workflows.map(run => {
                const result = run.checks.find(item => item.key === check.key);
                return <td key={run.id}>{result ? (result.passed ? "Passed" : "Failed") : "—"}</td>;
              })}
            </tr>)}</tbody>
          </table>
        </div>
      </details>
    </section>

    <section className="research-section" aria-labelledby="research-india">
      <div className="section-heading"><h2 id="research-india" tabIndex={-1}>Why a shared file matters in India</h2></div>
      <div className="research-context">
        <article className="panel newspaper-frame">
          <h3>Unpaid domestic work</h3>
          <div className="research-bars" aria-label="Average daily minutes among participants">
            <div><span>Women</span><strong>289 min</strong><i style={{width: "100%"}} aria-hidden="true"/></div>
            <div><span>Men</span><strong>88 min</strong><i style={{width: "30.4%"}} aria-hidden="true"/></div>
          </div>
          <p>Daily average among people aged six and older who did this work. On the survey day, 81.5% of women and girls and 27.1% of men and boys took part in unpaid domestic services.</p>
          <a href="https://www.pib.gov.in/PressReleasePage.aspx?PRID=2106113&lang=2&reg=3">MoSPI Time Use Survey 2024 <ExternalLink size={14}/></a>
        </article>
        <article className="panel newspaper-frame">
          <h3>An ageing population</h3>
          <strong className="stat-figure">34.6 crore</strong>
          <p>People aged 60 and older projected in India by 2050, roughly one in five. Accessible records can help families share routines and responsibilities across generations.</p>
          <a href="https://india.unfpa.org/en/news/bridging-generations-intergenerational-approach-indias-ageing-challenge">UNFPA India projection <ExternalLink size={14}/></a>
        </article>
      </div>
    </section>

    <section className="research-section" aria-labelledby="research-next">
      <div className="section-heading"><h2 id="research-next" tabIndex={-1}>From the demo to everyday use</h2></div>
      <div className="panel research-pilot">
        <div className="research-proof-icon"><ShieldCheck size={22} aria-hidden="true"/></div>
        <div><h3>Household pilot planned</h3><p>Compare the app with folders and notes on the same three tasks: verifying a bill, finding the current insurance card, and locating a document. Track time to the right evidence and completion rates. This is where we’ll measure household time savings.</p></div>
      </div>
      <ol className="research-roadmap panel newspaper-frame">
        <li><strong>Available in the public demo</strong><p>Evidence-backed voice lookup, family records, sample utility accounts, and confirmation-based handovers.</p></li>
        <li><strong>Hands-free navigation with Mitra</strong><p>Open pages from spoken commands, hear pending tasks, and prepare drafts for review.</p></li>
        <li><strong>Next phase</strong><p>Test with families, validate access recovery, and explore authorised utility connections and mobile capture.</p></li>
      </ol>
      <a className="primary research-return" href="#home">Open the household file <ArrowRight size={16}/></a>
    </section>
  </div>;
}
