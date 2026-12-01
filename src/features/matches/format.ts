import { DAY_MS } from '@/features/profile/profile'
import { t } from '@/i18n'

export function remoteLabel(policy: string): string {
  return (Object.hasOwn(t.format.remote, policy) && t.format.remote[policy]) || policy
}

export function daysAgo(iso: string, now: number = Date.now()): string {
  const time = new Date(iso).getTime()
  if (Number.isNaN(time)) return t.format.unknownDate
  const days = Math.floor((now - time) / DAY_MS)
  if (days <= 0) return t.format.today
  return days === 1 ? t.format.yesterday : t.format.daysAgo(days)
}

export function formatDate(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? t.common.dash : date.toLocaleDateString(t.locale)
}

const CURRENCY_SIGNS: Record<string, string> = { CZK: 'Kč', EUR: '€' }

/** "38 000–45 000 Kč", "od 30 000 Kč", "do 2 600 €"; null when the listing names no salary. */
export function formatSalary(min: number | null, max: number | null, currency: string | null): string | null {
  if (!min && !max) return null
  const amount = (value: number) => value.toLocaleString(t.locale)
  const unit = currency ? ` ${CURRENCY_SIGNS[currency] ?? currency}` : ''
  if (min && max) return min === max ? `${amount(min)}${unit}` : `${amount(min)}–${amount(max)}${unit}`
  return min ? t.format.salaryFrom(`${amount(min)}${unit}`) : t.format.salaryTo(`${amount(max ?? 0)}${unit}`)
}

/**
 * The listing's URL when it is an absolute http(s) link, else null. Listings are crawled from
 * third-party sites, so a `javascript:`, `data:` or relative URL must never become a link.
 */
export function listingUrl(url: string): string | null {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null
  } catch {
    return null
  }
}

/** The site a link goes to, as people read it: "jobs.cz", not "www.jobs.cz". */
export function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
