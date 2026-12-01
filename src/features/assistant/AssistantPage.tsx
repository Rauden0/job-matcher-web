import { AlertTriangle, ArrowDown, ArrowUp, Plus, Square } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { LIMITS } from '@/api/schemas'
import page from '@/components/page.module.css'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import type { Profile } from '@/features/profile/profile'
import { useProfile } from '@/features/profile/useProfile'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { t } from '@/i18n'
import styles from './AssistantPage.module.css'
import { announcement } from './conversation'
import { ExchangeView } from './ExchangeView'
import { promptFromLocationState } from './locationState'
import { useConversation } from './useConversation'
import { scrollBehavior, useNewAnswer } from './useNewAnswer'

const copy = t.assistant

/** Starting questions that fit the profile: its city and first skill when it has them. */
function suggestions(profile: Profile): string[] {
  const city = profile.cities[0] ?? (profile.city.trim() || null)
  const skill = profile.skills[0]
  return [
    copy.suggestions.fit,
    city ? copy.suggestions.partTime(city) : copy.suggestions.partTimeAnywhere,
    skill ? copy.suggestions.skill(skill) : null,
    copy.suggestions.missing,
  ].filter((suggestion): suggestion is string => suggestion !== null)
}

export function AssistantPage() {
  useDocumentTitle(copy.title)
  const { profile } = useProfile()
  const location = useLocation()
  const navigate = useNavigate()
  const [draft, setDraft] = useState(() => promptFromLocationState(location.state))

  // The prompt is taken once: left in the history entry, a reload or Back would put it in the
  // message box again.
  useEffect(() => {
    if (!promptFromLocationState(location.state)) return
    const { pathname, search, hash } = location
    void navigate({ pathname, search, hash }, { replace: true, state: null })
  }, [location, navigate])
  const { exchanges, busy, ask, retry, cancel, reset } = useConversation()
  const thread = useRef<HTMLElement>(null)
  const latest = exchanges.at(-1)
  const latestId = latest?.id
  const newAnswer = useNewAnswer(thread, latest)

  // A new question scrolls into view, so its answer shows up where the user is looking.
  useEffect(() => {
    if (latestId === undefined) return
    thread.current?.lastElementChild?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
  }, [latestId])

  // The draft goes only once its question went: not when the question was refused, nor when a
  // suggestion was sent instead.
  const send = (text: string) => {
    if (busy) return
    if (ask(text) && text === draft) setDraft('')
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    send(draft)
  }

  return (
    <div className={`${page.page} ${styles.layout}`}>
      <header className={page.header}>
        <div>
          <p className={page.eyebrow}>{copy.eyebrow}</p>
          <h1 className={page.title}>{copy.title}</h1>
        </div>
        <div className={styles.headerSide}>
          {profile.cvId ? (
            <Chip label={copy.usingCv(profile.cvName ?? copy.yourCv)} tone="outline" />
          ) : (
            <Link to="/" className={styles.cvLink}>
              <AlertTriangle size={14} aria-hidden="true" />
              {profile.cvName ? copy.cvGoneChip : copy.noCvChip}
            </Link>
          )}
          {exchanges.length > 0 && (
            <Button variant="outline" onClick={reset}>
              <Plus size={16} aria-hidden="true" /> {copy.newChat}
            </Button>
          )}
        </div>
      </header>

      <output className="visually-hidden" aria-live="polite">
        {announcement(exchanges.at(-1))}
      </output>

      <section ref={thread} className={styles.thread} aria-label={copy.conversation} aria-busy={busy}>
        {exchanges.length === 0 && (
          <div className={styles.empty}>
            <p className={page.subtitle}>{copy.emptyIntro}</p>
            <div className={styles.suggestions}>
              {suggestions(profile).map((suggestion) => (
                <Button key={suggestion} variant="outline" className={styles.suggestion} onClick={() => send(suggestion)}>
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        )}
        {exchanges.map((exchange) => (
          <ExchangeView key={exchange.id} exchange={exchange} onRetry={busy ? undefined : () => retry(exchange.id)} />
        ))}
      </section>

      <div className={styles.dock}>
        {newAnswer.show && (
          <Button className={styles.newAnswer} onClick={newAnswer.jump}>
            <ArrowDown size={16} aria-hidden="true" /> {copy.newAnswer}
          </Button>
        )}
        <form className={`${styles.composer} focus-ring`} onSubmit={onSubmit}>
          <label className={styles.composerLabel}>
            <span className="visually-hidden">{copy.message}</span>
            <textarea
              className={styles.textarea}
              rows={2}
              maxLength={LIMITS.messageMaxChars}
              value={draft}
              placeholder={copy.placeholder}
              enterKeyHint="send"
              aria-describedby="composer-hint"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  send(draft)
                }
              }}
            />
          </label>
          <div className={styles.composerBar}>
            <span id="composer-hint" className={styles.hint}>
              {copy.hint}
            </span>
            {busy ? (
              <Button variant="danger" aria-label={copy.stopLabel} onClick={cancel}>
                <Square size={14} aria-hidden="true" fill="currentColor" /> {copy.stop}
              </Button>
            ) : (
              <Button type="submit" aria-label={copy.send} disabled={!draft.trim()}>
                <ArrowUp size={18} aria-hidden="true" />
              </Button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}
