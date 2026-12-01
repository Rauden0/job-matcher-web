import { HttpResponse } from 'msw'

export const sseFrame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

interface StreamOptions {
  /** Wait this long before each chunk, so the UI can render in between. */
  delayMs?: number
  /** Resolves before the stream closes; lets a test hold the stream open. */
  holdOpen?: Promise<void>
}

/** A text/event-stream response that sends `chunks` one by one. */
export function sseResponse(chunks: string[], { delayMs = 0, holdOpen }: StreamOptions = {}): HttpResponse<ReadableStream> {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const chunk of chunks) {
        if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs))
        controller.enqueue(encoder.encode(chunk))
      }
      if (holdOpen) await holdOpen
      controller.close()
    },
  })
  return new HttpResponse(stream, { headers: { 'Content-Type': 'text/event-stream' } })
}
