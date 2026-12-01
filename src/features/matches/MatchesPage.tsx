import { ArrowLeft, SearchX, UserPen } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link, useParams } from 'react-router'
import { getJob, searchJobs } from '@/api/client'
import { ApiError, errorReference } from '@/api/errors'
import type { Fit, JobDetail } from '@/api/schemas'
import { ErrorNotice } from '@/components/ErrorNotice'
import page from '@/components/page.module.css'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { Skeleton } from '@/components/ui/Skeleton'
import { useForgetCv } from '@/features/profile/useForgetCv'
import { useProfile } from '@/features/profile/useProfile'
import { useAsync, type AsyncResult } from '@/hooks/useAsync'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { SINGLE_COLUMN, useMediaQuery } from '@/hooks/useMediaQuery'
import { t } from '@/i18n'
import { HitCard } from './HitCard'
import { JobPanel } from './JobPanel'
import { applyRelaxation, hasSearchTerms, relaxations, toSearchParams, type Relaxation } from './matching'
import styles from './MatchesPage.module.css'

const copy = t.matches

const retryAfter = (error: unknown) => (error instanceof ApiError ? error.retryAfterSeconds : null)

export function MatchesPage() {
  useDocumentTitle(copy.title)
  const { profile } = useProfile()

  if (!hasSearchTerms(profile)) {
    return (
      <div className={page.page}>
        <header className={page.header}>
          <div>
            <p className={page.eyebrow}>{copy.eyebrow}</p>
            <h1 className={page.title}>{copy.title}</h1>
          </div>
        </header>
        <div className={page.empty}>
          <span className={page.emptyIcon} aria-hidden="true">
            <UserPen size={22} />
          </span>
          <h2 className={page.emptyTitle}>{copy.noProfile.heading}</h2>
          <p className={page.subtitle}>{copy.noProfile.body}</p>
          <Link to="/" className={buttonClass('primary')}>
            {copy.noProfile.action}
          </Link>
        </div>
      </div>
    )
  }
  return <Results />
}

/** `/matches/:jobId` picks a job; wide screens show it next to the list, narrow ones instead of it. */
function Results() {
  const { profile } = useProfile()
  const params = toSearchParams(profile)
  const search = useAsync(JSON.stringify(params), (signal) => searchJobs(params, signal))
  const forgetCv = useForgetCv()
  // The CV a 404 was checked for that the account still has: the failure is shown as it is.
  const [keptCv, setKeptCv] = useState<string | null>(null)
  const cv404 =
    search.state === 'error' && search.error instanceof ApiError && search.error.status === 404
      ? (params.cv_id ?? null)
      : null
  // The API no longer has the CV (deleted, expired, another browser's): the profile forgets it,
  // or takes the account's newest, and the search runs again with what it names now.
  const cvGone = cv404 !== null && keptCv !== cv404
  useEffect(() => {
    if (cv404 === null) return undefined
    let current = true
    void forgetCv(cv404).then((check) => {
      if (current && check === 'kept') setKeptCv(cv404)
    })
    return () => {
      current = false
    }
  }, [cv404, forgetCv])
  const hits = search.state === 'ready' ? search.value : []
  const singleColumn = useMediaQuery(SINGLE_COLUMN)

  const { jobId } = useParams()
  const routed = jobId !== undefined && /^\d+$/.test(jobId) ? Number(jobId) : null
  // Side by side, the best match is shown until another is picked; one column shows the list first.
  const selectedId = routed ?? (singleColumn ? null : (hits[0]?.job_id ?? null))
  const showDetail = selectedId !== null
  const detailOnly = singleColumn && routed !== null
  const detail = useAsync(selectedId === null ? null : String(selectedId), (signal) => getJob(Number(selectedId), signal))

  const detailHeading = useRef<HTMLHeadingElement>(null)
  const lastOpened = useRef<number | null>(null)

  // One column: opening a job is like a new screen (top, focus on its title); going back
  // returns focus to the card it was opened from.
  useEffect(() => {
    if (!singleColumn) return
    if (routed !== null) {
      lastOpened.current = routed
      window.scrollTo(0, 0)
    } else if (lastOpened.current !== null) {
      const card = document.querySelector<HTMLElement>(`[data-job-id="${lastOpened.current}"]`)
      card?.focus({ preventScroll: true })
      card?.scrollIntoView({ block: 'center' })
      lastOpened.current = null
    }
  }, [routed, singleColumn])

  useEffect(() => {
    if (detailOnly && detail.state === 'ready') detailHeading.current?.focus()
  }, [detailOnly, detail.state])

  const title =
    search.state === 'ready' ? copy.count(hits.length) : search.state === 'error' ? copy.failedHeading : copy.loading

  return (
    <div className={page.page}>
      {detailOnly ? (
        <header className={styles.backBar}>
          <h1 className="visually-hidden">{copy.title}</h1>
          <Link to="/matches" className={buttonClass('ghost')}>
            <ArrowLeft size={16} aria-hidden="true" /> {copy.back}
          </Link>
        </header>
      ) : (
        <header className={page.header}>
          <div>
            <p className={page.eyebrow}>{copy.eyebrow}</p>
            <h1 className={page.title} aria-live="polite">
              {title}
            </h1>
          </div>
          <Link to="/" className={buttonClass('outline')}>
            {copy.editFilters}
          </Link>
        </header>
      )}

      {search.state === 'error' && !cvGone && !detailOnly && (
        <ErrorNotice
          title={copy.failedTitle}
          message={search.message}
          onRetry={search.retry}
          retryAfterSeconds={retryAfter(search.error)}
          reference={errorReference(search.error)}
        />
      )}

      <div className={styles.columns} data-view={detailOnly ? 'detail' : singleColumn ? 'list' : 'both'}>
        {!detailOnly && (
          <section aria-label={copy.listLabel} aria-busy={search.state === 'loading'} className={styles.list}>
            {search.state === 'loading' && (
              <ol className={styles.cards} aria-hidden="true">
                {[0, 1, 2, 3].map((index) => (
                  <li key={index}>
                    <Skeleton shape="card" />
                  </li>
                ))}
              </ol>
            )}
            {search.state === 'ready' && hits.length === 0 && <NoResults />}
            {hits.length > 0 && (
              <ol className={styles.cards}>
                {hits.map((hit) => (
                  <li key={hit.job_id}>
                    <HitCard hit={hit} selected={hit.job_id === selectedId && !singleColumn} replace={!singleColumn} />
                  </li>
                ))}
              </ol>
            )}
            {search.state === 'ready' && <p className={styles.footnote}>{copy.footnote}</p>}
          </section>
        )}

        {showDetail && (
          <aside aria-label={copy.selectedLabel} aria-busy={detail.state === 'loading'} className={styles.detail}>
            <DetailBody
              detail={detail}
              heading={detailHeading}
              fit={hits.find((hit) => hit.job_id === selectedId)?.fit ?? null}
            />
          </aside>
        )}
      </div>
    </div>
  )
}

