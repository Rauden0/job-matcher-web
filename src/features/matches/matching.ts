import { t } from '@/i18n'
import { charCount, clip, LIMITS, type Fit, type RemotePolicy, type SearchHit, type SearchParams, type Seniority } from '@/api/schemas'
import {
  LEVEL_LABELS,
  LEVELS,
  WORK_MODES,
  type Condition,
  type Hours,
  type Level,
  type Profile,
  type WorkMode,
} from '@/features/profile/profile'

const MODE_POLICIES: Record<WorkMode, RemotePolicy[]> = {
  remote: ['remote_country', 'remote_region', 'remote_global'],
  hybrid: ['hybrid'],
  onsite: ['onsite'],
}

const LEVEL_SENIORITY: Record<Level, Seniority> = {
  junior: 'junior',
  medior: 'medior',
  senior: 'senior',
  lead: 'staff',
}

const SENIORITY_LABELS: Record<string, string> = Object.fromEntries(
  (Object.keys(LEVEL_SENIORITY) as Level[]).map((level) => [LEVEL_SENIORITY[level], LEVEL_LABELS[level]]),
)

/** The label for a seniority value as the API returns it on a listing. */
export function seniorityLabel(seniority: string): string {
  return (Object.hasOwn(SENIORITY_LABELS, seniority) && SENIORITY_LABELS[seniority]) || seniority
}

/** Must-haves first, then the first skills from the CV, within the API's query length. */
export function searchQuery(profile: Profile): string {
  const terms = [...new Set([...profile.mustHave, ...profile.skills.slice(0, 8)])]
  let query = ''
  for (const term of terms) {
    const next = query ? `${query} ${term}` : term
    if (charCount(next) > LIMITS.queryMaxChars) break
    query = next
  }
  return query
}

export function hasSearchTerms(profile: Profile): boolean {
  return charCount(searchQuery(profile)) >= LIMITS.queryMinChars
}

/** The API's upper bound for `max_years_required`. */
const MAX_YEARS_FILTER = 30

/** The cities to search in: those picked, then where the profile says you are based. */
export function searchCities(profile: Profile): string[] {
  const based = profile.city.trim()
  return based && !profile.cities.some((city) => city.toLowerCase() === based.toLowerCase())
    ? [...profile.cities, based]
    : profile.cities
}

/**
 * The must-haves as the tech filter, within the API's limits: the inputs keep to them, but a
 * profile saved before they did may hold more, and one value too many fails the whole search.
 * The filter only knows the tools and technologies picked out of each listing; a licence or
 * certificate would rarely be among them, so it is opt-in.
 */
function techFilter(profile: Profile): string[] | undefined {
  if (!profile.mustHaveStrict) return undefined
  const tech = profile.mustHave.filter((term) => charCount(term) <= LIMITS.techMaxChars).slice(0, LIMITS.techMaxItems)
  return tech.length ? tech : undefined
}

/**
 * The deal-breakers as the API's `exclude`, within its limits: the input keeps to them, but an
 * older or hand-edited profile may hold an empty term, a longer one or too many, and one of
 * those fails the whole search. A term is never cut short: half a phrase matches other text.
 */
function excludeFilter(profile: Profile): string[] | undefined {
  const terms = profile.dealBreakers
    .map((term) => term.trim())
    .filter((term) => term !== '' && charCount(term) <= LIMITS.excludeMaxChars)
  const exclude = [...new Set(terms)].slice(0, LIMITS.excludeMaxItems)
  return exclude.length ? exclude : undefined
}

/**
 * The search API takes one city; remote jobs always pass it, so the first city is enough.
 * Listings asking for more years than you have are left out; those that state none pass.
 */
export function toSearchParams(profile: Profile): SearchParams {
  const city = searchCities(profile)[0]
  return {
    q: searchQuery(profile),
    remote_policy: profile.modes.flatMap((mode) => MODE_POLICIES[mode]),
    city: city === undefined ? undefined : clip(city, LIMITS.cityMaxChars),
    max_years_required:
      profile.years === null ? undefined : Math.min(MAX_YEARS_FILTER, Math.ceil(profile.years)),
    // Every level filters nothing by level, and with any level at all the API also drops
    // internships and graduate jobs by their title (they rarely state one).
    seniority: LEVELS.every((level) => profile.levels.includes(level))
      ? undefined
      : profile.levels.map((level) => LEVEL_SENIORITY[level]),
    tech: techFilter(profile),
    exclude: excludeFilter(profile),
    k: 30,
    cv_id: profile.cvId ?? undefined,
  }
}

/**
 * The deal-breakers a text mentions, ignoring case. The search already leaves out listings that
 * have one as whole words (`exclude`); the job panel still marks any mention, such as part of a
 * longer word, or in a listing opened by its link.
 */
