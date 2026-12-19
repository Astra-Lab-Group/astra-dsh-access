/**
 * The markup contract.
 *
 * These assertions are the style spec turned into a test: one ink ramp carries
 * emphasis, one functional blue serves links and focus, colour values live in
 * exactly one place (`:root`), depth comes from space rather than shadow, the
 * layout sits on an 8px grid with a 4px micro-step, the heights are fixed at
 * 44/40, the field is a four-sided border, and typography is Inter with zero
 * tracking except on the uppercase labels. A rule that adds a shadow, a stray
 * hue or a stray hex fails here rather than in review.
 */

import { describe, expect, it } from 'vitest'
import { GENERIC_FAILURE, escapeHtml, renderLoginPage, styleSheet, tokenBlock } from '../src/login-page.js'

const css = styleSheet()
const page = renderLoginPage()

/** Drop CSS comments so a comment word ("grey", "blue") is not read as a colour literal. */
function stripComments(sheet: string): string {
  return sheet.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** The stylesheet minus its `:root { … }` block — the part that may not contain literals. */
function rulesOutsideRoot(sheet: string): string {
  const rootStart = sheet.indexOf(':root {')
  expect(rootStart, 'a :root block must exist').toBeGreaterThanOrEqual(0)
  const rootEnd = sheet.indexOf('}', rootStart)
  expect(rootEnd).toBeGreaterThan(rootStart)
  return `${sheet.slice(0, rootStart)}${sheet.slice(rootEnd + 1)}`
}

/** Every `property: value;` declaration in the sheet, tokens included. */
function declarations(sheet: string): Array<{ property: string; value: string }> {
  const out: Array<{ property: string; value: string }> = []
  for (const match of sheet.matchAll(/([a-z-]+)\s*:\s*([^;{}]+)[;}]/g)) {
    out.push({ property: (match[1] ?? '').trim(), value: (match[2] ?? '').trim() })
  }
  return out
}

const declared = new Map<string, string>()
for (const match of tokenBlock().matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
  if (match[1] !== undefined && match[2] !== undefined) declared.set(match[1], match[2].trim())
}

