/**
 * The 最近 section's row geometry, asserted against the *shipped* stylesheet.
 *
 * Two requirements meet on one row, and they have to be satisfied by different
 * layers:
 *
 * - the pointer's row shows a 4px gutter on each side, so it reads as a card
 *   floating over the list rather than as a full-bleed band; and
 * - nothing about the row moves. Its box, its width, the title's inline start
 *   and the trailing cell measure identically at rest, on hover, and with the
 *   row's menu open.
 *
 * Insetting the row's *box* would satisfy the first and break the second — the
 * box is the layout of the text inside it, so the title steps sideways and,
 * being layout, dropping the transition only removes the slide, not the jump.
 * The gutter therefore lives on the fill's own layer (`.row::before`), which
 * insets the paint without touching layout.
 *
 * Read from `src/client/RecentSessions.module.css` rather than from a rendered
 * DOM: the geometry is the deliverable, the class names are hashed by the
 * bundler, and jsdom computes no layout — a rendering test could only restate
 * the JSX, not measure the box. The rendered geometry (including the layer's
 * inset) is measured separately by scripts/probe-row-hover.mjs.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(
  fileURLToPath(new URL('../src/client/RecentSessions.module.css', import.meta.url)),
  'utf8',
)

const tsx = readFileSync(
  fileURLToPath(new URL('../src/client/RecentSessions.tsx', import.meta.url)),
  'utf8',
)

const fold = readFileSync(
  fileURLToPath(new URL('../src/client/workspaceFold.ts', import.meta.url)),
  'utf8',
)

/**
 * The declarations of one rule, by exact selector text.
 * @param selector - the selector line, as written in the stylesheet.
 * @returns the rule body, or undefined when no such rule exists.
 */
