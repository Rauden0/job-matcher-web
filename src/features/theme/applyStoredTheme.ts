try {
  // A classic script in <head> that runs before the stylesheet and the app (vite.config.ts), so
  // the colours picked in the account are there for the first paint. It imports nothing, so it
  // repeats what features/profile/storage.ts writes: `jobmatcher.theme` as `{ version: 1, theme }`.
  const stored: unknown = JSON.parse(localStorage.getItem('jobmatcher.theme') ?? 'null')
  if (
    typeof stored === 'object' &&
    stored !== null &&
    'version' in stored &&
    stored.version === 1 &&
    'theme' in stored &&
    (stored.theme === 'light' || stored.theme === 'dark')
  ) {
    document.documentElement.dataset.theme = stored.theme
  }
} catch {
  // No storage, or no theme in it: the system's colours apply.
}
