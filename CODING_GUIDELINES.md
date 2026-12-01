# Coding guidelines

These rules apply to every change in this repository. When a rule and existing code disagree,
the rule wins and the code gets refactored.

## Language and tooling

- TypeScript in strict mode (`strict`, `noUncheckedIndexedAccess`, `noImplicitReturns`), React 19,
  Vite, React Router (data router), CSS Modules.
- No `any`, no non-null assertions (`!`), no `@ts-ignore`. Narrow `unknown` with a type guard or
  a zod schema. `as` only where TypeScript cannot follow a check you just made.
- oxlint for lint (`.oxlintrc.json`, with the jsx-a11y plugin). No `console` in app code.
- English for code, names, comments, docs and commit messages.
- The UI is in Czech (`<html lang="cs">`). Every text the user sees lives in `src/i18n/cs.ts`
  and is read through `t` from `@/i18n`; no UI strings in components. Write natural Czech
  (plurals with `plural()`, numbers and dates with `t.locale`). Another language is another
  object of the same `Strings` type, chosen in `i18n/index.ts`.

## Layout

Feature folders; shared code only when two features use it.

| Folder | Contains | May import |
|---|---|---|
| `i18n/` | the UI texts (`t`) and `plural` | nothing |
| `api/` | HTTP client, zod schemas, `ApiError`, the SSE parser | `zod`, `i18n/` |
| `hooks/` | hooks with no feature knowledge (`useAsync`, `useCountdown`, `useFileDropGuard`, `useFocusOnChange`, `useMediaQuery`, `useSingleFlight`) | `api/`, `i18n/` |
| `components/` | presentational UI (`ui/`), page layout styles, `ErrorNotice` | `hooks/`, `i18n/`, nothing app-specific |
| `features/<name>/` | the page, its hooks, its pure logic, its CSS | `api/`, `hooks/`, `components/`, another feature's public model |
| `app/` | routes, layout, error boundary, 404 | everything |
| `test/` | MSW server, fixtures, `renderApp` | everything (tests only) |

- Components never call `fetch`. They call a function in `api/client.ts`, through `useAsync` or a
  feature hook (`useChat`, `useCvUpload`).
- Logic that does not need React lives in a plain module next to the page (`matching.ts`,
  `conversation.ts`, `storage.ts`) and is unit-tested there.
- No global state library. The only shared state is the profile (`ProfileProvider`), who is
  signed in (`AuthProvider`) and the assistant's conversation (`ConversationProvider`), which
  must outlive the assistant page.

## API

- Every response is parsed with its zod schema in `api/schemas.ts`. Schemas mirror the pydantic
  models in `../job-matcher` (`Rauden0/job-matcher`; `../JobMatcher` is the archived monorepo);
  update both sides together. Request limits the API enforces go in `LIMITS`, and the UI respects
  them before sending. `api/contract.test.ts` checks schemas, fixtures and `LIMITS` against the
  API's OpenAPI document in `api/openapi.json`: after an API change, refresh it with
  `npm run contract:snapshot` (`JOB_MATCHER_DIR` when the API is not in `../job-matcher`).
- Every client function takes an `AbortSignal`. Every failure except an abort is an `ApiError`
  with a `kind` (`http`, `network`, `invalid_response`, `incomplete`) and a Czech `message` that
  is fit to show. Check aborts with `isAbortError`, never `instanceof DOMException`.
