import { voiceProtocol } from "@software/contract";

/**
 * Streaming encoder from Float32 microphone frames to the voice protocol's
 * mono 16 kHz signed little-endian 16-bit PCM. Downsamples by averaging each
 * output window and carries fractional positions across frames.
 */
export function createPcm16Encoder(
  inputSampleRate: number,
  outputSampleRate: number = voiceProtocol.sampleRate,
): (frame: Float32Array) => ArrayBuffer {
  if (!(inputSampleRate >= outputSampleRate)) {
    throw new RangeError("Microphone sample rate must be at least the voice protocol rate.");
  }
  const ratio = inputSampleRate / outputSampleRate;
  let pending = new Float32Array(0);
  let position = 0;

  return (frame) => {
    const samples = new Float32Array(pending.length + frame.length);
    samples.set(pending);
    samples.set(frame, pending.length);
    const count = Math.max(0, Math.floor((samples.length - position) / ratio));
    const output = new DataView(new ArrayBuffer(count * voiceProtocol.sampleWidthBytes));
    for (let index = 0; index < count; index += 1) {
      const start = position + index * ratio;
      const from = Math.floor(start);
      const to = Math.min(samples.length, Math.max(from + 1, Math.ceil(start + ratio)));
      let sum = 0;
      for (let sample = from; sample < to; sample += 1) sum += samples[sample] ?? 0;
      const value = Math.max(-1, Math.min(1, sum / (to - from)));
      output.setInt16(index * 2, value < 0 ? value * 0x8000 : value * 0x7fff, true);
    }
    const consumed = position + count * ratio;
    const whole = Math.floor(consumed);
    pending = samples.slice(whole);
    position = consumed - whole;
    return output.buffer;
  };
}

/** Splits PCM into frames no larger than the protocol's per-message limit, on sample boundaries. */
export function splitPcmChunks(
  pcm: ArrayBuffer,
  maxBytes: number = voiceProtocol.maxChunkBytes,
): ArrayBuffer[] {
  const size = maxBytes - (maxBytes % voiceProtocol.sampleWidthBytes);
  const chunks: ArrayBuffer[] = [];
  for (let offset = 0; offset < pcm.byteLength; offset += size) {
    chunks.push(pcm.slice(offset, offset + size));
  }
  return chunks;
}

export interface MicrophoneCapture {
  readonly sampleRate: number;
  stop(): void;
}

/**
 * Captures mono microphone audio through an AudioWorklet. `stop()` releases
 * the tracks, the worklet port and the AudioContext; it is safe to call twice.
 */
export async function startMicrophoneCapture(
  onFrame: (frame: Float32Array) => void,
): Promise<MicrophoneCapture> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  const context = new AudioContext();
  const release = () => {
    for (const track of stream.getTracks()) track.stop();
    void context.close();
  };
  try {
    // `?worker&url` always emits a same-origin file (never an inlined data: URL), which
    // AudioWorklet loading and a strict CSP both need. Loaded only when capture starts.
    const { default: workletUrl } = await import("./pcm-capture.worklet.js?worker&url");
    await context.audioWorklet.addModule(workletUrl);
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, "pcm-capture", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    });
    // A muted path to the destination keeps the graph pulled in every browser.
    const mute = new GainNode(context, { gain: 0 });
    node.port.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data instanceof Float32Array) onFrame(event.data);
    };
    source.connect(node).connect(mute).connect(context.destination);
    let stopped = false;
    return {
      sampleRate: context.sampleRate,
      stop() {
        if (stopped) return;
        stopped = true;
        node.port.onmessage = null;
        node.port.close();
        source.disconnect();
        node.disconnect();
        mute.disconnect();
        release();
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}
