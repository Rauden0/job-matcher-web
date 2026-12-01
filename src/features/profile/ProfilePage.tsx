import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { LIMITS } from '@/api/schemas'
import page from '@/components/page.module.css'
import { buttonClass } from '@/components/ui/buttonClass'
import form from '@/components/ui/form.module.css'
import { PillGroup } from '@/components/ui/PillGroup'
import { TagInput } from '@/components/ui/TagInput'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { t } from '@/i18n'
import { CvCard } from './CvCard'
import {
  CONDITIONS,
  CURRENCIES,
  HOURS,
  LEVEL_LABELS,
  LEVELS,
  nonNegative,
  WORK_MODES,
  type Currency,
} from './profile'
import styles from './ProfilePage.module.css'
import { ProfileSection } from './ProfileSection'
import { useProfile } from './useProfile'

const copy = t.profile
const MODE_OPTIONS = WORK_MODES.map((value) => ({ value, label: copy.modes[value] }))
const HOUR_OPTIONS = HOURS.map((value) => ({ value, label: copy.hoursOptions[value] }))
const CONDITION_OPTIONS = CONDITIONS.map((value) => ({ value, label: copy.conditions[value] }))
const LEVEL_OPTIONS = LEVELS.map((value) => ({ value, label: LEVEL_LABELS[value] }))

const isCurrency = (value: string): value is Currency => (CURRENCIES as readonly string[]).includes(value)

export function ProfilePage() {
  useDocumentTitle(copy.title)
  const { profile, update } = useProfile()
  return (
    <div className={page.page}>
      <header className={page.header}>
        <div>
          <p className={page.eyebrow}>{copy.eyebrow}</p>
          <h1 className={page.title}>
            {copy.heading} <span className={styles.dim}>{copy.headingDim}</span>
          </h1>
        </div>
        <Link to="/matches" className={`${buttonClass('primary')} ${styles.cta}`}>
          {copy.seeMatches} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </header>

      <div className={styles.grid}>
        <CvCard />

        <ProfileSection id="where" title={copy.where.title}>
          <div className={form.field}>
            <span className={form.label}>{copy.where.cities}</span>
            <TagInput
              label={copy.where.addCity}
              values={profile.cities}
              onChange={(cities) => update({ cities })}
              tone="solid"
              placeholder={copy.where.addCityPlaceholder}
              maxLength={LIMITS.cityMaxChars}
            />
            <span className={form.hint}>{copy.where.citiesHint}</span>
          </div>
          <PillGroup label={copy.where.workMode} options={MODE_OPTIONS} selected={profile.modes} onChange={(modes) => update({ modes })} />
          <PillGroup
            label={copy.where.level}
            options={LEVEL_OPTIONS}
            selected={profile.levels}
            onChange={(levels) => update({ levels })}
            hint={copy.where.levelHint}
          />
          <PillGroup label={copy.where.hours} options={HOUR_OPTIONS} selected={profile.hours} onChange={(hours) => update({ hours })} />
          <PillGroup label={copy.where.okWith} options={CONDITION_OPTIONS} selected={profile.okWith} onChange={(okWith) => update({ okWith })} />
          <label className={form.field}>
            <span className={form.label}>{copy.where.licence}</span>
            <select
              className={form.select}
              value={profile.drivingLicence === null ? '' : String(profile.drivingLicence)}
              onChange={(event) =>
                update({ drivingLicence: event.target.value === '' ? null : event.target.value === 'true' })
              }
            >
              <option value="">{copy.where.licenceUnset}</option>
              <option value="true">{copy.where.licenceYes}</option>
              <option value="false">{copy.where.licenceNo}</option>
            </select>
          </label>
          <span className={form.hint}>{copy.where.conditionsHint}</span>
        </ProfileSection>

        <ProfileSection id="needs" title={copy.priorities.title}>
          <div className={form.field}>
            <span className={form.label}>{copy.priorities.mustHave}</span>
            <TagInput
              label={copy.priorities.addMustHave}
              values={profile.mustHave}
              onChange={(mustHave) => update({ mustHave })}
              placeholder={copy.priorities.mustHavePlaceholder}
              maxItems={LIMITS.techMaxItems}
              maxLength={LIMITS.techMaxChars}
            />
            <span className={form.hint}>{copy.priorities.mustHaveHint}</span>
            <label className={form.check}>
              <input
                type="checkbox"
                checked={profile.mustHaveStrict}
                onChange={(event) => update({ mustHaveStrict: event.target.checked })}
              />
              <span>
                {copy.priorities.strict}
                <span className={form.hint}>{copy.priorities.strictHint}</span>
              </span>
            </label>
          </div>
          <div className={form.field}>
            <span className={form.label}>{copy.priorities.never}</span>
            <TagInput
              label={copy.priorities.addNever}
              values={profile.dealBreakers}
              onChange={(dealBreakers) => update({ dealBreakers })}
              tone="warning"
              placeholder={copy.priorities.neverPlaceholder}
              maxItems={LIMITS.excludeMaxItems}
              maxLength={LIMITS.excludeMaxChars}
            />
            <span className={form.hint}>{copy.priorities.neverHint}</span>
          </div>
        </ProfileSection>

        <ProfileSection id="pay" title={copy.salary.title}>
          <div className={styles.salary}>
            <label className={styles.salaryInput}>
              <span className="visually-hidden">{copy.salary.label}</span>
              <input
                type="number"
                min={0}
                step={1000}
                inputMode="numeric"
                value={profile.salaryMin ?? ''}
                placeholder={copy.salary.placeholder}
                onChange={(event) => update({ salaryMin: nonNegative(event.target.value) })}
              />
            </label>
            <label className={styles.currency}>
              <span className="visually-hidden">{copy.salary.currency}</span>
              <select
                className={form.select}
                value={profile.currency}
                onChange={(event) => {
                  const { value } = event.target
                  if (isCurrency(value)) update({ currency: value })
                }}
              >
                {CURRENCIES.map((currency) => (
                  <option key={currency} value={currency}>
                    {copy.currencies[currency]}
                  </option>
                ))}
              </select>
            </label>
            <span className={styles.perMonth}>{copy.salary.perMonth}</span>
          </div>
          <p className={form.hint}>{copy.salary.hint}</p>
        </ProfileSection>
      </div>
    </div>
  )
}
