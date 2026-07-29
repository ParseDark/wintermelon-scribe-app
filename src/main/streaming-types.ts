export interface StreamUpdate {
  text: string
  isFinal: boolean
}

export type StreamListener = (update: StreamUpdate) => void
