import styles from './Skeleton.module.css'

type Shape = 'line' | 'title' | 'block' | 'card'

/** A placeholder while content loads; the region around it says it is busy (`aria-busy`). */
export function Skeleton({ shape = 'line', short = false }: { shape?: Shape; short?: boolean }) {
  return <span className={`${styles.skeleton} ${styles[shape]} ${short ? styles.short : ''}`} aria-hidden="true" />
}
