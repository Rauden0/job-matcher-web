import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChatRequest, OwnCv } from '@/api/schemas'
import { loadProfile } from '@/features/profile/storage'
import { ownCvs, providers, searchHits, signedIn } from '@/test/fixtures'
import { renderApp } from '@/test/render'
import { api, server } from '@/test/server'

const CV_ID = 'c0ffee00-0000-4000-8000-000000000001'
const [warehouse] = ownCvs as [OwnCv]
/** The CV the stored profiles below name, as the account lists it. */
const nurse: OwnCv = { ...warehouse, cv_id: CV_ID, created_at: '2026-11-20T08:00:00Z' }
/** Uploaded later on another device, which deleted `nurse`. */
const newer: OwnCv = { ...warehouse, created_at: '2026-11-29T08:00:00Z' }
const stored = { cvId: CV_ID, cvName: 'nurse.pdf', skills: ['patient care'] }

/** Signed in, with these CVs on the account; returns how often each was read. */
function account(cvs: OwnCv[]) {
  const reads = { me: 0, cvs: 0 }
  server.use(
    http.get(api('/auth/providers'), () => HttpResponse.json(providers)),
    http.get(api('/auth/me'), () => {
      reads.me += 1
      return HttpResponse.json(signedIn)
    }),
    http.get(api('/cv'), () => {
      reads.cvs += 1
      return HttpResponse.json(cvs)
    }),
  )
  return reads
}

/** The user comes back to the tab a while later. */
function showAgain(event: 'visibilitychange' | 'focus' = 'visibilitychange') {
  const now = Date.now() + 60_000
  vi.spyOn(Date, 'now').mockReturnValue(now)
  ;(event === 'focus' ? window : document).dispatchEvent(new Event(event))
}

const signedInAs = () => screen.findByText('Jana Nováková')

/** Signed in, and the account's CVs read once: what the tab knew before the account changed. */
async function settled(reads: { cvs: number }) {
  await signedInAs()
  await waitFor(() => expect(reads.cvs).toBe(1))
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a session that changes under the page', () => {
  it('notices a sign-out on another device when the page is shown again', async () => {
    account([nurse])
    renderApp('/', { profile: stored })
    await signedInAs()

    server.use(http.get(api('/auth/me'), () => HttpResponse.json({ authenticated: false })))
    showAgain()
    await waitFor(() => expect(screen.queryByText('Jana Nováková')).not.toBeInTheDocument())
    expect(screen.getAllByRole('link', { name: 'Pokračovat přes Google' }).length).toBeGreaterThan(0)
    await waitFor(() => expect(loadProfile()).toMatchObject({ cvId: null, cvName: null, skills: ['patient care'] }))
  })

  it('takes the CV uploaded on another device when the window gets focus again', async () => {
    const reads = account([nurse])
    renderApp('/', { profile: stored })
    expect(await screen.findByText('nurse.pdf')).toBeInTheDocument()
    await waitFor(() => expect(reads.cvs).toBe(1))

    server.use(http.get(api('/cv'), () => HttpResponse.json([newer])))
    showAgain('focus')
    expect(await screen.findByText('Uložené CV')).toBeInTheDocument()
    await waitFor(() => expect(loadProfile()).toMatchObject({ cvId: newer.cv_id, cvName: 'Uložené CV' }))
  })

  it('reads the session once for a burst of focus and visibility events, and not right after loading', async () => {
    const reads = account([nurse])
    renderApp('/', { profile: stored })
    await signedInAs()
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
    expect(reads.me).toBe(1)

    showAgain()
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(reads.cvs).toBe(2))
    expect(reads.me).toBe(2)
  })

  it('leaves the session as it was when the API cannot say', async () => {
    account([nurse])
    renderApp('/', { profile: stored })
    await signedInAs()
    server.use(http.get(api('/auth/me'), () => new HttpResponse('Bad Gateway', { status: 502 })))
    showAgain()
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(screen.getByText('Jana Nováková')).toBeInTheDocument()
    expect(loadProfile().cvId).toBe(CV_ID)
  })

  it('hears a sign-out in another tab at once, and tells the other tabs of its own', async () => {
    account([nurse])
    const otherTab = new BroadcastChannel('jobmatcher.session')
    const heard: unknown[] = []
    otherTab.onmessage = (event: MessageEvent) => heard.push(event.data)
    try {
      const { user, unmount } = renderApp('/', { profile: stored })
      await signedInAs()
      otherTab.postMessage('signed_out')
      await waitFor(() => expect(screen.queryByText('Jana Nováková')).not.toBeInTheDocument())
      await waitFor(() => expect(loadProfile().cvId).toBeNull())
      unmount()

      server.use(http.post(api('/auth/logout'), () => new HttpResponse(null, { status: 204 })))
      renderApp('/', { profile: stored })
      const panel = await screen.findByRole('region', { name: 'Účet' })
      await user.click(within(panel).getByRole('button', { name: 'Odhlásit se' }))
      await waitFor(() => expect(heard).toEqual(['signed_out']))
    } finally {
      otherTab.close()
    }
  })
})

