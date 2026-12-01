import { AlertTriangle, CheckCircle2, ExternalLink } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import { Link } from 'react-router'
import type { Fit, JobDetail } from '@/api/schemas'
import { buttonClass } from '@/components/ui/buttonClass'
import { Chip } from '@/components/ui/Chip'
import type { AssistantLocationState } from '@/features/assistant/locationState'
import { useProfile } from '@/features/profile/useProfile'
import { t } from '@/i18n'
import { daysAgo, formatDate, formatSalary, listingUrl, remoteLabel, siteOf } from './format'
import { dealBreakersIn, listingFlags, seniorityLabel, skillGaps } from './matching'
import styles from './MatchesPage.module.css'

const copy = t.job

interface JobPanelProps {
  job: JobDetail
  /** The API's fit from the job's search hit, when the list has it: card and panel then agree. */
  fit?: Fit | null
  /** Focused when the job opens on its own screen. */
  headingRef?: RefObject<HTMLHeadingElement | null>
}

export function JobPanel({ job, fit = null, headingRef }: JobPanelProps) {
  const { profile } = useProfile()
  const { have, missing } = skillGaps(profile.skills, job.tech_stack, fit)
  const flags = listingFlags(job.description, profile)
  // The search only saw a short snippet; the full text can still name a deal-breaker.
  const dealBreakers = dealBreakersIn(`${job.title} ${job.description}`, profile.dealBreakers)
  const belowFloor =
    profile.salaryMin !== null &&
    job.salary_max !== null &&
    job.currency === profile.currency &&
    job.salary_max < profile.salaryMin
  const href = listingUrl(job.url)
  const askState: AssistantLocationState = { prompt: copy.askPrompt(job.title, job.company, job.id) }
  const salary = formatSalary(job.salary_min, job.salary_max, job.currency)

  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}>
        <span className={styles.status}>
          <span className={styles.dot} data-open={job.status === 'open'} aria-hidden="true" />
          {job.status === 'open' ? copy.active : copy.closed} · {copy.seen(daysAgo(job.last_seen_at))}
        </span>
        <h2 className={styles.panelTitle} ref={headingRef} tabIndex={-1}>
          {job.title}
        </h2>
        <span className={styles.meta}>
          {job.company}
          {job.location_raw && ` · ${job.location_raw}`}
        </span>
      </div>

      {dealBreakers.length > 0 && (
        <p className={styles.warning}>
          <AlertTriangle size={16} aria-hidden="true" /> {copy.dealBreakers(dealBreakers.join(', '))}
        </p>
      )}

      <div className={styles.facts}>
        <Fact label={copy.salary} value={salary ?? t.format.salaryNone}>
          {belowFloor && <Chip label={copy.belowFloor} tone="warning" />}
        </Fact>
        <Fact label={copy.experience} value={job.years_required_min !== null ? copy.yearsPlus(job.years_required_min) : t.common.dash} />
        <Fact label={copy.workMode} value={job.remote_policy ? remoteLabel(job.remote_policy) : t.common.dash} />
        <Fact label={copy.level} value={job.seniority ? seniorityLabel(job.seniority) : t.common.dash} />
      </div>

      {job.tech_stack.length || missing.length ? (
        missing.length === 0 ? (
          <p className={styles.allSkills}>
            <CheckCircle2 size={16} aria-hidden="true" /> {copy.allSkills}
          </p>
        ) : (
          <>
            <SkillList title={copy.have} skills={have} tone="neutral" empty={copy.haveNone} />
            <SkillList title={copy.missing} skills={missing} tone="warning" empty="" />
          </>
        )
      ) : (
        <p className={styles.meta}>{copy.noSkills}</p>
      )}

      <div className={styles.skills}>
        <h3 className={styles.skillsTitle}>{copy.conditions}</h3>
        {flags.length ? (
          <ul className={styles.chips} aria-label={copy.conditionsLabel}>
            {flags.map((flag) => (
              <li key={flag.label}>
                <Chip label={flag.clashes ? copy.clashes(flag.label) : flag.label} tone={flag.clashes ? 'warning' : 'neutral'} />
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.meta}>{copy.noConditions}</p>
        )}
        <p className={styles.fine}>{copy.scanned}</p>
      </div>

      <dl className={styles.details}>
        <div>
          <dt>{copy.contract}</dt>
          <dd>{job.contract_type ?? t.common.dash}</dd>
        </div>
        <div>
          <dt>{copy.firstSeen}</dt>
          <dd>{formatDate(job.first_seen_at)}</dd>
        </div>
      </dl>

      <div className={styles.panelActions}>
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className={buttonClass('primary')}>
            {copy.apply} <span className={styles.site}>· {siteOf(href)}</span> <ExternalLink size={16} aria-hidden="true" />
            <span className="visually-hidden">{t.common.opensInNewTab}</span>
          </a>
        ) : (
          <p className={styles.meta}>{copy.noLink}</p>
        )}
        <Link to="/assistant" state={askState} className={buttonClass('outline')}>
          {copy.ask}
        </Link>
      </div>
    </div>
  )
}

function Fact({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div className={styles.fact}>
      <span className={styles.factLabel}>{label}</span>
      <span className={styles.factValue}>{value}</span>
      {children}
    </div>
  )
}

interface SkillListProps {
  title: string
  skills: string[]
  tone: 'neutral' | 'warning'
  empty: string
}

function SkillList({ title, skills, tone, empty }: SkillListProps) {
  return (
    <div className={styles.skills}>
      <h3 className={styles.skillsTitle}>{title}</h3>
      {skills.length ? (
        <ul className={styles.chips}>
          {skills.map((skill) => (
            <li key={skill}>
              <Chip label={skill} tone={tone} />
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.meta}>{empty}</p>
      )}
    </div>
  )
}
