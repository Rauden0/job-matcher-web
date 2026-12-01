import { useMemo, type ReactNode } from 'react'
import { useForgetCv } from '@/features/profile/useForgetCv'
import { useProfile } from '@/features/profile/useProfile'
import { chatProfile } from './conversation'
import { ConversationContext } from './useConversation'
import { useChat } from './useChat'

/**
 * Holds the assistant's conversation above the router, so leaving the page (to look at a job,
 * on a phone through the tab bar) neither drops the thread nor stops an answer still streaming.
 * "Nová konverzace" is the way to start over. Inside `ProfileProvider` and `AuthProvider`.
 */
export function ConversationProvider({ children }: { children: ReactNode }) {
  const { profile } = useProfile()
  const forgetCv = useForgetCv()
  // Edits elsewhere in the profile (the city, filters) keep the same arrays, so the chat's
  // callbacks stay the same too.
  const { skills, mustHave, dealBreakers } = profile
  const edits = useMemo(() => chatProfile({ skills, mustHave, dealBreakers }), [skills, mustHave, dealBreakers])
  const chat = useChat(profile.cvId, edits, forgetCv)
  return <ConversationContext.Provider value={chat}>{children}</ConversationContext.Provider>
}
