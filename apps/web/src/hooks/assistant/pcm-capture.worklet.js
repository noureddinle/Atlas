// Runs in the AudioWorkletGlobalScope, loaded by audio.ts via `new URL(..., import.meta.url)`.
// Batches 128-sample render quanta into larger frames to limit message traffic.
const { AudioWorkletProcessor, registerProcessor } = globalThis;
const FRAME_SAMPLES = 2048;

class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(FRAME_SAMPLES);
    this.length = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel) {
      let offset = 0;
      while (offset < channel.length) {
        const count = Math.min(channel.length - offset, FRAME_SAMPLES - this.length);
        this.frame.set(channel.subarray(offset, offset + count), this.length);
        this.length += count;
        offset += count;
        if (this.length === FRAME_SAMPLES) {
          this.port.postMessage(this.frame.slice());
          this.length = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor("pcm-capture", PcmCaptureProcessor);
