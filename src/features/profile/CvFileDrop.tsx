import { FileText, FileUp, X } from 'lucide-react'
import { useState, type DragEvent } from 'react'
import { Button } from '@/components/ui/Button'
import form from '@/components/ui/form.module.css'
import { t } from '@/i18n'
import { CV_FILE_ACCEPT, CV_FILE_TYPES_TEXT, cvFileKind, formatFileSize } from './cvFile'
import styles from './ProfilePage.module.css'

interface CvFileDropProps {
  file: File | null
  onPick: (file: File) => void
  onClear: () => void
  disabled: boolean
  /** A CV is already stored: a smaller zone, for replacing it. */
  compact?: boolean
}

const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files')

/** Drop a CV file here or pick one; the file picker is the keyboard and screen reader path. */
export function CvFileDrop({ file, onPick, onClear, disabled, compact = false }: CvFileDropProps) {
  const [dragging, setDragging] = useState(false)

  // A file is always taken from the browser, even while one is being read ('none' then): left to
  // the browser, a dropped PDF opens in the tab and the upload's answer is lost.
  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = disabled ? 'none' : 'copy'
    setDragging(!disabled)
  }
  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    const to = event.relatedTarget
    if (!(to instanceof Node && event.currentTarget.contains(to))) setDragging(false)
  }
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    const dropped = event.dataTransfer.files[0]
    if (dropped && !disabled) onPick(dropped)
  }

  return (
    <div className={form.field}>
      <div
        className={`${styles.drop} ${dragging ? styles.dragging : ''} ${disabled ? styles.dropDisabled : ''} ${compact ? styles.dropCompact : ''}`}
        data-dragover={dragging || undefined}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <FileUp size={compact ? 20 : 28} aria-hidden="true" className={styles.dropIcon} />
        <span className={styles.dropTitle}>
          {t.cv.dropTitle}{' '}
          <label className={`${styles.pick} focus-ring`}>
            {t.cv.pick}
            <input
            type="file"
            accept={CV_FILE_ACCEPT}
            className="visually-hidden"
            aria-describedby="cv-file-types"
            disabled={disabled}
            onChange={(event) => {
              const input = event.currentTarget
              const picked = input.files?.[0]
              input.value = ''
              if (picked) onPick(picked)
            }}
            />
          </label>
        </span>
        <span id="cv-file-types" className={`${form.hint} ${styles.dropHint}`}>
          {CV_FILE_TYPES_TEXT}
        </span>
      </div>
      {file && (
        <div className={`${styles.cvFile} ${styles.filePill}`}>
          <FileText size={22} aria-hidden="true" />
          <div className={styles.cvInfo}>
            <div className={styles.cvName}>{file.name}</div>
            <div className={form.hint}>
              {cvFileKind(file.name) ?? t.cv.fileKindFallback} · {formatFileSize(file.size)}
            </div>
          </div>
          <Button variant="ghost" aria-label={t.cv.removeFile(file.name)} onClick={onClear} disabled={disabled}>
            <X size={16} aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  )
}
