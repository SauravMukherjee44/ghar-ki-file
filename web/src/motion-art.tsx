import {useEffect, useRef, useState, type CSSProperties, type RefObject} from "react";
import {Moon, Pause, Play, Sun} from "lucide-react";

const reducedMotion = "(prefers-reduced-motion: reduce)";
const media = "/motion/";

function useReducedMotion() {
  const [reduce, setReduce] = useState(() => matchMedia(reducedMotion).matches);
  useEffect(() => {
    const preference = matchMedia(reducedMotion);
    const change = () => setReduce(preference.matches);
    preference.addEventListener("change", change);
    return () => preference.removeEventListener("change", change);
  }, []);
  return reduce;
}

const clipNames = {
  vaultshield: "accounts artwork",
  trustflow: "receipt artwork",
  "signal-id": "voice artwork",
  "ai-runtime": "handover artwork",
  dot: "phone animation",
  echoid: "ECHOID animation",
  "video-editor": "editor artwork",
  intelligentx: "household lookup artwork",
  "intelligent-performance": "linked utility artwork",
  "intelligent-speed": "dial artwork",
  "intelligent-context": "archive artwork",
  "prosthetics-hero": "insurance artwork",
  "retro-futurist": "assistant artwork",
  "boomerang-home": "Home background animation",
};

export function MotionClip({clip, loop = false, onPlaybackChange}: {
  clip: keyof typeof clipNames; loop?: boolean; onPlaybackChange?: (playing: boolean) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const wantsPlayback = useRef(true);
  const reduce = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    onPlaybackChange?.(playing && !reduce && !failed);
  }, [failed, onPlaybackChange, playing, reduce]);
  useEffect(() => {
    const element = panel.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      const video = player.current;
      if (!entry.isIntersecting || entry.intersectionRatio < 0.2) {
        if (loop) video?.pause();
        return;
      }
      setVisible(true);
      if (loop && video?.paused && wantsPlayback.current) void video.play().catch(() => {});
      if (!loop) observer.disconnect();
    }, {threshold: 0.2});
    observer.observe(element);
    return () => observer.disconnect();
  }, [loop]);
  const poster = media + clip + ".jpg";
  const label = clipNames[clip];
  return <div ref={panel} className="motion-clip" data-clip={clip}>
    {visible && !reduce && !failed
      ? <>
        <video ref={player} src={media + clip + ".mp4"} poster={poster} muted playsInline autoPlay loop={loop} preload="metadata"
          aria-hidden="true" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)} onError={() => setFailed(true)}/>
        <button type="button" className="motion-clip-control" aria-label={(playing ? "Pause " : "Play ") + label}
          onClick={() => {
            const video = player.current;
            if (!video) return;
            wantsPlayback.current = video.paused;
            if (wantsPlayback.current) void video.play().catch(() => {});
            else video.pause();
          }}>
          {playing ? <Pause size={15}/> : <Play size={15}/>}
        </button>
      </>
      : <img src={poster} alt="" loading="lazy"/>}
  </div>;
}

const fraction = (value: number) => value - Math.floor(value);

