import { render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/errors'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { ProfileProvider } from '@/features/profile/ProfileContext'
import { renderApp } from '@/test/render'
import { Layout } from './Layout'
import { RouteError } from './RouteError'

describe('app shell', () => {
  it('renders a 404 page inside the layout for unknown paths', () => {
    renderApp('/nope')
    expect(screen.getByRole('heading', { level: 1, name: 'Tady nic není.' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Hlavní navigace' })).toBeInTheDocument()
    expect(document.title).toBe('Stránka nenalezena · JobMatcher')
  })

  it('offers a skip link to the main content', () => {
    renderApp('/')
    expect(screen.getByRole('link', { name: 'Přeskočit na obsah' })).toHaveAttribute('href', '#main')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
  })

  it('moves focus to the page and sets the title after navigating', async () => {
    const { user } = renderApp('/')
    expect(document.title).toBe('Profil · JobMatcher')
    await user.click(screen.getByRole('link', { name: 'Asistent' }))
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus())
    expect(document.title).toBe('Asistent · JobMatcher')
    expect(screen.getByRole('link', { name: 'Asistent' })).toHaveAttribute('aria-current', 'page')
  })

  describe('route error', () => {
    const renderBroken = (error: Error) => {
      const Broken = (): never => {
        throw error
      }
      const router = createMemoryRouter([
        {
          element: <Layout />,
          children: [{ errorElement: <RouteError />, children: [{ index: true, element: <Broken /> }] }],
        },
      ])
      render(
        <ProfileProvider>
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </ProfileProvider>,
      )
    }

    afterEach(() => vi.unstubAllEnvs())

    it('catches a page that throws, keeps the navigation and shows the raw message in a dev build', () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      renderBroken(new Error('kaboom'))
      expect(screen.getByRole('heading', { name: 'Něco se pokazilo.' })).toBeInTheDocument()
      expect(screen.getByText(/kaboom/)).toBeInTheDocument()
      expect(screen.getByRole('navigation', { name: 'Hlavní navigace' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Načíst znovu' })).toBeInTheDocument()
    })

    it('hides the English message in production and quotes the request id', () => {
      vi.stubEnv('DEV', false)
      vi.spyOn(console, 'error').mockImplementation(() => {})
      renderBroken(new ApiError('http', 'Server selhal.', { requestId: 'req-42', detail: 'kaboom' }))
      expect(screen.getByRole('heading', { name: 'Něco se pokazilo.' })).toBeInTheDocument()
      expect(screen.queryByText(/kaboom/)).not.toBeInTheDocument()
      expect(screen.getByText('req-42')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Přejít na profil' })).toBeInTheDocument()
    })
  })
})