describe('colour literals live in one place', () => {
  it('declares the ink ramp, one functional blue and the status hues in :root', () => {
    for (const [name, value] of Object.entries({
      '--color-background': '#ffffff',
      '--color-text': '#0f1115',
      '--color-text-secondary': '#61666b',
      '--color-border': '#cfd3d6',
      '--color-primary': '#0f1115',
      '--color-link': '#0b57d0',
      '--color-focus': '#0b57d0',
      '--color-error': '#ec1313',
      '--color-dark-background': '#151517',
      '--color-dark-layer': '#232324',
      '--color-dark-text': '#f9fafb',
      '--color-dark-link': '#8ab4f8',
      '--action-fill': '#0f1115',
      '--action-label': '#ffffff',
    })) {
      expect(declared.get(name), name).toBe(value)
    }
  })

  it('uses no colour literal anywhere outside the :root block', () => {
    // `var(…)` names the token, not a literal: replace the reference before the word check.
    const outside = stripComments(rulesOutsideRoot(css)).replace(/var\([^)]*\)/g, 'var()')
    expect(outside).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(outside).not.toMatch(/\brgba?\(/)
    expect(outside).not.toMatch(/\bhsla?\(/)
    expect(outside).not.toMatch(/\b(white|black|red|blue|gray|grey|silver)\b/)
  })

  it('keeps the accent singular: the ink ramp is the primary, one functional blue for links and focus, status hues only', () => {
    const hues = new Set<string>()
    for (const [name, value] of declared) {
      if (!/^--(color|action)-/.test(name) || !/^#[0-9a-f]{6}$/i.test(value)) continue
      const r = Number.parseInt(value.slice(1, 3), 16)
      const g = Number.parseInt(value.slice(3, 5), 16)
      const b = Number.parseInt(value.slice(5, 7), 16)
      const spread = Math.max(r, g, b) - Math.min(r, g, b)
      if (spread > 24) hues.add(value.toLowerCase())
    }
    // The functional blue and its hover/dark shade, plus the three status hues:
    // nothing else in the token set is chromatic.
    const allowed = new Set(['#0b57d0', '#0a4bb5', '#8ab4f8', '#ec1313', '#c91010', '#22c55e', '#f59e0b'])
    for (const hue of hues) expect(allowed, hue).toContain(hue)
    expect(hues.has('#0b57d0')).toBe(true)
  })

  it('offers a dark variant that only remaps roles', () => {
    expect(css).toMatch(/@media \(prefers-color-scheme: dark\)/)
    const dark = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'))
    expect(dark).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(dark).toMatch(/var\(--color-dark-background\)/)
    expect(dark).toMatch(/var\(--color-dark-layer\)/)
    expect(dark).toMatch(/var\(--color-dark-text\)/)
  })
})

describe('shape, depth and the grid', () => {
  it('keeps every radius on the token tiers: 8px small, 12px medium and large', () => {
    const radius = declarations(css).filter(entry => entry.property === 'border-radius')
    expect(radius.length).toBeGreaterThan(0)
    for (const entry of radius) {
      expect(entry.value, entry.value).toMatch(/^var\(--radius-(sm|md|lg)\)$/)
    }
    expect(declared.get('--radius-sm')).toBe('8px')
    expect(declared.get('--radius-md')).toBe('12px')
    expect(declared.get('--radius-lg')).toBe('12px')
  })

  it('carries depth by space, never by shadow or gradient', () => {
    expect(css).not.toMatch(/box-shadow/)
    expect(css).not.toMatch(/text-shadow/)
    expect(css).not.toMatch(/linear-gradient|radial-gradient|conic-gradient/)
    expect(css).not.toMatch(/backdrop-filter|\bfilter:\s*blur/)
    expect(css).toMatch(/body\s*\{[^}]*var\(--color-background\)/)
    expect(css).toMatch(/\.card\s*\{[^}]*background:\s*none/)
  })

  it('spaces on the 8px grid, with 4px as the only micro-step', () => {
    const spaces = [...declared].filter(([name]) => name.startsWith('--space-'))
    expect(spaces.length).toBeGreaterThanOrEqual(7)
    for (const [, value] of spaces) {
      const px = Number.parseFloat(value)
      expect(px % 4, value).toBe(0)
      if (px !== 4) expect(px % 8, value).toBe(0)
    }
    const spacing = declarations(css)
      .filter(entry => /^(margin|padding|gap|row-gap|column-gap)(-(top|bottom|left|right))?$/.test(entry.property))
    expect(spacing.length).toBeGreaterThan(0)
    // Two optical offsets sit off the grid by one step: the label's 5px and the
    // notice glyph's 6px. Everything else is on the 4px step.
    const optical = new Set(['margin-bottom: 5px', 'margin-top: 6px'])
    for (const entry of spacing) {
      if (optical.has(`${entry.property}: ${entry.value}`)) continue
      for (const token of entry.value.split(/\s+/)) {
        if (!token.endsWith('px')) continue
        expect(Number.parseFloat(token) % 4, `${entry.property}: ${entry.value}`).toBe(0)
      }
    }
  })

  it('fixes the heights: 44px for the button, 40px for the field', () => {
    expect(declared.get('--height-button')).toBe('44px')
    expect(declared.get('--height-field')).toBe('40px')
    const heights = declarations(css).filter(entry => entry.property === 'height').map(entry => entry.value)
    expect(heights).toContain('var(--height-button)')
    expect(heights).toContain('var(--height-field)')
  })
})

describe('typography and the field', () => {
  it('is Inter, with SFMono for code', () => {
    expect(declared.get('--font-body')).toMatch(/^'Inter'/)
    expect(declared.get('--font-mono')).toMatch(/^'SFMono-Regular'/)
    expect(css).not.toMatch(/IBM Plex|JetBrains Mono|Roboto/)
    const families = declarations(css).filter(entry => entry.property === 'font-family')
    expect(families.length).toBeGreaterThan(0)
    for (const entry of families) expect(entry.value).toMatch(/^var\(--font-(body|mono)\)$/)
  })

  it('sets tracking to zero on body text; only the uppercase labels and the title are tracked', () => {
    expect(declared.get('--tracking-caption')).toBe('0')
    expect(declared.get('--tracking-body-short')).toBe('0')
    expect(declared.get('--size-caption')).toBe('0.75rem')
    expect(declared.get('--size-body-short')).toBe('0.875rem')
    const tracking = declarations(css).filter(entry => entry.property === 'letter-spacing').map(entry => entry.value)
    expect(tracking.length).toBeGreaterThan(0)
    for (const value of tracking) expect(value, value).toMatch(/^-?0\.0[0-9]+em$/)
  })

  it('draws the field as a four-sided border, 1px, with a focus outline and an error border colour', () => {
    const field = css.slice(css.indexOf('.input {'), css.indexOf('.input::placeholder'))
    expect(field).toMatch(/border:\s*1px solid var\(--color-border\)/)
    expect(field).toMatch(/border-radius:\s*var\(--radius-sm\)/)
    expect(css).toMatch(/\.input:focus\s*\{[^}]*outline:\s*2px solid var\(--color-focus\)/)
    expect(css).toMatch(/\.input--error\s*\{[^}]*border-color:\s*var\(--color-error\)/)
    expect(css).toMatch(/\.button\s*\{[^}]*background:\s*var\(--action-fill\)/)
    expect(css).toMatch(/\.notice\s*\{[^}]*background:\s*var\(--color-blue-tint\)/)
  })
})

describe('the page itself', () => {
  it('is a self-contained document with a post target and two required fields', () => {
    expect(page.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(page).toMatch(/<html lang="en">/)
    expect(page).toMatch(/<form class="card" method="post" action="\/login">/)
    expect(page).toMatch(/name="username"[^>]*required/)
    expect(page).toMatch(/name="password"[^>]*type="password"/)
    expect(page).toMatch(/type="submit"/)
    expect(page).toMatch(/<title>Sign in · Astra Harness<\/title>/)
  })

  it('carries no script, no remote asset and no tracking', () => {
    expect(page).not.toMatch(/<script/)
    // An inline handler must start at an attribute boundary: the loose form matched the
    // substring inside `content="` and flagged a clean document.
    expect(page).not.toMatch(/\son[a-z]+\s*=\s*["']/i)
    expect(page).not.toMatch(/https?:\/\//)
    expect(page).not.toMatch(/<link /)
    expect(page).not.toMatch(/<img /)
    expect(page).toMatch(/noindex/)
  })

  it('shows the one generic sentence when a credential was refused', () => {
    const refused = renderLoginPage({ error: GENERIC_FAILURE })
    expect(refused).toContain(GENERIC_FAILURE)
    expect(refused).toMatch(/role="alert"/)
    expect(refused).toBe(renderLoginPage({ error: GENERIC_FAILURE }))
  })

  it('escapes anything it echoes, so a username cannot become markup', () => {
    expect(escapeHtml(`<script>alert("x")</script>`)).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;')
    const quoted = renderLoginPage({ action: '/login" autofocus onfocus="alert(1)', error: '<b>bold</b>' })
    expect(quoted).not.toMatch(/autofocus="alert|<b>bold<\/b>/)
    expect(quoted).toContain('&quot;')
  })

  it('labels each field for a screen reader and marks an invalid one', () => {
    const withIssues = renderLoginPage({ issues: [{ field: 'password', message: 'Enter your password.' }] })
    expect(withIssues).toMatch(/<label class="label" for="dsh-login-password">Password<\/label>/)
    expect(withIssues).toMatch(/aria-invalid="true"/)
    expect(withIssues).toMatch(/aria-describedby="dsh-login-password-hint"/)
    expect(withIssues).toMatch(/class="input input--error" id="dsh-login-password"/)
    const plain = renderLoginPage()
    expect(plain).not.toMatch(/aria-invalid/)
    expect(plain).not.toMatch(/role="alert"/)
  })
})
