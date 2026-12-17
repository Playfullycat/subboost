# SubBoost v2.19.0

基于上游 [SubBoost/subboost](https://github.com/SubBoost/subboost) v2.12.0 同步合并的分支版本（完整保留本分支单文件 Docker Compose 部署、默认 DNS / Geo 镜像优化、分流分组与规则库分类筛选、以及备份恢复功能）。

## 中文

### 上游 v2.12.0 功能同步

- **Tailscale 节点配置与表单编辑。** 新增在订阅源中独立管理与表单编辑 Tailscale 节点的能力，并补充协议校验与 YAML 源节点解析。认证密钥会随订阅配置下发，请妥善保管订阅链接。
- **规则与代理组所有权及顺序修复。** 改进规则和代理组编辑模型，引入结构化目标激活与规则投影逻辑，修复移动、停用或重命名代理组后规则目标、排序与引用保持异常的问题，并支持被禁用目标自动隐藏而非误回退。
- **首页模板选择支持「我的模板」。** 首页快速模式模板选择器现可直接选用已保存的自定义模板，并修复应用模板时覆盖正在编辑的订阅名称与备注信息的问题。
- **表单与短屏交互体验改进。** 完善未保存内容提醒，优化短屏环境下弹窗滚动布局以及长节点列表操作体验。

### 安全性加固与依赖升级

- **登录、订阅解析与规则拉取安全加固。** 引入登录请求体大小限制与未知账号排队保护，强化 YAML 语法及节点解析预算限制，并收紧远程规则索引拉取的传输与时效校验（同时保留本分支的 `TRUST_PROXY_HEADERS=cloudflare` 代理头识别）。
- **核心依赖安全更新。** 升级 `next` 与 `eslint-config-next` 至 `16.4.6`、`eslint` 至 `10.15.0`，并通过 overrides 锁定 `effect@3.22.1`。

### 分支定制完整保留

- 继续保留本分支零配置单文件 `docker-compose.yml`、默认域名型海外 DoH + 静态 `hosts` 引导、动态 Geo 镜像同步、独立 `AI 服务` 分类与 `TikTok` 分组、三层规则库检索与分类快捷筛选芯片，以及加密备份恢复能力；未引入上游传统 shell 安装脚本。

升级步骤：运行 `docker compose pull && docker compose up -d`，数据不受影响。

## English

### Synced from upstream v2.12.0

- **Tailscale node configuration and form editing.** Added dedicated Tailscale node management and form editing inside subscription sources, along with protocol sanitization and YAML source node parsing. Authentication keys are included in generated subscription configs, so keep subscription links private.
- **Rule and proxy group ownership and ordering fixes.** Refined rule target activation and group rule projection so moving, disabling, or renaming proxy groups preserves targets, ordering, and references reliably without unexpected fallbacks.
- **"My Templates" in the home template picker.** Saved custom templates are now available directly in the home template picker, and applying a template no longer overwrites the subscription details currently being edited.
- **Unsaved input warnings and dialog ergonomics.** Improved unsaved-input prompts and made dialogs more usable on short viewports and long node lists.

### Security hardening and dependency upgrades

- **Login, parser, and rule-catalog security hardening.** Added login request-body limits and unknown-account queuing, enforced YAML syntax and parser resource budgets, and hardened remote rule catalog transport and freshness checks while preserving this fork's `TRUST_PROXY_HEADERS=cloudflare` support.
- **Dependency security updates.** Upgraded `next` and `eslint-config-next` to `16.4.6`, `eslint` to `10.15.0`, and pinned `effect@3.22.1` via overrides.

### Fork customizations preserved

- Retains this fork's single-file `docker-compose.yml` deployment, domain-based overseas DoH + static `hosts` bootstrap, synced Geo mirrors, dedicated `AI 服务` category and `TikTok` group, three-tier rule search with category filter chips, and encrypted backup/restore (upstream's legacy shell installer scripts remain excluded).

Upgrade steps: run `docker compose pull && docker compose up -d`. Existing data is preserved.
