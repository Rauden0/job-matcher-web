import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { jobDetail, searchHits } from '@/test/fixtures'
import { renderApp } from '@/test/render'
import { loadProfile } from '@/features/profile/storage'
import { api, server } from '@/test/server'

const profile = { skills: ['patient care'], cities: ['Brno'], salaryMin: 50000 }
const CV_ID = '3f1c2b9e-1d2a-4c0f-9a51-0f6f0d5b7c11'

describe('MatchesPage', () => {
  it('asks for skills first when the profile has none', () => {
    renderApp('/matches')
    expect(screen.getByRole('heading', { name: 'Nejdřív profil' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Doplnit profil' })).toHaveAttribute('href', '/')
  })

  it('searches with the profile and shows the first job in detail', async () => {
    let query: URLSearchParams | undefined
    server.use(
      http.get(api('/jobs/search'), ({ request }) => {
        query = new URL(request.url).searchParams
        return HttpResponse.json(searchHits)
      }),
    )
    renderApp('/matches', { profile })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hledám nabídky…')

    expect(await screen.findByRole('heading', { level: 1, name: '2 nabídky sedí.' })).toBeInTheDocument()
    expect(query?.get('q')).toBe('patient care')
    expect(query?.get('city')).toBe('Brno')

    const panel = screen.getByRole('complementary', { name: 'Vybraná nabídka' })
    expect(await within(panel).findByRole('heading', { name: 'Nurse, surgical ward' })).toBeInTheDocument()
    expect(within(panel).getByText(/^38\D?000–45\D?000 Kč/)).toBeInTheDocument()
    expect(within(panel).getByText(/Pod vaším minimem/)).toBeInTheDocument()
    expect(within(panel).getByText('iv cannulation')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: /přejít na nabídku/i })).toHaveAttribute('href', 'https://example.test/jobs/1')
  })

  it('does not link a listing URL that is not http(s)', async () => {
    server.use(http.get(api('/jobs/1'), () => HttpResponse.json({ ...jobDetail(1), url: 'javascript:alert(1)' })))
    renderApp('/matches', { profile })
    const panel = await screen.findByRole('complementary', { name: 'Vybraná nabídka' })
    expect(await within(panel).findByText('Nabídka nemá použitelný odkaz.')).toBeInTheDocument()
    expect(within(panel).queryByRole('link', { name: /přejít na nabídku/i })).not.toBeInTheDocument()
  })

  it('switches the detail panel to the picked job', async () => {
    const { user, router } = renderApp('/matches', { profile })
    const card = await screen.findByRole('link', { name: /care assistant/i })
    expect(card).toHaveAttribute('href', '/matches/2')
    await user.click(card)
    expect(card).toHaveAttribute('aria-current', 'true')
    expect(router.state.location.pathname).toBe('/matches/2')
    const panel = screen.getByRole('complementary', { name: 'Vybraná nabídka' })
    expect(await within(panel).findByRole('heading', { name: 'Care assistant' })).toBeInTheDocument()
    expect(within(panel).getByText('neuvedena')).toBeInTheDocument()
  })

  it('has the search leave out jobs that mention a deal-breaker, and lists what it returns', async () => {
    let query: URLSearchParams | undefined
    server.use(
      http.get(api('/jobs/search'), ({ request }) => {
        query = new URL(request.url).searchParams
        // The API left out the care assistant job; a hit whose snippet mentions a term only
        // inside a longer word is the API's to keep.
        return HttpResponse.json([{ ...searchHits[0], snippet: 'Overnights paid extra.' }])
      }),
    )
    renderApp('/matches', { profile: { ...profile, dealBreakers: ['call centre', 'nights'] } })
    expect(await screen.findByRole('heading', { level: 1, name: '1 nabídka sedí.' })).toBeInTheDocument()
    expect(query?.getAll('exclude')).toEqual(['call centre', 'nights'])
    expect(screen.queryByRole('link', { name: /care assistant/i })).not.toBeInTheDocument()
    expect(screen.getByText('Overnights paid extra.')).toBeInTheDocument()
  })

  it('still marks a deal-breaker the job panel finds in the listing', async () => {
    renderApp('/matches', { profile: { ...profile, dealBreakers: ['Driving licence B'] } })
    const panel = await screen.findByRole('complementary', { name: 'Vybraná nabídka' })
    expect(await within(panel).findByText('Zmiňuje, co nechcete: Driving licence B')).toBeInTheDocument()
  })

  it('searches where you are based, for listings within your years', async () => {
    let query: URLSearchParams | undefined
    server.use(
      http.get(api('/jobs/search'), ({ request }) => {
        query = new URL(request.url).searchParams
        return HttpResponse.json(searchHits)
      }),
    )
    renderApp('/matches', { profile: { skills: ['patient care'], city: 'Olomouc', years: 4.5 } })
    expect(await screen.findByRole('heading', { level: 1, name: '2 nabídky sedí.' })).toBeInTheDocument()
    expect(query?.get('city')).toBe('Olomouc')
    expect(query?.get('max_years_required')).toBe('5')
  })

  it('says so when nothing matches', async () => {
    server.use(http.get(api('/jobs/search'), () => HttpResponse.json([])))
    renderApp('/matches', { profile })
    expect(await screen.findByText('Všem filtrům teď nic neodpovídá.')).toBeInTheDocument()
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('shows a failed search and recovers on retry', async () => {
    let calls = 0
    server.use(
      http.get(api('/jobs/search'), () => {
        calls += 1
        return calls === 1 ? HttpResponse.error() : HttpResponse.json(searchHits)
      }),
    )
    const { user } = renderApp('/matches', { profile })
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/Hledání se nepovedlo.*Server je nedostupný/)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hledání se nepovedlo.')

    await user.click(screen.getByRole('button', { name: 'Zkusit znovu' }))
    expect(await screen.findByRole('heading', { level: 1, name: '2 nabídky sedí.' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('gives the id of a failed search to quote, outside the alert', async () => {
    server.use(
      http.get(api('/jobs/search'), () =>
        HttpResponse.json(
          { detail: 'boom', code: 'internal_error', request_id: '0123456789abcdef0123456789abcdef' },
          { status: 500, headers: { 'X-Request-ID': '0123456789abcdef0123456789abcdef' } },
        ),
      ),
    )
    renderApp('/matches', { profile })
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Ve službě nastala chyba.')
    expect(alert).not.toHaveTextContent('0123456789abcdef0123456789abcdef')
    expect(screen.getByText('Kód pro nahlášení chyby:')).toHaveTextContent('Kód pro nahlášení chyby: 0123456789abcdef0123456789abcdef')
  })

  it('says a job is gone without the API detail', async () => {
    server.use(http.get(api('/jobs/1'), () => HttpResponse.json({ detail: 'job not found' }, { status: 404 })))
    renderApp('/matches', { profile })
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Nabídku se nepodařilo načíst')
    expect(alert).toHaveTextContent('Nabídka už není dostupná (mohla být stažena).')
    expect(alert).not.toHaveTextContent('job not found')
    expect(screen.queryByRole('button', { name: 'Zkusit znovu' })).not.toBeInTheDocument()
  })

  it('hands the job to the assistant as a prompt', async () => {
    const { user, router } = renderApp('/matches', { profile })
    await user.click(await screen.findByRole('link', { name: 'Zeptat se asistenta' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/assistant'))
    const prompt = 'Pověz mi o nabídce „Nurse, surgical ward“ ve firmě Brno University Hospital (ID nabídky 1). Hodím se na ni?'
    expect(screen.getByLabelText('Zpráva')).toHaveValue(prompt)
    // Taken once: a reload or Back must not put it in the box again.
    await waitFor(() => expect(router.state.location.state).toBeNull())
    expect(router.state.location.pathname).toBe('/assistant')
    expect(screen.getByLabelText('Zpráva')).toHaveValue(prompt)
  })
  it('opens a job from its own address, also one not in the list', async () => {
    renderApp('/matches/2', { profile })
    const panel = await screen.findByRole('complementary', { name: 'Vybraná nabídka' })
    expect(await within(panel).findByRole('heading', { name: 'Care assistant' })).toBeInTheDocument()
  })

  it('offers to loosen the filters when nothing matches', async () => {
    server.use(http.get(api('/jobs/search'), () => HttpResponse.json([])))
    const { user } = renderApp('/matches', { profile: { ...profile, modes: ['onsite'], dealBreakers: ['nights'] } })
    await user.click(await screen.findByRole('button', { name: 'Přidat: Na dálku' }))
    await user.click(screen.getByRole('button', { name: 'Odebrat „nikdy“: nights' }))
    expect(loadProfile()).toMatchObject({ modes: ['onsite', 'remote'], dealBreakers: [] })
    expect(screen.queryByRole('button', { name: 'Přidat: Na dálku' })).not.toBeInTheDocument()
  })

  it('shows how a hit fits: missing skills from the API, years short from the profile', async () => {
    server.use(
      http.get(api('/jobs/search'), () =>
        HttpResponse.json([
          { ...searchHits[0], fit: { missing_required: ['arip'], years_gap: 0 } },
          { ...searchHits[1], years_required_min: 5 },
        ]),
      ),
    )
    renderApp('/matches', { profile: { ...profile, years: 3 } })
    const first = await screen.findByRole('link', { name: /Nurse, surgical ward/ })
    expect(first).toHaveTextContent('Chybí: arip')
    expect(first).not.toHaveTextContent(/Kč/)
    expect(screen.getByRole('link', { name: /Care assistant/ })).toHaveTextContent('Chce o 2 roky praxe víc')
  })

  it('lists in the panel the missing skills the card names, from the API', async () => {
    server.use(
      http.get(api('/jobs/search'), () =>
        HttpResponse.json([{ ...searchHits[0], fit: { missing_required: ['arip'], years_gap: 0 } }]),
      ),
    )
    // By name alone, "iv cannulation" would be missing: the profile does not list it.
    renderApp('/matches', { profile: { ...profile, cvId: CV_ID } })
    expect(await screen.findByRole('link', { name: /Nurse, surgical ward/ })).toHaveTextContent('Chybí: arip')
    const panel = screen.getByRole('complementary', { name: 'Vybraná nabídka' })
    const section = async (title: string) => {
      const box = (await within(panel).findByRole('heading', { name: title })).parentElement
      if (!box) throw new Error(`no ${title} section`)
      return within(box).getAllByRole('listitem').map((item) => item.textContent)
    }
    expect(await section('Chtějí, v profilu chybí')).toEqual(['arip'])
    expect(await section('Máte')).toEqual(['patient care', 'iv cannulation'])
  })

  it('sends the CV with the search, so the API reports each fit', async () => {
    let query: URLSearchParams | undefined
    server.use(
      http.get(api('/jobs/search'), ({ request }) => {
        query = new URL(request.url).searchParams
        return HttpResponse.json([{ ...searchHits[0], fit: { missing_required: ['arip'], years_gap: 0 } }])
      }),
    )
    renderApp('/matches', { profile: { ...profile, cvId: CV_ID } })
    expect(await screen.findByRole('link', { name: /Nurse, surgical ward/ })).toHaveTextContent('Chybí: arip')
    expect(query?.get('cv_id')).toBe(CV_ID)
  })

  it('forgets a CV the API no longer has and searches without it', async () => {
    const sent: (string | null)[] = []
    server.use(
      http.get(api('/jobs/search'), ({ request }) => {
        const cvId = new URL(request.url).searchParams.get('cv_id')
        sent.push(cvId)
        return cvId
          ? HttpResponse.json({ detail: 'cv not found', code: 'not_found', request_id: 'r' }, { status: 404 })
          : HttpResponse.json(searchHits)
      }),
    )
    renderApp('/matches', { profile: { ...profile, cvId: CV_ID } })
    expect(await screen.findByRole('heading', { level: 1, name: '2 nabídky sedí.' })).toBeInTheDocument()
    expect(sent).toEqual([CV_ID, null])
    expect(loadProfile().cvId).toBeNull()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
