import { CheckCircle2, LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { getCaptchaSiteKey } from '@/api/client'
import { charCount, LIMITS, type CvProfile } from '@/api/schemas'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/Button'
import form from '@/components/ui/form.module.css'
import { TagInput } from '@/components/ui/TagInput'
import { useAsync } from '@/hooks/useAsync'
import { t } from '@/i18n'
import { checkCvFile } from './cvFile'
import { CvFileDrop } from './CvFileDrop'
import { CvStatus } from './CvStatus'
import { cvYears, nonNegative } from './profile'
import styles from './ProfilePage.module.css'
import { Turnstile } from './Turnstile'
import { useCvUpload, type CvSource } from './useCvUpload'
import { useProfile } from './useProfile'

/** What was read from a CV, in one line: "8 dovedností · 4 roky praxe · Brno · cs, en". */
function readSummary(read: CvProfile): string {
  const years = cvYears(read)
  return [
    t.cv.skillsCount(read.skills.length),
    years !== null && t.cv.yearsCount(years),
    read.city,
    read.languages.length ? read.languages.join(', ') : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** The CV card: a CV file (or its pasted text), sending it, and what was read from it. */
export function CvCard() {
  const { profile, update } = useProfile()
  const [file, setFile] = useState<File | null>(null)
  const [cvText, setCvText] = useState('')
  const [pasteOpen, setPasteOpen] = useState(false)
  const [justRead, setJustRead] = useState<CvProfile | null>(null)
  const [flash, setFlash] = useState(false)
  const upload = useCvUpload()
  const cvLength = charCount(cvText.trim())
  const captcha = useAsync('captcha', getCaptchaSiteKey)
  const siteKey = captcha.state === 'ready' ? captcha.value : ''
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaRound, setCaptchaRound] = useState(0)
  const needsCaptcha = siteKey !== ''
  // Cloudflare's script and check only once a CV is on its way: a file picked or the paste box
  // open. Every other visit to the page sends Cloudflare nothing.
  const showCaptcha = needsCaptcha && (file !== null || pasteOpen)
  const reading = upload.state.status === 'reading' ? upload.state.source : null
  // Until the site key is in, it is not known whether the API wants a captcha token.
  const canSend = captcha.state === 'ready' && reading === null && (!needsCaptcha || captchaToken !== null)

  // The fields the CV filled light up briefly, so the change below does not go unnoticed.
  useEffect(() => {
    if (!flash) return undefined
    const timer = setTimeout(() => setFlash(false), 1600)
    return () => clearTimeout(timer)
  }, [flash])

  const pick = (picked: File) => {
    const problem = checkCvFile(picked)
    if (problem) {
      setFile(null)
      upload.fail(problem)
      return
    }
    setFile(picked)
    upload.reset()
  }

  const send = async (source: CvSource) => {
    const outcome = await upload.submit(source, captchaToken ?? undefined)
    if (outcome === 'busy') return
    // A token is good for one request, whatever its outcome: show a new challenge.
    if (needsCaptcha) setCaptchaRound((round) => round + 1)
    if (typeof outcome === 'object') {
      // What was typed or pasted while it was read is not the CV that was read: it stays.
      if (source.kind === 'file') setFile((current) => (current === source.file ? null : current))
      else setCvText((current) => (current === source.text ? '' : current))
      setJustRead(outcome.read)
      setFlash(true)
    }
    // A file with no text layer: pasting the text is the way out.
    if (outcome === 'unreadable') setPasteOpen(true)
  }

  const failure = upload.state.status === 'error' ? upload.state : null

  return (
    <section className={`${form.card} ${styles.half}`} aria-labelledby="cv-title">
      <h2 id="cv-title" className={form.cardTitle}>
        {t.cv.title}
      </h2>
      <CvStatus
        cvId={profile.cvId}
        cvName={profile.cvName}
        expiresAt={profile.cvExpiresAt}
        skills={profile.skills.length}
        message={
          reading !== null ? (
            // Shown next to the button; here it is only heard.
            <span className="visually-hidden">{t.cv.readingHint}</span>
          ) : (
            justRead &&
            profile.cvId && (
              <span className={styles.readSummary}>
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>
                  <strong>{t.cv.readTitle}:</strong> {readSummary(justRead)}. {t.cv.checkBelow}
                </span>
              </span>
            )
          )
        }
      />
      <CvFileDrop file={file} onPick={pick} onClear={() => setFile(null)} disabled={reading !== null} compact={profile.cvId !== null} />
      {showCaptcha && <Turnstile key={captchaRound} siteKey={siteKey} onToken={setCaptchaToken} />}
      {failure && <ErrorNotice title={t.cv.uploadFailed} message={failure.message} reference={failure.reference} />}
      <div className={styles.actions}>
        {reading !== null ? (
          <span className={`${form.hint} ${styles.length}`}>
            <LoaderCircle size={14} aria-hidden="true" className={styles.spin} /> {t.cv.readingHint}
          </span>
        ) : (
          !file && (
            <span id="cv-read-hint" className={`${form.hint} ${styles.length}`}>
              {t.cv.readDisabledHint}
            </span>
          )
        )}
        <Button
          onClick={() => file && void send({ kind: 'file', file })}
          disabled={!file || !canSend}
          aria-describedby={!file && reading === null ? 'cv-read-hint' : undefined}
        >
          {reading === 'file' ? t.cv.reading : t.cv.read}
        </Button>
      </div>

      <details className={styles.paste} open={pasteOpen} onToggle={(event) => setPasteOpen(event.currentTarget.open)}>
        <summary>{t.cv.paste}</summary>
        <div className={styles.pasteBody}>
          <label className={form.field}>
            <span className={form.label}>{t.cv.pasteLabel}</span>
            <textarea
              className={form.textarea}
              rows={6}
              maxLength={LIMITS.cvMaxChars}
              value={cvText}
              aria-describedby="cv-length"
              onChange={(event) => setCvText(event.target.value)}
              placeholder={t.cv.pastePlaceholder}
            />
          </label>
          <div className={styles.actions}>
            <span id="cv-length" className={`${form.hint} ${styles.length}`}>
              {cvLength > 0 && cvLength < LIMITS.cvMinChars ? t.cv.pasteTooShort(LIMITS.cvMinChars, cvLength) : ''}
            </span>
            <Button
              variant="outline"
              onClick={() => void send({ kind: 'text', text: cvText, name: t.cv.pastedName })}
              disabled={cvLength < LIMITS.cvMinChars || !canSend}
            >
              {reading === 'text' ? t.cv.reading : t.cv.readPasted}
            </Button>
          </div>
        </div>
      </details>

      <div className={`${styles.readFields} ${flash ? styles.flash : ''}`}>
        <div className={form.row}>
          <label className={form.field}>
            <span className={form.label}>{t.cv.years}</span>
            <input
              className={form.input}
              type="number"
              min={0}
              step={0.5}
              inputMode="decimal"
              value={profile.years ?? ''}
              onChange={(event) => update({ years: nonNegative(event.target.value) })}
              aria-describedby="cv-years-hint"
            />
          </label>
          <label className={form.field}>
            <span className={form.label}>{t.cv.city}</span>
            <input
              className={form.input}
              value={profile.city}
              maxLength={LIMITS.cityMaxChars}
              onChange={(event) => update({ city: event.target.value })}
            />
          </label>
        </div>
        <span id="cv-years-hint" className={form.hint}>
          {t.cv.yearsHint}
        </span>
        <div className={form.field}>
          <span className={form.label}>{t.cv.skills}</span>
          <TagInput
            label={t.cv.addSkill}
            values={profile.skills}
            onChange={(skills) => update({ skills })}
            placeholder={t.cv.skillPlaceholder}
            maxLength={LIMITS.profileItemMaxChars}
          />
          <span className={form.hint}>{t.cv.skillsHint}</span>
        </div>
      </div>
    </section>
  )
}
