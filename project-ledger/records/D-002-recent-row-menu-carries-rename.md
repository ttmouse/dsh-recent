# D-002：最近行的 ⋯ 菜单补齐「重命名」，自带同款对话框

```json
{
  "id": "D-002",
  "kind": "decision",
  "status": "active",
  "summary": "最近行菜单与外壳会话菜单四项齐平（置顶/重命名/分叉/归档）；改名走 ctx.sessions 的 binding.session.rename（同一 workspaceOperation 来源标签），对话框由插件自带",
  "scope": ["src/client"],
  "sources": ["src/client/RecentSessions.tsx", "src/client/sessionActions.ts", "src/client/index.ts", "src/client/locales.ts", "tests/session-actions.spec.ts"],
  "relations": [{ "type": "constrained-by", "target": "C-001" }],
  "key": "recent-row-menu-rename",
  "recorded_at": "2026-10-18"
}
```

## 为什么

豆爸反馈（2026-10-18，附截图）：最近列表的 ⋯ 菜单只有置顶/分叉/归档，比工作区树的会话菜单少一项「重命名」，要求两边一致。此前 README 记为「刻意差异」——理由是外壳的改名对话框由 `ui-workspace` 的浏览器私有 store（`shortcutControls.renameTarget`）驱动，插件拿不到入口。

## 实现

- 入口可达：改名本身不走私有 store。外壳的落地点是 `sessions.using(sessionId, { source: 'workspaceOperation' }, ref => ref.binding.session.rename(title))`（`ui-workspace` src/client/index.ts:161），`ISessions.using` 与 `SessionFace.rename` 都是公开面，`ctx.sessions` 已在插件 inject 列表内。
- `sessionActions.ts`：`RecentActions` 加 `rename(sessionId, title): Promise<void>`；`recentActions(uiWorkspace, sessions)` 多收一个 `ctx.sessions`；宿主拒绝（`result.ok === false`）抛 `new Error(result.error.message)` 交对话框显示。
- `RecentSessions.tsx`：菜单加 `{ id: 'rename', label: t('menu.renameSession'), icon: <IconEditOutlineRegular size={14} /> }`（位置与外壳一致，在 pin 与 fork 之间）；自带 `RenameDialog`（44px 输入框、`data-modal-autofocus`、聚焦全选、Enter 提交、IME composition 的 Enter 不提交、错误行走 `css.archiveError`）。请求由 section 持有（`renameRequest`），因为菜单随行卸载；对话框 `key={id}` 保证换一行就是新草稿。
- 行标题即时更新：`rename` 成功后 Host 的 `title` 投影被 settle，`displayTitle` 随之变化，而插件行读的正是 `displayTitle`——不需要额外本地状态。

## 未选方案

- 复用外壳对话框：私有 store，无公开入口，不可行。
- 直接 `ctx.sessions.binding(id)?.session.rename()`（省一次 `using`）：`binding(id)` 只借已持有的代，插件不持有则拿不到；`using` 自带借用/释放，是外壳同款路径。
- 本地先改行标题再等 Host 回执（乐观更新）：会在 Host 拒绝时留下错标题，且与投影的真源冲突。
