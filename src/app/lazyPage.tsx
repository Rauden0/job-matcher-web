import { lazy, type ComponentType } from 'react'

/** A page whose chunk did not load: a deploy replaced it, or the connection dropped. */
export class PageLoadError extends Error {
  override name = 'PageLoadError'

  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : 'The page failed to load', { cause })
  }
}

export type LazyPage = ComponentType & {
  /** Fetches the page's chunk ahead of a visit; a failure is left for the visit to show. */
  preload: () => Promise<void>
}

/**
 * A page in a chunk of its own. Until the chunk is in, rendering it suspends (the layout shows
 * `PageLoading`); once it is in, loaded here or by `preload`, the page renders at once. A chunk
 * that fails to load throws a `PageLoadError` to the route's error boundary.
 */
export function lazyPage(load: () => Promise<ComponentType>): LazyPage {
  let loaded: ComponentType | null = null
  let loading: Promise<ComponentType> | null = null
  const start = () => {
    loading ??= load().then(
      (component) => (loaded = component),
      (error: unknown) => {
        // A failed preload is forgotten, so a visit tries again.
        loading = null
        throw new PageLoadError(error)
      },
    )
    return loading
  }
  const Pending = lazy(async () => ({ default: await start() }))

  function Page() {
    const Loaded = loaded
    return Loaded ? <Loaded /> : <Pending />
  }
  return Object.assign(Page, { preload: () => start().then(() => undefined, () => undefined) })
}
