/**
 * Persistence for the section's view options.
 *
 * A view option is a setting, not a look: the choice to name each row's project
 * survives reloads and browser restarts, and so does the workspace list's
 * unfolded choice (held alongside this key in ./workspaceFold.ts). The sidebar
 * column is browser-local chrome, so the browser's own
 * store is the right registry; the shell's account-level settings would carry
 * the choice across machines that never shared the list's look anyway.
 */
/** How the conversation column is organized. Timeline is the column as it shipped. */
export type ConversationListView = 'timeline' | 'status';
/**
 * Interpret one stored raw value. Only the exact string `'1'` counts as on:
 * anything else — absent, empty, corrupted — means the default, so a bad
 * stored value degrades to the quiet single-line list rather than getting
 * stuck showing a line the operator turned off.
 * @param raw - the raw stored value (null when the key is absent).
 * @returns whether the project line shows.
 */
export declare function parseStoredFlag(raw: string | null): boolean;
/**
 * Read the stored project-line choice.
 * @param store - the storage to read (the browser's local store, or a test double).
 * @returns whether the project line shows.
 */
export declare function loadShowWorkspace(store?: Pick<Storage, 'getItem'>): boolean;
/**
 * Store the project-line choice. A failed write (private mode, quota) is not
 * an error the section can act on — the choice still holds for this visit.
 * @param value - whether the project line should show.
 * @param store - the storage to write (the browser's local store, or a test double).
 */
export declare function saveShowWorkspace(value: boolean, store?: Pick<Storage, 'setItem'>): void;
/**
 * Interpret one stored list view. Only the exact string `'status'` selects the
 * status view; anything else — absent, empty, corrupted — stays on the timeline,
 * so a bad stored value cannot hide the project tree.
 * @param raw - the raw stored value (null when the key is absent).
 * @returns the view to render.
 */
export declare function parseStoredListView(raw: string | null): ConversationListView;
/**
 * Read the stored conversation-list view.
 * @param store - the storage to read (the browser's local store, or a test double).
 * @returns the view to render.
 */
export declare function loadListView(store?: Pick<Storage, 'getItem'>): ConversationListView;
/**
 * Store the conversation-list view. A failed write is not an error the section
 * can act on — the choice still holds for this visit.
 * @param value - the view to restore next time.
 * @param store - the storage to write (the browser's local store, or a test double).
 */
export declare function saveListView(value: ConversationListView, store?: Pick<Storage, 'setItem'>): void;
//# sourceMappingURL=viewOptions.d.ts.map