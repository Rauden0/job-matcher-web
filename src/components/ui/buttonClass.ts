import styles from './Button.module.css'

export type Variant = 'primary' | 'outline' | 'ghost' | 'danger'

/** Button styling, also for elements that are not buttons, such as router links. */
export const buttonClass = (variant: Variant = 'primary') => `${styles.button} ${styles[variant]}`