interface DetailBodyProps {
  detail: AsyncResult<JobDetail>
  heading: RefObject<HTMLHeadingElement | null>
  fit: Fit | null
}

function DetailBody({ detail, heading, fit }: DetailBodyProps) {
  if (detail.state === 'loading' || detail.state === 'idle') {
    return (
      <div className={styles.panel} aria-hidden="true">
        <Skeleton short />
        <Skeleton shape="title" />
        <Skeleton short />
        <Skeleton shape="block" />
        <Skeleton />
        <Skeleton />
        <Skeleton short />
      </div>
    )
  }
  if (detail.state === 'error') {
    const gone = detail.error instanceof ApiError && detail.error.status === 404
    return (
      <ErrorNotice
        inset
        title={copy.detailFailed}
        message={gone ? copy.jobGone : detail.message}
        onRetry={gone ? undefined : detail.retry}
        retryAfterSeconds={retryAfter(detail.error)}
        reference={gone ? null : errorReference(detail.error)}
      />
    )
  }
  return <JobPanel job={detail.value} fit={fit} headingRef={heading} />
}

const MODE_LABELS = t.profile.modes

function relaxationLabel(relaxation: Relaxation): string {
  switch (relaxation.kind) {
    case 'strict_off':
      return copy.empty.strictOff
    case 'add_mode':
      return copy.empty.addMode(MODE_LABELS[relaxation.mode])
    case 'remove_never':
      return copy.empty.removeNever(relaxation.term)
  }
}

function NoResults() {
  const { profile, update } = useProfile()
  const [options] = useState(() => relaxations(profile))
  const current = relaxations(profile)
  // Only offer what still applies; the list does not reshuffle under the pointer otherwise.
  const shown = options.filter((option) => current.some((now) => JSON.stringify(now) === JSON.stringify(option)))
  return (
    <div className={page.empty}>
      <span className={page.emptyIcon} aria-hidden="true">
        <SearchX size={22} />
      </span>
      <h2 className={page.emptyTitle}>{copy.empty.title}</h2>
      <p className={page.subtitle}>{copy.empty.body}</p>
      {shown.length > 0 && (
        <div className={styles.relaxations}>
          {shown.map((relaxation) => (
            <Button
              key={JSON.stringify(relaxation)}
              variant="outline"
              onClick={() => update((now) => applyRelaxation(now, relaxation))}
            >
              {relaxationLabel(relaxation)}
            </Button>
          ))}
        </div>
      )}
      <Link to="/" className={buttonClass('ghost')}>
        {copy.editFilters}
      </Link>
    </div>
  )
}
