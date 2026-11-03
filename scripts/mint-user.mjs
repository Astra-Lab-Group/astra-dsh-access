#!/usr/bin/env node
/**
 * Mint one account record: read a password from stdin, print the line for `~/.dsh/web-users.json`.
 *
 * The plaintext exists only in this process's memory for the length of the derivation. It is never
 * echoed, never written to a file, and never appears in `argv` (so it cannot land in shell history
 * or in `ps`). Pipe it straight out of a password manager:
 *
 *     op read 'dsh/web' | node scripts/mint-user.mjs operator --name "Operator"
 *     pass dsh/web | node scripts/mint-user.mjs operator
 *
 * Add the printed entry to the `users` array of the file, then `chmod 600` it.
 *
 * Flags:
 *   --name <displayName>   label shown in the UI (optional)
 *   --disabled             write `enabled: false` (default true)
 *   --cost / --blocksize / --parallelism   override the scrypt parameters
 */

import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const HERE = fileURLToPath(import.meta.url)
const ROOT = HERE.slice(0, HERE.lastIndexOf('/'))
const LIB = `${ROOT}/../lib/hash.js`

if (!existsSync(LIB)) {
  console.error(`mint-user: cannot find ${LIB}\n  build first:  pnpm build`)
  process.exit(2)
}

const { hashPassword, DEFAULT_SCRYPT_PARAMS } = await import(LIB)

function flag(name) {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? undefined : process.argv[index + 1]
}

const username = process.argv[2] ?? ''
if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(username)) {
  console.error('usage: node scripts/mint-user.mjs <username> [--name <display>] [--disabled] [--cost N]')
  console.error('  username: lowercase letters, digits, dot, underscore or hyphen; starts with a letter or digit')
  process.exit(2)
}

const params = {
  cost: Number(flag('cost') ?? DEFAULT_SCRYPT_PARAMS.cost),
  blockSize: Number(flag('blocksize') ?? DEFAULT_SCRYPT_PARAMS.blockSize),
  parallelism: Number(flag('parallelism') ?? DEFAULT_SCRYPT_PARAMS.parallelism),
  keyLength: DEFAULT_SCRYPT_PARAMS.keyLength,
}

const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '')
if (password === '') {
  console.error('mint-user: stdin was empty — pipe the password in, do not type it as an argument.')
  process.exit(2)
}

const entry = {
  username,
  hash: hashPassword(password, params),
  enabled: !process.argv.includes('--disabled'),
  ...(flag('name') === undefined || flag('name').startsWith('--') ? {} : { displayName: flag('name') }),
}

process.stdout.write(`${JSON.stringify(entry, null, 2)}\n`)
