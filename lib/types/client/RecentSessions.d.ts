import type { ReactNode } from 'react';
import type { StateDotState } from '@deepseek-ai/dsh-client-ui-primitives';
import type { PropsLocale, PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import type { RecentRow } from './rows.ts';
import type { RecentActions } from './sessionActions.ts';
import { NS } from './locales.ts';
/** The component's locale seat, shared with the row-rendering helpers. */
type RecentTranslate = TranslateNS<typeof NS>;
/** Composed component props: owner share + standard kit + injected actions + locale seat. */
export type RecentSessionsProps = PropsRuntime<'sidebar.footer.action'> & RecentActions & PropsLocale<typeof NS>;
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
export declare function rowState(row: RecentRow): StateDotState;
/**
 * The live-state line one row and its card carry: the interaction that waits on
 * this user, live activity, the unread completion reminder, or rest. The
 * shell's card says the same thing in the same order, and it names rest
 * explicitly — so this returns a label for every state.
 *
 * The row and the card disagree about rest on purpose, and the shell is the
 * reason: a row whose leading cell says nothing is a row the shell has handed
 * to its own `sidebar.session.row.leading` seat (the scheduled-task clock), so
 * a neutral ring painted there would sit on top of whatever that seat renders.
 * The row therefore gates on {@link rowState}, while the card — which has the
 * whole line to itself — names rest the way the shell's card does.
 * @param row - the derived row.
 * @param t - locale seat.
 * @returns the label for this row's state.
 */
export declare function statusLabel(row: RecentRow, t: RecentTranslate): string;
/**
 * Render the 最近 section and keep the workspace section folded the same way.
 * @param props - composed slot props (owner wide flag, standard kit hooks, injected actions, locale seat).
 * @returns the section element, or null while the rail is collapsed or no session holds history.
 */
export declare function RecentSessions({ wide, t, useSessions, useSessionStatus, useWorkspaces, open, archive, stopAndArchive, pin, unpin, rename, fork, }: RecentSessionsProps): ReactNode;
export {};
//# sourceMappingURL=RecentSessions.d.ts.map