export function HalftoneArt() {
  const target = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const canvas = target.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    let width = 0;
    let height = 0;
    let request = 0;
    let inView = false;
    let lastFrame = 0;
    const paint = (millis: number) => {
      if (!width || !height) return;
      context.clearRect(0, 0, width, height);
      const t = millis / 1000;
      const step = Math.max(13, width / 52);
      for (let row = 0; row * step < height + step; row++) {
        const density = Math.min(1, Math.max(0, (row * step / height - 0.07) / 0.83));
        context.fillStyle = "rgba(252," + Math.round(118 + density * 77) + "," + Math.round(42 + density * 89) + ",.29)";
        context.beginPath();
        for (let column = 0; column * step < width + step; column++) {
          const seed = fraction(Math.sin(column * 127.1 + row * 311.7) * 43758.5453);
          if (seed > 0.13 + density * 0.86) continue;
          const wave = reduce ? 0.7 : 0.5 + 0.5 * Math.sin(t * (1.6 + seed * 2.6) + seed * 6.28 + column * 0.21);
          const radius = 0.32 * step * (0.42 + 0.58 * wave ** 1.3) * (0.5 + density * 0.5);
          const x = column * step + (row % 2 ? step / 2 : 0);
          const y = row * step;
          context.moveTo(x + radius, y);
          context.arc(x, y, radius, 0, 2 * Math.PI);
        }
        context.fill();
      }
    };
    const frame = (time: number) => {
      if (!inView || reduce) return;
      request = requestAnimationFrame(frame);
      if (time - lastFrame >= 32) {
        lastFrame = time;
        paint(time);
      }
    };
    const size = new ResizeObserver(([entry]) => {
      width = Math.round(entry.contentRect.width);
      height = Math.round(entry.contentRect.height);
      canvas.width = width;
      canvas.height = height;
      paint(0);
    });
    const view = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      cancelAnimationFrame(request);
      if (inView && !reduce) request = requestAnimationFrame(frame);
    });
    size.observe(canvas);
    view.observe(canvas);
    return () => {
      size.disconnect();
      view.disconnect();
      cancelAnimationFrame(request);
    };
  }, [reduce]);
  return <canvas ref={target} className="help-halftone" aria-hidden="true"/>;
}

type Crop = [x: number, y: number, width: number, height: number];
const tapeArt: Array<{cover: Crop; spine: Crop}> = [
  {cover: [497, 72, 344, 659], spine: [266, 31, 189, 1089]},
  {cover: [914, 72, 342, 659], spine: [492, 31, 189, 1089]},
  {cover: [74, 813, 344, 676], spine: [937, 31, 188, 1089]},
  {cover: [497, 815, 344, 674], spine: [1157, 31, 185, 1090]},
  {cover: [74, 72, 347, 659], spine: [44, 32, 184, 1088]},
  {cover: [1331, 815, 345, 675], spine: [1573, 31, 183, 1089]},
];

function tapeFace(sheet: string, sheetWidth: number, sheetHeight: number, crop: Crop): CSSProperties {
  const [x, y, width, height] = crop;
  return {
    backgroundImage: 'url("' + media + sheet + '.webp")',
    backgroundSize: (sheetWidth / width * 100) + "% " + (sheetHeight / height * 100) + "%",
    backgroundPosition: (x / (sheetWidth - width) * 100) + "% " + (y / (sheetHeight - height) * 100) + "%",
  };
}

export function TapeCover({position}: {position: number}) {
  const {cover, spine} = tapeArt[position];
  return <span className="tape-case" aria-hidden="true">
    <span className="tape-edge" style={tapeFace("vhs-spines", 2688, 1152, spine)}/>
    <span className="tape-front" style={tapeFace("vhs-covers", 1744, 2336, cover)}/>
  </span>;
}

export function SkyTearArt() {
  const reduce = useReducedMotion();
  return <div className="sky-tear-art" aria-hidden="true"
    onPointerMove={event => {
      if (reduce) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const x = Math.min(.84, Math.max(.16, (event.clientX - rect.left) / rect.width));
      const y = Math.min(.78, Math.max(.23, (event.clientY - rect.top) / rect.height));
      event.currentTarget.style.setProperty("--tear-x", (x * 100) + "%");
      event.currentTarget.style.setProperty("--tear-y", (y * 100) + "%");
    }}>
    <img className="tear-sky" src={media + "sky-tear-day.webp"} alt="" loading="lazy"/>
    <img className="tear-stars" src={media + "sky-tear-night.webp"} alt="" loading="lazy"/>
  </div>;
}

