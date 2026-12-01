import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { EMPTY_PROFILE } from '@/features/profile/profile'
import { loadProfile } from '@/features/profile/storage'
import { ownCvs, providers, signedIn } from '@/test/fixtures'
import { renderApp } from '@/test/render'
import { api, server } from '@/test/server'

const CV_ID = 'c0ffee00-0000-4000-8000-000000000001'

const signInWith = (...available: typeof providers) =>
  server.use(http.get(api('/auth/providers'), () => HttpResponse.json(available)))

/** The account holds the CV the stored profiles below name, and an older one. */
const accountCvs = [{ ...ownCvs[0], cv_id: CV_ID, created_at: '2026-11-27T08:00:00Z' }, ...ownCvs]

const asSignedIn = (user = signedIn) =>
  server.use(
    http.get(api('/auth/me'), () => HttpResponse.json(user)),
    http.get(api('/cv'), () => HttpResponse.json(accountCvs)),
  )

describe('AccountPanel', () => {
  it('shows nothing when the API offers no sign-in', async () => {
    renderApp('/')
    await screen.findByRole('heading', { level: 1 })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.queryByRole('region', { name: 'Účet' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /pokračovat přes/i })).not.toBeInTheDocument()
  })

  it('stays anonymous when the API has no session endpoint', async () => {
    signInWith(...providers)
    server.use(http.get(api('/auth/me'), () => HttpResponse.json({ detail: 'Not Found' }, { status: 404 })))
    renderApp('/')
    expect(await screen.findByRole('link', { name: 'Pokračovat přes Google' })).toBeInTheDocument()
  })

  it('offers each provider, coming back to the page it started on', async () => {
    signInWith(...providers)
    renderApp('/matches')
    const account = await screen.findByRole('region', { name: 'Účet' })
    const google = within(account).getByRole('link', { name: 'Pokračovat přes Google' })
    const github = within(account).getByRole('link', { name: 'Pokračovat přes GitHub' })
    expect(new URL(google.getAttribute('href') ?? '').pathname).toBe('/api/auth/login/google')
    expect(new URL(google.getAttribute('href') ?? '').searchParams.get('next')).toBe('/matches')
    expect(new URL(github.getAttribute('href') ?? '').pathname).toBe('/api/auth/login/github')
  })

  it('says why a sign-in failed and lets the message go', async () => {
    signInWith(...providers)
    const { user, router } = renderApp('/?login_error=access_denied')
    expect(await screen.findByRole('alert')).toHaveTextContent('Přihlášení bylo zrušeno.')
    const google = await screen.findByRole('link', { name: 'Pokračovat přes Google' })
    expect(new URL(google.getAttribute('href') ?? '').searchParams.get('next')).toBe('/')

    await user.click(screen.getByRole('button', { name: 'Zavřít' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(router.state.location.search).toBe('')
  })

  it('shows who is signed in, and signs out', async () => {
    signInWith(...providers)
    asSignedIn()
    let loggedOut = false
    server.use(
      http.post(api('/auth/logout'), () => {
        loggedOut = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { user } = renderApp('/', { profile: { cvId: CV_ID, cvName: 'nurse.pdf', skills: ['cooking'] } })
    const account = await screen.findByRole('region', { name: 'Účet' })
    expect(within(account).getByText('Jana Nováková')).toBeInTheDocument()
    expect(within(account).getByText('jana@example.test')).toBeInTheDocument()
    expect(within(account).getByText('J')).toBeInTheDocument()
    expect(within(account).queryByRole('link', { name: /pokračovat přes/i })).not.toBeInTheDocument()

    await user.click(within(account).getByRole('button', { name: 'Odhlásit se' }))
    expect(await screen.findByRole('link', { name: 'Pokračovat přes Google' })).toBeInTheDocument()
    expect(loggedOut).toBe(true)
    expect(screen.queryByText('Jana Nováková')).not.toBeInTheDocument()
    // By default nothing of the profile is left in this browser.
    await waitFor(() => expect(loadProfile()).toEqual(EMPTY_PROFILE))
  })

  it('keeps the profile on this device when asked, but not the CV', async () => {
    signInWith(...providers)
    asSignedIn()
    server.use(http.post(api('/auth/logout'), () => new HttpResponse(null, { status: 204 })))
    const { user } = renderApp('/', { profile: { cvId: CV_ID, cvName: 'nurse.pdf', skills: ['cooking'], cities: ['Brno'] } })
    const account = await screen.findByRole('region', { name: 'Účet' })
    const forget = within(account).getByRole('checkbox', { name: /smazat profil z tohoto prohlížeče/ })
    expect(forget).toBeChecked()
    expect(forget).toHaveAccessibleDescription(/zůstanou i pro dalšího, kdo prohlížeč použije/)
    await user.click(forget)
    await user.click(within(account).getByRole('button', { name: 'Odhlásit se' }))
    expect(await screen.findAllByRole('link', { name: 'Pokračovat přes Google' })).not.toHaveLength(0)
    await waitFor(() => expect(loadProfile()).toMatchObject({ cvId: null, cvName: null, skills: ['cooking'], cities: ['Brno'] }))
  })

  it('keeps the session when signing out fails', async () => {
    asSignedIn()
    server.use(http.post(api('/auth/logout'), () => new HttpResponse('Bad Gateway', { status: 502 })))
    const { user } = renderApp('/', { profile: { cvId: CV_ID, cvName: 'nurse.pdf' } })
    await user.click(await screen.findByRole('button', { name: 'Odhlásit se' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/není dostupná/)
    expect(screen.getByText('Jana Nováková')).toBeInTheDocument()
    expect(loadProfile()).toMatchObject({ cvId: CV_ID })
  })

  it('deletes the account only after a confirmation', async () => {
    asSignedIn()
    let deletes = 0
    server.use(
      http.delete(api('/auth/me'), () => {
        deletes += 1
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { user } = renderApp('/', { profile: { cvId: CV_ID, cvName: 'nurse.pdf', skills: ['cooking'] } })
    await user.click(await screen.findByRole('checkbox', { name: /smazat profil z tohoto prohlížeče/ }))
    await user.click(screen.getByRole('button', { name: 'Smazat účet a data' }))
    expect(screen.getByRole('group', { name: /Smazat účet i CV, která jsou v něm uložená\? Smaže se i profil/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ponechat' }))
    expect(deletes).toBe(0)

    await user.click(screen.getByRole('button', { name: 'Smazat účet a data' }))
    await user.click(screen.getByRole('button', { name: 'Smazat natrvalo' }))
    await waitFor(() => expect(screen.queryByText('Jana Nováková')).not.toBeInTheDocument())
    expect(deletes).toBe(1)
    // Deleting the account leaves nothing of it in this browser, whatever the sign-out choice.
    await waitFor(() => expect(loadProfile()).toEqual(EMPTY_PROFILE))
  })

  it('keeps keyboard focus through the account deletion, and gives it to the page after', async () => {
    asSignedIn()
    server.use(http.delete(api('/auth/me'), () => new HttpResponse(null, { status: 204 })))
    const { user } = renderApp('/')
    const account = await screen.findByRole('region', { name: 'Účet' })
    await user.click(within(account).getByRole('button', { name: 'Smazat účet a data' }))
    expect(within(account).getByRole('button', { name: 'Smazat natrvalo' })).toHaveFocus()
    await user.keyboard('{Tab}{Enter}')
    expect(within(account).getByRole('button', { name: 'Smazat účet a data' })).toHaveFocus()

    await user.keyboard('{Enter}{Enter}')
    await waitFor(() => expect(screen.queryByText('Jana Nováková')).not.toBeInTheDocument())
    expect(screen.getByRole('main')).toHaveFocus()
  })

  it('shows a picture only from the providers, the initial otherwise', async () => {
    asSignedIn({ ...signedIn, avatar_url: 'https://lh3.googleusercontent.com/a/jana' })
    const { unmount } = renderApp('/')
    const account = await screen.findByRole('region', { name: 'Účet' })
    // alt="": the name next to it says who it is.
    expect(account.querySelector('img')).toHaveAttribute('src', 'https://lh3.googleusercontent.com/a/jana')
    unmount()

    asSignedIn({ ...signedIn, avatar_url: 'https://tracker.example.test/pixel.png' })
    renderApp('/')
    const other = await screen.findByRole('region', { name: 'Účet' })
    expect(other.querySelector('img')).toBeNull()
    expect(within(other).getByText('J')).toBeInTheDocument()
  })
})

describe('sign-in where it helps', () => {
  it('offers sign-in next to a stored CV, and when the CV is gone, only while anonymous', async () => {
    signInWith(...providers)
    const { unmount } = renderApp('/', { profile: { cvId: CV_ID, cvName: 'nurse.pdf' } })
    expect(await screen.findByText(/aby CV fungovalo i na jiném zařízení/)).toBeInTheDocument()
    unmount()

    signInWith(...providers)
    renderApp('/', { profile: { cvId: null, cvName: 'nurse.pdf' } })
    expect(await screen.findByText(/zůstane CV u vašeho účtu/)).toBeInTheDocument()
  })

  it('says that signing out ends every session, and names a user without a name', async () => {
    asSignedIn({ ...signedIn, name: null })
    renderApp('/')
    const account = await screen.findByRole('region', { name: 'Účet' })
    expect(within(account).getByText('Přihlášený uživatel')).toBeInTheDocument()
    expect(within(account).getByRole('button', { name: 'Odhlásit se' })).toHaveAccessibleDescription(
      'Odhlásí vás na všech zařízeních.',
    )
    expect(screen.queryByText(/aby CV fungovalo/)).not.toBeInTheDocument()
  })
})

describe('own CVs', () => {
  it('uses the account CV on a device that has none', async () => {
    asSignedIn()
    server.use(http.get(api('/cv'), () => HttpResponse.json(ownCvs)))
    renderApp('/')
    expect(await screen.findByText('Uložené CV')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Odebrat forklift' })).toBeInTheDocument()
    await waitFor(() => expect(loadProfile()).toMatchObject({ cvId: ownCvs[0]?.cv_id, city: 'Ostrava' }))
  })

  it('keeps the profile CV when the account has it', async () => {
    asSignedIn()
    let listed = 0
    server.use(
      http.get(api('/cv'), () => {
        listed += 1
        return HttpResponse.json([...ownCvs, { ...ownCvs[0], cv_id: CV_ID, created_at: '2026-11-02T08:00:00Z' }])
      }),
    )
    renderApp('/', { profile: { cvId: CV_ID, cvName: 'nurse.pdf', skills: ['cooking'] } })
    await waitFor(() => expect(listed).toBe(1))
    expect(screen.getByText('nurse.pdf')).toBeInTheDocument()
    expect(loadProfile()).toMatchObject({ cvId: CV_ID, skills: ['cooking'] })
  })

  it('says when the account no longer has the CV', async () => {
    asSignedIn()
    server.use(http.get(api('/cv'), () => HttpResponse.json([])))
    renderApp('/', { profile: { cvId: CV_ID, cvName: 'nurse.pdf' } })
    expect(await screen.findByText(/nurse\.pdf služba už neuchovává/)).toBeInTheDocument()
  })

  it('does not ask for the account CVs when anonymous', async () => {
    let listed = 0
    server.use(
      http.get(api('/cv'), () => {
        listed += 1
        return HttpResponse.json(ownCvs)
      }),
    )
    renderApp('/', { profile: { cvId: CV_ID, cvName: 'nurse.pdf' } })
    await screen.findByRole('heading', { level: 1 })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(listed).toBe(0)
    expect(screen.getByText('nurse.pdf')).toBeInTheDocument()
  })

  it('gives the sidebar panel and the phone sheet their own hint ids', async () => {
    signInWith(...providers)
    asSignedIn()
    const { user } = renderApp('/')
    await screen.findAllByRole('button', { name: 'Odhlásit se' })
    await user.click(screen.getByRole('button', { name: 'Otevřít účet a přihlášení' }))
    const buttons = await screen.findAllByRole('button', { name: 'Odhlásit se', hidden: true })
    expect(buttons).toHaveLength(2)
    const hints = buttons.map((button) => button.getAttribute('aria-describedby'))
    expect(new Set(hints).size).toBe(2)
    for (const id of hints) expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1)
  })
})
