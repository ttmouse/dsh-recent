/**
 * The sidebar 最近 section: every workspace's newest sessions flattened into
 * one jump list, registered into the sidebar's `sidebar.footer.action` seat and
 * then portalled into the workspace list's own scroll area — so it reads as the
 * last content of the 工作区 column ("find the project folder above, open the
 * latest work below") rather than as a block of the sidebar foot, and the
 * column scrolls as one surface from the project tree into older sessions.
 *
 * The same component owns the fold control for the shell's workspace section
 * ({@link WorkspaceListFold}): its header chevron collapses the whole list, and
 * the trailing row keeps the five folders with the newest history, folding every
 * other one — the ungrouped bucket included — behind itself. This section does not
 * fold: it renders a window over every session that holds history and appends
 * one more page of older sessions whenever the end of that window scrolls into
 * view, so the list keeps growing instead of holding the rest behind a row.
 *
 * The seat hands the component the column's `wide` flag only; session and
 * workspace facts arrive through the framework standard kit
 * (`useSessions`/`useSessionStatus`/`useWorkspaces`), and the actions a row
 * performs arrive through the registration's injected face
 * ({@link RecentActions}). A 56px rail has no room for a list, so the section
 * renders only while the column is wide — and re-showing the column returns
 * this list to its first page, while the workspace list's unfolded choice is
 * kept (it is a setting, held in the browser's local store).
 *
 * A row is the shell's own session row, element for element: the 16px leading
 * cell holding the live-state dot, the title, the trailing age (or the compact
 * label of the interaction that waits), the resting pin marker, and — on hover,
 * where the age and the marker give way to it — the row's actions. The row
 * carries no hover card of its own: hovering a row shows the highlight and
 * swaps the trailing cell, and nothing floats above the list.
 * The two lists read as one column because they are the same rows: same
 * metrics, same colors, same elements, in every state.
 *
 * The section carries two areas, portalled to two different hosts. The 置顶
 * area mounts in front of the workspace section's own header — above the 工作区
 * label, so it reads as a standing block of the sidebar and not as the project
 * tree's first item — and aggregates every pinned session across every
 * workspace. The shell's pin only leads the session inside its own workspace
 * group, so in a cross-project view the conversations the operator marked kept
 * sinking under whatever was written to last; here they hold one block at the
 * top, in the Host's own pin order, and they leave the timeline below so the
 * column says each session once. The area folds from its own header, the way
 * the timeline does. Both areas are the same rows; only the headers and the pin
 * marker (a fact already stated by the area) differ.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode, RefObject } from 'react'
import {
  Button, IconArchiveOutlineRegular, IconBranchOutlineRegular, IconChevronRightOutlineRegular,
  IconEditOutlineRegular, IconEllipsisOutlineRegular, IconFolderCloseRegular, IconPinFillRegular,
  IconPinOutlineRegular, IconSlidersTwoOutlineRegular, Menu, Modal, StateDot, Tooltip, relativeTime,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RecentPending, RecentRow, StatusBucket } from './rows.ts'
import { derivePinnedRows, deriveRecentRows, deriveStatusGroups, FOLD_LIMIT, growWindow, RECENT_PAGE_SIZE } from './rows.ts'
import type { RecentActions } from './sessionActions.ts'
import { groupRecency, loadWorkspaceExpanded, saveWorkspaceExpanded, WorkspaceListFold, workspaceListContainer, workspaceSectionRoot } from './workspaceFold.ts'
import { NS } from './locales.ts'
import type { ConversationListView } from './viewOptions.ts'
import { loadListView, loadShowWorkspace, saveListView, saveShowWorkspace } from './viewOptions.ts'
import css from './RecentSessions.module.css'

/** Refresh cadence of the trailing relative-time labels. */
const CLOCK_TICK_MS = 30_000

/**
 * How far past the visible column the end of the rendered window still counts
 * as reached. The next page arrives before the operator actually hits the
 * bottom, so scrolling into history never runs into a hole.
 */
const LOAD_AHEAD_PX = 320

/**
 * List area the section is portalled into: the shell's own scroller for the
 * workspace tree, which is also where the section belongs — the column scrolls
 * as one surface and this block is its last content. Mirrors the fold layer's
 * own resolution so both agree about where the list ends.
 *
 * The shell swaps that area whenever the browser switches between the
 * workspace tree, the flat list, and search results, which leaves a section
 * portalled into the replaced element detached and invisible. So the observer
 * runs for as long as the section is mounted and re-resolves the area whenever
 * the current one leaves the document — a re-render then moves the portal into
 * the new area. A flat or search rendering resolves no area at all (no group
 * sections), and the section keeps its last one and stays hidden until the
 * workspace tree comes back.
 *
 * The same observer keeps the block the area's last child: the shell appends
 * new group sections (a workspace added while the column is open, the trailing
 * bucket for sessions no workspace claims) with a plain append, which lands them
 * *after* this block. A portal's position among React's children is not
 * React's to own, so putting it back is this side's job.
 * @param section - the section element the observer re-places at the area's end.
 * @returns the area to portal into, or undefined before the browser mounts.
 */