export function SolarHouse() {
  const [night, setNight] = useState(false);
  const [hasOpenedNight, setHasOpenedNight] = useState(false);
  return <div className="solar-house">
    <div className="solar-house-scenes" aria-hidden="true">
      {(hasOpenedNight ? ["day", "night"] : ["day"]).map(period =>
        <div className="solar-scene" key={period} data-active={period === (night ? "night" : "day")}>
          <img className="solar-sky" src={media + "solar-" + period + "-sky.webp"} alt="" fetchPriority={period === "day" ? "high" : "auto"}/>
          <img className="solar-ground" src={media + "solar-" + period + "-home.webp"} alt=""/>
          <img className="solar-cutout" src={media + "solar-" + period + "-cutout.webp"} alt="" fetchPriority={period === "day" ? "high" : "auto"}/>
        </div>
      )}
    </div>
    <div className="solar-switch" role="group" aria-label="House lighting">
      <button type="button" aria-pressed={!night} onClick={() => setNight(false)}><Sun size={15}/> Morning</button>
      <button type="button" aria-pressed={night} onClick={() => {setHasOpenedNight(true); setNight(true);}}><Moon size={15}/> Evening</button>
    </div>
  </div>;
}

function grassRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", {alpha: true, premultipliedAlpha: true});
  if (!gl) return;
  const program = gl.createProgram();
  const vertices = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  const mesh = gl.createBuffer();
  const texture = gl.createTexture();
  if (!program || !vertices || !fragment || !mesh || !texture) return;
  const dispose = () => {
    gl.deleteProgram(program);
    gl.deleteShader(vertices);
    gl.deleteShader(fragment);
    gl.deleteBuffer(mesh);
    gl.deleteTexture(texture);
  };
  gl.shaderSource(vertices, `
    attribute vec2 point;
    varying vec2 uv;
    void main() {
      uv = vec2((point.x + 1.0) * 0.5, 1.0 - (point.y + 1.0) * 0.5);
      gl_Position = vec4(point, 0.0, 1.0);
    }
  `);
  gl.shaderSource(fragment, `
    precision mediump float;
    uniform sampler2D frame;
    varying vec2 uv;
    void main() {
      vec3 rgb = texture2D(frame, uv).rgb;
      float dominant = max(rgb.r, rgb.g);
      float alpha = 1.0 - smoothstep(0.05, 0.26, rgb.b - dominant);
      rgb.b = mix(rgb.b, min(rgb.b, dominant + 0.025), 1.0 - alpha);
      gl_FragColor = vec4(rgb * alpha, alpha);
    }
  `);
  gl.compileShader(vertices);
  gl.compileShader(fragment);
  gl.attachShader(program, vertices);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    return;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const point = gl.getAttribLocation(program, "point");
  gl.enableVertexAttribArray(point);
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.viewport(0, 0, canvas.width, canvas.height);
  return {
    draw(video: HTMLVideoElement) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose,
  };
}

export function GrassArt({gust}: {gust: RefObject<number | null>}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(() => matchMedia(reducedMotion).matches);
  const [playable, setPlayable] = useState(true);
  useEffect(() => {
    if (paused || !canvas.current || !video.current) return;
    const surface = canvas.current;
    const clip = video.current;
    const renderer = grassRenderer(surface);
    if (!renderer) { setPlayable(false); return; }
    let active = true;
    let request = 0;
    let previousFrame = -1;
    let lastSeek = 0;
    let pointerSeeking = false;
    const play = () => { void clip.play().catch(() => {}); };
    const draw = (time: number) => {
      if (!active) return;
      request = requestAnimationFrame(draw);
      if (gust.current !== null && Number.isFinite(clip.duration)) {
        if (!pointerSeeking) clip.pause();
        pointerSeeking = true;
        const target = gust.current * (clip.duration - 0.12);
        if (!clip.seeking && time - lastSeek > 85 && Math.abs(target - clip.currentTime) > 0.07) {
          clip.currentTime = target;
          lastSeek = time;
        }
      } else if (pointerSeeking) {
        pointerSeeking = false;
        play();
      }
      if (!clip.seeking && clip.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && clip.currentTime !== previousFrame) {
        renderer.draw(clip);
        previousFrame = clip.currentTime;
        surface.dataset.playing = "true";
      }
    };
    const failed = () => {
      active = false;
      cancelAnimationFrame(request);
      delete surface.dataset.playing;
      setPlayable(false);
    };
    clip.addEventListener("error", failed);
    surface.addEventListener("webglcontextlost", failed);
    request = requestAnimationFrame(draw);
    play();
    return () => {
      active = false;
      cancelAnimationFrame(request);
      clip.pause();
      delete surface.dataset.playing;
      clip.removeEventListener("error", failed);
      surface.removeEventListener("webglcontextlost", failed);
      renderer.dispose();
    };
  }, [gust, paused]);

  return <>
    <div className="grass-art" aria-hidden="true">
      <img src={media + "grass-still.webp"} alt="" width="1280" height="543" fetchPriority="high"/>
      <canvas ref={canvas} width="1280" height="549"/>
      <video ref={video} src={paused || !playable ? undefined : media + "grass-wind.mp4"} muted loop playsInline preload="auto"/>
    </div>
    {playable && <button type="button" className="grass-playback" onClick={() => setPaused(value => !value)}
      aria-label={paused ? "Play landscape motion" : "Pause landscape motion"}>
      {paused ? <Play size={17}/> : <Pause size={17}/>}
    </button>}
  </>;
}

