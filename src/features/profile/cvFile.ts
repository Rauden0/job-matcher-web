import { ApiError, describeError, errorReference } from '@/api/errors'
import { LIMITS } from '@/api/schemas'
import { t } from '@/i18n'

/** What the picker offers. The API decides by the file's bytes, so this only guides the choice. */
export const CV_FILE_ACCEPT = [
  '.pdf',
  '.docx',
  '.txt',
  '.md',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
].join(',')

const MAX_MB = (LIMITS.cvFileMaxBytes / (1024 * 1024)).toLocaleString(t.locale, { maximumFractionDigits: 1 })

export const CV_FILE_TYPES_TEXT = t.cv.types(MAX_MB)

const UNSUPPORTED = t.cv.unsupported
const TOO_LARGE = t.cv.tooLarge(MAX_MB)
const UNREADABLE = t.cv.unreadable

/**
 * How a file reads in the UI, by its extension: browsers give `.md` and often `.docx` no type,
 * and the type they give is only a guess from the name anyway.
 */
export function cvFileKind(name: string): string | null {
  const extension = /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase()
  return (extension && Object.hasOwn(t.cv.kinds, extension) && t.cv.kinds[extension]) || null
}

/** Why the file cannot be sent, or null when it can. */
export function checkCvFile(file: File): string | null {
  if (!cvFileKind(file.name)) return UNSUPPORTED
  if (file.size > LIMITS.cvFileMaxBytes) return TOO_LARGE
  if (file.size === 0) return t.cv.empty
  return null
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} kB`
  return `${(bytes / (1024 * 1024)).toLocaleString(t.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`
}

/** An upload failure as the CV card shows it; a file's own problems get file wording. */
export interface CvUploadFailure {
  message: string
  unreadable: boolean
  /** The failed request's id, for a report; none where the message says what to do. */
  reference: string | null
}

export function cvUploadError(error: unknown, fromFile: boolean): CvUploadFailure {
  if (fromFile && error instanceof ApiError && error.kind === 'http') {
    if (error.status === 413) return { message: TOO_LARGE, unreadable: false, reference: null }
    if (error.status === 415) return { message: UNSUPPORTED, unreadable: false, reference: null }
    if (error.status === 422 && error.code === 'cv_unreadable') return { message: UNREADABLE, unreadable: true, reference: null }
  }
  return { message: describeError(error), unreadable: false, reference: errorReference(error) }
}
