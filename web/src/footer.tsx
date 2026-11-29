import {useEffect, useRef, useState, type CSSProperties, type PointerEvent} from "react";

const heights = [3, 5, 7, 5, 12, 9, 16, 7, 13, 20, 11, 25, 14, 18, 9, 16, 7, 12, 6, 9, 5, 7, 4, 3];

export function Footer() {
  const [pointer, setPointer] = useState<number | null>(null);
  const [pulse, setPulse] = useState(false);
  const endPulse = useRef<number | undefined>(undefined);
  const center = pointer ?? Math.floor(heights.length / 2);

  useEffect(() => () => window.clearTimeout(endPulse.current), []);

  function follow(event: PointerEvent<HTMLSpanElement>) {
    if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width) return;
    const index = Math.floor((event.clientX - bounds.left) / bounds.width * heights.length);
    setPointer(Math.max(0, Math.min(heights.length - 1, index)));
  }

  function ripple() {
    setPulse(true);
    window.clearTimeout(endPulse.current);
    endPulse.current = window.setTimeout(() => setPulse(false), 640);
  }

  return <footer className="site-footer">
    <button className="footer-wave-control" type="button" onClick={ripple}
      aria-label="Animate the Ghar Ki File waveform" data-pulse={pulse || undefined}>
      <span className="footer-wordmark" aria-hidden="true">
        <img src="/favicon.svg" alt="" width={23} height={23}/><span lang="hi">घर की फ़ाइल</span>
      </span>
      <span className="footer-wave" aria-hidden="true" data-hover={pointer !== null || undefined}
        onPointerMove={follow} onPointerLeave={() => setPointer(null)}>
        {heights.map((height, index) => {
          const distance = Math.abs(index - center);
          return <i key={index} style={{
            height,
            "--footer-gain": 1 + Math.max(0, 1 - distance / 7) * 1.05,
            "--footer-delay": Math.min(distance, 9) * 20 + "ms",
          } as CSSProperties}/>;
        })}
      </span>
    </button>
    <span>Sample household · no payments are made</span>
  </footer>;
}
