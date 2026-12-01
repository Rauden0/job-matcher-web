import { AlertTriangle, Check } from 'lucide-react'
import { Link } from 'react-router'
import type { SearchHit } from '@/api/schemas'
import { Chip } from '@/components/ui/Chip'
import { useProfile } from '@/features/profile/useProfile'
import { t } from '@/i18n'
import { remoteLabel } from './format'
import { hitFit, seniorityLabel } from './matching'
import styles from './MatchesPage.module.css'

interface HitCardProps {
  hit: SearchHit
  selected: boolean
  /** Side by side, picking a job replaces the history entry; on its own screen it adds one. */
  replace: boolean
}

const MAX_MISSING = 2

/** A search hit in the list: what, where and how it fits. */
export function HitCard({ hit, selected, replace }: HitCardProps) {
  const { profile } = useProfile()
  const fit = hitFit(hit, profile)
  const missing = fit.missing ?? []
  const missingText =
    missing.slice(0, MAX_MISSING).join(', ') + (missing.length > MAX_MISSING ? ` +${missing.length - MAX_MISSING}` : '')

  return (
    <Link
      to={`/matches/${hit.job_id}`}
      replace={replace}
      aria-current={selected ? 'true' : undefined}
      className={styles.card}
      data-job-id={hit.job_id}
    >
      <span className={styles.cardBody}>
        <span className={styles.cardTitle}>{hit.title}</span>
        <span className={styles.meta}>
          {hit.company}
          {hit.location && ` · ${hit.location}`}
        </span>
        <span className={styles.tags}>
          {hit.remote_policy && <Chip label={remoteLabel(hit.remote_policy)} tone="outline" />}
          {hit.seniority && <Chip label={seniorityLabel(hit.seniority)} tone="outline" />}
        </span>
        <span className={styles.snippet}>{hit.snippet}</span>
      </span>
      <span className={styles.cardSide}>
        {missing.length > 0 && (
          <Chip label={t.matches.missingSkills(missingText)} tone="warning" icon={<AlertTriangle size={12} aria-hidden="true" />} />
        )}
        {fit.yearsGap > 0 && (
          <Chip label={t.matches.yearsGap(fit.yearsGap)} tone="warning" icon={<AlertTriangle size={12} aria-hidden="true" />} />
        )}
        {fit.missing !== null && missing.length === 0 && fit.yearsGap === 0 && (
          <Chip label={t.matches.allSkills} tone="success" icon={<Check size={12} aria-hidden="true" />} />
        )}
      </span>
    </Link>
  )
}
