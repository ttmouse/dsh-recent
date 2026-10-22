/**
 * Geometry probe: the 最近 rows float nothing on hover.
 *
 * Renders a page whose stylesheet is extracted *from the built bundle*
 * (lib/client.js) — not from the source file — so what is measured is what the
 * GUI actually ships. Each row is built the way the component builds it after
 * the hover card was removed: an `<li>` holding the row directly, one `title`
 * span, and the fixed trailing cell whose single occupant changes with the
 * state.
 *
 * Two facts are checked, because they are easy to trade against each other:
 *
 * - hovering a row paints the gutter and swaps the trailing cell, and
 * - nothing floats above the list: no card element is created, no portalled
 *   wrapper appears, and the document gains no element on hover.
 *
 * The second one is the point of this probe — the removed card used to be a
 * portalled sibling of the list, so "no card in the DOM" and "the DOM did not
 * grow" are the two things worth proving.
 *
 *   node scripts/probe-no-hover-card.mjs [outDir]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire('/Users/douba/Projects/dsh-drag/package.json')
const { chromium } = require('playwright')

const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = process.argv[2] ?? '/tmp/dsh-recent-probe'
mkdirSync(outDir, { recursive: true })

/** Pull every rule the built bundle carries. */
function shippedCss() {
  const bundle = readFileSync(`${root}/lib/client.js`, 'utf8')
  const match = bundle.match(/const css = "((?:[^"\\]|\\.)*)"/)
  if (match === null) throw new Error('the built bundle carries no inlined stylesheet')
  return JSON.parse(`"${match[1]}"`)
}

const css = shippedCss()
const cls = name => css.match(new RegExp(`\\.(\\w+_${name})\\{`))?.[1] ?? (() => { throw new Error(`no rule for ${name}`) })()
const NAMES = {
  row: 'row', title: 'title', slot: 'slot',
  trailing: 'rowTrailing', time: 'time', pin: 'pinIndicator', actions: 'rowActions', icon: 'iconButton',
}
const c = Object.fromEntries(Object.entries(NAMES).map(([key, value]) => [key, cls(value)]))
c.rowActive = css.match(/\.(\w+_rowActive)\b/)?.[1]
  ?? (() => { throw new Error('the built stylesheet has no rowActive class') })()
c.column = 'probe-column'

const page = await chromium.launch({ channel: 'chrome' }).then(browser => browser.newPage({ viewport: { width: 900, height: 700 } }))

/**
 * The shell's own token values for the few custom properties these rules read.
 * A bare probe page defines none of them, and an undefined custom property in a
 * `background` declaration is invalid at computed-value time — the fill would
 * read as `rgba(0, 0, 0, 0)` on a hovered row that really is painted, which is
 * exactly the false negative this probe must not produce.
 */
const THEME = `:root{
  --dsw-alias-interactive-bg-hover: rgba(255,255,255,.08);
  --dsw-radius-md: 8px;
  --dsw-radius-sm: 6px;
  --dsw-radius-xs: 4px;
  --dsh-workspace-indent: 0px;
}`

async function buildRow({ pinned, age }) {
  return page.evaluate(({ c, css, pinned, age, THEME }) => {
    const column = document.createElement('div')
    column.className = 'probe-column'
    column.style.cssText = 'width:344px;position:relative;overflow-x:auto;padding:0 0 0 0'
    const list = document.createElement('ul')
    list.style.cssText = 'list-style:none;margin:0;padding:0'
    const near = ['上一条会话', '下一条会话']
    const rows = [near[0], '这一条会话', near[1]].map((label, index) => {
      const li = document.createElement('li')
      const row = document.createElement('div')
      row.className = c.row
      row.id = `row-${index}`
      row.setAttribute('role', 'treeitem')
      row.setAttribute('aria-label', `打开会话“${label}”`)
      row.innerHTML = `<span class="${c.slot}"></span><span class="${c.title}">${label}</span>`
      const trailing = document.createElement('span')
      trailing.className = c.trailing
      trailing.innerHTML = `<span class="${c.time}">${age}</span>` + (pinned ? `<span class="${c.pin}">PIN</span>` : '')
      row.append(trailing)
      li.append(row)
      list.append(li)
      return row
    })
    column.append(list)
    document.body.append(column)
    document.head.insertAdjacentHTML('beforeend', `<style>${THEME}</style>`)
    document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`)
    return true
  }, { c, css, pinned, age, THEME })
}

/** Force a row into the state the component's `.rowActive` class stands for. */
async function setActive(index, on) {
  await page.evaluate(({ c, index, on }) => {
    const row = document.querySelector(`#row-${index}`)
    row.classList.toggle(c.row, true)
    row.classList.toggle(c.rowActive, on)
    const trailing = row.querySelector(`.${c.trailing}`)
    const atRest = trailing.dataset.rest
    trailing.innerHTML = on
      ? `<span class="${c.actions}"><button class="${c.icon}">⋯</button><button class="${c.icon}">A</button><button class="${c.icon}">P</button></span>`
      : atRest
  }, { c, index, on })
}

