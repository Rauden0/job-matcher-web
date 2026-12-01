import { AlertTriangle, ExternalLink } from 'lucide-react'
import { Fragment, useMemo, type ReactNode } from 'react'
import type { CitedJob } from '@/api/schemas'
import { listingUrl, siteOf } from '@/features/matches/format'
import { t } from '@/i18n'
import styles from './AssistantPage.module.css'
import { checkedUrls, linksIn, parseMarkdown, plainText, type Block, type Inline, type List } from './markdownParser'

interface MarkdownProps {
  text: string
  /** Links the API could not find in any tool result: shown as marked text, never as links. */
  unverifiedUrls: string[]
  /** The answer's links that are jobs, named by the API. */
  citedJobs: CitedJob[]
}

interface Links {
  /** Whether a link may be shown as a link: the API checked it and found it in a tool result. */
  trusted: (href: string) => boolean
  /** The job a trusted link goes to, when the API named one. */
  job: (href: string) => CitedJob | undefined
}

/** An assistant answer: safe Markdown, links to listings as citation chips. */
export function Markdown({ text, unverifiedUrls, citedJobs }: MarkdownProps) {
  const blocks = useMemo(() => parseMarkdown(text), [text])
  const links = useMemo<Links>(() => {
    const checked = checkedUrls(text)
    const unverified = new Set(unverifiedUrls)
    const trusted = (href: string) => checked.has(href) && !unverified.has(href)
    const jobs = new Map(citedJobs.map((job) => [job.url, job]))
    return { trusted, job: (href) => (trusted(href) ? jobs.get(href) : undefined) }
  }, [text, unverifiedUrls, citedJobs])
  const anyUntrusted = linksIn(blocks).some((link) => listingUrl(link.href) !== null && !links.trusted(link.href))
  return (
    <>
      <div className={styles.answer}>{blocks.map((block, index) => renderBlock(block, index, links))}</div>
      {anyUntrusted && (
        <p className={styles.unverified}>
          <AlertTriangle size={14} aria-hidden="true" /> {t.assistant.unverifiedNote}
        </p>
      )}
    </>
  )
}

function renderBlock(block: Block, key: number, links: Links): ReactNode {
  switch (block.type) {
    case 'paragraph':
      return <p key={key}>{renderInlines(block.children, links)}</p>
    case 'heading':
      return (
        <p key={key} className={styles.answerHeading}>
          {renderInlines(block.children, links)}
        </p>
      )
    case 'code':
      return (
        <pre key={key} className={styles.codeBlock}>
          <code>{block.text}</code>
        </pre>
      )
    case 'list':
      return renderList(block, key, links)
  }
}

function renderList(list: List, key: number, links: Links): ReactNode {
  const items = list.items.map((item, index) => (
    <li key={index}>
      {renderInlines(item.children, links)}
      {item.sublists.map((sublist, position) => renderList(sublist, position, links))}
    </li>
  ))
  return list.ordered ? (
    <ol key={key} start={list.start === 1 ? undefined : list.start}>
      {items}
    </ol>
  ) : (
    <ul key={key}>{items}</ul>
  )
}

function renderInlines(inlines: Inline[], links: Links): ReactNode {
  return inlines.map((inline, index) => <Fragment key={index}>{renderInline(inline, links)}</Fragment>)
}

function renderInline(inline: Inline, links: Links): ReactNode {
  switch (inline.type) {
    case 'text':
      return inline.text
    case 'break':
      return <br />
    case 'code':
      return <code>{inline.text}</code>
    case 'strong':
      return <strong>{renderInlines(inline.children, links)}</strong>
    case 'em':
      return <em>{renderInlines(inline.children, links)}</em>
    case 'link':
      return <AnswerLink link={inline} links={links} />
  }
}

function AnswerLink({ link, links }: { link: Extract<Inline, { type: 'link' }>; links: Links }) {
  const href = listingUrl(link.href)
  const label = plainText(link.children)
  if (!href) return label
  if (!links.trusted(link.href)) {
    return (
      <span className={styles.unverifiedLink}>
        {label}
        {!link.bare && ` (${link.href})`}
        <AlertTriangle size={14} aria-hidden="true" className={styles.unverifiedIcon} />
        <span className="visually-hidden"> {t.assistant.unverifiedLink}</span>
      </span>
    )
  }
  // A named link keeps its name; the job's whole name is the link's tooltip either way.
  const job = links.job(link.href)
  const name = job ? t.assistant.citedJob(job.title, job.company) : undefined
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={styles.cite} title={name}>
      {link.bare ? <BareLinkText href={href} jobName={name} /> : label}
      <ExternalLink size={12} aria-hidden="true" />
      <span className="visually-hidden"> {t.common.opensInNewTab}</span>
    </a>
  )
}

/** A bare URL reads as the job the API named, on one line, or else as the site it goes to. */
function BareLinkText({ href, jobName }: { href: string; jobName: string | undefined }) {
  if (jobName) return <span className={styles.citeText}>{jobName}</span>
  return `${siteOf(href)} · ${t.assistant.listing}`
}