export function dealBreakersIn(text: string, dealBreakers: string[]): string[] {
  const lower = text.toLowerCase()
  // An empty term (an older profile, a hand-edited one) would be in every text.
  return dealBreakers.filter((term) => term.trim() !== '' && lower.includes(term.trim().toLowerCase()))
}

/**
 * Splits the skills a listing names into those you have and those you lack. With the API's
 * `fit` for the job (its search hit, sent with the CV), what you lack is what the API says: it
 * compares canonical names and aliases, and the job's card shows the same. Without it, the
 * profile's skills are compared by name, ignoring case.
 */
export function skillGaps(yourSkills: string[], listed: string[], fit?: Fit | null) {
  if (fit) {
    const missing = new Set(fit.missing_required.map((skill) => skill.toLowerCase()))
    return { have: listed.filter((skill) => !missing.has(skill.toLowerCase())), missing: fit.missing_required }
  }
  const known = new Set(yourSkills.map((skill) => skill.toLowerCase()))
  return {
    have: listed.filter((skill) => known.has(skill.toLowerCase())),
    missing: listed.filter((skill) => !known.has(skill.toLowerCase())),
  }
}

type Trait = Hours | Condition | 'driving'

// Listings are mostly Czech, some English, Slovak or German. Word starts are enough: "směn"
// covers směna, směnný, dvousměnný.
const TRAIT_PATTERNS: Record<Trait, RegExp> = {
  full_time: /full[- ]?time|plný (pracovní )?úvazek|plný úväzok|hlavní pracovní poměr|vollzeit/iu,
  part_time: /part[- ]?time|částečný úvazek|zkrácený úvazek|čiastočný úväzok|brigád|teilzeit/iu,
  shifts: /\bshifts?\b|shift work|směn|zmenn|schicht/iu,
  nights: /night shifts?|night work|\bnights\b|nočn|nachtschicht|nachtarbeit/iu,
  weekends: /weekends?|víkend|wochenend/iu,
  driving:
    /driving licen[cs]e|driver'?s licen[cs]e|řidičsk\p{L}* (průkaz|oprávnění)|ŘP\s*(sk\.?\s*)?[BCDE]\b|vodičsk\p{L}* (preukaz|oprávnenie)|führerschein/iu,
}

const TRAIT_LABELS: Record<Trait, string> = t.format.traits

export interface ListingFlag {
  label: string
  clashes: boolean
}

/**
 * What a listing's text says about hours, conditions and a driving licence, and whether that
 * clashes with the profile. A keyword scan: it can miss things or read too much into a word.
 */
export function listingFlags(text: string, profile: Profile): ListingFlag[] {
  const clashes = (trait: Trait): boolean => {
    if (trait === 'full_time' || trait === 'part_time') return !profile.hours.includes(trait)
    if (trait === 'driving') return profile.drivingLicence === false
    return !profile.okWith.includes(trait)
  }
  return (Object.keys(TRAIT_PATTERNS) as Trait[])
    .filter((trait) => TRAIT_PATTERNS[trait].test(text))
    .map((trait) => ({ label: TRAIT_LABELS[trait], clashes: clashes(trait) }))
}

export interface HitFit {
  /** Required skills the job asks for that the CV lacks; null when the API did not say. */
  missing: string[] | null
  /** Years of experience short of what the job asks; 0 when enough or unknown. */
  yearsGap: number
}

/** How a search hit fits: the API's `fit` when it sent one, else the years from the profile. */
export function hitFit(hit: SearchHit, profile: Profile): HitFit {
  const computedGap =
    hit.years_required_min !== null && profile.years !== null ? Math.max(0, hit.years_required_min - profile.years) : 0
  return {
    missing: hit.fit ? hit.fit.missing_required : null,
    yearsGap: Math.max(0, hit.fit?.years_gap ?? computedGap),
  }
}

export type Relaxation =
  | { kind: 'strict_off' }
  | { kind: 'remove_never'; term: string }
  | { kind: 'add_mode'; mode: WorkMode }

/** Changes to the profile that would let more jobs through, for an empty result. */
export function relaxations(profile: Profile): Relaxation[] {
  const out: Relaxation[] = []
  if (profile.mustHaveStrict && profile.mustHave.length) out.push({ kind: 'strict_off' })
  for (const mode of WORK_MODES) if (!profile.modes.includes(mode)) out.push({ kind: 'add_mode', mode })
  for (const term of profile.dealBreakers.slice(0, 3)) out.push({ kind: 'remove_never', term })
  return out
}

export function applyRelaxation(profile: Profile, relaxation: Relaxation): Partial<Profile> {
  switch (relaxation.kind) {
    case 'strict_off':
      return { mustHaveStrict: false }
    case 'add_mode':
      return { modes: [...profile.modes, relaxation.mode] }
    case 'remove_never':
      return { dealBreakers: profile.dealBreakers.filter((term) => term !== relaxation.term) }
  }
}