- The API's `detail` strings (and the assistant's `error` event texts) are English and for
  developers: never show them. Messages come from the error `code` and status
  (`httpErrorMessage`), and from an error event's `code` (`chatErrorMessage`); `detail` stays on the
  `ApiError` for logs and tests. Its `requestId` is what a user can quote: pass
  `errorReference(error)` to `ErrorNotice` as `reference`. A page may say more in its context (a 404 job is "no longer
  available").
- Abort what the user no longer needs: superseded loads (`useAsync` does this), a stream the
  user stopped or a conversation they started over. Not an answer still streaming when the user
  leaves the assistant page: it is there when they come back. Not a CV upload: the API stores
  the CV either way, and only the response says which id the profile keeps and which old CV to
  delete.

## Untrusted content

- Model output, listings and anything else from the API render as text. No
  `dangerouslySetInnerHTML`. Assistant answers go through the small Markdown parser in
  `features/assistant/markdownParser.ts`, which produces data that `Markdown.tsx` turns into React
  elements: HTML in the text stays text, links are restricted to http(s) and open with
  `rel="noopener noreferrer"`, and only links the API checked (`checkedUrls`, the same pattern
  as its `cited_urls`) and did not list as unverified become links. A chip names its job only
  from the answer's `cited_jobs`, which the API takes from its tools and database, and only
  for a link trusted by these rules; never from the answer's text. Any change there comes with
  tests with hostile input.
- A URL from the API becomes a link only through `listingUrl` (absolute http/https).
- The CSP in `nginx/security-headers.conf` allows no inline script or style; keep it that way
  (no `style` attributes, no inline handlers).

## UI states

- Every load has a loading (a `Skeleton`, not an empty page), an error and an empty state. An
  empty state says why and offers the next action. Errors use `ErrorNotice` (or
  `role="alert"`) with a short title and offer a retry when retrying can help; pass the
  `retryAfterSeconds` of a 429/503 so the retry waits it out.
- A stale response must never replace a newer one: key loads by their input.

## Accessibility

- Every control has a visible label or, for icon buttons, an `aria-label`. Groups of toggles are
  a `fieldset` with a `legend` (`PillGroup`).
- Keyboard first: focus is always visible (`:focus-visible`, the `focus-ring` class for
  composite controls) and never trapped. Do not remove outlines without a replacement.
- Live regions announce short status text, not whole regions. Errors are alerts.
- Text meets WCAG AA contrast in both colour schemes; the axe scans in `e2e/a11y.spec.ts`
  (light and dark, desktop and phone) must stay clean.

## Persistence

- `localStorage` and `sessionStorage` go through `features/profile/storage.ts` only. The one
  exception is `features/theme/applyStoredTheme.ts`, which runs before the bundle and reads the
  theme's shape on its own. The stored shape is versioned; renaming or re-purposing a stored
  field means a new version and a step in `upgrade`.
- Storage can throw or be missing; the app must still work without it.

## Style

- Keep the visual design: CSS Modules next to the component, colours and sizes from
  `styles/tokens.css` only (no hex values in modules, except third-party brand colours such as
  the Google button). Every colour token has a dark value, which applies under
  `prefers-color-scheme: dark` unless the account picked light, and under
  `:root[data-theme='dark']` when it picked dark (`styles/darkTheme.test.ts` keeps the two the
  same); a new token needs both, checked for AA contrast (text 4.5:1, control borders 3:1).
  No inline styles, no CSS framework.
- Layouts work from 360 px wide: below 720 px the shell is a top bar and a bottom tab bar
  (`--topbar-height`, `--tabbar-height`), and anything fixed at the bottom sits above the tab bar.
- Small components; split a file when it holds a second component with its own state.
- Comments explain why, not what. Delete comments that restate the code.
- A file starts with its imports (or its first statement): no comment opens it, in any language (ts, css,
  nginx conf, shell, mjs). Put what a header would say next to the code it explains. Only a
  shebang and directives that must come first (`/// <reference>`, `'use client'`) go above.
- Operational knobs (timeouts, retry counts and backoff, poll or reconnect intervals, debounce
  delays, cache TTLs, page sizes, client-side size policy) live in `src/config.ts`, with today's
  value as the default and a typed `VITE_*` override (`vite-env.d.ts`, `.env.example`). Constants
  stay in code only when they are real invariants: the API contract (`LIMITS`, schemas) and design
  tokens (CSS, animation lengths that match a stylesheet). Do not add a knob nobody needs.

## Tests

- Unit and component tests with Vitest and Testing Library, next to the code (`*.test.ts(x)`).
  Query by role and label, the way a user finds things; no test ids.
- Mock the network with MSW (`src/test/server.ts`), not by mocking modules. Unhandled requests
  fail the test.
- Page tests mount the real routes and provider with `renderApp` from `src/test/render.tsx`.
- E2E tests (Playwright, Chromium) run against the production build with every `/api` call
  intercepted; they cover journeys, not details the unit tests already prove. They find things
  by their Czech names, the way a user does.
- Every bug fix comes with a test that fails without it.

## Commits

- One logical change per commit, subject prefixed with `add:`, `fix:`, `refactor:`, `test:`,
  `docs:` or `chore:`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` pass on every commit.
