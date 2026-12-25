# SubBoost v2.21.0

基于上游 [SubBoost/subboost](https://github.com/SubBoost/subboost) v2.12.0 的分支版本。本版本在配置生成器的节点导入环节新增了 DIY 自定义协议节点编辑器、导入源行内可编辑备注，以及单订阅独立成组与跨分流组直选能力。

## 中文

### DIY 协议节点编辑器

- **内置 8 套自定义与前沿协议预设。** 添加输入源菜单新增 **DIY 协议节点** 入口，内置 `mieru`、`masque`、`sudoku`、`trusttunnel`、`wireguard`、`snell`、`ssh` 协议模板与纯自定义协议名模式，覆盖 Mihomo 常见与新型协议。
- **结构化表单与扩展 YAML 透传。** 提供必填参数校验、多类型结构化字段、任意附加 YAML 键值透传以及实时单节点 YAML 预览。
- **标准 YAML 源无损多节点增删改。** 底层复用标准 `yaml` 输入源存储，无需改动数据库表结构即可在同一源内新增、切换编辑与删除多个自定义协议节点，并完整保留未知扩展字段与刷新后二次回填体验。

### 导入源行内备注与独立成组

- **行内点击编辑源备注。** 快捷模式、高级模式与源编辑弹窗均支持点击标题直接编辑源备注。备注与节点命名前缀标签完全独立，修改备注不会给节点名拼接前缀，也不会触发远程订阅重新拉取。
- **单源一键独立成组。** 每个导入源均新增 **独立成组** 复选框，支持多个订阅源同时各自成组。默认使用 `select` 策略并将该源节点排在 `DIRECT` 与 `REJECT` 之前，开启 `proxy-providers` 时自动绑定对应 `url_<safeId>` 提供者。
- **全局分流组直选与自动同步清理。** 独立分组可在 **分流代理组** 中自由切换为自动测速或故障转移策略，并可在 `节点选择`、内置业务分流模块、其他自定义分组、规则目标选择器与中转代理组中直接选用。修改源备注会自动同步分组名与引用，取消勾选或删除源会自动清理分组及孤立引用。

升级时运行 `docker compose pull && docker compose up -d`，已有数据不受影响。

## English

### DIY protocol node builder

- **Eight built-in protocol presets.** Added a **DIY Protocol Node** entry to the add-source menu with presets for `mieru`, `masque`, `sudoku`, `trusttunnel`, `wireguard`, `snell`, `ssh`, and a blank custom `type` mode.
- **Structured fields with extra YAML passthrough.** Added required-field validation, typed controls for strings, numbers, booleans, and nested YAML blocks, arbitrary extra YAML field passthrough, and a live single-node YAML preview.
- **Lossless multi-node editing on standard YAML sources.** Stored DIY protocol nodes directly inside standard `yaml` sources with zero database schema changes, preserving unknown fields across create, edit, delete, and saved-subscription reload cycles.

### Inline source remarks and standalone proxy groups

- **Click-to-edit source remarks.** Replaced static source headers in Quick Mode, Advanced Mode, and the source editor dialog with an inline editable remark field. Remarks stay decoupled from node `tag` prefixes, so renaming a source never mutates imported node names or refetches remote URLs.
- **Per-source standalone proxy groups.** Added an independent standalone group checkbox on every source card so multiple sources can each form their own proxy group at the same time. Source groups default to `select` with the source's own nodes listed ahead of `DIRECT` and `REJECT`, and scope `use` to the matching `url_<safeId>` provider when `proxy-providers` is enabled.
- **Cross-group selection and automatic cleanup.** Standalone source groups appear in custom proxy group settings for strategy switching and are selectable across global node selection, built-in routing groups, custom groups, rule target menus, and dialer relay groups. Renaming a remark updates the group and its references automatically, while unchecking the toggle or removing the source cleans up orphan references.

To upgrade, run `docker compose pull && docker compose up -d`. Existing data is preserved.
