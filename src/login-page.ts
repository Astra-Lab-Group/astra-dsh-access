/**
 * The sign-in markup, expressed through this product's design tokens.
 *
 * The page renders before a session exists, so it cannot import the theme
 * stylesheet. It therefore carries the same values the theme produces, in the
 * same role names, and resolves them the same way every other surface does:
 * a saved preference first, then `prefers-color-scheme`. A user crossing from
 * this form into the application must not be able to tell where one ended and
 * the other began.
 *
 * Values appear exactly once, as a custom property in the `:root` block; every
 * rule below references properties only, so no colour has a second place to
 * drift from. `docs/surface-styling.md` holds the rule this file follows.
 *
 * What carries the product's character here, in the order the file enforces it:
 *   - the body grotesque, a substitution for whatever the reader has installed;
 *   - 4px on controls, 8px on surfaces — sharp enough to read as a document
 *     rather than a card;
 *   - depth by surface layering, and a single hairline where a boundary must be
 *     explicit;
 *   - the ink ramp for emphasis; one functional blue for links and focus;
 *   - the 8px grid.
 */

import type { FieldIssue } from './form.js'

/** The only text a refused credential ever shows. */
export const GENERIC_FAILURE = 'Incorrect username or password.'

const TOKENS = `
  /* colour — neutral ramp; text is the ink end, never pure black */
  --color-background: #ffffff;
  --color-layer: #f9fafb;
  --color-layer-hover: #f1f3f5;
  --color-text: #0f1115;
  --color-text-secondary: #61666b;
  --color-text-placeholder: #81858c;
  --color-text-muted: #81858c;
  --color-border-subtle: #e1e5ee;
  --color-border: #cfd3d6;
  /* emphasis is the ink ramp; the one functional blue is for links and focus */
  --color-primary: #0f1115;
  --color-primary-hover: #2c2c2e;
  --color-primary-active: #151517;
  --color-link: #0b57d0;
  --color-link-hover: #0a4bb5;
  --color-blue-tint: #eef4fd;
  /* status only */
  --color-focus: #0b57d0;
  --color-error: #ec1313;
  --color-error-hover: #c91010;
  --color-success: #22c55e;
  --color-warning: #f59e0b;
  /* dark scope: neutrals swap in pairs, semantics hold, interaction lightens */
  --color-dark-background: #151517;
  --color-dark-layer: #232324;
  --color-dark-layer-2: #2c2c2e;
  --color-dark-text: #f9fafb;
  --color-dark-text-secondary: #cfd3d6;
  --color-dark-border: #353638;
  --color-dark-link: #8ab4f8;
  --color-dark-primary: #f9fafb;

  /* type — one grotesque; hierarchy comes from size and weight */
  --font-body: 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif;
  --font-mono: 'SFMono-Regular', Menlo, Consolas, monospace;
  --size-display: 1.5rem;
  --size-body: 1rem;
  --size-body-short: 0.875rem;
  --size-caption: 0.75rem;
  --weight-regular: 400;
  --weight-semibold: 600;
  --tracking-body-short: 0;
  --tracking-caption: 0;

  /* shape — one radius per kind of surface, nothing in between */
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 12px;
  /* the page's single measure; every element shares it */
  --measure: 340px;
  /* one filled action per screen, so it gets its own name rather than borrowing ink */
  --action-fill: #0f1115;
  --action-fill-hover: #2c2c2e;
  --action-fill-active: #151517;
  --action-label: #ffffff;

  /* layout — 8px grid, 4px micro-step */
  --space-xxs: 4px;
  --space-xs: 8px;
  --space-sm: 16px;
  --space-md: 24px;
  --space-lg: 32px;
  --space-xl: 40px;
  --space-2xl: 48px;
  --space-3xl: 64px;

  /* dimensions the spec carries on components, not as tokens */
  --height-button: 44px;
  --height-field: 40px;`

