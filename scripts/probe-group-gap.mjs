/**
 * Geometry probe for the running → idle break in the 最近 timeline.
 *
 * The break lives on the first idle row's `li` (`.groupGap`), so the visible
 * gap is the margin between two rows whose fills span their full height. This
 * probe renders the column twice — once with the shipped 10px value, once with
 * the 4px value this round ships — using the stylesheet extracted from the
 * built bundle (lib/client.js), so what is measured and pictured is what the
 * GUI actually serves.
 *
 * Reports the gap between the last running row and the first idle row in both
 * panes, plus the row geometry both panes share (44px, same box), and writes
 * the before/after figure under screenshots/.
 *
 *   node scripts/probe-group-gap.mjs [outDir]
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire('/Users/douba/Projects/dsh-drag/package.json')
const { chromium } = require('playwright')

const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = process.argv[2] ?? '/tmp/dsh-recent-gap'
mkdirSync(outDir, { recursive: true })

/** The stylesheet the built bundle carries, plus the class names it hashes. */
function shipped() {
  const bundle = readFileSync(`${root}/lib/client.js`, 'utf8')
  const match = bundle.match(/const css = "((?:[^"\\]|\\.)*)"/)
  if (match === null) throw new Error('the built bundle carries no inlined stylesheet')
  const css = JSON.parse(`"${match[1]}"`)
  const cls = (name) => {
    const found = css.match(new RegExp(`\\.(\\w+_${name})\\{`))?.[1]
    if (found === undefined) throw new Error(`no rule for .${name}`)
    return found
  }
  // `rowCurrent` / `rowActive` are only ever written in compound selectors, so
  // they have no bare rule for the lookup above — resolve them by name.
  const written = (name) => {
    const found = css.match(new RegExp(`\\.(\\w+_${name})\\b`))?.[1]
    if (found === undefined) throw new Error(`no class .${name} in the bundle`)
    return found
  }
  return { css, cls, written }
}

const { css, cls, written } = shipped()
const c = {
  list: cls('list'),
  row: cls('row'),
  title: cls('title'),
  workspace: cls('workspace'),
  slot: cls('slot'),
  trailing: cls('rowTrailing'),
  time: cls('time'),
  groupGap: cls('groupGap'),
  rowCurrent: written('rowCurrent'),
  rowActive: written('rowActive'),
}

/** The light sidebar's own token values, so the figure reads as the column. */
const THEME = `:root{
  --dsw-specific-sidebar-fill: #f9fafb;
  --dsw-alias-label-primary: #0f1115;
  --dsw-alias-label-tertiary: #81858c;
  --dsw-alias-label-caption: #adb2b8;
  --dsw-alias-interactive-bg-hover: rgba(38, 49, 72, 0.06);
  --dsw-radius-md: 12px;
  --dsw-radius-sm: 8px;
  --dsw-radius-xs: 4px;
  --dsh-workspace-indent: 0px;
}`

/** The ongoing state dot: the shell's 14px spinner track and arc, frozen. */
const SPINNER = `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" style="display:block">
  <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-opacity=".28" stroke-width="2.4"/>
  <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2.4"
          stroke-linecap="round" stroke-dasharray="20 40" transform="rotate(-90 12 12)"/>
</svg>`

/**
 * One pane: a sidebar column holding the running block and the idle rows.
 * @param options.gap - the running → idle margin the pane shows.
 * @param options.caption - the pane's own label.
 */
function pane({ caption }) {
  const row = ({ title, workspace, age, running, current, active }) => `
    <li ${active ? `class="${c.groupGap}"` : ''}>
      <div class="${c.row}${current ? ` ${c.rowCurrent}` : ''}${active ? ` ${c.rowActive}` : ''}" data-workspace>
        <span class="${c.slot}">${running ? SPINNER : ''}</span>
        <span class="${c.title}">${title}</span>
        <span class="${c.trailing}"><span class="${c.time}">${age}</span></span>
        <span class="${c.workspace}">${workspace}</span>
      </div>
    </li>`
  return `
  <section class="pane">
    <p class="caption">${caption}</p>
    <div class="card">
      <ul class="${c.list}" style="margin-top:0">
        ${row({ title: '记忆中枢 #B10391', workspace: '记忆中枢', age: '', running: true })}
        ${row({ title: '按对话状态新增视图', workspace: 'dsh-recent', age: '', running: true, current: true })}
        ${row({ title: '梳理本地 DSH 插件分…', workspace: 'dsh-taskboard', age: '6小时', active: true })}
        ${row({ title: 'Greeting and simple …', workspace: 'renheng', age: '1天' })}
      </ul>
    </div>
  </section>`
}

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8">
<style>${THEME}</style><style>${css}</style>
<style>
  html, body { margin: 0; background: #f9fafb; }
  body {
    box-sizing: border-box;
    padding: 20px 26px 26px;
    font-family: -apple-system, "SF Pro Text", "PingFang SC", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  h1 { margin: 0 0 16px; font-size: 17px; font-weight: 600; color: #0f1115; }
  .panes { display: flex; gap: 20px; align-items: flex-start; }
  .pane { width: 344px; }
  .caption { margin: 0 0 8px 2px; font-size: 12px; line-height: 18px; color: #6b7078; }
  .card { border-radius: 14px; padding: 6px 0 10px; background: var(--dsw-specific-sidebar-fill); }
  .card > ul { padding: 0; }
  .card > ul > li { list-style: none; }
</style></head><body>
<h1>运行中 → 空闲：两组之间的间距</h1>
<div class="panes">
  ${pane({ caption: '改前 · 10px（比栏目里任何分组都宽）' })}
  ${pane({ caption: '改后 · 4px（与工作区分组、按状态行距同一档）' })}
</div>
</body></html>`

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 780, height: 316 }, deviceScaleFactor: 2 })
await page.setContent(html, { waitUntil: 'load' })

// The shipped `.groupGap` is 4px; the left pane shows the value it replaced.
await page.addStyleTag({ content: `.pane:first-of-type li.${c.groupGap} { margin-top: 10px !important; }` })

const report = await page.evaluate(({ c }) => {
  const read = (paneIndex) => {
    const rows = [...document.querySelectorAll('.pane')[paneIndex].querySelectorAll(`.${c.row}`)]
    const box = (row) => row.getBoundingClientRect()
    return {
      rows: rows.map((row) => ({ top: +box(row).top.toFixed(2), bottom: +box(row).bottom.toFixed(2), height: +box(row).height.toFixed(2) })),
      runningToIdleGap: +(box(rows[2]).top - box(rows[1]).bottom).toFixed(2),
      idleRowGap: +(box(rows[3]).top - box(rows[2]).bottom).toFixed(2),
    }
  }
  return { before: read(0), after: read(1) }
}, { c })

console.log(JSON.stringify(report, null, 2))
await page.screenshot({ path: `${outDir}/running-idle-gap.png` })
await page.screenshot({ path: `${root}/screenshots/2026-11-29-running-idle-gap.png` })
await browser.close()
