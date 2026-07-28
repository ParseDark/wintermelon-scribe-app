// Shipped as a source string rather than a separate module: Vite resolves `.ts`
// asset URLs to `video/mp2t` data URLs, which AudioWorklet.addModule() rejects.
export const PCM_WORKLET_SOURCE = `
const CHUNK_SIZE = 2048

class PcmWorkletProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = []
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0]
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
`
