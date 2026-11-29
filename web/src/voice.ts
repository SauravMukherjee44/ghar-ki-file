export async function record(onLevel: (level: number) => void) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone access needs HTTPS or localhost. You can type the question here.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({audio: {channelCount: 1, echoCancellation: true}});
  const context = new AudioContext();
  try {
    await context.audioWorklet.addModule("/capture.js");
    await context.resume();
  } catch (error) {
    stream.getTracks().forEach(track => track.stop());
    await context.close();
    throw error;
  }
  const input = context.createMediaStreamSource(stream);
  const worklet = new AudioWorkletNode(context, "microphone-capture");
  const chunks: Float32Array[] = [];
  let count = 0;
  worklet.port.onmessage = ({data}: MessageEvent<Float32Array>) => {
    chunks.push(data);
    count += data.length;
    if (chunks.length % 6 === 0) {
      const meanSquare = data.reduce((sum, value) => sum + value * value, 0) / data.length;
      onLevel(Math.min(1, Math.sqrt(meanSquare) * 9));
    }
  };
  input.connect(worklet);
  worklet.connect(context.destination);
  return async () => {
    const rate = context.sampleRate;
    stream.getTracks().forEach(track => track.stop());
    worklet.disconnect();
    await context.close();
    const input = new Float32Array(count);
    let offset = 0;
    for (const chunk of chunks) {
      input.set(chunk, offset);
      offset += chunk.length;
    }
    const stride = rate / 16000;
    const length = Math.min(320000, Math.floor(count / stride));
    const bytes = new DataView(new ArrayBuffer(44 + length * 2));
    const ascii = (at: number, word: string) =>
      Array.from(word).forEach((char, index) => bytes.setUint8(at + index, char.charCodeAt(0)));
    ascii(0, "RIFF");
    bytes.setUint32(4, 36 + length * 2, true);
    ascii(8, "WAVEfmt ");
    bytes.setUint32(16, 16, true);
    bytes.setUint16(20, 1, true);
    bytes.setUint16(22, 1, true);
    bytes.setUint32(24, 16000, true);
    bytes.setUint32(28, 32000, true);
    bytes.setUint16(32, 2, true);
    bytes.setUint16(34, 16, true);
    ascii(36, "data");
    bytes.setUint32(40, length * 2, true);
    for (let index = 0; index < length; index++) {
      const start = Math.floor(index * stride);
      const end = Math.max(start + 1, Math.floor((index + 1) * stride));
      let sum = 0;
      for (let sample = start; sample < end; sample++) sum += input[sample];
      const scaled = sum / (end - start) * 32767;
      bytes.setInt16(44 + index * 2, Math.max(-32768, Math.min(32767, scaled)), true);
    }
    return new Blob([bytes.buffer], {type: "audio/wav"});
  };
}
