import {useEffect, useRef, useState} from "react";
import {capture, MicrophoneBusy, writePcm} from "./voice";

type Microphone = Awaited<ReturnType<typeof capture>>;
type LiveStage = "idle" | "opening" | "listening" | "transcript" | "lookup" | "evidence" | "speaking" | "complete";
type Connection = {
  socket?: WebSocket;
  mic?: Microphone;
  players: Set<AudioBufferSourceNode>;
  playAt: number;
  ready: boolean;
  turnComplete: boolean;
  timer?: number;
};
type Event<T> =
  | {type: "ready" | "interrupted" | "lookup" | "turn" | "ended"}
  | {type: "transcript" | "reply_transcript"; text: string}
  | {type: "answer"; answer: T; synthesize?: boolean};

function stopPlayback(connection: Connection) {
  for (const player of connection.players) player.stop();
  connection.players.clear();
  connection.playAt = 0;
}

function close(connection: Connection) {
  window.clearTimeout(connection.timer);
  stopPlayback(connection);
  connection.socket?.close();
  void connection.mic?.close().catch(() => {});
}

function play(connection: Connection, pcm: ArrayBuffer, onDrained: () => void) {
  const context = connection.mic?.context;
  if (!context || pcm.byteLength < 2 || pcm.byteLength % 2) return;
  const data = new DataView(pcm);
  const buffer = context.createBuffer(1, pcm.byteLength / 2, 24000);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < samples.length; index++) samples[index] = data.getInt16(index * 2, true) / 32768;
  const player = context.createBufferSource();
  player.buffer = buffer;
  player.connect(context.destination);
  player.onended = () => {
    connection.players.delete(player);
    if (!connection.players.size && connection.turnComplete) onDrained();
  };
  connection.players.add(player);
  const start = Math.max(context.currentTime, connection.playAt);
  player.start(start);
  connection.playAt = start + buffer.duration;
}

export function useLiveConversation<T>({onStart, onAnswer, onTranscript, onLevel, autoPlay}: {
  onStart: () => void;
  onAnswer: (answer: T, synthesize?: boolean) => void;
  onTranscript: (text: string) => void;
  onLevel: (level: number) => void;
  autoPlay: boolean;
}) {
  const connection = useRef<Connection | undefined>(undefined);
  const [phase, setPhase] = useState<LiveStage>("idle");
  const [notice, setNotice] = useState("");
  const [hasPlayed, setHasPlayed] = useState(false);
  const [replyTranscript, setReplyTranscript] = useState("");

  useEffect(() => () => {
    const current = connection.current;
    connection.current = undefined;
    if (current) close(current);
  }, []);

  function end(message = "") {
    const current = connection.current;
    if (!current) return;
    connection.current = undefined;
    close(current);
    setPhase("idle");
    setNotice(message);
    onLevel(0);
  }

  async function start(voiceOnly = false) {
    if (connection.current) return;
    onStart();
    const current: Connection = {players: new Set(), playAt: 0, ready: false, turnComplete: false};
    connection.current = current;
    setNotice("");
    setHasPlayed(false);
    setReplyTranscript("");
    setPhase("opening");
    const retry = voiceOnly ? "Tap the mic to retry." : "Tap to retry or type below.";
    current.timer = window.setTimeout(() => end("Microphone access is taking longer than expected. " + retry), 12000);
    try {
      let chunks: Float32Array[] = [];
      let frames = 0;
      const mic = await capture((samples, rate) => {
        const socket = current.socket;
        if (!current.ready || !socket || socket.readyState !== WebSocket.OPEN) {
          chunks = [];
          frames = 0;
          return;
        }
        chunks.push(samples);
        frames += samples.length;
        if (frames < rate / 15) return;
        const meanSquare = samples.reduce((sum, value) => sum + value * value, 0) / samples.length;
        onLevel(Math.min(1, Math.sqrt(meanSquare) * 9));
        if (socket.bufferedAmount < 32000) {
          const input = new Float32Array(frames);
          let offset = 0;
          for (const chunk of chunks) {
            input.set(chunk, offset);
            offset += chunk.length;
          }
          const pcm = new DataView(new ArrayBuffer(2 * Math.floor(frames * 16000 / rate)));
          writePcm(input, rate, pcm);
          socket.send(pcm.buffer);
        }
        chunks = [];
        frames = 0;
      });
      if (connection.current !== current) {
        await mic.close();
        return;
      }
      current.mic = mic;
      const url = new URL("/api/voice/live", location.href);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(url);
      socket.binaryType = "arraybuffer";
      current.socket = socket;
      window.clearTimeout(current.timer);
      current.timer = window.setTimeout(() => end("Live voice did not connect. " + retry), 12000);
      let transcript = "";
      socket.onmessage = ({data}) => {
        if (connection.current !== current) return;
        if (data instanceof ArrayBuffer) {
          if (autoPlay && data.byteLength >= 2 && data.byteLength % 2 === 0) {
            setHasPlayed(true);
            setPhase("speaking");
            play(current, data, () => { if (connection.current === current) setPhase("complete"); });
          }
          return;
        }
        const event = JSON.parse(data) as Event<T>;
        if (event.type === "ready") {
          current.ready = true;
          window.clearTimeout(current.timer);
          setPhase("listening");
        } else if (event.type === "interrupted") {
          stopPlayback(current);
          current.turnComplete = false;
          setPhase("listening");
          transcript = "";
        } else if (event.type === "transcript") {
          if (!transcript) {
            current.turnComplete = false;
            setHasPlayed(false);
            setReplyTranscript("");
            setPhase("transcript");
          }
          transcript = (transcript + event.text).slice(-600);
          onTranscript(transcript);
        } else if (event.type === "reply_transcript") {
          setReplyTranscript(current => (current + event.text).slice(-2400));
        } else if (event.type === "lookup") {
          setPhase("lookup");
        } else if (event.type === "answer") {
          onAnswer(event.answer, event.synthesize && autoPlay);
          setPhase("evidence");
        } else if (event.type === "turn") {
          current.turnComplete = true;
          if (!current.players.size) setPhase("complete");
          transcript = "";
        } else if (event.type === "ended") {
          end("Conversation ended. Start again to keep talking.");
        }
      };
      socket.onclose = () => {
        if (connection.current === current) end("Live voice disconnected. " + retry);
      };
    } catch (error) {
      if (connection.current === current) {
        end(error instanceof MicrophoneBusy ? error.message : "Couldn’t open the microphone. Check its permission. " + retry);
      }
    }
  }

  return {
    start, end, phase, hasPlayed, replyTranscript, active: phase !== "idle", listening: phase !== "opening" && phase !== "idle",
    status: notice || {
      idle: "Tap to speak",
      opening: "Connecting to live voice…",
      listening: "Microphone on · tap to end",
      transcript: "Transcribing your question…",
      lookup: "Checking the household file…",
      evidence: "Evidence ready",
      speaking: "Speaking · you can ask a follow-up",
      complete: "Ready for your next question",
    }[phase],
  };
}