function useWorkspaceListArea(section: RefObject<HTMLElement | null>): HTMLElement | undefined {
  const [area, setArea] = useState<HTMLElement | undefined>(() => workspaceListContainer(document))
  const current = useRef(area)
  current.current = area
  useEffect(() => {
    const sync = () => {
      const held = current.current
      if (held?.isConnected !== true) {
        const next = workspaceListContainer(document)
        if (next !== undefined) setArea(next)
        return
      }
      const mounted = section.current
      if (mounted !== null && mounted.parentElement === held && held.lastElementChild !== mounted) {
        held.append(mounted)
      }
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => { observer.disconnect() }
  }, [section])
  return area
}

/**
 * The 置顶 block's mount point: the workspace section's own root, ahead of the
 * section header — above the 工作区 label, so the block reads as a standing
 * area of the sidebar rather than as the project tree's first item. Unlike the
 * recent list it deliberately sits *outside* the list's scroll area: what the
 * operator pinned is the one part of the column that should not scroll away
 * (and the block folds from its own header when its height is not wanted).
 *
 * Same self-healing contract as {@link useWorkspaceListArea}: the observer
 * re-resolves the root when the shell replaces it, and re-prepends the block
 * when anything lands before it.
 * @param block - the pinned section element the observer re-places at the root's front.
 * @returns the root to portal into, or undefined before the browser mounts.
 */
function useWorkspaceSectionFront(block: RefObject<HTMLElement | null>): HTMLElement | undefined {
  const [root, setRoot] = useState<HTMLElement | undefined>(() => workspaceSectionRoot(document))
  const current = useRef(root)
  current.current = root
  useEffect(() => {
    const sync = () => {
      const held = current.current
      if (held?.isConnected !== true) {
        const next = workspaceSectionRoot(document)
        if (next !== undefined) setRoot(next)
        return
      }
      const mounted = block.current
      if (mounted !== null && mounted.parentElement === held && held.firstElementChild !== mounted) {
        held.prepend(mounted)
      }
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => { observer.disconnect() }
  }, [block])
  return root
}

/** The component's locale seat, shared with the row-rendering helpers. */
type RecentTranslate = TranslateNS<typeof NS>

/** Composed component props: owner share + standard kit + injected actions + locale seat. */
export type RecentSessionsProps =
  PropsRuntime<'sidebar.footer.action'> & RecentActions & PropsLocale<typeof NS>

/** Current epoch ms, re-read on a slow tick so ages stay honest without a busy timer. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => { setNow(Date.now()) }, CLOCK_TICK_MS)
    return () => { window.clearInterval(timer) }
  }, [])
  return now
}

/** Localized compact age ("刚刚"/"5分钟" in zh, "now"/"5min" in en) — the row's trailing label. */
function timeLabel(t: RecentTranslate, updatedAt: number, now: number): string {
  const { unit, n } = relativeTime(updatedAt, now)
  return unit === 'now' ? t('time.now') : t(`time.${unit}`, { n })
}

/**
 * The two labels one waiting interaction carries: the state line the row
 * shows, and the compact label that replaces the age while it waits —
 * the shell's own pair of words for each of the three kinds its rows mark.
 */
const PENDING: Record<RecentPending, {
  label: 'status.waitingApproval' | 'status.planReview' | 'status.waitingAnswer'
  compact: 'status.compact.approval' | 'status.compact.planReview' | 'status.compact.answer'
}> = {
  'approval': { label: 'status.waitingApproval', compact: 'status.compact.approval' },
  'plan-review': { label: 'status.planReview', compact: 'status.compact.planReview' },
  'question': { label: 'status.waitingAnswer', compact: 'status.compact.answer' },
}

/**
 * Live state of one row, in the shell's own precedence: the interaction that
 * waits on this user outranks live activity, which outranks the
 * finished-but-unread reminder. The unified status snapshot is the same source
 * the workspace tree's rows read, so the two surfaces show the same dot for the
 * same Session.
 *
 * `idle` is a state and not the absence of one: the shell paints the neutral
 * ring for it, so a row that says nothing would be the only one in the column
 * whose leading cell is empty. It is returned here and dropped at the render
 * site, which is the one place that knows whether the cell has another owner.
 * @param row - the derived row.
 * @returns the dot state.
 */
export function rowState(row: RecentRow): StateDotState {
  if (row.pending !== undefined) return 'warning'
  if (row.running) return 'ongoing'
  if (row.completed) return 'done'
  return 'idle'
}

/**
 * The live-state line one row carries: the interaction that waits on this
 * user, live activity, the unread completion reminder, or rest. The shell says
 * the same thing in the same order, and it names rest explicitly — so this
 * returns a label for every state.
 *
 * The row gates on {@link rowState} rather than on this label: a row whose
 * leading cell says nothing is a row the shell has handed to its own
 * `sidebar.session.row.leading` seat (the scheduled-task clock), so a neutral
 * ring painted there would sit on top of whatever that seat renders.
 * @param row - the derived row.
 * @param t - locale seat.
 * @returns the label for this row's state.
 */
export function statusLabel(row: RecentRow, t: RecentTranslate): string {
  if (row.pending !== undefined) return t(PENDING[row.pending].label)
  if (row.running) return t('status.running')
  if (row.completed) return t('status.completed')
  return t('status.idle')
}

/** Heading of one status bucket, in the order the column reads the buckets. */
const STATUS_GROUP_LABEL: Record<StatusBucket, 'status.group.waiting' | 'status.group.running' | 'status.group.completed' | 'status.group.idle'> = {
  waiting: 'status.group.waiting',
  running: 'status.group.running',
  completed: 'status.group.completed',
  idle: 'status.group.idle',
}

/**
 * The section's view-options menu: the workspace section header's own sliders
 * button and menu, borrowed element for element — the 28px icon button, the
 * dense portalled card aligned to its end, a heading row naming the menu, and
 * one checkable row per option with the check marking what is on. Selecting
 * the checked row clears it: these are independent switches, not a radio
 * group, so every row toggles its own fact.
 * @param props.showWorkspace - whether rows carry the project-name line.
 * @param props.onToggleWorkspace - flip the project-name line.
 * @param props.listView - which way the conversation column is organized.
 * @param props.onListView - switch that organization. Choosing the current one keeps it.
 * @param props.t - locale seat.
 * @returns the menu.
 */
function ViewOptionsMenu({ showWorkspace, onToggleWorkspace, listView, onListView, t }: {
  showWorkspace: boolean
  onToggleWorkspace: () => void
  listView: ConversationListView
  onListView: (view: ConversationListView) => void
  t: RecentTranslate
}): ReactNode {
  const [open, setOpen] = useState(false)
  const selected = [listView === 'status' ? 'view-status' : 'view-timeline']
  if (showWorkspace) selected.push('show-workspace')
  return (
    <Menu
      open={open}
      onClose={() => { setOpen(false) }}
      items={[
        { type: 'label', id: 'view.label', text: t('view.options') },
        { id: 'view-timeline', label: t('view.timeline') },
        { id: 'view-status', label: t('view.status') },
        { type: 'separator', id: 'view.separator' },
        {
          id: 'show-workspace',
          label: t('view.showWorkspace'),
          icon: <IconFolderCloseRegular size={14} />,
        },
      ]}
      selectedIds={selected}
      onSelect={(id) => {
        setOpen(false)
        if (id === 'view-timeline' || id === 'view-status') {
          onListView(id === 'view-status' ? 'status' : 'timeline')
          return
        }
        if (id === 'show-workspace') onToggleWorkspace()
      }}
      align="end"
      dense
      portal
      listClassName={css.viewMenu}
      anchor={
        <Tooltip label={t('view.options')} side="bottom" align="end" delayMs={500}>
          <button
            type="button"
            className={css.headerButton}
            aria-label={t('view.options')}
            onClick={() => { setOpen(current => !current) }}
          >
            <IconSlidersTwoOutlineRegular />
          </button>
        </Tooltip>
      }
    />
  )
}

/**
 * One session row: the shell's own session row — leading state cell, title, the
 * age (or the waiting interaction's compact label), the resting pin marker —
 * with the age's place taken by the row's actions while the row is hovered or
 * its menu is open, exactly as the shell's rows do. The actions really do take
 * the age's place in the markup, rather than sitting under it in the document
 * behind a `display` rule: the controls the row offers and the box it paints
 * them in are the pointer's, so a sweep down the list mounts one row's actions
 * and unmounts the last one's instead of leaving them all in the column.
 *
 * The row floats nothing: hovering it shows the highlight and swaps the
 * trailing cell, and no card appears above the list. The full title stays
 * reachable without one — the row's accessible name carries it.
 *
 * @param props.row - the derived row.
 * @param props.now - current epoch ms for the age label.
 * @param props.t - locale seat.
 * @param props.actions - the session actions this row performs.
 * @param props.onArchive - archive this row, raising the confirmation when the Host refuses.
 * @param props.onRename - open this row's rename dialog, seeded with its current title.
 * @param props.showWorkspace - whether the row carries the project-name line.
 * @param props.separatesGroups - whether this row opens the idle group right
 *   after the running one, so its `li` carries the gap between the two states.
 * @param props.inPinnedArea - whether the row sits in the 置顶 area, where the
 *   resting pin marker says nothing (every row there is pinned) and only the
 *   timeline's running/idle gap is a fact about its neighbours.
 * @returns the row element.
 */
function RecentRowItem({ row, now, t, actions, onArchive, onRename, showWorkspace, separatesGroups, inPinnedArea }: {
  row: RecentRow
  now: number
  t: RecentTranslate
  actions: RecentActions
  onArchive: (row: RecentRow) => void
  onRename: (row: RecentRow) => void
  showWorkspace: boolean
  separatesGroups: boolean
  inPinnedArea?: boolean
}): ReactNode {
  const state = rowState(row)
  // Rest leaves the cell empty, exactly as the shell's own rows do: there the
  // empty cell is what hands the seat to the scheduled-task clock, and a ring
  // painted over that mark would be this list contradicting the tree above it.
  const showStatus = state !== 'idle'
  const label = showStatus ? statusLabel(row, t) : undefined
  const [menuOpen, setMenuOpen] = useState(false)
  // The row's interactions — the actions that appear in place of the age, and
  // the box they paint in — are the pointer's, exactly as the shell's own rows
  // have them: they mount with the hover, not with the row. The highlight is a
  // CSS `:hover` fill that no markup can mismatch; these controls cannot be
  // written in CSS at all. Keeping them in the document at rest would let a
  // keyboard Tab or an accessibility tree reach buttons the row is not
  // currently offering, so they are rendered only while the pointer is on the
  // row (or its menu is open) and the highlight follows the same flag.
  const [hovered, setHovered] = useState(false)
  const active = hovered || menuOpen
  // Three states carry the fill, and they are independent: the pointer's row
  // (`:hover`), the row whose menu is open (`.rowActive`, which the pointer may
  // have left), and the row holding the session that is open right now
  // (`.rowCurrent`). The current row is not a hover and must not be tied to one:
  // it stays highlighted while the pointer is anywhere else, which is the whole
  // point of marking it. Dropping it here is what once left the open session
  // looking exactly like every other row.
  const rowClass = [css.row, active ? css.rowActive : '', row.current ? css.rowCurrent : '']
    .filter(part => part !== '').join(' ')
  const pinLabel = row.pinned ? t('actions.unpin') : t('actions.pin')
  return (
    <li className={separatesGroups ? css.groupGap : undefined}>
      <div
        className={rowClass}
        role="treeitem"
        tabIndex={0}
        data-workspace={showWorkspace ? '' : undefined}
        data-row-key={`session:${row.id}`}
        aria-label={t('row.open', { name: row.title })}
        aria-selected={row.current}
        onClick={() => { actions.open(row.id) }}
        onPointerEnter={() => { setHovered(true) }}
        onPointerLeave={() => { setHovered(false) }}
        draggable
        onDragStart={(event) => {
          // Same contract as ui-workspace's SessionNodeItem: a native drag
          // source whose text/plain payload is the bare session id, so
          // dsh-drag (and anything reading the official rows' payload)
          // picks this row up without knowing this list exists. `move`
          // matches the official rows; the drop side widens to copyMove.
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', row.id)
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          actions.open(row.id)
        }}
      >
        <span className={css.slot}>
          {showStatus && <StateDot state={state} />}
          {label !== undefined && <span className={css.visuallyHidden}>{label}</span>}
        </span>
        <span className={css.title}>{row.title}</span>
        {/* The trailing cell is one fixed box in every state: it holds the
            age, the pin marker the age makes room for, or the row's
            actions, and none of the three is allowed to change its width
            — a cell that appears or resizes on hover pulls the title
            sideways under the cursor. The controls on the right side of
            that swap are real buttons, so the swap itself lives in the
            markup rather than in CSS: the actions mount with the hover,
            and nothing sits in the document behind a `display` rule for a
            keyboard to reach. */}
        <span className={css.rowTrailing}>
          {!active && (
            <span className={css.time} aria-hidden={row.pending === undefined ? undefined : true}>
              {row.pending === undefined ? timeLabel(t, row.updatedAt, now) : t(PENDING[row.pending].compact)}
            </span>
          )}
          {!active && row.pinned && inPinnedArea !== true && (
            <span className={css.pinIndicator} role="img" aria-label={t('row.pinned')} title={t('row.pinned')}>
              <IconPinFillRegular size={14} />
            </span>
          )}
          {active && (
            <span className={css.rowActions} onClick={(event) => { event.stopPropagation() }}>
              <Menu
                open={menuOpen}
                onClose={() => { setMenuOpen(false) }}
                portal
                closeOnPointerLeave
                anchor={
                  <button
                    type="button"
                    className={css.iconButton}
                    aria-label={t('actions.session.aria', { name: row.title })}
                    onClick={() => { setMenuOpen(open => !open) }}
                  >
                    <IconEllipsisOutlineRegular />
                  </button>
                }
                items={[
                  {
                    id: 'pin',
                    label: t(row.pinned ? 'menu.unpinSession' : 'menu.pinSession'),
                    icon: row.pinned ? <IconPinFillRegular /> : <IconPinOutlineRegular />,
                  },
                  { id: 'rename', label: t('menu.renameSession'), icon: <IconEditOutlineRegular size={14} /> },
                  { id: 'fork', label: t('menu.fork'), icon: <IconBranchOutlineRegular /> },
                  { id: 'archive', label: t('menu.archiveSession'), icon: <IconArchiveOutlineRegular size={14} /> },
                ]}
                onSelect={(id) => {
                  setMenuOpen(false)
                  if (id === 'pin') (row.pinned ? actions.unpin : actions.pin)(row.id)
                  else if (id === 'rename') onRename(row)
                  else if (id === 'fork') actions.fork(row.id)
                  else onArchive(row)
                }}
              />
              <Tooltip label={t('actions.archive')} side="bottom" align="end" delayMs={500}>
                <button
                  type="button"
                  className={css.iconButton}
                  aria-label={t('actions.archive')}
                  onClick={() => { onArchive(row) }}
                >
                  <IconArchiveOutlineRegular size={14} />
                </button>
              </Tooltip>
              <Tooltip label={pinLabel} side="bottom" align="end" delayMs={500}>
                <button
                  type="button"
                  className={css.iconButton}
                  aria-label={pinLabel}
                  onClick={() => { (row.pinned ? actions.unpin : actions.pin)(row.id) }}
                >
                  {row.pinned ? <IconPinFillRegular size={14} /> : <IconPinOutlineRegular size={14} />}
                </button>
              </Tooltip>
            </span>
          )}
        </span>
        {showWorkspace && <span className={css.workspace}>{row.workspace}</span>}
      </div>
    </li>
  )
}

/**
 * The Host refused to archive a Session that still has work: the shell's own
 * stop-and-archive confirmation, on the shell's own wording and its single
 * action. The shell's dialog also lists what the refusal named; this one keeps
 * the question without enumerating the work.
 * @param props.request - the Session the Host refused, with its row title.
 * @param props.stopAndArchive - stop that Session's work and archive it.
 * @param props.onSettle - close the dialog, once the request is done.
 * @param props.t - locale seat.
 * @returns the dialog.
 */
function ArchiveConfirm({ request, stopAndArchive, onSettle, t }: {
  request: { id: SessionId; title: string }
  stopAndArchive: RecentActions['stopAndArchive']
  onSettle: () => void
  t: RecentTranslate
}): ReactNode {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const close = () => { if (!pending) onSettle() }
  const confirm = () => {
    setPending(true)
    setError(undefined)
    stopAndArchive(request.id).then(() => {
      setPending(false)
      onSettle()
    }).catch((reason: unknown) => {
      setPending(false)
      setError(reason instanceof Error ? reason.message : String(reason))
    })
  }
  return (
    <Modal
      open
      onClose={close}
      closeLabel={t('close')}
      title={t('archive.confirm.title')}
      description={t('archive.confirm.desc', { title: request.title })}
      footer={<>
        <Button variant="outline" disabled={pending} onClick={close}>{t('cancel')}</Button>
        <Button variant="outline" className={css.deleteAction} disabled={pending} onClick={confirm}>
          {pending ? t('archive.confirm.pending') : t('archive.confirm.action')}
        </Button>
      </>}
    >
      {error !== undefined && <div className={css.archiveError}>{error}</div>}
    </Modal>
  )
}

/**
 * The row's rename dialog: the shell's own rename dialog, on the shell's own
 * wording, its field, and its two actions — because the shell's dialog is driven
 * by a browser-private store this plugin cannot reach, so the section carries
 * its own. Sessions have no client-side name-conflict rule (the Host
 * normalizes), and unlike Workspace rename an unchanged title is not blocked:
 * the only disabled state is an empty draft or a rename already in flight.
 *
 * The draft seeds from the row's title on mount, and the dialog is keyed by the
 * Session, so a second rename starts a fresh draft instead of inheriting the
 * last one's text — and in-flight state dies with the request it belonged to.
 * Enter commits (except the Enter that settles an IME composition, which must
 * not submit), and the failure line is the Host's own message.
 * @param props.request - the row being renamed, with its current title.
 * @param props.rename - rename that Session, resolving once the Host accepts.
 * @param props.onSettle - close the dialog.
 * @param props.t - locale seat.
 * @returns the dialog.
 */
function RenameDialog({ request, rename, onSettle, t }: {
  request: { id: SessionId; title: string }
  rename: RecentActions['rename']
  onSettle: () => void
  t: RecentTranslate
}): ReactNode {
  const [draft, setDraft] = useState(request.title)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  // IME composition: the Enter that commits a composition must not submit.
  const composing = useRef(false)
  const trimmed = draft.trim()
  const blocked = pending || trimmed === ''
  const close = () => { if (!pending) onSettle() }
  const confirm = () => {
    if (blocked) return
    setPending(true)
    setError(undefined)
    rename(request.id, trimmed).then(() => {
      setPending(false)
      onSettle()
    }).catch((reason: unknown) => {
      setPending(false)
      setError(reason instanceof Error ? reason.message : String(reason))
    })
  }
  return (
    <Modal
      open
      onClose={close}
      closeLabel={t('close')}
      title={t('rename.session.title')}
      footer={<>
        <Button variant="outline" disabled={pending} onClick={close}>{t('cancel')}</Button>
        <Button variant="primary" disabled={blocked} onClick={confirm}>{t('menu.renameSession')}</Button>
      </>}
    >
      <input
        className={css.renameInput}
        value={draft}
        aria-label={t('field.sessionName')}
        data-modal-autofocus
        disabled={pending}
        onFocus={(event) => { event.target.select() }}
        onChange={(event) => { setDraft(event.target.value); setError(undefined) }}
        onCompositionStart={() => { composing.current = true }}
        onCompositionEnd={() => { composing.current = false }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || composing.current) return
          event.preventDefault()
          confirm()
        }}
      />
      {error !== undefined && <div className={css.archiveError}>{error}</div>}
    </Modal>
  )
}