describe('a call answered 401 session_ended', () => {
  const ended = () => HttpResponse.json({ detail: 'this sign-in has ended', code: 'session_ended' }, { status: 401 })
  const notice = () => screen.findByText(/Odhlásili jste se na jiném zařízení, účet byl smazán, nebo přihlášení vypršelo/)

  it('signs the page out, says why, and tells the other tabs', async () => {
    const reads = account([nurse])
    const otherTab = new BroadcastChannel('jobmatcher.session')
    const heard: unknown[] = []
    otherTab.onmessage = (event: MessageEvent) => heard.push(event.data)
    try {
      renderApp('/', { profile: stored })
      await settled(reads)
      // The API still says signed in until it reads the cookie again: only the 401 tells.
      server.use(http.get(api('/cv'), ended))
      showAgain()
      expect(await notice()).toBeInTheDocument()
      expect(screen.getByText('Přihlášení skončilo')).toBeInTheDocument()
      expect(screen.queryByText('Jana Nováková')).not.toBeInTheDocument()
      await waitFor(() => expect(loadProfile()).toMatchObject({ cvId: null, skills: ['patient care'] }))
      await waitFor(() => expect(heard).toEqual(['signed_out']))
    } finally {
      otherTab.close()
    }
  })

  it('words the failed question in Czech, and the notice can be dismissed', async () => {
    const reads = account([nurse])
    server.use(http.post(api('/chat'), ended))
    const { user } = renderApp('/assistant', { profile: stored })
    await settled(reads)

    await user.type(screen.getByLabelText('Zpráva'), 'Which jobs fit me?{Enter}')
    expect(await screen.findByText(/Vaše přihlášení mezitím skončilo/)).toBeInTheDocument()
    await notice()
    expect(screen.queryByText('Jana Nováková')).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Pokračovat přes Google' }).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Zavřít' }))
    expect(screen.queryByText('Přihlášení skončilo')).not.toBeInTheDocument()
    expect(screen.getByText(/Vaše přihlášení mezitím skončilo/)).toBeInTheDocument()
  })
})

describe('a 404 for the CV while signed in', () => {
  const chatAnswers404 = () => {
    const sent: (string | null)[] = []
    server.use(
      http.post(api('/chat'), async ({ request }) => {
        sent.push(((await request.json()) as ChatRequest).cv_id)
        return HttpResponse.json({ detail: 'cv not found', code: 'not_found' }, { status: 404 })
      }),
    )
    return sent
  }

  it('reads the account first: a CV from another device replaces it, and the chat says so', async () => {
    const reads = account([nurse])
    chatAnswers404()
    const { user } = renderApp('/assistant', { profile: stored })
    await settled(reads)
    server.use(http.get(api('/cv'), () => HttpResponse.json([newer])))

    await user.type(screen.getByLabelText('Zpráva'), 'Which jobs fit me?{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(/mezitím se změnilo vaše CV/i)
    await waitFor(() => expect(loadProfile()).toMatchObject({ cvId: newer.cv_id, cvName: 'Uložené CV' }))
  })

  it('calls the CV gone only when the account no longer has one', async () => {
    const reads = account([nurse])
    chatAnswers404()
    const { user } = renderApp('/assistant', { profile: stored })
    await settled(reads)
    server.use(http.get(api('/cv'), () => HttpResponse.json([])))

    await user.type(screen.getByLabelText('Zpráva'), 'Which jobs fit me?{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(/vaše CV už není uložené/i)
    await waitFor(() => expect(loadProfile()).toMatchObject({ cvId: null, cvName: 'nurse.pdf' }))
  })

  it('shows the user signed out when the session ended, instead of a signed-in shell', async () => {
    const reads = account([nurse])
    chatAnswers404()
    const { user } = renderApp('/assistant', { profile: stored })
    await settled(reads)
    server.use(http.get(api('/auth/me'), () => HttpResponse.json({ authenticated: false })))

    await user.type(screen.getByLabelText('Zpráva'), 'Which jobs fit me?{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(/vaše CV už není uložené/i)
    expect(screen.queryByText('Jana Nováková')).not.toBeInTheDocument()
    expect(screen.getByText(/Po přihlášení zůstane CV u vašeho účtu/)).toBeInTheDocument()
    await waitFor(() => expect(loadProfile().cvId).toBeNull())
  })

  it('searches again with the account CV that replaced it', async () => {
    const reads = account([nurse])
    const sent: (string | null)[] = []
    // The search with the old CV answers only once the account has changed.
    let changeAccount = () => {}
    const accountChanged = new Promise<void>((resolve) => {
      changeAccount = resolve
    })
    server.use(
      http.get(api('/jobs/search'), async ({ request }) => {
        const cvId = new URL(request.url).searchParams.get('cv_id')
        sent.push(cvId)
        if (cvId !== CV_ID) return HttpResponse.json(searchHits)
        await accountChanged
        return HttpResponse.json({ detail: 'cv not found', code: 'not_found' }, { status: 404 })
      }),
    )
    renderApp('/matches', { profile: stored })
    await settled(reads)
    server.use(http.get(api('/cv'), () => HttpResponse.json([newer])))
    changeAccount()
    expect(await screen.findByRole('heading', { level: 1, name: '2 nabídky sedí.' })).toBeInTheDocument()
    expect(sent).toEqual([CV_ID, newer.cv_id])
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the failure when the account still has the CV', async () => {
    account([nurse])
    server.use(
      http.get(api('/jobs/search'), () => HttpResponse.json({ detail: 'cv not found', code: 'not_found' }, { status: 404 })),
    )
    renderApp('/matches', { profile: stored })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(loadProfile().cvId).toBe(CV_ID)
  })
})
