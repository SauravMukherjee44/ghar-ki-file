import type {ReactNode} from "react";
import {MotionClip} from "./motion-art";
import "./metric-card.css";

type Visual = "dial" | "window" | "connections";
const footage = {
  dial: "intelligent-speed",
  window: "intelligent-context",
  connections: "intelligent-performance",
} as const;

const dialTicks = Array.from({length: 31}, (_, index) => {
  const angle = (145 + index * 8.3) * Math.PI / 180;
  const inner = index % 5 === 0 ? 77 : 82;
  return {
    x1: 150 + inner * Math.cos(angle), y1: 100 + inner * Math.sin(angle),
    x2: 150 + 88 * Math.cos(angle), y2: 100 + 88 * Math.sin(angle),
  };
});

function CardDiagram({visual}: {visual: Visual}) {
  if (visual === "window") return <div className="metric-window" aria-hidden="true">
    <div className="metric-window-tile"/><div className="metric-window-tile"/><div className="metric-window-tile"/>
    <div className="metric-window-tile"/><div className="metric-window-tile"/><div className="metric-window-tile"/>
    <div className="metric-window-glass"><i/><i/><i/></div>
  </div>;

  return <svg className="metric-diagram" viewBox="0 0 300 200" aria-hidden="true">
    {visual === "dial" ? <>
      <circle cx="150" cy="100" r="96" className="metric-dial-ring"/>
      <circle cx="150" cy="100" r="71" className="metric-dial-ring"/>
      <path d="M74 153a93 93 0 0 1 39-137" className="metric-dial-highlight"/>
      <path d="M217 34a93 93 0 0 1 22 96" className="metric-dial-highlight metric-dial-fade"/>
      <g opacity=".65">{dialTicks.map((tick, index) =>
        <line key={index} {...tick} strokeWidth={index % 5 === 0 ? 1.7 : 1}/>)}</g>
      <path d="M62 100h15m146 0h15M150 8v8m0 170v8"/>
    </> : <>
      <path d="M0 33h84c18 0 20 17 39 17h56c20 0 23-17 41-17h80M0 62h50c22 0 24 22 48 22h110c26 0 26-22 48-22h44M0 139h54c22 0 24-24 44-24h107c25 0 24 24 48 24h47M0 172h79c24 0 20-19 41-19h59c21 0 21 19 43 19h78"/>
      <path opacity=".5" d="M0 18h300M0 99h300M0 188h300M45 12v176m210-176v176"/>
      <g className="metric-node">
        <circle cx="50" cy="62" r="4"/><circle cx="84" cy="33" r="3"/><circle cx="222" cy="172" r="4"/>
        <circle cx="255" cy="139" r="3"/><circle cx="179" cy="50" r="3"/><circle cx="98" cy="115" r="4"/>
      </g>
    </>}
  </svg>;
}

export function MetricCard({visual, eyebrow, title, icon, figure, unit, caption, children, id, selected}: {
  visual: Visual;
  eyebrow: string;
  title: string;
  icon?: ReactNode;
  figure: string;
  unit?: string;
  caption: ReactNode;
  children?: ReactNode;
  id?: string;
  selected?: boolean;
}) {
  const numeric = figure !== "—" && /^[₹\d.,/]+$/.test(figure);
  return <article className="metric-card" data-visual={visual} data-selected={selected || undefined} aria-labelledby={id}>
    <MotionClip clip={footage[visual]} loop/>
    <header className="metric-card-title">
      <div>{icon}{eyebrow}</div>
      <h3 id={id}>{title}</h3>
    </header>
    <div className="metric-stage">
      <CardDiagram visual={visual}/>
      <div className="metric-reading" data-numeric={numeric}>
        <strong>{figure}</strong>{unit && <span>{unit}</span>}
      </div>
    </div>
    <div className="metric-caption">{caption}</div>
    {children && <footer className="metric-actions">{children}</footer>}
  </article>;
}
