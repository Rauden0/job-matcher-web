import { Link } from 'react-router'
import page from '@/components/page.module.css'
import { buttonClass } from '@/components/ui/buttonClass'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { t } from '@/i18n'

export function NotFoundPage() {
  const copy = t.app.notFound
  useDocumentTitle(copy.title)
  return (
    <div className={page.page}>
      <header className={page.header}>
        <div>
          <p className={page.eyebrow}>404</p>
          <h1 className={page.title}>{copy.heading}</h1>
        </div>
      </header>
      <p className={page.subtitle}>{copy.body}</p>
      <p>
        <Link to="/" className={buttonClass('primary')}>
          {copy.home}
        </Link>
      </p>
    </div>
  )
}
