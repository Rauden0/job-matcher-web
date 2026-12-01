import { cs, type Strings } from './cs'

export { plural } from './cs'
export type { Strings }

/**
 * The UI's texts. Czech only for now; another language is a second `Strings` object chosen
 * here (and `lang` in index.html set to match).
 */
export const t: Strings = cs
