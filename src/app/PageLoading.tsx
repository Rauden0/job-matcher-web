import page from '@/components/page.module.css'
import { Skeleton } from '@/components/ui/Skeleton'
import { t } from '@/i18n'

/** Stands in for a page whose code is still loading, in the shape of a page's header and first card. */
export function PageLoading() {
  return (
    <output className={page.page}>
      <span className="visually-hidden">{t.app.pageLoading}</span>
      <span className={page.header}>
        <Skeleton shape="title" />
      </span>
      <Skeleton shape="card" />
    </output>
  )
}
