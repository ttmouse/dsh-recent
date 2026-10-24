/**
 * AF2DDB6B6336-9: reproduce / verify the workspace fold under the shell's
 * official 「按工作区树」 (workspace-tree) grouping.
 *
 * Two questions this probe answers with one run against the live GUI:
 *
 * 1. Does opening the shell's 视图选项 menu (a button inside the section
 *    header) trip the plugin's header-collapse listener?
 * 2. In tree mode the shell renders group sections NESTED inside each other
 *    (a `role=group` div inside the parent's `_groupSection`); does the fold
 *    layer still see the real roots, keep its limit, and place its fold row?
 *
 *   node scripts/probe-tree-fold.mjs <token> [outPng]
 */
import { createRequire } from 'node:module'

const require = createRequire('/Users/douba/Projects/dsh-drag/package.json')
const { chromium } = require('playwright')

const token = process.argv[2]
const outPng = process.argv[3] ?? '/tmp/af9-tree-fold.png'
if (!token) throw new Error('usage: probe-tree-fold.mjs <token> [outPng]')

const SNAPSHOT = () => {
  const all = [...document.querySelectorAll('[class*="_groupSection"]')]
  const depthOf = el => {
    let depth = 0
    let node = el.parentElement
    while (node !== null) {
      if (node.className?.includes?.('_groupSection')) depth++
      node = node.parentElement
    }
    return depth
  }
  const keyOf = g => {
    for (const row of g.querySelectorAll('[data-row-key^="workspace:"]')) {
      if (row.closest('[class*="_groupSection"]') === g) return row.getAttribute('data-row-key')?.slice(10) ?? '?'
    }
    return '?'
  }
  const roots = all.filter(g => depthOf(g) === 0)
  const container = roots[0]?.parentElement
  const directRoots = container == null
    ? []
    : [...container.children].filter(c => c.className?.includes?.('_groupSection'))
  let store = null
  try { store = JSON.parse(localStorage.getItem('dsh.workspace.view.v5') ?? 'null')?.groupBy ?? null } catch { /* ignore */ }
  return {
    storeGroupBy: store,
    totalGroups: all.length,
    rootGroups: roots.length,
    directRootGroups: directRoots.length,
    nestedGroups: all.length - roots.length,
    foldRows: document.querySelectorAll('[data-dsh-recent-fold]').length,
    visibleRoots: roots.filter(g => g.style.display !== 'none').length,
    hiddenRoots: roots.filter(g => g.style.display === 'none').length,
    sectionCollapsed: document.querySelector('[data-dsh-recent-section]')?.getAttribute('data-dsh-recent-section') ?? 'no-header',
    visibleKeys: roots.filter(g => g.style.display !== 'none').slice(0, 12).map(g => ({
      key: keyOf(g),
      nested: g.querySelectorAll('[class*="_groupSection"]').length,
    })),
  }
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
await page.goto(`http://127.0.0.1:3080/?token=${token}`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('[data-slot="sidebar.recent.section"]', { timeout: 30_000 })
await page.waitForTimeout(3_000)

const before = await page.evaluate(SNAPSHOT)

// Question 1: does the shell's own header button trip the plugin's collapse?
const opened = await page.evaluate(() => {
  const header = document.querySelector('[class*="_sectionHeader"]')
  const btn = header == null ? undefined : [...header.querySelectorAll('button')]
    .find(b => ['视图选项', 'View options'].includes(b.getAttribute('aria-label') ?? ''))
  if (!(btn instanceof HTMLElement)) return 'no-view-options-button'
  btn.click()
  return 'opened'
})
await page.waitForTimeout(500)
const afterOpen = await page.evaluate(SNAPSHOT)

const menuPick = await page.evaluate(() => {
  const wanted = ['按工作区树', 'Workspace Tree']
  const items = [...document.querySelectorAll('[role="menuitem"], [role="menu"] *, li, button')]
  const target = items.find(el => wanted.includes((el.textContent ?? '').trim()))
  if (!(target instanceof HTMLElement)) return 'no-tree-item'
  target.click()
  return 'picked'
})
await page.waitForTimeout(2_500)
const afterPick = await page.evaluate(SNAPSHOT)

// If the menu click collapsed the section, bring it back so the fold itself is
// observable, and record whether that collapse was the plugin's doing.
let restored = 'not-needed'
if (afterPick.sectionCollapsed === 'true') {
  restored = await page.evaluate(() => {
    const header = document.querySelector('[data-dsh-recent-section]')
    if (!(header instanceof HTMLElement)) return 'no-header'
    header.click()
    return 'clicked-header'
  })
  await page.waitForTimeout(1_500)
}
const settled = await page.evaluate(SNAPSHOT)

console.log(JSON.stringify({
  opened, menuPick, restored,
  before, afterOpen, afterPick, settled,
}, null, 2))
await page.screenshot({ path: outPng, clip: { x: 0, y: 0, width: 340, height: 900 } })
console.log('screenshot:', outPng)
await browser.close()