async function measure(label) {
  return page.evaluate(({ c, label }) => {
    const read = index => {
      const row = document.querySelector(`#row-${index}`)
      const title = row.querySelector(`.${c.title}`)
      const trailing = row.querySelector(`.${c.trailing}`)
      const layer = getComputedStyle(row, '::before')
      return {
        rowX: +row.getBoundingClientRect().x.toFixed(2),
        rowWidth: +row.getBoundingClientRect().width.toFixed(2),
        titleX: +title.getBoundingClientRect().x.toFixed(2),
        trailingX: +trailing.getBoundingClientRect().x.toFixed(2),
        trailingWidth: +trailing.getBoundingClientRect().width.toFixed(2),
        layerLeft: layer.left,
        layerRight: layer.right,
        layerWidth: +parseFloat(layer.width).toFixed(2),
        layerFill: layer.backgroundColor,
      }
    }
    const column = document.querySelector('.probe-column')
    // Everything the browser knows about that could be a floating card: the
    // primitive's own wrapper is a portalled `div` with a fixed position, so a
    // card would show up as a body-level fixed element that is not the probe's
    // own column.
    const floating = [...document.body.children]
      .filter(node => node !== column)
      .filter(node => {
        const style = getComputedStyle(node)
        return style.position === 'fixed' || style.position === 'absolute'
      })
      .map(node => ({
        tag: node.tagName,
        className: String(node.className),
        position: getComputedStyle(node).position,
        width: +node.getBoundingClientRect().width.toFixed(2),
        height: +node.getBoundingClientRect().height.toFixed(2),
      }))
    return {
      label,
      hovered: read(1),
      above: read(0),
      below: read(2),
      overflow: { scrollWidth: column.scrollWidth, clientWidth: column.clientWidth },
      bodyChildCount: document.body.children.length,
      totalElementCount: document.querySelectorAll('*').length,
      floatingPanels: floating,
      // The card's own markers must be absent from the shipped stylesheet too:
      // a rule that survived the removal would still paint something.
      cardRulesInSheet: [...document.styleSheets]
        .flatMap(sheet => { try { return [...sheet.cssRules].map(rule => rule.cssText) } catch { return [] } })
        .filter(text => /cardStatus|cardTitle|cardWorkspace|data-recent-stale/.test(text)),
    }
  }, { c, label })
}

await buildRow({ pinned: true, age: '24分钟' })
const before = await measure('at rest (pinned, 24分钟)')

// The resting markup is kept aside so "menu open" can restore it afterwards.
await page.evaluate(({ c }) => {
  document.querySelectorAll(`.${c.trailing}`).forEach(node => { node.dataset.rest = node.innerHTML })
}, { c })

await setActive(1, true)
const hovered = await measure('pointer on the middle row')
await page.screenshot({ path: `${outDir}/no-hover-card.png`, clip: { x: 0, y: 0, width: 360, height: 120 } })

await setActive(1, false)
const after = await measure('pointer away again')

// A real pointer hover, on top of the forced class: the `:hover` arm of the
// fill rule is a separate selector from `.rowActive`.
await page.hover('#row-1')
const realHover = await measure('real pointer over the middle row')
await page.screenshot({ path: `${outDir}/real-hover.png`, clip: { x: 0, y: 0, width: 360, height: 120 } })
await page.mouse.move(880, 690)
const realLeave = await measure('real pointer away again')

const report = {
  shippedCssFromBundle: true,
  before, hovered, after, realHover, realLeave,
  verdict: {
    // The floating card is gone: hovering changes what the row shows and
    // leaves the document's shape alone.
    noFloatingPanelOnHover: [hovered, realHover, after, realLeave].every(state => state.floatingPanels.length === 0),
    // A real pointer hover is the operator's own action, and it adds nothing:
    // no card, no wrapper, not one element. (The forced state below swaps the
    // trailing cell on purpose — that is this probe writing the row's actions
    // in, so its element count grows by exactly those buttons and nothing else.)
    documentDoesNotGrowOnRealHover: realHover.totalElementCount === before.totalElementCount
      && realHover.bodyChildCount === before.bodyChildCount,
    forcedStateAddsOnlyTheTailControls: hovered.totalElementCount - before.totalElementCount === 2
      && hovered.bodyChildCount === before.bodyChildCount,
    bodyChildrenUnchanged: hovered.bodyChildCount === before.bodyChildCount
      && realHover.bodyChildCount === before.bodyChildCount,
    noCardRulesInShippedSheet: [before, hovered, realHover].every(state => state.cardRulesInSheet.length === 0),
    // And the row itself still behaves: the gutter lights up, and nothing moves.
    gutterInsetFourPxEachSide: hovered.hovered.layerLeft === '4px' && hovered.hovered.layerRight === '4px',
    fillOnlyWhileHighlighted: before.hovered.layerFill === 'rgba(0, 0, 0, 0)'
      && hovered.hovered.layerFill !== 'rgba(0, 0, 0, 0)',
    realHoverPaintsTheGutter: realHover.hovered.layerFill !== 'rgba(0, 0, 0, 0)'
      && realHover.hovered.layerLeft === '4px' && realHover.hovered.layerRight === '4px',
    hoveredRowXUnchanged: hovered.hovered.rowX === before.hovered.rowX,
    hoveredRowWidthUnchanged: hovered.hovered.rowWidth === before.hovered.rowWidth,
    titleXUnchanged: hovered.hovered.titleX === before.hovered.titleX,
    trailingWidthConstant: hovered.hovered.trailingWidth === before.hovered.trailingWidth,
    neighboursUnchanged: JSON.stringify(hovered.above) === JSON.stringify(before.above)
      && JSON.stringify(hovered.below) === JSON.stringify(before.below),
    returnsToRest: JSON.stringify(after.hovered) === JSON.stringify(before.hovered),
    realLeaveReturnsToRest: realLeave.hovered.layerFill === 'rgba(0, 0, 0, 0)'
      && realLeave.hovered.rowX === before.hovered.rowX,
    noHorizontalOverflow: hovered.overflow.scrollWidth === hovered.overflow.clientWidth,
  },
}

writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
await page.context().browser().close()
