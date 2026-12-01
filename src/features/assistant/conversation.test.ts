import { describe, expect, it } from 'vitest'
import { CHAT_ERROR_CODES, LIMITS, type ChatEvent, type ChatTurn } from '@/api/schemas'
import {
  announcement,
  appendHistory,
  applyEvent,
  chatErrorMessage,
  chatProfile,
  fail,
  foundCount,
  newExchange,
  stepLabel,
  stop,
} from './conversation'

describe('applyEvent', () => {
  it('tracks tool steps and completes the matching running step', () => {
    let exchange = newExchange(1, 'Which jobs?')
    exchange = applyEvent(exchange, { type: 'tool_call', name: 'search_jobs', input: { query: 'nurse', city: null } })
    exchange = applyEvent(exchange, { type: 'tool_call', name: 'get_job', input: { job_id: 4 } })
    exchange = applyEvent(exchange, { type: 'tool_result', name: 'search_jobs', is_error: false, count: 5 })
    exchange = applyEvent(exchange, { type: 'tool_result', name: 'get_job', is_error: true, count: null })
    expect(exchange.steps).toEqual([
      { name: 'search_jobs', label: 'Hledám nabídky: „nurse“', count: 5, state: 'done' },
      { name: 'get_job', label: 'Čtu nabídku #4', count: null, state: 'failed' },
    ])
    expect(exchange.status).toBe('pending')
  })

  it('marks an exchange replayed from the cache', () => {
    let exchange = newExchange(1, 'Which jobs?')
    exchange = applyEvent(exchange, { type: 'tool_call', name: 'search_jobs', input: {}, cached: true })
    exchange = applyEvent(exchange, { type: 'answer', text: 'Three.', unverified_urls: [], cited_jobs: [], cached: true })
    expect(exchange).toMatchObject({ status: 'answered', cached: true })
    expect(applyEvent(newExchange(2, 'q'), { type: 'answer', text: 'Fresh.', unverified_urls: [], cited_jobs: [] }).cached).toBe(false)
  })

  it('ignores a result with no running step', () => {
    const exchange = newExchange(1, 'q')
    expect(applyEvent(exchange, { type: 'tool_result', name: 'x', is_error: false, count: 1 })).toBe(exchange)
  })

  it('records the answer, its unverified links and the jobs it cites', () => {
    const job = { url: 'https://jobs.test/1', title: 'Sestra', company: 'FN Brno' }
    const exchange = applyEvent(newExchange(1, 'q'), {
      type: 'answer',
      text: 'See https://made.up and https://jobs.test/1',
      unverified_urls: ['https://made.up'],
      cited_jobs: [job],
    })
    expect(exchange).toMatchObject({ status: 'answered', unverifiedUrls: ['https://made.up'], citedJobs: [job] })
    expect(newExchange(2, 'q').citedJobs).toEqual([])
  })

  it('fails on an error event and settles running steps', () => {
    let exchange = applyEvent(newExchange(1, 'q'), { type: 'tool_call', name: 'search_jobs', input: {} })
    exchange = applyEvent(exchange, { type: 'error', code: 'llm_error' })
    expect(exchange).toMatchObject({ status: 'failed', error: 'Volání jazykového modelu selhalo. Zkuste to za chvíli.' })
    expect(exchange.steps[0]?.state).toBe('failed')
  })
})

describe('stop and fail', () => {
  it('mark the exchange', () => {
    expect(stop(newExchange(1, 'q')).status).toBe('stopped')
    expect(fail(newExchange(1, 'q'), 'boom')).toMatchObject({ status: 'failed', error: 'boom' })
  })
})

describe('an empty answer', () => {
  it('is an answer that did not come, not an empty bubble', () => {
    expect(applyEvent(newExchange(1, 'q'), { type: 'answer', text: ' \t ', unverified_urls: [], cited_jobs: [] })).toMatchObject({
      status: 'failed',
      answer: null,
      error: 'Asistent odpověď nedokončil. Zeptejte se prosím znovu.',
    })
  })
})

describe('an answered exchange', () => {
  const answered = applyEvent(newExchange(1, 'q'), { type: 'answer', text: 'Two jobs fit.', unverified_urls: [], cited_jobs: [] })

  it('stays answered whatever comes after the answer', () => {
    const late: ChatEvent[] = [
      { type: 'error', code: 'timeout' },
      { type: 'tool_call', name: 'search_jobs', input: {} },
      { type: 'answer', text: 'Something else.', unverified_urls: ['https://x.test'], cited_jobs: [] },
    ]
    for (const event of late) expect(applyEvent(answered, event)).toBe(answered)
  })

  it('is neither stopped nor failed', () => {
    expect(stop(answered)).toBe(answered)
    expect(fail(answered, 'boom')).toBe(answered)
  })
})

