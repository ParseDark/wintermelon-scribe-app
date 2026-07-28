// Registered as an AudioWorkletProcessor; runs on the audio rendering thread.
// Converts Float32 samples to Int16 PCM and posts fixed-size chunks to the main thread.
const CHUNK_SIZE = 2048

class PcmWorkletProcessor extends AudioWorkletProcessor {
  private buffer: number[] = []

  process(inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0]
    if (!channel) return true

    for (const sample of channel) this.buffer.push(sample)

    while (this.buffer.length >= CHUNK_SIZE) {
      const slice = this.buffer.splice(0, CHUNK_SIZE)
      const pcm = new Int16Array(CHUNK_SIZE)
      for (let i = 0; i < CHUNK_SIZE; i++) {
        const clamped = Math.max(-1, Math.min(1, slice[i]))
        pcm[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff
      }
      this.port.postMessage(pcm.buffer, [pcm.buffer])
    }

    return true
  }
}

registerProcessor('pcm-worklet-processor', PcmWorkletProcessor)
