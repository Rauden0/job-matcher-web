import { describe, expect, it } from 'vitest'
import { ApiError } from '@/api/errors'
import { checkCvFile, cvFileKind, cvUploadError, formatFileSize } from './cvFile'

const file = (name: string, size: number) => {
  const made = new File(['x'], name)
  Object.defineProperty(made, 'size', { value: size })
  return made
}

describe('cvFileKind', () => {
  it('names the accepted types by extension, in any case', () => {
    expect(cvFileKind('cv.PDF')).toBe('PDF')
    expect(cvFileKind('cv.final.docx')).toBe('Dokument Word')
    expect(cvFileKind('cv.txt')).toBe('Text')
    expect(cvFileKind('cv.md')).toBe('Markdown')
  })

  it('knows nothing else', () => {
    for (const name of ['cv.doc', 'cv.odt', 'cv', 'pdf', 'cv.pdf.exe']) expect(cvFileKind(name)).toBeNull()
  })
})

describe('checkCvFile', () => {
  it('accepts files up to 5 MiB less the multipart headroom', () => {
    expect(checkCvFile(file('cv.pdf', 5 * 1024 * 1024 - 64 * 1024))).toBeNull()
  })

  it('refuses larger, empty and unknown files', () => {
    expect(checkCvFile(file('cv.pdf', 5 * 1024 * 1024 - 64 * 1024 + 1))).toMatch(/větší než 4,9 MB/)
    expect(checkCvFile(file('cv.txt', 0))).toBe('Soubor je prázdný.')
    expect(checkCvFile(file('cv.odt', 10))).toMatch(/neumíme přečíst/)
  })
})

describe('formatFileSize', () => {
  it('rounds to what people read', () => {
    expect(formatFileSize(900)).toBe('900 B')
    expect(formatFileSize(120_001)).toBe('118 kB')
    expect(formatFileSize(2.25 * 1024 * 1024)).toBe('2,3 MB')
  })
})

describe('cvUploadError', () => {
  const http = (status: number, code?: string, requestId?: string) =>
    new ApiError('http', `generic ${status}`, { status, code, requestId })

  it('explains a file the API refused', () => {
    expect(cvUploadError(http(413, 'payload_too_large'), true).message).toMatch(/větší než 4,9 MB/)
    expect(cvUploadError(http(415, 'unsupported_file_type'), true).message).toMatch(/neumíme přečíst/)
    expect(cvUploadError(http(422, 'cv_unreadable'), true)).toEqual({
      message: expect.stringMatching(/Vložte prosím text CV/),
      unreadable: true,
      reference: null,
    })
  })

  it('keeps the general message otherwise', () => {
    expect(cvUploadError(http(422, 'validation_error', 'r-7'), true)).toEqual({
      message: 'generic 422',
      unreadable: false,
      reference: 'r-7',
    })
    expect(cvUploadError(http(413), false).message).toBe('generic 413')
    expect(cvUploadError(new Error(''), true).message).toBe('Něco se pokazilo.')
  })
})
