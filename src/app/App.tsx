import { createBrowserRouter, RouterProvider } from 'react-router'
import { ConversationProvider } from '@/features/assistant/ConversationProvider'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { ProfileProvider } from '@/features/profile/ProfileContext'
import { AppErrorBoundary } from './AppErrorBoundary'
import { routes } from './routes'

const router = createBrowserRouter(routes)

export default function App() {
  return (
    <AppErrorBoundary>
      <ProfileProvider>
        <AuthProvider>
          <ConversationProvider>
            <RouterProvider router={router} />
          </ConversationProvider>
        </AuthProvider>
      </ProfileProvider>
    </AppErrorBoundary>
  )
}