/**
 * Render the 最近 section and keep the workspace section folded the same way.
 * @param props - composed slot props (owner wide flag, standard kit hooks, injected actions, locale seat).
 * @returns the section element, or null while the rail is collapsed or no session holds history.
 */
export function RecentSessions(
  {
    wide, t, useSessions, useSessionStatus, useWorkspaces,
    open, archive, stopAndArchive, pin, unpin, rename, fork,
  }: RecentSessionsProps,
): ReactNode {
  const list = useSessions(snapshot => snapshot)
  const status = useSessionStatus(snapshot => snapshot)
  const workspaces = useWorkspaces(snapshot => snapshot)
  const now = useNow()
  const [recentFolded, setRecentFolded] = useState(false)
  // The 置顶 area's collapse is a state of the moment, like the timeline's: a
  // pinned conversation stays pinned; hiding the block just clears the column's
  // top for this visit.
  const [pinnedFolded, setPinnedFolded] = useState(false)
  // Which status buckets are folded away. Like the section's own fold this is a
  // state of the moment: folding 空闲 out of the way is a way to read the three
  // attention buckets at a glance, not a preference that should outlive the
  // visit — every bucket comes back open.
  const [foldedBuckets, setFoldedBuckets] = useState<ReadonlySet<StatusBucket>>(() => new Set())
  const [rendered, setRendered] = useState(RECENT_PAGE_SIZE)
  // The project-name line is a setting rather than a look, so unlike the folds
  // below it survives the column closing and the page reloading.
  const [showWorkspace, setShowWorkspace] = useState(() => loadShowWorkspace())
  // Which way the column organizes conversations is a setting, like the project
  // line: it survives the column closing and the page reloading. Timeline is
  // the column as it shipped; status replaces that column with one group per state.
  const [listView, setListView] = useState<ConversationListView>(() => loadListView())
  // Which groups show is a setting, not a look: the operator asked to see every
  // project, so the choice is restored from the local store and survives both
  // the column closing and the page reloading. The section's own collapse is a
  // state of the moment and comes back open.
  const [workspaceExpanded, setWorkspaceExpanded] = useState(() => loadWorkspaceExpanded())
  useEffect(() => { saveWorkspaceExpanded(workspaceExpanded) }, [workspaceExpanded])
  const [workspaceCollapsed, setWorkspaceCollapsed] = useState(false)
  // The Session the Host refused to archive, waiting on the stop-and-archive
  // confirmation. One at a time: the dialog owns the screen while it is up.
  const [archiveRequest, setArchiveRequest] = useState<{ id: SessionId; title: string } | undefined>(undefined)
  // The row whose rename dialog is up. Like the archive request it holds the
  // row's title, so the dialog seeds its draft without re-reading the catalog.
  const [renameRequest, setRenameRequest] = useState<{ id: SessionId; title: string } | undefined>(undefined)
  const section = useRef<HTMLDivElement>(null)
  const pinnedSection = useRef<HTMLDivElement>(null)
  const sentinel = useRef<HTMLLIElement>(null)
  const area = useWorkspaceListArea(section)
  // The 置顶 block mounts one level higher: in front of the workspace section's
  // header, so it reads as a standing area of the sidebar instead of as the
  // project tree's first item.
  const sectionRoot = useWorkspaceSectionFront(pinnedSection)
  const actions = useMemo<RecentActions>(() => ({ open, archive, stopAndArchive, pin, unpin, rename, fork }),
    [open, archive, stopAndArchive, pin, unpin, rename, fork])
  const rows = useMemo(() => deriveRecentRows({
    list,
    status,
    workspaces: workspaces.items,
    archivedSessionIds: workspaces.archivedSessionIds,
    pinnedSessionIds: workspaces.pinnedSessionIds,
    ungroupedLabel: t('workspace.ungrouped'),
  }), [list, status, workspaces, t])
  // The 置顶 area is the pin read across projects: the shell leads each
  // workspace's own group with its pinned sessions, which in a flat column says
  // nothing — the marked conversations sink under whatever was written to last.
  // These rows are pulled out of the timeline below (the derivation leaves them
  // out), so the column still carries each session once.
  const pinnedRows = useMemo(() => derivePinnedRows({
    list,
    status,
    workspaces: workspaces.items,
    archivedSessionIds: workspaces.archivedSessionIds,
    pinnedSessionIds: workspaces.pinnedSessionIds,
    ungroupedLabel: t('workspace.ungrouped'),
  }), [list, status, workspaces, t])
  // The status view reads the same catalog, pinned conversations included: the
  // pin is a mark on the row there, not a second copy of the conversation.
  const statusGroups = useMemo(() => deriveStatusGroups({
    list,
    status,
    workspaces: workspaces.items,
    archivedSessionIds: workspaces.archivedSessionIds,
    pinnedSessionIds: workspaces.pinnedSessionIds,
    ungroupedLabel: t('workspace.ungrouped'),
  }), [list, status, workspaces, t])
  const idleCount = statusGroups.find(group => group.bucket === 'idle')?.rows.length ?? 0

  // Archiving a Session that still runs is the Host's call to refuse, and the
  // refusal is what raises the shell's stop-and-archive question. A refusal for
  // any other reason leaves the row as it was.
  const archiveRow = useCallback((row: RecentRow) => {
    void actions.archive(row.id).then((outcome) => {
      if (outcome !== 'active') return
      setArchiveRequest({ id: row.id, title: row.title })
    })
  }, [actions])

  // A rename is asked for from the row's menu and answered by the dialog, which
  // outlives the row: the menu unmounts with the selection, so the request (and
  // with it the row's title) is lifted into the section before it does.
  const renameRow = useCallback((row: RecentRow) => {
    setRenameRequest({ id: row.id, title: row.title })
  }, [])

  // The workspace list's fold keeps the groups used most recently, so it needs
  // the newest history time of every group. The fold layer keeps its observer
  // and its DOM across frames while the catalog moves under it, so it reads the
  // ranking through this getter instead of holding one map for its lifetime.
  const recency = useMemo(() => groupRecency({
    list,
    workspaces: workspaces.items,
    archivedSessionIds: workspaces.archivedSessionIds,
  }), [list, workspaces])
  const recencyRef = useRef(recency)
  recencyRef.current = recency

  // The per-group session fold ranks rows by the session catalog's own history
  // time, whatever the row's live state — strict newest-first, no exemptions.
  const sessionRecencyRef = useRef(new Map<SessionId, number>())
  sessionRecencyRef.current = useMemo(() => {
    const newest = new Map<SessionId, number>()
    for (const id of list.ids) {
      const session = list.byId[id]
      if (session === undefined) continue
      if (session.origin === 'subagent') continue
      newest.set(id, session.updatedAt)
    }
    return newest
  }, [list])

  // A fresh fold per locale binding: the layer re-reads its copy on every
  // application, so no stale labels survive a language switch.
  const foldOptions = useMemo(() => ({
    limit: FOLD_LIMIT,
    labels: {
      expand: (hidden: number) => t('fold.expandWorkspaces', { n: hidden }),
      collapse: t('fold.collapse'),
      sessionExpand: (hidden: number) => t('fold.expandSessions', { n: hidden }),
    },
    recency: (key: string) => recencyRef.current.get(key),
    sessionRecency: (id: string) => sessionRecencyRef.current.get(id as SessionId),
    onToggle: () => { setWorkspaceExpanded(current => !current) },
    onToggleSection: () => { setWorkspaceCollapsed(current => !current) },
  }), [t])
  const fold = useMemo(() => new WorkspaceListFold(foldOptions), [foldOptions])
  useEffect(() => fold.start(), [fold])
  useEffect(() => { fold.setExpanded(workspaceExpanded) }, [fold, workspaceExpanded])
  useEffect(() => { fold.setCollapsed(workspaceCollapsed) }, [fold, workspaceCollapsed])
  // The status view is the whole conversation column, so the project tree steps
  // aside while it is showing. An empty catalog leaves the tree alone: there is
  // nothing for the status groups to replace it with.
  const hasConversations = rows.length > 0 || pinnedRows.length > 0
  useEffect(() => {
    fold.setSuppressed(listView === 'status' && hasConversations)
  }, [fold, listView, hasConversations])
  // Folding the section away also ends the "show every project" choice, so
  // reopening the section returns to the folded default of the newest few —
  // the viewport change and the list choice share one fate.
  useEffect(() => { if (workspaceCollapsed) setWorkspaceExpanded(false) }, [workspaceCollapsed])
  // New history moves groups in and out of the fold, so every catalog change
  // re-ranks the list; without this the folded column would keep yesterday's
  // five until some unrelated mutation happened to re-apply the fold.
  useEffect(() => { fold.refresh() }, [fold, recency])

  // Showing the column again keeps the workspace list exactly as the operator
  // left it: collapsing the sidebar is a change of viewport, not a revocation
  // of the "show every project" choice, and the section's own collapse state
  // stays too. The recent list starts over from its first page — its window is
  // a scroll position, and the rail has none to keep.
  useEffect(() => {
    if (!wide) return
    setRecentFolded(false)
    setRendered(RECENT_PAGE_SIZE)
  }, [wide])
  // Each view windows its own tail. Switching back must not keep a window the
  // other view grew.
  useEffect(() => { setRendered(RECENT_PAGE_SIZE) }, [listView])
  // The timeline windows the whole list. The status view windows only the idle
  // bucket; the three attention buckets are always shown whole.
  const pagingTotal = listView === 'status' ? idleCount : rows.length

  // Reaching the end of the rendered window loads the next page of older
  // sessions. The marker sits at that end and the column's own scroller is the
  // observer root, so it counts as reached a little before the operator hits the
  // bottom; an append pushes it out of that band and the observer settles until
  // the next scroll, so the window grows a page at a time instead of at once.
  useEffect(() => {
    const marker = sentinel.current
    if (marker === null || area === undefined) return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(entry => entry.isIntersecting)) return
      setRendered(current => growWindow(current, pagingTotal))
    }, { root: area, rootMargin: `0px 0px ${LOAD_AHEAD_PX}px 0px` })
    observer.observe(marker)
    return () => { observer.disconnect() }
  }, [area, rendered, pagingTotal])

  if (!wide || (rows.length === 0 && pinnedRows.length === 0)) return null
  const visibleRows = rows.slice(0, rendered)

  const pinnedBody = pinnedRows.length > 0 && (
    <div ref={pinnedSection} className={css.pinnedBlock} data-slot="sidebar.pinned.section">
      <div className={css.header}>
        <button
          type="button"
          className={css.headerToggle}
          aria-expanded={!pinnedFolded}
          aria-label={t('section.pinned')}
          onClick={() => { setPinnedFolded(current => !current) }}
        >
          <IconPinFillRegular size={12} />
          {t('section.pinned')}
          <IconChevronRightOutlineRegular className={pinnedFolded ? css.chevron : `${css.chevron} ${css.chevronOpen}`} />
          <span className={css.pinnedCount}>{pinnedRows.length}</span>
        </button>
      </div>
      {!pinnedFolded && <ul className={css.list}>
        {pinnedRows.map(row => (
          <RecentRowItem
            key={`pinned:${row.id}`}
            row={row}
            now={now}
            t={t}
            actions={actions}
            onArchive={archiveRow}
            onRename={renameRow}
            showWorkspace={showWorkspace}
            separatesGroups={false}
            inPinnedArea
          />
        ))}
      </ul>}
    </div>
  )

  const chooseListView = (view: ConversationListView) => {
    setListView(view)
    saveListView(view)
  }
  const sectionTitle = listView === 'status' ? t('section.status') : t('section.recent')
  const body = (
    <div ref={section} className={css.section} data-slot="sidebar.recent.section" data-view={listView}>
      <div className={css.header}>
        <button
          type="button"
          className={css.headerToggle}
          aria-expanded={!recentFolded}
          aria-label={sectionTitle}
          onClick={() => { setRecentFolded(current => !current) }}
        >
          {sectionTitle}
          <IconChevronRightOutlineRegular className={recentFolded ? css.chevron : `${css.chevron} ${css.chevronOpen}`} />
        </button>
        <ViewOptionsMenu
          showWorkspace={showWorkspace}
          onToggleWorkspace={() => {
            setShowWorkspace(current => {
              saveShowWorkspace(!current)
              return !current
            })
          }}
          listView={listView}
          onListView={chooseListView}
          t={t}
        />
      </div>
      {!recentFolded && listView === 'timeline' && <ul className={css.list}>
        {visibleRows.map((row, index) => (
          <RecentRowItem
            key={row.id}
            row={row}
            now={now}
            t={t}
            actions={actions}
            onArchive={archiveRow}
            onRename={renameRow}
            showWorkspace={showWorkspace}
            separatesGroups={index > 0 && visibleRows[index - 1]?.running === true && !row.running}
          />
        ))}
        {visibleRows.length < rows.length && (
          <li ref={sentinel} className={css.sentinel} aria-hidden="true" />
        )}
      </ul>}
      {!recentFolded && listView === 'status' && statusGroups.map(group => {
        const shown = group.bucket === 'idle' ? group.rows.slice(0, rendered) : group.rows
        const bucketFolded = foldedBuckets.has(group.bucket)
        const panelId = `recent-status-${group.bucket}`
        return (
          <div key={group.bucket} className={css.statusGroup}>
            <button
              type="button"
              className={css.groupHeading}
              aria-expanded={!bucketFolded}
              aria-controls={bucketFolded ? undefined : panelId}
              onClick={() => {
                setFoldedBuckets((current) => {
                  const next = new Set(current)
                  if (next.has(group.bucket)) next.delete(group.bucket)
                  else next.add(group.bucket)
                  return next
                })
              }}
            >
              <IconChevronRightOutlineRegular
                className={bucketFolded ? css.chevron : `${css.chevron} ${css.chevronOpen}`}
              />
              {t(STATUS_GROUP_LABEL[group.bucket])}
              <span className={css.pinnedCount}>{group.rows.length}</span>
            </button>
            {!bucketFolded && <ul id={panelId} className={css.list}>
              {shown.map(row => (
                <RecentRowItem
                  key={row.id}
                  row={row}
                  now={now}
                  t={t}
                  actions={actions}
                  onArchive={archiveRow}
                  onRename={renameRow}
                  showWorkspace
                  separatesGroups={false}
                />
              ))}
              {group.bucket === 'idle' && shown.length < group.rows.length && (
                <li ref={sentinel} className={css.sentinel} aria-hidden="true" />
              )}
            </ul>}
          </div>
        )
      })}
      {archiveRequest !== undefined && (
        <ArchiveConfirm
          request={archiveRequest}
          stopAndArchive={stopAndArchive}
          onSettle={() => { setArchiveRequest(undefined) }}
          t={t}
        />
      )}
      {renameRequest !== undefined && (
        <RenameDialog
          key={renameRequest.id}
          request={renameRequest}
          rename={rename}
          onSettle={() => { setRenameRequest(undefined) }}
          t={t}
        />
      )}
    </div>
  )
  // The two blocks portal to two different hosts: the 置顶 area in front of the
  // workspace section's header (a standing block of the sidebar, above the
  // 工作区 label), the recent list at the end of the workspace list's scroll
  // area (the column's last content, below the project tree). The status view
  // does not portal the pinned block: those conversations already sit in their
  // status group, and a second copy would put the same one in the column twice.
  if (sectionRoot === undefined || area === undefined) return null
  const showBody = listView === 'status' ? statusGroups.length > 0 : rows.length > 0
  return (
    <>
      {listView === 'timeline' && pinnedBody !== false && createPortal(pinnedBody, sectionRoot)}
      {showBody && createPortal(body, area)}
    </>
  )
}
