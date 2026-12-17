# SubBoost v2.20.0

基于上游 [SubBoost/subboost](https://github.com/SubBoost/subboost) v2.12.0 的分支版本。本版本参考并吸纳了 [G1oow/SubBoost-Worker-Lite](https://github.com/G1oow/SubBoost-Worker-Lite)（AGPL-3.0-only）的视觉设计语言、静态拓扑背景素材与微动效交互细节，全面升级深浅双主题界面与仪表板体验。

## 中文

### 界面质感与动效升级

- **双主题卡片描边、高光与主色激活胶囊。** 为深色与浅色主题补充细腻的卡片描边、顶部内高光与分层阴影，将分段胶囊激活态升级为带品牌主色混入的高亮胶囊，并统一状态提示条语义令牌。
- **可选全站拓扑流动背景。** 新增深浅两套静态拓扑 SVG 背景与顶栏一键开关（自动持久化并支持首屏无闪烁注入），在系统开启减弱动效时自动静止。
- **独立轻量微动效层。** 新增 `SpotlightCard` 桌面悬停微光卡片、`GrowBar` 平滑占比条、`SegmentedControl` 滑动胶囊、`LoadingButton` 与 `DisclosureChevron`，全部采用无回弹过冲的平滑过渡并遵循 `prefers-reduced-motion`。
- **顶栏滑动胶囊与移动端底栏精修。** 桌面端主导航接入共享滑动胶囊，移动端底部导航增加顶部激活指示条与安全区留白。

### 我的订阅仪表板与分享弹窗升级

- **状态 Hero 卡片与一键全部刷新。** `/dashboard` 顶部新增运行状态 Hero 卡片，集中展示订阅总数、总节点数、最近更新时间和自动更新数量，并支持一键批量刷新全部订阅。
- **节点协议分布与订阅健康双栏视图。** 订阅摘要接口在现有解密流程内聚合输出 `protocolCounts`（零额外数据库查询），仪表板以双栏卡片展示各协议节点占比条与订阅健康状态。
- **订阅分享二维码弹窗与 PNG 导出。** 升级二维码弹窗为完整分享面板，包含白底圆角二维码框、可全选等宽链接框、凭据安全警示条，以及「保存二维码 PNG」「打开链接」「复制链接」三联按钮。
- **全视口响应式优化。** 优化平板与窄屏下订阅列表行的分层布局，避免操作按钮挤压订阅名称与链接。

升级步骤：运行 `docker compose pull && docker compose up -d`，数据不受影响。

## English

### Theme polish, topology background, and motion layer

- **Refined dark and light surfaces.** Added card borders, inner top highlights, layered elevation shadows, semantic status note tokens, and primary-tinted active segmented pills across both dark and light themes.
- **Toggleable topology background.** Added dark and light static topology SVG backgrounds with a header toggle, persisted preference, and pre-paint init script to prevent theme or background flash.
- **Reusable motion primitives.** Introduced `SpotlightCard`, `GrowBar`, `SegmentedControl`, `LoadingButton`, and `DisclosureChevron` backed by smooth zero-overshoot tween transitions and `prefers-reduced-motion` support.
- **Navigation polish.** Upgraded desktop navigation with a shared sliding active pill and added a top active bar indicator and safe-area padding to the mobile bottom navigation bar.

### Dashboard overview and QR share dialog

- **Status Hero Card with batch refresh.** Added a top dashboard Hero card summarizing overall health, active subscriptions, total nodes, latest update timestamp, and a one-click Refresh All action.
- **Protocol distribution and subscription health insights.** Extended subscription summary serialization with `protocolCounts` (computed in-memory with zero extra database queries) to power protocol breakdown bars and subscription health rows on `/dashboard`.
- **Upgraded QR share dialog and PNG export.** Added a rounded white QR frame, selectable monospace URL box, credential security notice, and Save PNG, Open Link, and Copy Link actions.
- **Responsive tablet and mobile layout.** Adjusted subscription row breakpoints below `xl` so subscription titles, URLs, and all action buttons stay cleanly aligned across desktop, tablet, and mobile viewports.

Upgrade steps: run `docker compose pull && docker compose up -d`. Existing data is preserved.
