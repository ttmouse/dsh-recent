/**
 * Screenshot the live GUI's 最近 column: the 置顶 area above the timeline.
 *   node scripts/probe-pinned-area.mjs <url> <outDir>
 */
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire('/Users/douba/Projects/dsh-drag/package.json')
const { chromium } = require('playwright')

const url = process.argv[2]
const outDir = process.argv[3] ?? '/tmp/dsh-recent-pinned'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
const errors = []
page.on('pageerror', e => errors.push(String(e.message).slice(0, 200)))
await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('[data-slot="sidebar.recent.section"]', { timeout: 45000 }).catch(() => {})
await page.waitForTimeout(4000)

const info = await page.evaluate(() => {
  const slot = document.querySelector('[data-slot="sidebar.recent.section"]')
  const pinned = document.querySelector('[data-slot="sidebar.pinned.section"]')
  const rows = [...(pinned?.querySelectorAll('[data-row-key^="session:]') ?? [])]
  return {
    hasSection: slot !== null,
    hasPinnedArea: pinned !== null,
    pinnedRowCount: rows.length,
    pinnedText: pinned?.innerText?.replace(/\n/g, ' | ').slice(0, 300),
    pinnedHeaderColor: pinned ? getComputedStyle(pinned.querySelector('div') ?? pinned).color : null,
    timelineRows: slot ? slot.querySelectorAll('ul:last-of-type > li').length : 0,
    pinnedBottom: pinned?.getBoundingClientRect()?.bottom ?? null,
  }
})
console.log(JSON.stringify({ info, errors }, null, 2))

const el = await page.$('[data-slot="sidebar.recent.section"]')
const wp = await page.$('[class*="_workspacePanel"], [class*="_sidebar"]')
const target = el ?? wp
if (target !== null && target !== undefined) {
  await target.screenshot({ path: `${outDir}/state.png` })
} else {
  await page.screenshot({ path: `${outDir}/state.png`, clip: { x: 0, y: 0, width: 340, height: 900 } })
}
await page.screenshot({ path: `${outDir}/full.png` })
await browser.close()
