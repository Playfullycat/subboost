# SubBoost v2.22.0

基于上游 [SubBoost/subboost](https://github.com/SubBoost/subboost) v2.12.0 的分支版本。本版本在分流代理组高级模式中新增了按单个分流组独立拖拽「导入源」排序的能力，使下方已启用成员与最终生成的 Clash 代理组成员按该导入源顺序自动排列。

## 中文

### 分流代理组独立导入源拖拽排序

- **单组独立可拖拽导入源列表。** 每个分流代理组的高级筛选面板均支持鼠标拖拽与紧凑上下箭头调整「导入源」顺序，并优化了三栏列宽比例以完整显示源备注。每个分流组各自保存独立 `sourceOrder`，不影响顶部「节点导入」全局顺序，未勾选任何复选框匹配全部源时同样按该顺序排列。
- **节点与独立源分组双槽位稳定重排。** 调整导入源顺序后，保留 `自动选择`、`节点选择`、`DIRECT`、`REJECT` 及普通自定义分组等策略槽位不动，将该组内的具体节点与开启了「独立成组」的源分组同步按新源顺序排列，同一导入源内部保持原有节点顺序。
- **兼容单条手动微调与恢复默认成员。** 若当前分流组存在历史单条成员微调，调整导入源顺序时会自动将源关联成员按新源顺序重排并保留同源内部的单条微调顺序；点击 **恢复默认成员** 仅清除单条成员覆盖，完整保留当前「导入源」勾选与排序。
- **自动更新归位与删源引用清理。** `sourceOrder` 随订阅保存、回填、模板校验与服务端定时刷新持久生效，自动更新拉取的新节点会自动按对应源位置归位；删除导入源时自动清理各分流组内残留的源 ID。

升级时运行 `docker compose pull && docker compose up -d`，已有数据不受影响。

## English

### Per-group draggable import source ordering

- **Independent per-group draggable source list.** Added drag-and-drop handles and compact vertical reorder buttons to the import source list inside each proxy group's advanced panel, along with refined three-column proportions so full source remarks remain readable. Each proxy group stores its own `sourceOrder` without mutating the top-level global source order, applying even when no source filter checkboxes are checked.
- **Two-bucket slot-preserving member sort.** Fixed policy, built-in module, and ordinary custom group slots stay anchored in place while source-bound standalone proxy groups and imported nodes each stable-sort by `sourceOrder`, preserving original node order within each source.
- **Coexistence with single-member tuning and member reset.** Reordering import sources automatically re-sorts source-owned items inside existing `memberOrder` overrides while keeping within-source fine-tuning intact. Clicking **Restore Default Members** resets single-member overrides while preserving `sourceIds` and `sourceOrder`.
- **Scheduled refresh fidelity and source deletion cleanup.** Persisted `sourceOrder` across subscription save, reload, template validation, and scheduled auto-updates so newly fetched nodes land in their configured source order, and pruned deleted source IDs from `sourceIds` and `sourceOrder` automatically.

To upgrade, run `docker compose pull && docker compose up -d`. Existing data is preserved.
