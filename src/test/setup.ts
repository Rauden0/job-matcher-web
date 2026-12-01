import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { server } from './server'

// jsdom does not implement scrolling; the layout scrolls to the top after navigation.
window.scrollTo = () => {}

// jsdom has <dialog> without its modal methods; the account sheet opens with showModal().
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.removeAttribute('open')
  this.dispatchEvent(new Event('close'))
}

// Vitest's jsdom Request turns a jsdom FormData into an empty, nameless file (vitest 5.1, jsdom
// 31), so a multipart body is rebuilt from Node's own FormData and File before MSW sees it.
const nodeBuffer = 'node:buffer'
const { File: NodeFile }: { File: typeof File } = await import(/* @vite-ignore */ nodeBuffer)
const NodeFormData = (await new Request('http://localhost/', { method: 'POST', body: new URLSearchParams() }).formData())
  .constructor as typeof FormData

async function toNodeForm(form: FormData): Promise<FormData> {
  const copy = new NodeFormData()
  for (const [key, value] of form.entries()) {
    if (typeof value === 'string') copy.append(key, value)
    else copy.append(key, new NodeFile([await value.arrayBuffer()], value.name, { type: value.type }))
  }
  return copy
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' })
  const mswFetch = globalThis.fetch
  globalThis.fetch = async (input, init) =>
    mswFetch(input, init?.body instanceof FormData ? { ...init, body: await toNodeForm(init.body) } : init)
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
  localStorage.clear()
  sessionStorage.clear()
})
afterAll(() => server.close())
