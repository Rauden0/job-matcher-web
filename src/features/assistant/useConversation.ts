import { createContext, useContext } from 'react'
import type { Chat } from './useChat'

export const ConversationContext = createContext<Chat | null>(null)

/** The assistant's conversation, which outlives the assistant page (`ConversationProvider`). */
export function useConversation(): Chat {
  const chat = useContext(ConversationContext)
  if (!chat) throw new Error('useConversation must be used inside ConversationProvider')
  return chat
}
