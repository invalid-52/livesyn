import { expect, test, type Page, type Locator } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'

function button(page: Page, name: string | RegExp) {
  return page.getByRole('button', { name, exact: typeof name === 'string' })
}

const editor = (page: Page) => page.locator('.cm-content')
const preview = (page: Page) => page.locator('article .ls-paper-body')

async function write(page: Page, text: string) {
  await editor(page).focus()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(text)
}

async function download(page: Page, control: Locator) {
  const [file] = await Promise.all([page.waitForEvent('download'), control.click()])
  expect(await file.failure()).toBeNull()
  return readFile(await file.path())
}

const errors = new WeakMap<Page, string[]>()
test.beforeEach(({ page }) => {
  const issues: string[] = []
  errors.set(page, issues)
  page.on('pageerror', (error) => issues.push(error.message))
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + new URL(r.url()).pathname)
  })
})
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([])
})

for (const width of [320, 375, 390, 768, 1024, 1280, 1440, 1920]) {
  test('landing, navigation and preview at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: width <= 768 ? 812 : 950 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await expect(page.locator('.ls-hero-figure img')).toBeVisible()
    await expect
      .poll(() =>
        page.locator('.ls-hero-figure img').evaluate((el) => (el as HTMLImageElement).naturalWidth)
      )
      .toBeGreaterThan(0)
    await page.getByLabel('Interactive Markdown sample input').fill('# Live notes')
    await expect(page.locator('.ls-demo-sheet h1')).toHaveText('Live notes')
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    expect(await overflow()).toBe(0)
    await button(page, /Start writing/).click()
    await expect(editor(page)).toBeVisible()
    await write(page, '# Welcome\n\n**Live** preview')
    if (width <= 768) await button(page, 'Preview').click()
    await expect(preview(page).locator('strong')).toHaveText('Live')
    await expect(preview(page)).toBeVisible()
    expect(await overflow()).toBe(0)
    await button(page, 'Export').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await overflow()).toBe(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    if (width <= 768) {
      await button(page, 'AI').click()
      await expect(page.locator('.ls-pane-mobile-ai')).toContainText('Synapse AI')
      await button(page, 'Edit').click()
      await expect(editor(page)).toContainText('Welcome')
    }
  })
}

test('editor controls, split sizing, keyboard, palette, save and reload', async ({ page }) => {
  await page.goto('/studio')
  await write(page, 'Hello')
  await page.keyboard.press('ControlOrMeta+a')
  await page.getByTitle('Bold', { exact: true }).first().click()
  await expect(preview(page).locator('strong')).toHaveText('Hello')
  await editor(page).focus()
  await page.keyboard.press('ControlOrMeta+End')
  await page.getByTitle('Table Builder').click()
  await button(page, 'Insert Table').click()
  await expect(preview(page).locator('table')).toBeVisible()
  await button(page, 'Edit').click()
  await expect(preview(page)).toBeHidden()
  await button(page, 'Preview').click()
  await expect(editor(page)).toBeHidden()
  await button(page, 'Split').click()
  await page.getByRole('separator', { name: 'Editor width' }).press('ArrowLeft')
  await expect(page.getByRole('separator', { name: 'Editor width' })).toHaveAttribute(
    'aria-valuenow',
    '46'
  )
  await page.getByTitle('Focus mode').click()
  await expect(page.locator('.ls-focus-mode')).toBeVisible()
  await page.getByTitle('Focus mode').click()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByLabel('Command search')).toBeFocused()
  await page.keyboard.press('Escape')
  await page.getByLabel('Document title').fill('Notes.md')
  await page.keyboard.press('ControlOrMeta+s')
  await expect(page.getByText(/Saved snapshot locally/)).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Document title')).toHaveValue('Notes.md')
  await expect(preview(page).locator('strong')).toHaveText('Hello')
})