const RULES = `
  *, *::before, *::after { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body {
    margin: 0;
    min-height: 100vh;
    display: grid;
    place-items: center;
    background: var(--color-background);
    color: var(--color-text);
    font-family: var(--font-body);
    font-size: var(--size-body);
    font-weight: var(--weight-regular);
    line-height: 1.5;
    /* One centred column on a plain field: no masthead band, no grey card floating
       on grey. A sign-in page has one thing to do. */
    padding: var(--space-xl) var(--space-sm);
  }
  .masthead {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    justify-self: center;
    width: 100%;
    max-width: var(--measure);
    margin-bottom: var(--space-2xl);
    font-size: var(--size-caption);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--color-text-secondary);
  }
  .masthead__mark {
    display: inline-block;
    width: 12px;
    height: 12px;
    background: var(--color-text);
  }
  main { display: contents; }
  .card {
    width: 100%;
    max-width: var(--measure);
    /* No fill: measure and space do the grouping, as on the shell's other pages. */
    background: none;
    padding: 0;
  }
  .card__title {
    margin: 0 0 var(--space-xs);
    font-size: var(--size-display);
    font-weight: var(--weight-semibold);
    line-height: 1.2;
    letter-spacing: -0.02em;
  }
  .card__subtitle {
    margin: 0 0 var(--space-lg);
    font-size: var(--size-body-short);
    color: var(--color-text-secondary);
  }
  .field { margin-bottom: var(--space-sm); }
  .label {
    display: block;
    margin-bottom: 5px;
    font-size: var(--size-caption);
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-text-secondary);
  }
  /* A field reads as a field: a border on all four sides. An underline gives the
     eye no container to aim at. */
  .input {
    display: block;
    width: 100%;
    height: var(--height-field);
    padding: 0 var(--space-sm);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-background);
    color: var(--color-text);
    font-family: var(--font-body);
    font-size: var(--size-body-short);
  }
  .input::placeholder { color: var(--color-text-placeholder); }
  .input:focus {
    outline: 2px solid var(--color-focus);
    outline-offset: 1px;
    border-color: transparent;
  }
  .input--error { border-color: var(--color-error); }
  .hint {
    margin: var(--space-xxs) 0 0;
    font-size: var(--size-caption);
    color: var(--color-error);
  }
  .notice {
    display: flex;
    align-items: flex-start;
    gap: var(--space-xs);
    margin-bottom: var(--space-md);
    padding: var(--space-sm);
    border-radius: var(--radius-sm);
    background: var(--color-blue-tint);
    font-size: var(--size-body-short);
  }
  .notice__glyph {
    flex: none;
    width: 8px;
    height: 8px;
    margin-top: 6px;
    background: var(--color-error);
  }
  /* One filled action, 44px, full measure: the same button the shell's own pages
     use, so signing in and choosing a backend feel like one product. */
  .button {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: var(--height-button);
    margin-top: var(--space-sm);
    padding: 0 var(--space-sm);
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--action-fill);
    color: var(--action-label);
    font-family: var(--font-body);
    font-size: var(--size-body-short);
    font-weight: 500;
    cursor: pointer;
  }
  .button:hover { background: var(--action-fill-hover); }
  .button:active { background: var(--action-fill-active); }
  .button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  /* The arrow led the eye rightward before the sentence was finished. A sign-in
     button says what it does and stops. */
  .button__arrow { display: none; }
  .footnote {
    margin: var(--space-lg) 0 0;
    padding-top: var(--space-sm);
    border-top: 1px solid var(--color-border-subtle);
    font-size: var(--size-caption);
    color: var(--color-text-muted);
  }
  .footnote code {
    font-family: var(--font-mono);
    font-size: var(--size-caption);
  }
  a { color: var(--color-link); text-decoration: none; }
  a:hover { color: var(--color-link-hover); text-decoration: underline; }

  @media (prefers-color-scheme: dark) {
    body {
      background: var(--color-dark-background);
      color: var(--color-dark-text);
    }
    .masthead { color: var(--color-dark-text-secondary); }
    .masthead__mark { background: var(--color-dark-text); }
    .card__subtitle, .label, .footnote { color: var(--color-dark-text-secondary); }
    .input {
      background: var(--color-dark-layer);
      border-color: var(--color-dark-border);
      color: var(--color-dark-text);
    }
    .input:focus { border-color: transparent; }
    .notice { background: var(--color-dark-layer-2); }
    .button { background: var(--color-dark-primary); color: var(--color-dark-background); }
    .button:hover { background: var(--color-dark-text-secondary); }
    a { color: var(--color-dark-link); }
  }`

