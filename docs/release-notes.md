# SubBoost v2.23.0

基于上游 [SubBoost/subboost](https://github.com/SubBoost/subboost) v2.12.0 的分支版本。本版本将订阅拉取收敛为防风控的单次客户端请求并支持按源指定自定义 `User-Agent`，同时新增按导入源自动拆分地区测速子分组的能力。

## 中文

### 防风控单次订阅拉取与自定义 User-Agent

- **优先 Clash Verge 单次成功即停。** 默认拉取顺序优先发送 `clash-verge/v2.5.2`，首次解析到可用节点快照后立即返回，不再继续轮询后续客户端标识，并移除了易触发机场风控拦截的 Chrome 桌面浏览器 `User-Agent`。
- **按导入源指定专属拉取 User-Agent。** 非 `proxy-providers` 模式的订阅链接在 **高级编辑** 中新增拉取 `User-Agent` 输入框与 5 个常用客户端预设按钮，涵盖 Clash Verge、Mihomo、Clash Meta Android、FlClash 与 v2rayN。配置自定义 `User-Agent` 后，导入与定时刷新严格只发送 1 次该标识请求，不做任何回退重试。

### 按导入源自动拆分地区子分组

- **19 个国家与地区加其他兜底的边界匹配。** 快捷模式与高级模式的每个导入源均新增 **地区分组** 开关。开启后按该源已导入的非信息节点自动生成 `url-test` 地区测速子分组，覆盖 19 个国家与地区及 `🌐 其他` 兜底分组，不会生成空地区组。纯英文地区缩写采用 ASCII 字母边界匹配，避免 `Russia` 误匹配美国或 `Node` 误匹配德国。
- **独立源分组置顶嵌套与全链路同步。** 同一导入源同时开启 **独立成组** 与 **地区分组** 时，该源的 `📦` 独立分组会将所属地区子分组排在原始节点与 `DIRECT`、`REJECT` 之前。修改源备注、增删改节点、调整节点名称过滤、执行服务端定时刷新或关闭 **地区分组** 时，所有关联地区子分组及规则引用均会自动同步重命名或清理残留引用。

升级时运行 `docker compose pull && docker compose up -d`，已有数据不受影响。

## English

### Anti-risk-control subscription fetch and custom User-Agent

- **Single-shot client fetch with no browser fallback.** Default subscription imports try `clash-verge/v2.5.2` first and stop as soon as the first usable node snapshot parses, instead of polling multiple client identifiers on every import. The desktop Chrome `User-Agent` has been removed so subscription servers do not flag requests as browser scraping.
- **Per-source custom User-Agent and client presets.** URL sources that do not use `proxy-providers` mode now expose a fetch `User-Agent` field and five client preset chips in **Advanced Edit** for Clash Verge, Mihomo, Clash Meta Android, FlClash, and v2rayN. When you set a custom `User-Agent`, imports and scheduled refreshes send one request with that header and perform zero fallback retries.

### Per-source automatic region proxy sub-groups

- **Boundary-accurate detection across 19 regions plus fallback.** Every source card in Quick Mode and Advanced Mode adds a **Region Groups** toggle that splits imported non-info nodes from that source into `url-test` sub-groups across 19 countries and regions plus a `🌐 Other` fallback group, omitting empty regions. ASCII letter boundaries guard short English region codes so names like `Russia` do not match the US preset and `Node` does not match Germany.
- **Standalone group nesting and lifecycle sync.** When a source enables both **Standalone Group** and **Region Groups**, its `📦` standalone `select` group places its region sub-groups at the top ahead of raw nodes, `DIRECT`, and `REJECT`. Renaming a source remark, editing or filtering nodes, running scheduled auto-updates, or turning off **Region Groups** updates or prunes every bound region sub-group and cleans up stale rule and member references.

To upgrade, run `docker compose pull && docker compose up -d`. Existing data is preserved.
