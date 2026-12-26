# SubBoost v2.21.1

基于上游 [SubBoost/subboost](https://github.com/SubBoost/subboost) v2.12.0 的分支版本。本补丁版本修复了分流代理组高级面板内「导入源」筛选列表未同步显示导入源备注以及空源过滤后序号偏移的问题。

## 中文

### 问题修复

- **同步分流组高级面板内的导入源备注。** 修复修改订阅或节点源备注后，展开分流代理组高级筛选面板时「导入源」复选框仍显示旧的 `#序号 类型` 或 `tag` 的问题，现在会实时显示最新源备注。
- **保持导入源真实序号一致。** 修复当前方存在未导入节点的空源时，后方无备注导入源在分流组筛选面板中的 `#序号` 前移错位的问题，确保与上方节点导入卡片序号严格对应。

升级时运行 `docker compose pull && docker compose up -d`，已有数据不受影响。

## English

### Bug fixes

- **Sync edited source remarks in proxy group source filters.** Fixed the source filter checklist inside expanded proxy group advanced settings so edited source remarks appear and update immediately instead of falling back to legacy tags or type labels.
- **Preserve 1-based source slot numbers.** Indexed sources before filtering out sources with zero active nodes so unremarked sources keep the exact `#N` slot number shown in the source import list.

To upgrade, run `docker compose pull && docker compose up -d`. Existing data is preserved.
