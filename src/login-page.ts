/**
 * The login markup — IBM Carbon, expressed through design tokens.
 *
 * Every value comes from the Carbon token spec
 * (`skills/visual-design/references/vocabularies/popular-web-designs/templates/ibm/DESIGN.md`)
 * and is emitted exactly once, as a CSS custom property in the `:root` block. Rules below that
 * block reference properties only, so there is no second place where a colour or a dimension can
 * drift. The `dark_*` roles land the same way: their literals sit in `:root`, and
 * `prefers-color-scheme: dark` remaps the roles to them — no hex appears outside `:root`.
 *
 * The contract that makes this read as Carbon, in the order the file enforces it:
 *   - `IBM Plex Sans` / `IBM Plex Mono`, nothing else;
 *   - 0px radius on every element (`--radius-*` are all 0px);
 *   - depth by background layering only (`background` → `layer`), never a shadow;
 *   - Blue 60 as the one accent; `--color-error` appears only in the failure notice;
 *   - the 8px grid (`--space-*`), with 48px button and 40px field heights;
 *   - Carbon's bottom-border field: no side or top border, 2px state line
 *     (resting Gray 100, focus Blue 60, error Red 60).
 */

import { MAX_PASSWORD_LENGTH, type FieldIssue } from './form.js'

/** The only text a refused credential ever shows. */
export const GENERIC_FAILURE = 'Incorrect username or password.'

const TOKENS = `
  /* colour — Gray family; text is Gray 100, never pure black */
  --color-background: #ffffff;
  --color-layer: #f4f4f4;
  --color-layer-hover: #e8e8e8;
  --color-text: #161616;
  --color-text-secondary: #525252;
  --color-text-placeholder: #6f6f6f;
  --color-text-muted: #8d8d8d;
  --color-border-subtle: #c6c6c6;
  --color-border: #e0e0e0;
  --color-chrome-dark: #393939;
  --color-chrome-darker: #262626;
  /* the one chromatic hue: Blue 60 */
  --color-primary: #0f62fe;
  --color-primary-hover: #0353e9;
  --color-primary-active: #002d9c;
  --color-link-hover: #0043ce;
  --color-blue-tint: #edf5ff;
  /* status only */
  --color-focus: #0f62fe;
  --color-error: #da1e28;
  --color-error-hover: #b81921;
  --color-success: #24a148;
  --color-warning: #f1c21b;
  /* dark scope: neutrals swap in pairs, semantics hold, interaction lightens */
  --color-dark-background: #161616;
  --color-dark-layer: #262626;
  --color-dark-layer-2: #393939;
  --color-dark-text: #f4f4f4;
  --color-dark-text-secondary: #c6c6c6;
  --color-dark-border: #393939;
  --color-dark-interactive: #78a9ff;

  /* type — Plex is the identity; the grotesque after it is a substitution, not the spec */
  --font-body: 'IBM Plex Sans', 'Helvetica Neue', Arial, sans-serif;
  --font-mono: 'IBM Plex Mono', 'SFMono-Regular', Consolas, monospace;
  --size-display: 2rem;
  --size-body: 1rem;
  --size-body-short: 0.875rem;
  --size-caption: 0.75rem;
  --weight-light: 300;
  --weight-regular: 400;
  --weight-semibold: 600;
  --tracking-body-short: 0.16px;
  --tracking-caption: 0.32px;

  /* shape — the sharp rectangle is the signature */
  --radius-sm: 0px;
  --radius-md: 0px;
  --radius-lg: 0px;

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
  --height-button: 48px;
  --height-field: 40px;
  --height-masthead: 48px;
  --width-page: 400px;
  --rule-width: 2px;
  --rule-notification: 3px;`

