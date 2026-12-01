import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/errors'
import { AppErrorBoundary } from './AppErrorBoundary'

const fail = (error: Error) =>
  function Broken(_props: { children?: ReactNode }): never {
    throw error
  }

describe('AppErrorBoundary', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => vi.unstubAllEnvs())

  it('renders the app when nothing throws', () => {
    render(
      <AppErrorBoundary>
        <p>Aplikace</p>
      </AppErrorBoundary>,
    )
    expect(screen.getByText('Aplikace')).toBeInTheDocument()
  })

  it('catches a provider that throws, offers a reload and shows the raw message in a dev build', () => {
    const BrokenProvider = fail(new Error('storage kaboom'))
    render(
      <AppErrorBoundary>
        <BrokenProvider>
          <p>Aplikace</p>
        </BrokenProvider>
      </AppErrorBoundary>,
    )
    const alert = screen.getByRole('alert')
    expect(screen.getByRole('main')).toContainElement(alert)
    expect(screen.getByRole('heading', { level: 1, name: 'Něco se pokazilo.' })).toBeInTheDocument()
    expect(alert).toHaveTextContent(/Aplikace narazila na chybu.*\(storage kaboom\)/)
    expect(screen.getByRole('button', { name: 'Načíst znovu' })).toBeInTheDocument()
    expect(screen.queryByText('Aplikace')).not.toBeInTheDocument()
    expect(document.title).toBe('Něco se pokazilo · JobMatcher')
  })

  it('hides the English message in production and quotes the request id', () => {
    vi.stubEnv('DEV', false)
    const BrokenProvider = fail(new ApiError('http', 'Server selhal.', { requestId: 'req-42', detail: 'kaboom' }))
    render(
      <AppErrorBoundary>
        <BrokenProvider />
      </AppErrorBoundary>,
    )
    expect(screen.getByRole('heading', { name: 'Něco se pokazilo.' })).toBeInTheDocument()
    expect(screen.queryByText(/kaboom|Server selhal/)).not.toBeInTheDocument()
    expect(screen.getByText('req-42')).toBeInTheDocument()
  })

  it("catches what the router's own error boundaries cannot: an error page that throws", () => {
    const router = createMemoryRouter([{ path: '/', Component: fail(new Error('page')), ErrorBoundary: fail(new Error('error page')) }])
    render(
      <AppErrorBoundary>
        <RouterProvider router={router} />
      </AppErrorBoundary>,
    )
    expect(screen.getByRole('heading', { name: 'Něco se pokazilo.' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('(error page)')
  })
})
