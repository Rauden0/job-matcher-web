import { useEffect } from 'react'

const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false

/**
 * A file dragged over the page and dropped outside a drop zone would make the browser open it
 * in the tab, leaving the app and what it was doing (an upload, a conversation). This takes such
 * drags from the browser and refuses them; a drop zone that took the drag already wins, and
 * dragged text is left alone.
 */
export function useFileDropGuard() {
  useEffect(() => {
    const refuse = (event: DragEvent) => {
      if (event.defaultPrevented || !carriesFiles(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', refuse)
    window.addEventListener('drop', refuse)
    return () => {
      window.removeEventListener('dragover', refuse)
      window.removeEventListener('drop', refuse)
    }
  }, [])
}
