import { act, render, screen, waitFor } from '@testing-library/react'
import type { ComponentType } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { ProfileProvider } from '@/features/profile/ProfileContext'
import { Layout } from './Layout'
import { lazyPage, type LazyPage } from './lazyPage'
import { RouteError } from './RouteError'

function Ready() {
  return <h1>Hotová stránka</h1>
}

/** The page inside the real layout and error boundary, as the app's routes have it. */
function renderPage(Page: LazyPage) {
  const router = createMemoryRouter([
    { element: <Layout />, children: [{ errorElement: <RouteError />, children: [{ index: true, element: <Page /> }] }] },
  ])
  render(
    <ProfileProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </ProfileProvider>,
  )
}

describe('lazyPage', () => {
  it('shows a loading status inside the shell until the chunk is in, then the page', async () => {
    let resolve: (page: ComponentType) => void = () => {}
    const Page = lazyPage(() => new Promise((done) => (resolve = done)))
    renderPage(Page)
    expect(screen.getByRole('status')).toHaveTextContent('Načítám stránku…')
    expect(screen.getByRole('navigation', { name: 'Hlavní navigace' })).toBeInTheDocument()

    await act(async () => resolve(Ready))
    expect(screen.getByRole('heading', { name: 'Hotová stránka' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('renders a preloaded page at once', async () => {
    const Page = lazyPage(async () => Ready)
    await Page.preload()
    renderPage(Page)
    expect(screen.getByRole('heading', { name: 'Hotová stránka' })).toBeInTheDocument()
  })

  it('offers a reload when the chunk does not load, keeping the navigation', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Page = lazyPage(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/Page.js')))
    renderPage(Page)
    expect(await screen.findByRole('heading', { name: 'Stránku se nepodařilo načíst.' })).toBeInTheDocument()
    expect(screen.getByText(/nejspíš aktualizovala/)).toHaveTextContent(/Failed to fetch dynamically imported module/)
    expect(screen.getByRole('button', { name: 'Načíst znovu' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Hlavní navigace' })).toBeInTheDocument()
    await waitFor(() => expect(document.title).toBe('Stránku se nepodařilo načíst · JobMatcher'))
  })

  it('tries the chunk again on a visit after a failed preload', async () => {
    const load = vi.fn<() => Promise<ComponentType>>().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue(Ready)
    const Page = lazyPage(load)
    await Page.preload()
    renderPage(Page)
    expect(await screen.findByRole('heading', { name: 'Hotová stránka' })).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
  })
})