test('Mermaid, charts, equations, outline, synchronized scrolling and diagram downloads', async ({
  page,
}) => {
  await page.goto('/studio')
  for (const selector of ['.ls-mermaid-host svg', '.ls-chart-host svg', '.katex', 'table']) {
    await expect(preview(page).locator(selector).first()).toBeVisible()
  }
  await expect(preview(page).locator('.ls-viz-error')).toHaveCount(0)
  for (const format of ['SVG', 'PNG']) {
    const content = await download(page, button(page, 'Save ' + format).first())
    expect(content.length).toBeGreaterThan(500)
    expect(format === 'SVG' ? content.toString().includes('<svg') : content[0] === 137).toBe(true)
  }
  await button(page, 'Outline').click()
  await button(page, /Next steps/i).click()
  await expect
    .poll(() => page.locator('.cm-scroller').evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0)
  await expect
    .poll(() => page.locator('.ls-preview-scroll').evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0)
})

test('import, style settings, transforms, TimeLens, autosave, backup and deletion', async ({
  page,
}) => {
  await page.goto('/studio')
  await page.locator('input[accept=".md,.markdown,.txt"]').setInputFiles({
    name: 'Trial.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Trial\n\nSeed and `Seed`'),
  })
  await expect(preview(page).locator('h1')).toHaveText('Trial')
  await button(page, 'StyleForge').click()
  await page.getByLabel('Document theme').selectOption('academic')
  await page.getByLabel('Typeface').selectOption('mono')
  await expect(page.locator('.ls-preview-stage')).toHaveCSS('--doc-font', /DM Mono/)
  await button(page, 'History').click()
  await button(page, 'Save Snapshot').click()
  await expect(page.locator('.ls-rev-item')).toHaveCount(1)
  await button(page, 'Transform').click()
  await page.locator('#pt-find').fill('Seed')
  await page.locator('#pt-replace').fill('Leaf')
  await button(page, /replace all/i).click()
  await expect(preview(page).locator('p')).toHaveText('Leaf and Seed')
  await button(page, 'History').click()
  await page.locator('.ls-rev-item').last().click()
  await button(page, 'Restore as Revision').click()
  await expect(preview(page).locator('p')).toHaveText('Seed and Seed')
  await button(page, 'Toggle right inspector').click()
  await write(page, '# Persist me')
  await button(page, 'New document').click()
  await page.locator('.ls-doc-select').filter({ hasText: 'Trial.md' }).click()
  await expect(preview(page).locator('h1')).toHaveText('Persist me')
  await expect(page.locator('.ls-save-pill')).toHaveText('Saved locally')
  await page.reload()
  await expect(preview(page).locator('h1')).toHaveText('Persist me')
  const backup = await download(page, button(page, 'Backup'))
  expect(backup.toString()).toContain('Persist me')
  await button(page, 'Delete Trial.md').click()
  await expect(page.locator('.ls-doc-select').filter({ hasText: 'Trial.md' })).toHaveCount(0)
  await page
    .getByLabel('Restore JSON Backup')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backup })
  await expect(page.locator('.ls-doc-select').filter({ hasText: 'Trial.md' })).toHaveCount(1)
})

test('Markdown, text, HTML, Word, clipboard and print output', async ({ page }) => {
  await page.goto('/studio')
  await write(page, '# Title\n\n**Proof**')
  await expect(preview(page).locator('strong')).toHaveText('Proof')
  await button(page, 'Export').click()
  const dialog = page.getByRole('dialog')
  for (const [name, expected] of [
    ['Markdown (.md)', '**Proof**'],
    ['Plain Text (.txt)', 'Proof'],
    ['Standalone HTML', '<strong>Proof</strong>'],
    ['Word (.docx)', 'PK'],
  ]) {
    const file = await download(page, dialog.getByRole('button').filter({ hasText: name }))
    expect(file.toString()).toContain(expected)
  }
  await button(page, /Copy Sanitized HTML/i).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    '<strong>Proof</strong>'
  )
  await button(page, /Copy Markdown Source/i).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('**Proof**')
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.print = 'called'
    }
  })
  await button(page, /Print \/ Save PDF/i).click()
  await expect(page.locator('body')).toHaveAttribute('data-print', 'called')
  await page.emulateMedia({ media: 'print' })
  await expect(preview(page)).toBeVisible()
  expect((await page.pdf()).length).toBeGreaterThan(1000)
})

test('editing remains available without AI', async ({ page }) => {
  await page.route('**/api/ai', (route) => route.fulfill({ json: { configured: false } }))
  await page.goto('/studio')
  await button(page, 'Synapse AI').click()
  await expect(page.locator('.ls-rail-right')).toContainText(/unavailable|not configured|disabled/i)
  await write(page, '# Offline draft')
  await expect(preview(page).locator('h1')).toHaveText('Offline draft')
})

