/**
 * Form-field parsing and validation for the login surface.
 *
 * Two deliberately different failure kinds:
 *
 *   - a **field issue** (missing/oversized/non-lexical input) is a problem with the request the
 *     caller just wrote, answered 400 with per-field hints;
 *   - an **authentication failure** is answered 401 with one generic sentence.
 *
 * The split leaks nothing about accounts: field issues are decided before any store is read, so
 * no username is compared to anything to produce them.
 */

/** Field hints are the only per-field text the page ever shows. */
export const ISSUE_USERNAME_REQUIRED = 'Enter your username.'
export const ISSUE_USERNAME_SHAPE = 'Username may contain letters, digits, dot, underscore or hyphen, and starts with a letter or digit.'
export const ISSUE_PASSWORD_REQUIRED = 'Enter your password.'
export const ISSUE_TOO_LONG = 'That value is too long.'

/** Upper bound on the accepted request body; a login form is a few hundred bytes. */
export const MAX_BODY_BYTES = 16 * 1024

/** Longest password accepted — scrypt cost grows with input, so the form has a ceiling. */
export const MAX_PASSWORD_LENGTH = 256

const USERNAME_MAX = 64
const USERNAME_SHAPE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/** A field-level problem with the submitted form. */
export interface FieldIssue {
  readonly field: 'username' | 'password'
  readonly message: string
}

export type FieldValidation =
  | { readonly ok: true; readonly username: string; readonly password: string }
  | { readonly ok: false; readonly issues: readonly FieldIssue[] }

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/**
 * Validate the two fields.
 * @param values - parsed form values (extra keys are ignored, repeats are resolved by the parser).
 */
export function validateFields(values: Readonly<Record<string, string | undefined>>): FieldValidation {
  const issues: FieldIssue[] = []
  const rawUsername = text(values['username']).trim()
  const rawPassword = text(values['password'])
  if (rawUsername === '') issues.push({ field: 'username', message: ISSUE_USERNAME_REQUIRED })
  else if (rawUsername.length > USERNAME_MAX) issues.push({ field: 'username', message: ISSUE_TOO_LONG })
  else if (!USERNAME_SHAPE.test(rawUsername)) issues.push({ field: 'username', message: ISSUE_USERNAME_SHAPE })
  if (rawPassword === '') issues.push({ field: 'password', message: ISSUE_PASSWORD_REQUIRED })
  else if (rawPassword.length > MAX_PASSWORD_LENGTH) issues.push({ field: 'password', message: ISSUE_TOO_LONG })
  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, username: rawUsername.toLowerCase(), password: rawPassword }
}

/**
 * Decode a `application/x-www-form-urlencoded` body.
 * Repeated keys collapse to their **last** value, so a caller cannot smuggle a second credential
 * past a first one; a body that is not a pair list yields nothing.
 */
export function parseFormUrlEncoded(body: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of new URLSearchParams(body)) out[key] = value
  return out
}

/** Content types the login POST accepts; anything else is a 400 before the body is read. */
export function acceptsContentType(header: string | undefined): boolean {
  if (header === undefined) return true // a hand-built client that sends no type at all
  const essence = header.split(';')[0]?.trim().toLowerCase() ?? ''
  return essence === 'application/x-www-form-urlencoded' || essence === 'text/plain'
}

/**
 * Read a request body with a hard ceiling.
 * @param source - an async-iterable of chunks (a node `IncomingMessage` qualifies).
 * @param maxBytes - refuse above this size.
 * @returns the body text, or `undefined` when it exceeded the ceiling.
 */
export async function collectBody(
  source: AsyncIterable<Buffer | string>,
  maxBytes: number = MAX_BODY_BYTES,
): Promise<string | undefined> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of source) {
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Buffer.from(chunk)
    total += buffer.length
    if (total > maxBytes) return undefined
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}
