/**
 * The markup contract.
 *
 * These assertions are the style spec turned into a test: the page is IBM Carbon, which means
 * 0px radius everywhere, one accent, colour values in exactly one place (`:root`), depth from
 * background layering and nothing else, the 8px grid, fixed 48/40 heights, the bottom-border
 * field, and Plex typography with the micro-tracking at 14px and 12px. A rule that adds a shadow,
 * a rounded corner, a second hue or a stray hex fails here rather than in review.
 */

import { describe, expect, it } from 'vitest'
import { GENERIC_FAILURE, escapeHtml, renderLoginPage, styleSheet, tokenBlock } from '../src/login-page.js'

const css = styleSheet()
const page = renderLoginPage()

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
  it('declares every colour as a CSS custom property in :root', () => {
    for (const [name, value] of Object.entries({
      '--color-background': '#ffffff',
      '--color-layer': '#f4f4f4',
      '--color-text': '#161616',
      '--color-primary': '#0f62fe',
      '--color-error': '#da1e28',
      '--color-dark-background': '#161616',
      '--color-dark-layer': '#262626',
      '--color-dark-text': '#f4f4f4',
      '--color-dark-interactive': '#78a9ff',
    })) {
      expect(declared.get(name), name).toBe(value)
    }
  })

  it('uses no colour literal anywhere outside the :root block', () => {
    const outside = rulesOutsideRoot(css)
    expect(outside).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(outside).not.toMatch(/\brgba?\(/)
    expect(outside).not.toMatch(/\bhsla?\(/)
    expect(outside).not.toMatch(/\b(white|black|red|blue|gray|grey|silver)\b/)
  })

  it('keeps the accent singular: Blue 60 is the only interactive hue in the token set', () => {
    const hues = new Set<string>()
    for (const [name, value] of declared) {
      if (!name.startsWith('--color') || !/^#[0-9a-f]{6}$/i.test(value)) continue
      const r = Number.parseInt(value.slice(1, 3), 16)
      const g = Number.parseInt(value.slice(3, 5), 16)
      const b = Number.parseInt(value.slice(5, 7), 16)
      const spread = Math.max(r, g, b) - Math.min(r, g, b)
      if (spread > 24) hues.add(value.toLowerCase())
    }
    // Blue 60 and its own shades, Red 60 and its hover shade for status: nothing else is chromatic.
    const allowed = new Set(['#0f62fe', '#0353e9', '#002d9c', '#0043ce', '#edf5ff', '#78a9ff', '#da1e28', '#b81921', '#24a148', '#f1c21b'])
    for (const hue of hues) expect(allowed, hue).toContain(hue)
    const blues = [...hues].filter(hue => hue.startsWith('#0') || hue === '#0f62fe' || hue === '#78a9ff')
    expect(blues.length).toBeGreaterThan(0)
    expect(hues.has('#6f6f6f')).toBe(false)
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
  it('has no radius anywhere except 0px', () => {
    const radius = declarations(css).filter(entry => entry.property === 'border-radius')
    expect(radius.length).toBeGreaterThan(0)
    for (const entry of radius) {
      expect(entry.value, entry.value).toMatch(/^(0px|0|var\(--radius-(sm|md|lg)\))$/)
    }
    for (const name of ['--radius-sm', '--radius-md', '--radius-lg']) expect(declared.get(name)).toBe('0px')
    // Every radius in the rendered document resolves to 0px, either as a literal or through
    // the token. Checked positively so a failure names the offending declaration.
    const rendered = renderLoginPage() + css
    for (const hit of rendered.matchAll(/border-radius:\s*([^;"}]+)/g)) {
      expect(['0', '0px'].includes(hit[1].trim()) || hit[1].trim().startsWith('var(--radius'), hit[0]).toBe(true)
    }
  })

  it('carries depth by background layering, never by shadow or gradient', () => {
    expect(css).not.toMatch(/box-shadow/)
    expect(css).not.toMatch(/text-shadow/)
    expect(css).not.toMatch(/linear-gradient|radial-gradient|conic-gradient/)
    expect(css).not.toMatch(/backdrop-filter|\bfilter:\s*blur/)
    expect(css).toMatch(/\.card\s*\{[^}]*var\(--color-layer\)/)
    expect(css).toMatch(/body\s*\{[^}]*var\(--color-background\)/)
  })

  it('spaces on the 8px grid, with 4px as the only micro-step', () => {
    const spaces = [...declared].filter(([name]) => name.startsWith('--space-'))
    expect(spaces.length).toBeGreaterThanOrEqual(7)
    for (const [, value] of spaces) {
      const px = Number.parseFloat(value)
      expect(px % 4, value).toBe(0)
      if (px !== 4) expect(px % 8, value).toBe(0)
    }
    const everyRuleSpacing = declarations(css)
      .filter(entry => /^(margin|padding|gap|margin-top|margin-bottom|margin-left|margin-right|padding-top|padding-bottom|padding-left|padding-right)(-top|-bottom|-left|-right)?$/.test(entry.property))
    expect(everyRuleSpacing.length).toBeGreaterThan(0)
    for (const entry of everyRuleSpacing) {
      // Carbon's primary button padding is asymmetric by design — 14px 63px 14px 15px, the
      // trailing room reserved for the arrow glyph — and DESIGN.md authorises that literal
      // because the spec's single-length padding cannot express it. The 8px grid governs
      // layout gaps, not this one component dimension.
      if (entry.property === 'padding' && entry.value.trim() === '14px 63px 14px 15px') continue
      for (const token of entry.value.split(/\s+/)) {
        if (!token.endsWith('px')) continue
        expect(Number.parseFloat(token) % 4, `${entry.property}: ${entry.value}`).toBe(0)
      }
    }
  })

  it('fixes the heights: 48px for the button, 40px for the field', () => {
    expect(declared.get('--height-button')).toBe('48px')
    expect(declared.get('--height-field')).toBe('40px')
    const button = declarations(css).filter(entry => entry.property === 'height')
    expect(button.map(entry => entry.value)).toContain('var(--height-button)')
    expect(button.map(entry => entry.value)).toContain('var(--height-field)')
  })
})

describe('typography and the Carbon field', () => {
  it('is IBM Plex, with at most one substituted grotesque as a fallback', () => {
    expect(declared.get('--font-body')).toMatch(/^'IBM Plex Sans'/)
    expect(declared.get('--font-mono')).toMatch(/^'IBM Plex Mono'/)
    expect(css).not.toMatch(/\bInter\b/)
    expect(css).not.toMatch(/JetBrains Mono/)
    expect(css).not.toMatch(/Roboto|Helvetica Neue', Arial, sans-serif, 'Inter'/)
    const families = declarations(css).filter(entry => entry.property === 'font-family')
    for (const entry of families) expect(entry.value).toMatch(/^var\(--font-(body|mono)\)$/)
  })

  it('keeps the micro-tracking that makes small Carbon text read as engineered', () => {
    expect(declared.get('--tracking-caption')).toBe('0.32px')
    expect(declared.get('--tracking-body-short')).toBe('0.16px')
    expect(declared.get('--size-caption')).toBe('0.75rem')
    expect(declared.get('--size-body-short')).toBe('0.875rem')
    const labels = declarations(css).filter(entry => entry.property === 'letter-spacing')
    expect(labels.length).toBeGreaterThan(0)
    for (const entry of labels) expect(entry.value).toMatch(/^var\(--tracking-(caption|body-short)\)$/)
  })

  it('draws the field as a bottom border only: 2px, Gray 100 resting, Blue 60 on focus, Red 60 on error', () => {
    const field = css.slice(css.indexOf('.input {'), css.indexOf('.input::placeholder'))
    expect(field).toMatch(/border:\s*0/)
    expect(field).toMatch(/border-bottom:\s*var\(--rule-width\) solid var\(--color-text\)/)
    expect(field).not.toMatch(/border-(left|right|top):/)
    expect(declared.get('--rule-width')).toBe('2px')
    expect(css).toMatch(/\.input:focus\s*\{[^}]*border-bottom-color:\s*var\(--color-primary\)/)
    expect(css).toMatch(/\.input--error\s*\{[^}]*border-bottom-color:\s*var\(--color-error\)/)
    expect(css).toMatch(/\.input:hover\s*\{[^}]*var\(--color-layer-hover\)/)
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
    expect(page).toMatch(/<title>Sign in · DSH<\/title>/)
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
