import { AlertTriangle, Check, History, LoaderCircle, RotateCw, Sparkles } from 'lucide-react'
import { useId } from 'react'
import { Link } from 'react-router'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { SignInPrompt } from '@/features/auth/ProviderButtons'
import { t } from '@/i18n'
import styles from './AssistantPage.module.css'
import { foundCount, type Exchange, type ToolStep } from './conversation'
import { CopyButton } from './CopyButton'
import { Markdown } from './Markdown'
import { Thinking } from './Thinking'

const copy = t.assistant

/** One question and its answer, or how far the answer got. */
export function ExchangeView({ exchange, onRetry }: { exchange: Exchange; onRetry?: () => void }) {
  const questionId = useId()
  // Named by the question itself: an aria-label copy would repeat up to 4000 characters. Focus
  // comes here from the button to a new answer.
  return (
    <article className={styles.exchange} aria-labelledby={questionId} tabIndex={-1}>
      <p id={questionId} className={styles.question}>
        {exchange.question}
      </p>
      <div className={styles.reply}>
        <span className={styles.avatar} aria-hidden="true">
          <Sparkles size={16} />
        </span>
        <div className={styles.replyBody}>
          <Steps exchange={exchange} />
          {exchange.answer !== null && <Markdown text={exchange.answer} unverifiedUrls={exchange.unverifiedUrls} citedJobs={exchange.citedJobs} />}
          {exchange.status === 'answered' && (
            <div className={styles.answerBar}>
              {exchange.cached && (
                <span className={styles.cached}>
                  <History size={14} aria-hidden="true" />
                  {copy.cached}
                </span>
              )}
              {exchange.answer && <CopyButton text={exchange.answer} />}
            </div>
          )}
          {exchange.status === 'failed' && (
            <ErrorNotice
              title={copy.failedTitle}
              message={exchange.error ?? t.errors.generic}
              onRetry={onRetry}
              retryAfterSeconds={exchange.retryAfterSeconds}
              reference={exchange.reference}
            >
              {exchange.cvGone && (
                <Link to="/" className={buttonClass('outline')}>
                  {copy.reuploadCv}
                </Link>
              )}
            </ErrorNotice>
          )}
          {exchange.status === 'failed' && exchange.cvGone && <SignInPrompt text={t.auth.promptCvGone} />}
          {exchange.status === 'stopped' && (
            <div className={styles.stopped}>
              <p className={styles.thinking}>{copy.stopped}</p>
              {onRetry && (
                <Button variant="outline" onClick={onRetry}>
                  <RotateCw size={14} aria-hidden="true" /> {t.common.retry}
                </Button>
              )}
            </div>
          )}
          {exchange.status === 'pending' && <Thinking />}
        </div>
      </div>
    </article>
  )
}

/** While working: every step as it happens. After: one collapsed summary to open. */
function Steps({ exchange }: { exchange: Exchange }) {
  const { steps } = exchange
  if (steps.length === 0) return null
  const list = (
    <ol className={styles.steps} aria-label={copy.steps}>
      {steps.map((step, index) => (
        <li key={index} className={styles.step} data-state={step.state}>
          <StepIcon state={step.state} />
          <span>
            {step.label}
            {step.count !== null && step.state === 'done' && copy.tools.found(step.count)}
            {step.state === 'failed' && copy.tools.failed}
          </span>
        </li>
      ))}
    </ol>
  )
  if (exchange.status === 'pending') return list
  return (
    <details className={styles.stepsDetails}>
      <summary>{copy.stepsSummary(steps.length, foundCount(steps))}</summary>
      {list}
    </details>
  )
}

function StepIcon({ state }: { state: ToolStep['state'] }) {
  if (state === 'failed') return <AlertTriangle size={14} aria-hidden="true" />
  if (state === 'running') return <LoaderCircle size={14} aria-hidden="true" className={styles.spin} />
  return <Check size={14} aria-hidden="true" />
}