function ruleBody(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`))?.[1]
}

/** The hovered row's own class, which the component writes while the pointer is on it. */
const ACTIVE = '.rowActive'

/** The trailing cell: the age, the pin marker, and the row's actions all live in it. */
const TRAILING = '.rowTrailing'

/** The fill's own layer — the only thing about a row a hover is allowed to change. */
const LAYER = '.row::before'

describe('recent row status', () => {
  it('matches shell precedence and leaves idle rows to the leading-slot owner', () => {
    const state = tsx.slice(tsx.indexOf('export function rowState'), tsx.indexOf('export function statusLabel'))
    expect(state.indexOf("return 'warning'")).toBeLessThan(state.indexOf("return 'ongoing'"))
    expect(state.indexOf("return 'ongoing'")).toBeLessThan(state.indexOf("return 'done'"))
    expect(state).toMatch(/if \(row\.completed\) return 'done'/)
    expect(state).toMatch(/return 'idle'/)
    expect(tsx).toMatch(/const showStatus = state !== 'idle'/)
    expect(tsx).toMatch(/\{showStatus && <StateDot state=\{state\} \/>\}/)
  })
})

describe('recent row hover card', () => {
  it('floats nothing on hover: no hover card, no card body, no stale marker', () => {
    // The rows carry no card of their own (2026-10-22, 豆爸): hovering a row
    // shows the highlight and swaps the trailing cell, and nothing floats above
    // the list. The primitive and the whole stale-card machinery go with it.
    expect(tsx).not.toMatch(/HoverCard/)
    expect(tsx).not.toMatch(/RecentRowCard/)
    expect(tsx).not.toMatch(/data-recent-stale/)
    expect(tsx).not.toMatch(/hoverTimeLabel/)
    expect(tsx).not.toMatch(/CARD_DWELL_MS/)
    // The card's own styles go with it, including the rule that hid a stale
    // card through the primitive's portalled wrapper.
    expect(css).not.toMatch(/\.card\b/)
    expect(css).not.toMatch(/data-recent-stale/)
    // And the copy affordance the card owned is gone with it.
    expect(tsx).not.toMatch(/copyText=/)
    expect(tsx).not.toMatch(/copyLabel=/)
    expect(tsx).not.toMatch(/copiedLabel=/)
  })

  it('keeps the row itself intact: the title is still reachable without a card', () => {
    // The accessible name carries the full title, so removing the card costs
    // the reader nothing; the visible title keeps its ellipsis.
    expect(tsx).toMatch(/aria-label=\{t\('row\.open', \{ name: row\.title \}\)\}/)
    expect(tsx).toMatch(/<span className=\{css\.title\}>\{row\.title\}<\/span>/)
  })
})

describe('recent row hover geometry', () => {
  it('draws the fill on a layer inset 4px at each inline end', () => {
    const layer = ruleBody(LAYER)
    expect(layer, `${LAYER} must exist: it is where the gutter comes from`).toBeDefined()
    // The gutter itself: full height, 4px short of each inline end.
    expect(layer).toMatch(/inset:\s*0\s+4px/)
    expect(layer).toMatch(/background:\s*transparent/)
    // Under the row's content, and not a click target of its own.
    expect(layer).toMatch(/z-index:\s*-1/)
    expect(layer).toMatch(/pointer-events:\s*none/)
  })

  it('isolates that layer inside the row, so it cannot fall behind an ancestor', () => {
    // Without `isolation` a negative-z child can escape the row's stacking
    // context and paint behind an ancestor's background, i.e. disappear.
    expect(ruleBody('.row')).toMatch(/isolation:\s*isolate/)
    expect(ruleBody('.row')).toMatch(/position:\s*relative/)
  })

  it('turns the layer on for the pointer\'s row, the current row and an open menu', () => {
    const fill = ruleBody('.row:hover::before,\n.rowActive::before,\n.rowCurrent::before')
    expect(fill, 'the three highlighted states must paint on the layer').toBeDefined()
    expect(fill).toMatch(/background:\s*var\(--dsw-alias-interactive-bg-hover\)/)
  })

  it('keeps the fill off the row box itself, so it can never be full-bleed', () => {
    // A fill on `.row` (or on a bare `.row:hover`) would reach both column
    // edges and lose the gutter; the row's own background stays transparent.
    expect(ruleBody('.row')).toMatch(/background:\s*transparent/)
    expect(css).not.toMatch(/\.row:hover\s*\{/)
    expect(css).not.toMatch(/\n\.rowActive\s*\{/)
  })

  it('changes no box property on the row for any hover state', () => {
    // The row is the layout box of its text: a margin/width/padding swap on any
    // hover state steps the title sideways. Only the layer's fill may change.
    const boxSwap = /\.row(?::hover|Active|Current)+[^{]*\{[^}]*(margin|width|padding|transition|transform)/
    expect(css).not.toMatch(boxSwap)
    // The 4px inset that used to live on the row's own box is gone for good.
    expect(css).not.toMatch(/\.rowActive\s*\{[^}]*margin/)
  })

  it('shows the fill in one step, with no transition on the row', () => {
    const row = ruleBody('.row')
    expect(row).not.toMatch(/transition/)
    expect(row).not.toMatch(/\ball\b[a-z-]*\s*:/)
    expect(ruleBody(LAYER)).not.toMatch(/transition/)
  })

  it('holds the trailing cell at one fixed width, so the title cannot be pulled sideways on hover', () => {
    const body = ruleBody(TRAILING)
    expect(body, `${TRAILING} must exist: it is the box the age, the pin marker and the actions share`).toBeDefined()
    // A cell that only exists on hover (or exists at a different width on hover)
    // resizes the flex line, and the title — the item that gives — moves under
    // the pointer. One width, declared once.
    expect(body).toMatch(/width:\s*74px/)
    expect(body).toMatch(/flex:\s*none/)
    // The three occupants alternate inside this box, so only one of them may
    // declare a margin, and it has to be the resting one.
    expect(ruleBody('.pinIndicator')).toMatch(/margin-left:\s*6px/)
    expect(ruleBody('.time')).not.toMatch(/margin/)
    expect(ruleBody('.rowActions')).not.toMatch(/margin/)
  })

  it('keeps the age and the actions mutually exclusive, and inside that fixed cell', () => {
    // The swap lives in the markup: exactly one of the three occupants is
    // rendered at a time, and all three are inside the trailing cell.
    const cell = tsx.slice(tsx.indexOf(`css.${TRAILING.slice(1)}`))
    const body = cell.slice(0, cell.indexOf('</span>\n            {showWorkspace'))
    expect(body, 'the trailing cell must hold the age').toMatch(/\{!active && \(\s*<span className=\{css\.time\}/)
    expect(body, 'the trailing cell must hold the row\'s actions').toMatch(/\{active && \(\s*<span className=\{css\.rowActions\}/)
    expect(body, 'the actions must render only while the row is active').not.toMatch(/display:\s*none/)
  })

  it('holds the row\'s actions only in the active state', () => {
    const actions = ruleBody('.rowActions')
    expect(actions).toBeDefined()
    // The actions are mounted by React while the row is active, so the
    // stylesheet must not keep a `display: none` resting state — that hidden
    // copy is exactly what a keyboard could reach.
    expect(actions).not.toMatch(/display:\s*none/)
    expect(actions).toMatch(/display:\s*inline-flex/)
    expect(css).not.toContain('rowMenuOpen')
  })

  it('marks the session that is open right now, and does it without a hover', () => {
    // The current row is a state of the *session*, not of the pointer: it has to
    // be in the class list on its own, or the open conversation looks exactly
    // like every other row as soon as the pointer moves away. An earlier round
    // dropped it while reworking the active state, which left the row marked for
    // assistive tech (`aria-selected`) and invisible to the eye.
    const classList = tsx.match(/const rowClass = \[([^\]]*)\]/)?.[1]
    expect(classList, 'the row class list must exist').toBeDefined()
    expect(classList).toMatch(/css\.row\b/)
    expect(classList, 'the open session needs its own class').toMatch(/row\.current\s*\?\s*css\.rowCurrent/)
    expect(classList, 'and it must not be folded into the hover state').not.toMatch(/active\s*\?\s*css\.rowCurrent/)
    expect(tsx).toMatch(/aria-selected=\{row\.current\}/)
  })

  it('keeps a 4px gap between rows so two highlighted cards stay apart', () => {
    const list = ruleBody('.list')
    expect(list, 'every list in the section needs the gap: status and timeline alike').toBeDefined()
    expect(list).toMatch(/gap:\s*4px/)
  })

  it('spaces every row the same, including the running/idle boundary', () => {
    // One step for the whole column: the list's own 4px. A second margin on the
    // first idle row made that one boundary 8px while its neighbours sat at 4px
    // (2026-11-29, 豆爸: 进行中的和没有进行中的之间间距不对). The dot already
    // says which state a row is in; the gap must not say it again.
    expect(css, 'no row may carry a gap of its own').not.toMatch(/\.groupGap/)
    expect(tsx, 'the row takes no separation prop').not.toMatch(/separatesGroups/)
    expect(ruleBody('.row'), 'the gap lives on the list, never on the row box').not.toMatch(/margin/)
    expect(ruleBody('.list')).toMatch(/gap:\s*4px/)
  })

  it('takes the column\'s inline rhythm from the shell\'s own tokens', () => {
    // The sidebar's left column has one inset per shell release: 0.2.0-rc.2
    // hardcoded 8px row padding / 4px label gap; 0.2.2-rc.5 reads them from
    // `--dsh-sidebar-row-padding` (12px) and `--dsh-sidebar-label-gap` (6px).
    // Numbers pinned to the old shell left 最近's label and every recent row
    // 6px left of the 工作区 tree above it (2026-11-29, 豆爸: 左侧的文字没有
    // 对齐). The fallbacks keep the old column for a shell without the tokens.
    expect(ruleBody('.row'), 'rows must start at the shell\'s row padding')
      .toMatch(/padding-inline-start:\s*calc\(var\(--dsh-sidebar-row-padding, 8px\) \+ var\(--dsh-workspace-indent, 0px\)\)/)
    expect(ruleBody('.title'), 'the title gap is the shell\'s label gap')
      .toMatch(/margin:\s*0 6px 0 var\(--dsh-sidebar-label-gap, 4px\)/)
    expect(ruleBody('.workspace'), 'the project line starts under the title')
      .toMatch(/padding-left:\s*calc\(16px \+ var\(--dsh-sidebar-label-gap, 4px\)\)/)
    expect(ruleBody('.header'), 'the 最近 label opens the same column as 工作区')
      .toMatch(/padding-left:\s*var\(--dsh-sidebar-row-padding, 4px\)/)
    expect(ruleBody('[data-dsh-recent-fold]'), 'the list fold row opens that column too')
      .toMatch(/padding:\s*6px var\(--dsh-sidebar-row-padding, 12px\) 0 var\(--dsh-sidebar-row-padding, 6px\)/)
    expect(ruleBody('[data-dsh-recent-session-overflow]'), 'a group\'s overflow row starts where its sessions do')
      .toMatch(/var\(--dsh-sidebar-row-padding, 8px\) \+ 16px \+ var\(--dsh-sidebar-label-gap, 4px\)/)
    expect(css, 'no inline start may stay pinned to the old shell\'s numbers')
      .not.toMatch(/padding-inline-start:\s*calc\(8px/)
  })

  it('paints the current row\'s fill on the same inset layer', () => {
    // The two highlighted states have to look like each other and like the
    // hover: same fill, same gutter, same radius — one rule, three selectors.
    const fill = ruleBody('.row:hover::before,\n.rowActive::before,\n.rowCurrent::before')
    expect(fill, 'the current row must share the hover fill rule').toBeDefined()
    expect(fill).toMatch(/background:\s*var\(--dsw-alias-interactive-bg-hover\)/)
  })
})

describe('status group fold', () => {
  it('makes each bucket heading its own fold button', () => {
    const groups = tsx.slice(tsx.indexOf("listView === 'status' && statusGroups.map"))
    const heading = groups.slice(groups.indexOf('<button'), groups.indexOf('</button>'))
    expect(heading, 'the heading must be a button, not a label').toMatch(/type="button"/)
    expect(heading).toMatch(/className=\{css\.groupHeading\}/)
    expect(heading, 'the fold state has to be announced').toMatch(/aria-expanded=\{!bucketFolded\}/)
    // The arrow turns the way the section headers' arrows do.
    expect(heading).toMatch(/bucketFolded \? css\.chevron : `\$\{css\.chevron\} \$\{css\.chevronOpen\}`/)
  })

  it('folds one bucket at a time, and starts with every bucket open', () => {
    // A Set of buckets, so folding 空闲 leaves the attention groups as they were.
    expect(tsx).toMatch(/useState<ReadonlySet<StatusBucket>>\(\(\) => new Set\(\)\)/)
    const groups = tsx.slice(tsx.indexOf("listView === 'status' && statusGroups.map"))
    expect(groups, 'a folded bucket renders no rows').toMatch(/\{!bucketFolded && <ul/)
    // The count stays visible with the label, so the folded group still says
    // how much it holds.
    expect(groups).toMatch(/<span className=\{css\.pinnedCount\}>\{group\.rows\.length\}<\/span>/)
  })

  it('keeps the heading metrics of the rows it names', () => {
    const heading = ruleBody('.groupHeading')
    expect(heading, '.groupHeading must exist').toBeDefined()
    expect(heading).toMatch(/height:\s*28px/)
    expect(heading).toMatch(/font-size:\s*14px/)
    expect(heading, 'a button brings its own chrome; it must not show it').toMatch(/background:\s*transparent/)
    expect(heading).toMatch(/border:\s*none/)
  })
})

describe('pinned area', () => {
  it('portals the area above the workspace header and the timeline to the list\'s end', () => {
    // The pinned block mounts in front of the workspace section's own header —
    // above the 工作区 label, so it reads as a standing area of the sidebar and
    // not as the project tree's first item — while the timeline stays the
    // workspace list's last content.
    expect(tsx).toMatch(/useWorkspaceSectionFront\(pinnedSection\)/)
    expect(tsx).toMatch(/createPortal\(pinnedBody, sectionRoot\)/)
    expect(tsx).toMatch(/createPortal\(body, area\)/)
    // The front host is the header's parent, resolved through the header's
    // stable class so it answers even while the list is empty.
    expect(fold).toMatch(/export function workspaceSectionRoot/)
    expect(fold).toMatch(/querySelector<HTMLElement>\(`\[class\*="\$\{SECTION_HEADER_FRAGMENT\}"\]`\)/)
  })

  it('folds from its own header, like the timeline', () => {
    const pinned = tsx.slice(tsx.indexOf('css.pinnedBlock'), tsx.indexOf('const body ='))
    expect(pinned, 'the header is a toggle').toMatch(/onClick=\{\(\) => \{ setPinnedFolded/)
    expect(pinned).toMatch(/aria-expanded=\{!pinnedFolded\}/)
    expect(pinned).toMatch(/!pinnedFolded && <ul/)
    expect(pinned, 'and it carries the section\'s own disclosure chevron').toMatch(/css\.chevronOpen/)
  })

  it('separates the two areas with space, not a rule', () => {
    const block = ruleBody('.pinnedBlock')
    expect(block, '.pinnedBlock must exist').toBeDefined()
    expect(block).not.toMatch(/border/)
    expect(block).toMatch(/padding-top/)
  })

  it('shows the section when only pinned sessions are left', () => {
    // Pin every conversation and the timeline is empty; the area is still the
    // thing the operator needs, so the section's empty check reads both lists.
    expect(tsx).toMatch(/rows\.length === 0 && pinnedRows\.length === 0/)
  })

  it('drops the resting pin marker only inside the pinned area', () => {
    // The area's header already says the block is the pins; a glyph on every
    // one of its rows is the same fact typed twice. The timeline's rows keep it.
    expect(tsx).toMatch(/row\.pinned && inPinnedArea !== true/)
    const pinnedUse = tsx.slice(tsx.indexOf('pinnedRows.map'))
    expect(pinnedUse).toMatch(/inPinnedArea/)
  })
})