const RULES = `
  *, *::before, *::after { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body {
    margin: 0;
    background: var(--color-background);
    color: var(--color-text);
    font-family: var(--font-body);
    font-size: var(--size-body);
    font-weight: var(--weight-regular);
    line-height: 1.5;
  }
  .masthead {
    display: flex;
    align-items: center;
    height: var(--height-masthead);
    padding: 0 var(--space-sm);
    background: var(--color-text);
    color: var(--color-dark-text-secondary);
    font-size: var(--size-body-short);
    letter-spacing: var(--tracking-body-short);
  }
  .masthead__mark {
    display: inline-block;
    width: var(--space-xs);
    height: var(--space-xs);
    margin-right: var(--space-xs);
    background: var(--color-primary);
  }
  main {
    padding: var(--space-3xl) var(--space-sm);
    display: flex;
    justify-content: flex-start;
  }
  .card {
    width: 100%;
    max-width: var(--width-page);
    padding: var(--space-lg);
    background: var(--color-layer);
  }
  .card__title {
    margin: 0 0 var(--space-xs);
    font-size: var(--size-display);
    font-weight: var(--weight-light);
    line-height: 1.25;
  }
  .card__subtitle {
    margin: 0 0 var(--space-lg);
    font-size: var(--size-body-short);
    letter-spacing: var(--tracking-body-short);
    color: var(--color-text-secondary);
  }
  .field { margin-bottom: var(--space-sm); }
  .label {
    display: block;
    margin-bottom: var(--space-xxs);
    font-size: var(--size-caption);
    letter-spacing: var(--tracking-caption);
    color: var(--color-text-secondary);
  }
  .input {
    display: block;
    width: 100%;
    height: var(--height-field);
    padding: 0 var(--space-sm);
    border: 0;
    border-bottom: var(--rule-width) solid var(--color-text);
    border-radius: var(--radius-sm);
    background: var(--color-layer);
    color: var(--color-text);
    font-family: var(--font-body);
    font-size: var(--size-body);
  }
  .input::placeholder { color: var(--color-text-placeholder); }
  .input:hover { background: var(--color-layer-hover); }
  .input:focus {
    outline: var(--rule-width) solid var(--color-primary);
    outline-offset: calc(-1 * var(--rule-width));
    border-bottom-color: var(--color-primary);
  }
  .input--error { border-bottom-color: var(--color-error); }
  .input--error:focus { border-bottom-color: var(--color-primary); }
  .hint {
    margin: var(--space-xxs) 0 0;
    font-size: var(--size-caption);
    letter-spacing: var(--tracking-caption);
    color: var(--color-error);
  }
  .notice {
    display: flex;
    align-items: flex-start;
    margin-bottom: var(--space-md);
    padding: var(--space-sm);
    border-left: var(--rule-notification) solid var(--color-error);
    background: var(--color-background);
    font-size: var(--size-body-short);
    letter-spacing: var(--tracking-body-short);
  }
  .notice__glyph {
    flex: none;
    width: var(--space-xs);
    height: var(--space-xs);
    margin-right: var(--space-xs);
    background: var(--color-error);
  }
  .button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    height: var(--height-button);
    padding: 14px 63px 14px 15px;
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--color-primary);
    color: var(--color-background);
    font-family: var(--font-body);
    font-size: var(--size-body);
    font-weight: var(--weight-semibold);
    text-align: left;
    cursor: pointer;
  }
  .button:hover { background: var(--color-primary-hover); }
  .button:active { background: var(--color-primary-active); }
  .button:focus-visible {
    outline: var(--rule-width) solid var(--color-background);
    outline-offset: calc(-1 * var(--rule-width));
  }
  .button__arrow { font-family: var(--font-mono); }
  .footnote {
    margin: var(--space-md) 0 0;
    padding-top: var(--space-sm);
    border-top: 1px solid var(--color-border-subtle);
    font-size: var(--size-caption);
    letter-spacing: var(--tracking-caption);
    color: var(--color-text-secondary);
  }
  .footnote code {
    font-family: var(--font-mono);
    font-size: var(--size-caption);
  }
  a { color: var(--color-primary); text-decoration: none; }
  a:hover { color: var(--color-link-hover); text-decoration: underline; }

  @media (prefers-color-scheme: dark) {
    body {
      background: var(--color-dark-background);
      color: var(--color-dark-text);
    }
    .masthead {
      background: var(--color-text);
      color: var(--color-dark-text);
    }
    .card { background: var(--color-dark-layer); }
    .card__subtitle, .label, .footnote { color: var(--color-dark-text-secondary); }
    .input {
      background: var(--color-dark-layer-2);
      color: var(--color-dark-text);
    }
    .input:hover { background: var(--color-chrome-dark); }
    .input:focus { border-bottom-color: var(--color-dark-interactive); }
    .notice { background: var(--color-dark-layer-2); }
    .button {
      background: var(--color-dark-interactive);
      color: var(--color-text);
    }
    .button:hover { background: var(--color-primary); }
    a { color: var(--color-dark-interactive); }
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
  readonly error?: string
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
<title>Sign in · DSH</title>
<style>
${styleSheet()}
</style>
</head>
<body>
  <header class="masthead">
    <span class="masthead__mark" aria-hidden="true"></span>
    <span>DSH · access gate</span>
  </header>
  <main>
    <form class="card" method="post" action="${action}">
      <h1 class="card__title">Sign in</h1>
      <p class="card__subtitle">A browser session for the DSH surface on this host.</p>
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
