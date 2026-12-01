import { describe, expect, it } from 'vitest'
import type { z } from 'zod/mini'
import { cvFileUpload, cvUpload, jobDetail, ownCvs, providers, searchHits, signedIn } from '@/test/fixtures'
import {
  anonymousSchema,
  authProviderSchema,
  captchaSchema,
  cvFileUploadSchema,
  cvProfileSchema,
  cvUploadSchema,
  errorBodySchema,
  fitSchema,
  jobDetailSchema,
  LIMITS,
  ownCvSchema,
  searchHitSchema,
  signedInSchema,
  sourceFileSchema,
  type ChatRequest,
  type SearchParams,
} from './schemas'
import openapiText from './openapi.json?raw'

/**
 * The schemas, fixtures and limits against the API's OpenAPI document as job-matcher's code
 * declares it (src/api/openapi.json, refreshed with `npm run contract:snapshot`). The web may
 * read fewer fields than the API sends, never one it does not send.
 */

interface JsonSchema {
  type?: string
  format?: string
  properties?: Record<string, JsonSchema>
  anyOf?: JsonSchema[]
  items?: JsonSchema
  minLength?: number
  maxLength?: number
  maxItems?: number
}

interface OpenApi {
  components: { schemas: Record<string, JsonSchema> }
  paths: Record<string, Record<string, { parameters?: { name: string; schema: JsonSchema }[] }>>
}

const openapi = JSON.parse(openapiText) as OpenApi

function properties(model: string): Record<string, JsonSchema> {
  const found = openapi.components.schemas[model]?.properties
  if (!found) throw new Error(`the API has no model ${model}`)
  return found
}

/** A property's schema without its `| null`. */
const nonNull = (schema: JsonSchema): JsonSchema => schema.anyOf?.find((option) => option.type !== 'null') ?? schema
const nullable = (schema: JsonSchema) => schema.anyOf?.some((option) => option.type === 'null') ?? false

type Shape = Record<string, z.ZodMiniType>

const MIRRORS: [model: string, shape: Shape][] = [
  ['CvProfile', cvProfileSchema.shape],
  ['CvOut', cvUploadSchema.shape],
  ['CvFileOut', cvFileUploadSchema.shape],
  ['SourceFile', sourceFileSchema.shape],
  ['CvListed', ownCvSchema.shape],
  ['ProviderOut', authProviderSchema.shape],
  ['CaptchaOut', captchaSchema.shape],
  ['UserOut', signedInSchema.shape],
  ['AnonymousOut', anonymousSchema.shape],
  ['HitFit', fitSchema.shape],
  ['SearchHit', searchHitSchema.shape],
  ['JobDetail', jobDetailSchema.shape],
  ['ErrorOut', errorBodySchema.shape],
]

describe('the API contract', () => {
  it.each(MIRRORS)('%s: the web reads only fields the API sends, and takes null where it may', (model, shape) => {
    const sent = properties(model)
    expect(Object.keys(shape).filter((field) => !(field in sent)), 'fields the API does not send').toEqual([])
    const refusingNull = Object.entries(sent)
      .filter(([field, schema]) => nullable(schema) && shape[field]?.safeParse(null).success === false)
      .map(([field]) => field)
    expect(refusingNull, 'fields the API may send as null').toEqual([])
  })

  it.each([
    ['CvOut', cvUpload],
    ['CvProfile', cvUpload.profile],
    ['CvFileOut', cvFileUpload],
    ['SourceFile', cvFileUpload.source_file],
    ['CvListed', ownCvs[0]],
    ['ProviderOut', providers[0]],
    ['UserOut', signedIn],
    ['SearchHit', searchHits[0]],
    ['JobDetail', jobDetail(1)],
  ])('the %s fixture has only fields the API sends', (model, fixture) => {
    expect(fixture).toBeDefined()
    const sent = properties(model)
    expect(Object.keys(fixture ?? {}).filter((field) => !(field in sent)), 'fields the API does not send').toEqual([])
  })

  it.each(['CvOut', 'CvFileOut', 'CvListed'])('%s says when the API deletes the CV, as a date-time', (model) => {
    expect(properties(model).expires_at).toMatchObject({ type: 'string', format: 'date-time' })
  })

  it('sends a chat request the API knows, within its limits', () => {
    const request: Required<ChatRequest> = {
      message: 'q',
      cv_id: null,
      history: [],
      profile: { skills: [], must_have: [], deal_breakers: [] },
    }
    const chat = properties('ChatIn')
    expect(Object.keys(chat)).toEqual(expect.arrayContaining(Object.keys(request)))
    expect(LIMITS.messageMaxChars).toBe(chat.message?.maxLength)
    expect(LIMITS.historyMaxTurns).toBe(chat.history?.maxItems)
    expect(LIMITS.historyTurnMaxChars).toBe(properties('ChatTurn').content?.maxLength)

    const profile = properties('ProfileEdits')
    expect(Object.keys(profile)).toEqual(expect.arrayContaining(Object.keys(request.profile)))
    expect([profile.skills?.maxItems, profile.must_have?.maxItems, profile.deal_breakers?.maxItems]).toEqual([
      LIMITS.profileSkillsMaxItems,
      LIMITS.profileMustHaveMaxItems,
      LIMITS.profileDealBreakersMaxItems,
    ])
    for (const list of [profile.skills, profile.must_have, profile.deal_breakers]) {
      expect([list?.items?.minLength, list?.items?.maxLength]).toEqual([1, LIMITS.profileItemMaxChars])
    }
  })

  it('sends a CV text within the API limits', () => {
    const text = properties('CvIn').text
    expect([LIMITS.cvMinChars, LIMITS.cvMaxChars]).toEqual([text?.minLength, text?.maxLength])
  })

  it('searches with parameters the API knows, within its limits', () => {
    const params: Required<SearchParams> = {
      q: '',
      remote_policy: [],
      city: '',
      max_years_required: 0,
      seniority: [],
      tech: [],
      exclude: [],
      k: 1,
      cv_id: '',
    }
    const declared = Object.fromEntries(
      (openapi.paths['/jobs/search']?.get?.parameters ?? []).map((parameter) => [parameter.name, parameter.schema]),
    )
    expect(Object.keys(declared)).toEqual(expect.arrayContaining(Object.keys(params)))
    expect([LIMITS.queryMinChars, LIMITS.queryMaxChars]).toEqual([declared.q?.minLength, declared.q?.maxLength])
    expect(LIMITS.cityMaxChars).toBe(declared.city && nonNull(declared.city).maxLength)
    const tech = declared.tech && nonNull(declared.tech)
    expect([LIMITS.techMaxItems, LIMITS.techMaxChars]).toEqual([tech?.maxItems, tech?.items?.maxLength])
    // The web drops blank deal-breakers before sending them; the API refuses an empty one.
    const exclude = declared.exclude && nonNull(declared.exclude)
    expect([1, LIMITS.excludeMaxItems, LIMITS.excludeMaxChars]).toEqual([
      exclude?.items?.minLength,
      exclude?.maxItems,
      exclude?.items?.maxLength,
    ])
  })
})
