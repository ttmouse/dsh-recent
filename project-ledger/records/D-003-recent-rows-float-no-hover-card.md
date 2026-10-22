# D-003：最近行不再有悬停浮层

```json
{
  "id": "D-003",
  "kind": "decision",
  "status": "active",
  "summary": "最近列表的行去掉悬停浮层（HoverCard + 卡片内容 + stale 隐藏机制 + 卡片样式全部移除）；悬停只剩高亮与尾格换出，跨项目归属改由「显示项目名称」视图选项承担",
  "scope": ["src/client"],
  "sources": ["src/client/RecentSessions.tsx", "src/client/RecentSessions.module.css", "src/client/locales.ts", "tests/recent-rows.spec.mjs"],
  "relations": [{ "type": "constrained-by", "target": "C-001" }],
  "key": "recent-rows-float-no-hover-card",
  "recorded_at": "2026-10-22"
}
```

## 为什么

豆爸反馈（2026-10-22，附截图）：最近列表的行悬停时弹出的深色卡片（完整标题 / 19分钟前 / tmp / 进行中）要移除掉。

## 实现

- `RecentSessions.tsx`：去掉 `HoverCard` 包裹（行直接是 `li` 的唯一子元素）、`RecentRowCard` 组件、`hoverTimeLabel`、`CARD_DWELL_MS`、section 的 `hoveredID` 状态与 `stale` / `onHover` 传参；`copyText` / `copyLabel` / `copiedLabel` 三个复制属性随卡片一起移除。
- `RecentSessions.module.css`：删除 `.card` / `.cardTitle` / `.cardTime` / `.cardStatus` / `.cardWorkspace` / `.cardFolder` / `.cardWorkspaceName` 与 `body > div:has(> [data-recent-stale])`（这条是靠 `:has` 从卡片内容向上够到外壳 portalled 包装层的隐藏规则）。
- `locales.ts`：`time.ago` 只服务卡片的年龄行，随卡片一起删除（`zh` / `en` 与 `RecentKey` 同步）。
- 行的其余行为不变：悬停高亮层、尾格固定 74px 与三个占用者互斥挂载、⋯ 菜单（置顶 / 重命名 / 分叉 / 归档）、归档、置顶、点击打开、拖拽、状态点与 `aria-selected`。

## 副作用与取舍

- **完整标题仍可达**：行的 `aria-label` 就是全文（`row.open` 模板），读屏与键盘用户拿得到；视觉上保持省略号。
- **跨项目归属搬家**：外壳把「这条会话属于哪个项目」放在会话卡片的扩展行（`sidebar.session.row.hover` 座位）。卡片没了，这个事实改由已有的「显示项目名称」视图选项承担——打开后每行标题下方多一行 12px 三级色项目名，关掉就是单行紧凑列表。
- **外壳自己的浮层不受影响**：只改本插件；工作区树的会话卡片是 `ui-workspace` 自己的 `HoverCard`，仍然存在。

## 未选方案

- 换成外壳同款 `HoverCard` 但延迟更长：用户要的是移除，不是换节奏。
- 用原生 `title` 属性代替浮层：会引入外壳同款浮层之外的第二种提示，且 `title` 在触屏上不可用。
- 保留卡片但缩小：诉求是「移除掉」，缩小仍留着浮层。
