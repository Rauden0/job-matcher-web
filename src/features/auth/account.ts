import { t } from '@/i18n'

/**
 * Hosts the providers serve profile pictures from. The CSP's img-src lists the same ones; any
 * other avatar URL is not shown (the initial stands in), so the API cannot make the page load
 * images from anywhere else.
 */
const AVATAR_HOSTS = [/^[a-z0-9-]+\.googleusercontent\.com$/, /^avatars\.githubusercontent\.com$/]

export function avatarUrl(value: string | null): string | null {
  if (!value) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
  return AVATAR_HOSTS.some((host) => host.test(url.hostname)) ? url.toString() : null
}

/** The first letter of a name, for when there is no picture. */
export function initial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?'
}

/** The `?login_error=` the API sends back to after a failed sign-in (`LoginFailed` codes), as the page says it. */
export function loginErrorMessage(code: string): string {
  return (Object.hasOwn(t.auth.loginErrors, code) && t.auth.loginErrors[code]) || t.auth.loginFailed
}
