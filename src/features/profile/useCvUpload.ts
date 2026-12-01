import { useCallback, useRef, useState } from 'react'
import { deleteCv, uploadCv, uploadCvFile } from '@/api/client'
import type { CvFileUpload, CvProfile, CvUpload } from '@/api/schemas'
import { cvUploadError } from './cvFile'
import { cvYears } from './profile'
import { useProfile } from './useProfile'

export type CvUploadState =
  | { status: 'idle' }
  | { status: 'reading'; source: CvSource['kind'] }
  /** `unreadable`: the file holds no text the API could read; pasting it is the way out. */
  | { status: 'error'; message: string; unreadable: boolean; reference: string | null }

export type CvSource = { kind: 'file'; file: File } | { kind: 'text'; text: string; name: string }

/** `{ read }`: what the API read from it. `busy`: another upload was still running, this one was not sent. */
export type CvUploadOutcome = { read: CvProfile } | 'failed' | 'unreadable' | 'busy'

/**
 * Sends a CV (the file itself, or pasted text) to the API and fills the profile from what it
 * read, then deletes the CV it replaces. The upload is not aborted when the page closes: the API
 * stores the CV either way, and only the response says which id to keep and delete later. The
 * profile outlives the page.
 */
export function useCvUpload() {
  const { profile, update } = useProfile()
  const [state, setState] = useState<CvUploadState>({ status: 'idle' })
  const busy = useRef(false)
  const previousId = profile.cvId

  const submit = useCallback(
    async (source: CvSource, captchaToken?: string): Promise<CvUploadOutcome> => {
      if (busy.current) return 'busy'
      busy.current = true
      const name = source.kind === 'file' ? source.file.name : source.name
      setState({ status: 'reading', source: source.kind })
      try {
        const read: CvUpload | CvFileUpload =
          source.kind === 'file'
            ? await uploadCvFile(source.file, undefined, captchaToken)
            : await uploadCv(source.text, undefined, captchaToken)
        const { cv_id, expires_at, profile: parsed } = read
        const storedName = ('source_file' in read && read.source_file?.name) || name
        // What the CV does not state (no dates, no city) keeps what the profile has.
        update((current) => ({
          cvId: cv_id,
          cvName: storedName,
          cvExpiresAt: expires_at ?? null,
          skills: parsed.skills,
          years: cvYears(parsed) ?? current.years,
          city: parsed.city || current.city,
          cities: current.cities.length || !parsed.city ? current.cities : [parsed.city],
        }))
        setState({ status: 'idle' })
        // Best effort: one already gone counts as deleted, and the API deletes any CV it keeps
        // after its retention period anyway.
        if (previousId && previousId !== cv_id) void deleteCv(previousId).catch(() => {})
        return { read: parsed }
      } catch (error) {
        const failure = cvUploadError(error, source.kind === 'file')
        setState({ status: 'error', ...failure })
        return failure.unreadable ? 'unreadable' : 'failed'
      } finally {
        busy.current = false
      }
    },
    [previousId, update],
  )

  const fail = useCallback(
    (message: string) => setState({ status: 'error', message, unreadable: false, reference: null }),
    [],
  )
  const reset = useCallback(() => setState({ status: 'idle' }), [])

  return { state, submit, fail, reset }
}