export function VocariArt() {
  const reduce = useReducedMotion();
  return <div className="vocari-art" aria-hidden="true">
    <img className="vocari-gradient" src={media + "vocari-gradient.webp"} alt="" width="745" height="194"/>
    <img className="vocari-profile" src={media + "vocari-profile.webp"} alt="" width="532" height="670"/>
    {!reduce && <video className="agent-wave-clip" src={media + "agent-wave.mp4"} autoPlay muted loop playsInline preload="metadata"/>}
  </div>;
}

export function KindredArt() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const surface = canvas.current;
    const context = surface?.getContext("2d");
    const sample = document.createElement("canvas");
    const sampler = sample.getContext("2d", {willReadFrequently: true});
    if (!surface || !context || !sampler) return;
    sample.width = 144;
    sample.height = 32;
    const sheet = new Image();
    const motion = matchMedia(reducedMotion);
    let timer: number | undefined;
    const paint = () => {
      const width = sample.width;
      const height = sample.height;
      const pose = (performance.now() / 6200) % 2;
      const drift = motion.matches ? 0 : Math.sin(pose * Math.PI) * 3;
      const top = !motion.matches && pose > 1 ? 0.52 : 0.04;
      sampler.fillStyle = "#fff";
      sampler.fillRect(0, 0, width, height);
      for (const side of [0, 1]) {
        sampler.drawImage(sheet, side * sheet.width * 0.5, sheet.height * top, sheet.width * 0.5,
          sheet.height * 0.39, side * width * 0.5 + (side ? -drift : drift), 0, width * 0.5, height);
      }
      const pixels = sampler.getImageData(0, 0, width, height).data;
      const unit = surface.width / width;
      context.clearRect(0, 0, surface.width, surface.height);
      context.fillStyle = "#213936";
      context.beginPath();
      for (let row = 0; row < height; row++) {
        for (let column = 0; column < width; column++) {
          const brightness = pixels[(row * width + column) * 4];
          const radius = Math.round((255 - brightness) / 48) * unit * 0.07;
          if (radius < 0.4) continue;
          const x = (column + 0.5) * unit;
          const y = (row + 0.5) * unit;
          context.moveTo(x + radius, y);
          context.arc(x, y, radius, 0, 2 * Math.PI);
        }
      }
      context.fill();
    };
    const refresh = () => {
      window.clearInterval(timer);
      if (!sheet.naturalWidth) return;
      paint();
      if (!motion.matches) timer = window.setInterval(paint, 64);
    };
    sheet.onload = refresh;
    sheet.src = media + "kindred-hands.webp";
    motion.addEventListener("change", refresh);
    return () => {
      sheet.onload = null;
      window.clearInterval(timer);
      motion.removeEventListener("change", refresh);
    };
  }, []);
  return <canvas className="kindred-art" ref={canvas} width="864" height="192" aria-hidden="true"/>;
}
