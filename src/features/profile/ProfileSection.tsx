import { ChevronDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import form from '@/components/ui/form.module.css'
import { NARROW, useMediaQuery } from '@/hooks/useMediaQuery'
import styles from './ProfilePage.module.css'
import { sectionFilled, type ProfileSectionId } from './sections'
import { loadOpenSections, saveOpenSection } from './storage'
import { useProfile } from './useProfile'

/**
 * A card of the profile page. On a phone the page is long, so its title opens and closes it (an
 * accordion): a section with nothing filled in starts open, a filled one closed, and what the user
 * opens or closes stays so for the session.
 */
export function ProfileSection({ id, title, children }: { id: ProfileSectionId; title: string; children: ReactNode }) {
  const narrow = useMediaQuery(NARROW)
  const { profile } = useProfile()
  // Decided once: filling in the first field must not close the section under the user.
  const [open, setOpen] = useState(() => loadOpenSections()[id] ?? !sectionFilled(profile, id))
  const titleId = `${id}-title`
  const bodyId = `${id}-body`
  const toggle = () => {
    saveOpenSection(id, !open)
    setOpen(!open)
  }

  return (
    <section className={`${form.card} ${styles.half}`} aria-labelledby={titleId}>
      <h2 id={titleId} className={form.cardTitle}>
        {narrow ? (
          <button type="button" className={styles.sectionToggle} aria-expanded={open} aria-controls={bodyId} onClick={toggle}>
            {title}
            <ChevronDown size={18} aria-hidden="true" className={styles.chevron} />
          </button>
        ) : (
          title
        )}
      </h2>
      <div id={bodyId} className={styles.sectionBody} hidden={narrow && !open}>
        {children}
      </div>
    </section>
  )
}