test('consent and review for a single selection', async ({ page }) => {
  if (!process.env.LIVESYN_LIVE_AI) {
    await page.route('**/api/ai', (route) =>
      route.fulfill({
        json:
          route.request().method() === 'GET'
            ? { configured: true, model: 'test', providerHost: 'mock.invalid', maxInputChars: 2000 }
            : { result: 'The birds are singing.' },
      })
    )
  }
  await page.goto('/studio')
  await write(page, '# Unchanged\n\nThe birds is singing.')
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Shift+Home')
  await button(page, 'Synapse AI').click()
  await page.getByLabel('Action', { exact: true }).selectOption('fix_grammar')
  await button(page, 'Run Synapse AI').click()
  await expect(page.locator('.ls-consent-preview')).toHaveText('The birds is singing.')
  await button(page, 'Send & Review').click()
  await expect(page.locator('.ls-diff-add-block').first()).toContainText(/birds are/i, {
    timeout: 35000,
  })
  await button(page, 'Reject').first().click()
  await expect(editor(page)).toContainText('birds is')
  await button(page, 'Accept').first().click()
  await button(page, 'Apply Accepted').click()
  await expect(preview(page).locator('p')).toContainText('birds are')
  await expect(preview(page).locator('h1')).toHaveText('Unchanged')
})

test('automated WCAG checks on landing and studio', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1').first()).toBeVisible()
  for (const state of ['landing', 'workspace', 'dark']) {
    if (state === 'workspace') {
      await button(page, /Explore the studio/).click()
      await expect(editor(page)).toBeVisible()
    }
    if (state === 'dark') await page.getByTitle('Toggle app theme').click()
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => {}))
      )
    })
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      result.violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)]),
      state
    ).toEqual([])
  }
})

test('theme export and import, selection transform, HTML conversion and ZIP contents', async ({
  page,
}) => {
  await page.goto('/studio')
  await write(page, 'field notes')
  await page.keyboard.press('ControlOrMeta+a')
  await button(page, 'StyleForge').click()
  const theme = await download(page, button(page, /Export JSON/))
  await page
    .locator('.ls-rail-right input[type="file"]')
    .setInputFiles({ name: 'theme.json', mimeType: 'application/json', buffer: theme })
  await expect(page.getByLabel('Document theme').locator('option')).toHaveCount(7)
  await button(page, 'Transform').click()
  await button(page, 'UPPER').click()
  await expect(preview(page).locator('p')).toHaveText('FIELD NOTES')
  await page
    .getByLabel('HTML to convert to Markdown')
    .fill('<h2>Imported</h2><p>Hello <strong>reader</strong></p>')
  await button(page, 'Convert HTML').click()
  await expect(preview(page).locator('h2')).toHaveText('Imported')
  await expect(preview(page).locator('strong')).toHaveText('reader')
  const downloaded = page.waitForEvent('download')
  await page.getByLabel('Bulk ZIP files').setInputFiles([
    { name: 'one.md', mimeType: 'text/markdown', buffer: Buffer.from('# First') },
    { name: 'two.md', mimeType: 'text/markdown', buffer: Buffer.from('# Second') },
  ])
  const zip = await (
    await import('jszip')
  ).default.loadAsync(await readFile(await (await downloaded).path()))
  expect(Object.keys(zip.files).sort()).toEqual(['one.html', 'one.txt', 'two.html', 'two.txt'])
  expect(await zip.file('two.txt')?.async('string')).toContain('Second')
})

test('command search, templates and document navigation', async ({ page }) => {
  await page.goto('/studio')
  await button(page, 'Templates').click()
  await page
    .locator('.ls-template-card')
    .filter({ hasText: 'Research Notes' })
    .getByRole('button')
    .click()
  await expect(preview(page).locator('h1')).toContainText('Research Synthesis')
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByLabel('Command search').fill('Untitled.md')
  await page.keyboard.press('Enter')
  await expect(preview(page).locator('h1')).toContainText('The art of writing')
  await expect(page.locator('.cm-line span').first()).toBeVisible()
  await editor(page).focus()
  await page.keyboard.press('ControlOrMeta+f')
  await expect(page.locator('.cm-search')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-search')).toHaveCount(0)
})