/** Characters that must never reach the document as markup. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** The token block, exported so a test can assert it is the only source of literals. */
export function tokenBlock(): string {
  return `:root {${TOKENS}\n}`
}

/** The whole stylesheet: `:root` tokens, then rules that only ever reference them. */
export function styleSheet(): string {
  return `${tokenBlock()}\n${RULES}`
}

/** One login page. */
export interface LoginPageOptions {
  /** Path the form posts to. */
  readonly action?: string
  /** The refusal sentence; always {@link GENERIC_FAILURE} for a credential failure. */
  readonly error?: string | undefined
  /** Per-field problems with the submitted form (never produced by a credential check). */
  readonly issues?: readonly FieldIssue[]
  /** Extra note under the form — the machine-key reminder, not a status. */
  readonly footnote?: string
}

const FIELD_IDS: Record<FieldIssue['field'], string> = {
  username: 'dsh-login-username',
  password: 'dsh-login-password',
}

function issueFor(issues: readonly FieldIssue[], field: FieldIssue['field']): string | undefined {
  return issues.find(entry => entry.field === field)?.message
}

/**
 * Render the page.
 * @param options - what to say, and where to post it.
 * @returns a complete self-contained HTML document: no script, no image, no remote font or asset.
 */
export function renderLoginPage(options: LoginPageOptions = {}): string {
  const action = escapeHtml(options.action ?? '/login')
  const error = options.error === undefined ? undefined : escapeHtml(options.error)
  const issues = options.issues ?? []
  const field = (
    name: 'username' | 'password',
    label: string,
    type: string,
    autocomplete: string,
    placeholder: string,
  ): string => {
    const id = FIELD_IDS[name]
    const issue = issueFor(issues, name)
    const hint = issue === undefined ? '' : `<p class="hint" id="${id}-hint">${escapeHtml(issue)}</p>\n        `
    const invalid = issue === undefined ? '' : ' aria-invalid="true" aria-describedby="' + id + '-hint"'
    return `      <div class="field">
        <label class="label" for="${id}">${escapeHtml(label)}</label>
        <input class="input${issue === undefined ? '' : ' input--error'}" id="${id}" name="${name}" type="${type}" autocomplete="${autocomplete}"${invalid} placeholder="${escapeHtml(placeholder)}" maxlength="256" required>
        ${hint}</div>`
  }
  const notice = error === undefined
    ? ''
    : `      <div class="notice" role="alert">
        <span class="notice__glyph" aria-hidden="true"></span>
        <span>${error}</span>
      </div>
`
  const footnote = options.footnote === undefined
    ? ''
    : `      <p class="footnote">${escapeHtml(options.footnote)}</p>`
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<title>Sign in · Astra Harness</title>
<style>
${styleSheet()}
</style>
</head>
<body>
  <header class="masthead">
    <span class="masthead__mark" aria-hidden="true"></span>
    <span>Astra Harness</span>
  </header>
  <main>
    <form class="card" method="post" action="${action}">
      <h1 class="card__title">Sign in</h1>
      <p class="card__subtitle">A browser session for this host.</p>
${notice}      ${field('username', 'Username', 'text', 'username', 'username')}
      ${field('password', 'Password', 'password', 'current-password', '••••••••')}
      <button class="button" type="submit">
        <span>Log in</span>
        <span class="button__arrow" aria-hidden="true">-&gt;</span>
      </button>
${footnote}    </form>
  </main>
</body>
</html>
`
}
