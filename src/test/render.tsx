import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { preloadPages, routes } from '@/app/routes'
import { ConversationProvider } from '@/features/assistant/ConversationProvider'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { EMPTY_PROFILE, type Profile } from '@/features/profile/profile'
import { ProfileProvider } from '@/features/profile/ProfileContext'
import { saveProfile } from '@/features/profile/storage'

interface RenderAppOptions {
  /** Stored before the app mounts, as if saved in an earlier visit. */
  profile?: Partial<Profile>
  state?: unknown
}

// Pages in chunks of their own are in before a test renders one, as they are once a visit's
// first page is up (`preloadPages` in main.tsx); `lazyPage.test.tsx` covers the loading itself.
await preloadPages()

/** Mounts the whole app at `path`, with the real routes, providers and storage. */
export function renderApp(path = '/', { profile, state }: RenderAppOptions = {}) {
  if (profile) saveProfile({ ...EMPTY_PROFILE, ...profile })
  const url = new URL(path, 'http://localhost')
  const router = createMemoryRouter(routes, { initialEntries: [{ pathname: url.pathname, search: url.search, state }] })
  const user = userEvent.setup()
  const result = render(
    <ProfileProvider>
      <AuthProvider>
        <ConversationProvider>
          <RouterProvider router={router} />
        </ConversationProvider>
      </AuthProvider>
    </ProfileProvider>,
  )
  return { ...result, user, router }
}
