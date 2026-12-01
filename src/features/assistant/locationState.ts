export interface AssistantLocationState {
  prompt: string
}

export function promptFromLocationState(state: unknown): string {
  if (typeof state === 'object' && state !== null && 'prompt' in state && typeof state.prompt === 'string') {
    return state.prompt
  }
  return ''
}
