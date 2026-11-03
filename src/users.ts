/**
 * The account store: one JSON file, mode 600, holding scrypt records only.
 *
 * Canonical shape:
 *
 *     {
 *       "users": [
 *         { "username": "operator", "hash": "scrypt$16384$8$1$...$...", "enabled": true, "displayName": "Operator" }
 *       ]
 *     }
 *
 * A bare top-level array is also accepted. Parsing fails closed: an entry with an unknown key
 * (the usual shape of a pasted plaintext `password`), a `hash` that is not a scrypt record, a
 * non-boolean `enabled`, or a duplicated username rejects the **whole file** rather than being
 * dropped quietly — a silently dropped entry leaves the operator believing an account exists.
 * Nothing here ever authenticates; it only decides what the caller may read.
 */

import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseHash } from './hash.js'

/** Default location, expanded against the host user's home directory. */
export const DEFAULT_USERS_FILE = '~/.dsh/web-users.json'

/** Usernames are stored and matched lowercased, so two spellings can never mean two accounts. */
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/

const ALLOWED_KEYS = new Set(['username', 'hash', 'enabled', 'displayName'])
const MAX_DISPLAY_NAME = 128

/** One usable account. */
export interface StoredUser {
  readonly username: string
  readonly hash: string
  readonly enabled: boolean
  readonly displayName: string
}

/** What reading the store amounted to. `missing` and `invalid` both mean: refuse every login. */
export type UsersStatus = 'ok' | 'missing' | 'invalid' | 'unreadable'

export interface UsersRead {
  readonly status: UsersStatus
  readonly users: readonly StoredUser[]
  readonly reasons: readonly string[]
  readonly warnings: readonly string[]
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Lowercase/trim a caller-supplied username. */
export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase()
}

/** Expand a leading `~` (and nothing else) against a home directory. */
export function expandHome(path: string, home: string = homedir()): string {
  if (path === '~') return home
  if (path.startsWith('~/') || path.startsWith('~\\')) return join(home, path.slice(2))
  return path
}

function parseEntry(value: unknown, index: number, seen: Set<string>): StoredUser | string {
  if (!record(value)) return `users[${String(index)}]: not an object`
  const unknown = Object.keys(value).filter(key => !ALLOWED_KEYS.has(key))
  if (unknown.length > 0) {
    return `users[${String(index)}]: unknown key(s) ${unknown.join(', ')} — store a scrypt "hash", never a plaintext password`
  }
  const rawName = value['username']
  if (typeof rawName !== 'string') return `users[${String(index)}]: "username" must be a string`
  const username = normalizeUsername(rawName)
  if (username !== rawName) {
    return `users[${String(index)}]: "username" must already be lowercase with no surrounding spaces`
  }
  if (!USERNAME_PATTERN.test(username)) {
    return `users[${String(index)}]: "username" must match ${USERNAME_PATTERN.source}`
  }
  if (seen.has(username)) return `users[${String(index)}]: duplicate username "${username}"`
  const rawHash = value['hash']
  if (typeof rawHash !== 'string') return `users[${String(index)}]: "hash" must be a string`
  if (parseHash(rawHash) === undefined) {
    return `users[${String(index)}]: "hash" is not a scrypt$N$r$p$salt$hash record (plaintext is refused)`
  }
  const rawEnabled = value['enabled']
  if (rawEnabled !== undefined && typeof rawEnabled !== 'boolean') {
    return `users[${String(index)}]: "enabled" must be true or false`
  }
  const rawDisplay = value['displayName']
  if (rawDisplay !== undefined && (typeof rawDisplay !== 'string' || rawDisplay.trim() === '' || rawDisplay.length > MAX_DISPLAY_NAME)) {
    return `users[${String(index)}]: "displayName" must be a non-empty string of at most ${String(MAX_DISPLAY_NAME)} characters`
  }
  seen.add(username)
  return {
    username,
    hash: rawHash,
    enabled: rawEnabled !== false,
    displayName: typeof rawDisplay === 'string' ? rawDisplay.trim() : username,
  }
}

/**
 * Parse the account file.
 * @param text - file contents.
 * @returns the entries, or every reason the file was rejected.
 */
export function parseUsers(text: string): { users: StoredUser[]; reasons: string[] } {
  let payload: unknown
  try {
    payload = JSON.parse(text)
  } catch (error) {
    return { users: [], reasons: [`not valid JSON: ${error instanceof Error ? error.message : String(error)}`] }
  }
  const list = Array.isArray(payload)
    ? payload
    : record(payload) && Array.isArray(payload['users'])
      ? (payload['users'] as unknown[])
      : undefined
  if (list === undefined) return { users: [], reasons: ['expected {"users":[…]} or a top-level array'] }
  const seen = new Set<string>()
  const users: StoredUser[] = []
  const reasons: string[] = []
  list.forEach((entry, index) => {
    const parsed = parseEntry(entry, index, seen)
    if (typeof parsed === 'string') reasons.push(parsed)
    else users.push(parsed)
  })
  if (reasons.length > 0) return { users: [], reasons }
  return { users, reasons: [] }
}

/**
 * Read and parse the store from disk.
 * @param path - resolved path (no `~`).
 * @param read - injectable reader, for tests.
 * @returns entries plus the status the login path must act on.
 */
export function loadUsersFile(
  path: string,
  read: (file: string) => string = file => readFileSync(file, 'utf8'),
): UsersRead {
  const warnings: string[] = []
  let text: string
  try {
    text = read(path)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code
    if (code === 'ENOENT') {
      return { status: 'missing', users: [], reasons: [`no users file at ${path}`], warnings }
    }
    return {
      status: 'unreadable',
      users: [],
      reasons: [`cannot read ${path}: ${error instanceof Error ? error.message : String(error)}`],
      warnings,
    }
  }
  try {
    const mode = statSync(path).mode & 0o777
    if ((mode & 0o077) !== 0) warnings.push(`${path} is readable beyond its owner (mode ${mode.toString(8)}); chmod 600`)
  } catch {
    /* the reader is injected in tests; the file may not exist on disk */
  }
  const parsed = parseUsers(text)
  if (parsed.reasons.length > 0) {
    return { status: 'invalid', users: [], reasons: parsed.reasons, warnings }
  }
  return { status: 'ok', users: parsed.users, reasons: [], warnings }
}

/** Look one username up in an already-parsed store. */
export function findUser(users: readonly StoredUser[], username: string): StoredUser | undefined {
  const wanted = normalizeUsername(username)
  return users.find(user => user.username === wanted)
}
