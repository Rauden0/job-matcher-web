import type { RouteObject } from 'react-router'
import { ProfilePage } from '@/features/profile/ProfilePage'
import { Layout } from './Layout'
import { lazyPage } from './lazyPage'
import { NotFoundPage } from './NotFoundPage'
import { RouteError } from './RouteError'

// The start page is in the first chunk, so it shows without a loading state.
const MatchesPage = lazyPage(() => import('@/features/matches/MatchesPage').then((module) => module.MatchesPage))
const AssistantPage = lazyPage(() => import('@/features/assistant/AssistantPage').then((module) => module.AssistantPage))

/** Fetches the pages that are not in the first chunk, so moving to one later does not wait for it. */
export async function preloadPages(): Promise<void> {
  await Promise.all([MatchesPage.preload(), AssistantPage.preload()])
}

/**
 * The error boundary sits twice: inside the layout so a failing page keeps the navigation, and
 * on the layout itself for anything that breaks the shell.
 */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <ProfilePage /> },
          // One route for the list and a picked job, so picking one keeps the loaded list.
          { path: 'matches/:jobId?', element: <MatchesPage /> },
          { path: 'assistant', element: <AssistantPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]