describe('appendHistory', () => {
  it('keeps the latest 40 turns', () => {
    let history: ChatTurn[] = []
    for (let i = 0; i < 25; i++) history = appendHistory(history, `q${i}`, `a${i}`)
    expect(history).toHaveLength(40)
    expect(history[0]).toEqual({ role: 'user', content: 'q5' })
    expect(history.at(-1)).toEqual({ role: 'assistant', content: 'a24' })
  })

  it('drops the oldest pairs until the history fits the API character limit', () => {
    const long = 'x'.repeat(5000)
    let history: ChatTurn[] = []
    for (let i = 0; i < 4; i++) history = appendHistory(history, `q${i}`, long)
    expect(history.map((turn) => turn.content.length).reduce((a, b) => a + b)).toBeLessThanOrEqual(
      LIMITS.historyMaxChars,
    )
    expect(history).toHaveLength(8)

    history = appendHistory(history, 'q4', long)
    expect(history.map((turn) => turn.content.length).reduce((a, b) => a + b)).toBeLessThanOrEqual(
      LIMITS.historyMaxChars,
    )
    expect(history[0]).toEqual({ role: 'user', content: 'q1' })
    expect(history.at(-2)).toEqual({ role: 'user', content: 'q4' })
  })

  it('counts the history in characters as the API does, an emoji as one', () => {
    const emoji = '😀'.repeat(LIMITS.historyTurnMaxChars)
    expect(appendHistory([], 'q0', emoji)).toHaveLength(2)
    expect(appendHistory([], 'q0', `${emoji}x`)).toEqual([])
    const half = '😀'.repeat(LIMITS.historyMaxChars / 2 - 2)
    expect(appendHistory(appendHistory([], 'q0', half), 'q1', half)).toHaveLength(4)
  })

  it('leaves out a pair with a turn longer than the API takes', () => {
    const history = appendHistory([], 'q0', 'a0')
    expect(appendHistory(history, 'q1', 'x'.repeat(LIMITS.historyTurnMaxChars + 1))).toEqual(history)
  })
})

describe('stepLabel', () => {
  it('says what each tool does, without internal ids', () => {
    expect(stepLabel('search_jobs', { query: 'kuchař', city: 'Brno', k: 10 })).toBe('Hledám nabídky: „kuchař“ (Brno)')
    expect(stepLabel('search_jobs', {})).toBe('Hledám nabídky')
    expect(stepLabel('get_job', { job_id: 12 })).toBe('Čtu nabídku #12')
    const compare = stepLabel('compare_with_cv', { job_id: 3, cv_id: '3f1c2b9e-1d2a-4c0f-9a51-0f6f0d5b7c11' })
    expect(compare).toBe('Porovnávám nabídku #3 s vaším CV')
    expect(compare).not.toContain('3f1c2b9e')
    expect(stepLabel('compare_with_cv', {})).toBe('Porovnávám s vaším CV')
    expect(stepLabel('drop_tables', { sql: 'x' })).toBe('Dohledávám podklady')
  })
})

describe('foundCount', () => {
  it('sums what the searches found', () => {
    const step = (name: string, count: number | null) => ({ name, label: '', count, state: 'done' as const })
    expect(foundCount([step('search_jobs', 3), step('get_job', null), step('search_jobs', 4)])).toBe(7)
    expect(foundCount([step('get_job', null)])).toBeNull()
  })
})

describe('chatErrorMessage', () => {
  it('words every code the API sends in Czech, each its own way', () => {
    const texts = CHAT_ERROR_CODES.map(chatErrorMessage)
    expect(new Set(texts).size).toBe(CHAT_ERROR_CODES.length)
    expect(chatErrorMessage('budget_exhausted')).toMatch(/rozpočet/)
    expect(chatErrorMessage('refused')).toBe('Na tuhle otázku asistent neodpoví. Zkuste se zeptat jinak.')
    expect(chatErrorMessage('timeout')).toBe('Odpověď trvala příliš dlouho. Zkuste to později.')
  })

  it('calls an error without a code it knows an unfinished answer', () => {
    expect(chatErrorMessage(undefined)).toBe('Asistent odpověď nedokončil. Zeptejte se prosím znovu.')
    expect(chatErrorMessage('unfinished')).toBe(chatErrorMessage(undefined))
  })
})

describe('announcement', () => {
  it('describes the latest exchange for screen readers', () => {
    expect(announcement(undefined)).toBe('')
    expect(announcement(newExchange(1, 'q'))).toMatch(/pracuje/)
    expect(announcement({ ...newExchange(1, 'q'), status: 'answered', answer: 'Yes.' })).toBe('Asistent odpověděl.')
    expect(announcement(fail(newExchange(1, 'q'), 'boom'))).toBe('')
  })
})

describe('chatProfile', () => {
  const none = { skills: [], mustHave: [], dealBreakers: [] }

  it('sends the edited skills, must-haves and deal-breakers as the API names them', () => {
    expect(chatProfile({ skills: ['vzv', 'first aid'], mustHave: ['hpp'], dealBreakers: ['noční směny'] })).toEqual({
      skills: ['vzv', 'first aid'],
      must_have: ['hpp'],
      deal_breakers: ['noční směny'],
    })
  })

  it('trims, drops blanks and repeats, and keeps within the API limits', () => {
    const control = String.fromCharCode(0x1f)
    const long = `${'é'.repeat(LIMITS.profileItemMaxChars - 1)}😀😀`
    const many = Array.from({ length: LIMITS.profileSkillsMaxItems + 5 }, (_, i) => `skill ${i}`)
    const sent = chatProfile({
      ...none,
      skills: many,
      mustHave: ['  hpp ', 'hpp', '   ', control, `${control}vzv${control}`],
      dealBreakers: [long, ...Array.from({ length: LIMITS.profileDealBreakersMaxItems + 1 }, (_, i) => `x${i}`)],
    })
    expect(sent.skills).toEqual(many.slice(0, LIMITS.profileSkillsMaxItems))
    expect(sent.must_have).toEqual(['hpp', 'vzv'])
    expect(sent.deal_breakers).toHaveLength(LIMITS.profileDealBreakersMaxItems)
    expect(sent.deal_breakers[0]).toBe(`${'é'.repeat(LIMITS.profileItemMaxChars - 1)}😀`)
    for (const item of [...sent.skills, ...sent.must_have, ...sent.deal_breakers]) {
      expect(Array.from(item).length).toBeLessThanOrEqual(LIMITS.profileItemMaxChars)
    }
    expect(chatProfile({ ...none, mustHave: Array.from({ length: 30 }, (_, i) => `m${i}`) }).must_have).toHaveLength(LIMITS.profileMustHaveMaxItems)
  })
})
