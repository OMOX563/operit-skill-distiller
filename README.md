# Operit2 Skill Distiller（经验沉淀器）· v1.1.7

> 仿 Hermes Agent 记忆沉淀与用中进化机制：在 Operit2 中自动观察任务轨迹、识别高价值信号、派子代理复盘并维护插件内置 Skill 库，让 AI 越用越顺手。

| 项目 | 说明 |
| --- | --- |
| 最新版本 | **v1.1.7**（`com.operit2.skill_distiller`，`installation_scope: space`，API `2.0.1`） |
| 项目仓库 | https://github.com/OMOX563/operit-skill-distiller |
| 最新 Release | https://github.com/OMOX563/operit-skill-distiller/releases/tag/v1.1.7 |
| 插件成品 | `dist/skill_distiller-v1.1.7.toolpkg`（插件商店搜索「经验沉淀器」/「Skill Distiller」） |
| 配套文档 | [安装说明（中文 / AI 可执行）](INSTALL.md) ・ [Install Guide (EN)](INSTALL.en.md) ・ [English README](README.en.md) |
| 配套文件 | 元技能 [`SKILL.md`](SKILL.md)（`skill_creator`） ・ 整理工作流 [`workflows/skill-library-weekly-curator.json`](workflows/skill-library-weekly-curator.json) |

---

## 工作原理（Hermes 学习闭环）

```text
Observe（观察）
  复杂任务达标 (tools ≥ 5 & rounds ≥ 3)
  │ 或 高价值信号触发：用中进化(读过技能+工具报错) / 错误恢复(✗→✓) / 跨会话重复模式(≥3次)
  │ （自动抑制无报错的临界纯只读查询噪音）
  ▼ 等待 N 分钟（默认 3 分钟；若对话重新活跃自动顺延）
Distill & Refine（复盘与进化）
  后台派发复盘子代理（附对话摘录 + 脱敏工具证据 + 本轮读过的 usedSkills + 触发信号）
  ├── 价值判断不通过（非程序性/一次性/纯事实）→ 静默结束
  └── 通过 → 优先用 patch 进化本轮用过的技能；支持单次沉淀多个独立技能（一技一事）
  ▼ 安全扫描拦截 → 写入插件内置技能库（不污染正式技能列表）+ Space 多端同步
Reuse（智能复用）
  系统提示按「时间衰减热度 + 新技能 7 天冷启动保护 + 可疑降权」注入目录
  结合「用户输入关键词 + 近期工具名 + triggers 触发短语」推送 Top 3 候选技能
```

> **多入口**：除自动信号触发外，支持说「把刚才的做法总结成技能」手动触发（`skill_distill_now`）、主 AI 主动沉淀，以及标准 `SKILL.md` 双向导入导出（`distilled_skill_export` / `distilled_skill_import`）。

---

## ⚠️ 必装组件（强关联清单）

本插件与元技能 `skill_creator` 是一套完整方案，**只装 `.toolpkg` 视为安装未完成**：

| 组件 | 来源 | 必需 | 缺失影响 |
| --- | --- | --- | --- |
| 插件 `skill_distiller-v1.1.7.toolpkg` | Release / 插件商店 | **必需** | 无任何功能 |
| 配套元技能 `SKILL.md`（`skill_creator`） | [`SKILL.md`](SKILL.md) | **必需** | 子代理退回内嵌精简规则，质量明显下降 |
| 官方子代理插件 `com.operit.subagents ≥ 0.1.7` | 插件商店 / 包管理 | **必需** | 无法派发复盘子代理，任务最终 `failed` |
| 每周整理工作流（Curator） | [`workflows/skill-library-weekly-curator.json`](workflows/skill-library-weekly-curator.json) | 推荐 | 仅少每周日 04:00 自动整理，仍可手动整理 |

### 一分钟上手

1. 确认已安装并启用 `com.operit.subagents ≥ 0.1.7`。
2. 安装元技能：将 `SKILL.md` 放到 `<skills_dir>/skill_creator/SKILL.md` 并设为 `visible true`。
3. 导入并启用 `skill_distiller-v1.1.7.toolpkg`。
4. 验收：调用 `skill_distill_status` 返回 `config`；工具箱出现 **「经验沉淀技能库」**。

> **交给 AI 自动安装**：把 [`INSTALL.md`](INSTALL.md) 直接发给 Operit2 的 AI，说「按这份安装说明帮我安装」。

---

## 核心特性

### 1. 用中进化与高价值信号触发
- **用中进化（Refine-on-Use）**：自动记录主 AI 本轮读取过的技能（`usedSkills`）；若期间遇到工具报错并修复，立刻走快速通道触发复盘，并在任务提示里点名要求子代理优先 `patch` 修补这些技能。
- **错误恢复与重复模式触发**：出现 `✗ → ✓` 排障恢复轨迹时自动降低门槛（3 次工具 / 2 轮即可复盘）；跨会话重复出现 ≥3 次的同类短流程（内存 FNV-1a 哈希指纹，不留原始用户输入）自动抬升触发；临界纯只读查询噪音自动抑制。
- **单次多技能沉淀 + 补丁优先**：一次复杂任务含多个独立可复用经验时，可同次维护/新建多个技能（`job.skills` 完整跟踪并聚合通知）；默认 `distilled_skill_patch` 局部修改，自动保留历史快照支持一键回滚，长脚本/模板放 L2 附件。

### 2. 智能技能路由与生态互通
- **更精准的候选匹配**：结合当前用户输入关键词、**当前会话近期调用过的工具名**与技能可选 `triggers`（触发短语），在目录顶部推送最多 3 条候选技能；支持 `distilled_skill_read({names:"a,b"})` 一次批量读最多 5 个。
- **冷启动保护与可疑降权**：目录排序采用「30 天时间衰减热度 + 新技能 7 天保底 2 个冷启动槽位」，避免新技能永远被老技能挤出目录；失败率偏高的 `suspicious` 技能自动降权并标注 `[待复核]`。
- **条件激活**：支持 `platforms` 与 `requires_tools` 按当前平台和可用工具过滤。
- **标准 `SKILL.md` 导入/导出**：支持 `distilled_skill_export` / `distilled_skill_import` 导出或导入兼容 `agentskills.io` / Operit2 的标准 YAML frontmatter `SKILL.md`，方便分享、备份或晋升为正式技能（导入走完整安全校验）。

### 3. 跨设备空间同步与多层安全防护
- **本地/空间分离**：队列、日志与设备本地使用统计留在 `<localDataDir>/skill-distiller.preferences.json`；技能内容通过 `<spaceDataDir>/skill-library.json` 跨设备 LWW 同步（30 天墓碑 + 防误删拦截 + 损坏仅写本地）。
- **安全扫描与全链路脱敏**：
  - 写入阻断私钥、`sk-/ghp_/AKIA/xox-/JWT`、`Bearer`/`Basic`、明文凭据与会话参数、URL 内嵌密码、手机号、身份证号与提示注入，覆盖正文及全部元数据（含 `triggers`）；对过短无步骤的静态事实给出软警告。
  - 状态机解析外层引号与参数/值引号，完整遮盖 `Authorization`/`Proxy-Authorization`/`Cookie`/`Set-Cookie`/`X-Auth-*`/`X-Session-*`、独立加引号认证值、会话参数、转义 JSON 与 `curl -u/--cookie`；`open()` 在截断前全量清洗旧记录并幂等落盘。

---

## 模型工具（14 个）与环境变量（9 个）

| 工具 | 作用 |
| --- | --- |
| `skill_distill_now` / `skill_distill_status` | 手动立即沉淀 / 查看配置、任务（含 `signal`/`usedSkills`/`skills`）、`skipStats` 与日志 |
| `distilled_skill_list` / `search` | 列出全部或按关键词 / 标签 / 触发短语 / 类别检索 |
| `distilled_skill_read` | 读取单个技能、指定 `path` 附件，或通过 `names` 一次读 ≤5 个 |
| `distilled_skill_patch` / `save` | **更新首选**局部补丁 / 新建或整篇重写（支持 `triggers`） |
| `distilled_skill_file_write` / `delete` | 管理 `references/`、`templates/`、`scripts/`、`assets/` L2 附件 |
| `distilled_skill_restore` / `archive` | 从历史快照回滚 / 归档与恢复 |
| `distilled_skill_export` / `import` | 导出或导入标准 YAML frontmatter `SKILL.md` |
| `distilled_chat_page` | 复盘子代理专用：按页翻看父对话更早消息 |

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `SKILL_DISTILLER_ENABLED` | `true` | 是否自动沉淀 |
| `SKILL_DISTILLER_DELAY_MINUTES` | `3` | 任务结束后等待分钟数（0–120） |
| `SKILL_DISTILLER_MIN_TOOL_CALLS` | `5` | 常规有效工具调用门槛（0–100） |
| `SKILL_DISTILLER_MIN_ROUNDS` | `3` | 常规模型轮次门槛（0–50，0 关闭） |
| `SKILL_DISTILLER_SKILL_NAME` | `skill_creator` | 子代理优先加载的元技能名 |
| `SKILL_DISTILLER_DEBUG` | `false` | 详细 DEBUG 日志 |
| `SKILL_DISTILLER_MAX_CONTENT_CHARS` | `6000` | 单技能正文上限（1000–12000） |
| `SKILL_DISTILLER_MAX_FILES_TOTAL_CHARS` | `6000` | 单技能附件合计上限（500–12000） |
| `SKILL_DISTILLER_MAX_HISTORY` | `2` | 每技能历史快照数（0–5） |

---

## 工程结构与本地验证（零外部依赖）

本仓库已纳入模块化源码（`src/`，其中 `service` 按职责平铺拆分为 `service-runtime`/`service-traces`/`service-sync`/`service-store`/`service-library`/`service-scheduler`/`service.js`，全包仅使用 `./` 同级相对引用以兼容 Operit2 VFS 加载器）、自动化安全与 Hermes 闭环测试（`tests/`）及强制门禁打包脚本（`scripts/pack.py`）：

```bash
node tests/run.mjs       # 运行 41 组安全对抗、Hermes 学习闭环与空间同步安全测试
node scripts/check.mjs   # 校验 manifest、METADATA（14 工具 / 9 环境变量）与钩子/UI 注册
python scripts/pack.py   # 自动执行上述全部门禁检查，全部通过后生成 dist/skill_distiller-v1.1.7.toolpkg
```

---

## 版本记录

- **v1.1.7**：针对安全审核 6 项深度加固——移除共享副本流程中跳过非原子自动推送（含冷启动 `open` 与循环重读），保证移除流程的每次共享写入均执行原子版本校验（`expectedVersion` / `edit` / `apply` CAS），遇并发冲突自动重读并合并重试；迁移到 `Tools.Storage.objects` 后自动清理旧共享文件 `skill-library.json`，且确认移除共享副本时校验原处旧文件不再残留目标副本后才回报成功（清除/校验失败时 fail-closed）；确认移除共享副本时严格只处理共享副本、绝不自动覆盖或发布本机版本，各设备同名本机内容完整保留（发布本机版本需另行保存）；共享副本移除记录独立存放在顶层 `sharedPurged` 字段（与 `pendingSharedPurges`），老版本设备（`≤ v1.1.5`）完全忽略不会误删本机副本，同时兼容迁移 `v1.1.6` 遗留条目；升级 O(n) POSIX shell 参数解析器，先按单双引号、ANSI-C `$'...'`、反斜杠转义、行续行及 JSON/子 shell 包装还原 `curl` 命令名与选项（`"-b"`、`-\b`、`-""b`、`"-sLb"`、`--'cookie'`、`"-H"` 等），再逐项检查并遮盖 Cookie/认证内容；自动/手动复盘排队时记录本轮结束消息位置（消息 ID + 时间戳 + 非可逆 SHA-256 尾部指纹），延迟生成摘录与子代理翻页均严格限制在该位置之前，彻底隔绝后续新轮次消息。

- **v1.1.6**：针对安全审核 6 项深度加固——共享副本移除记录限定为 `scope: "remote"` 仅作用于共享副本，跨设备合并时严格保留未经确认的本机副本（且不回推覆盖共享移除记录）；读取共享空间失败时删除本机技能仅删除本机副本、不写入墓碑，恢复同步后同名共享副本仍须另行确认；共享副本移除改用共享端原子版本校验写入（优先 `Tools.Storage.objects` `expectedVersion` CAS，其次单次 `Tools.Files.edit`/`apply`/`create` CAS，缺失原子接口时 fail-closed），遇并发冲突自动重读并合并重试；确认共享写入成功后才把本次移除记录持久化到本机（共享写失败绝不提前落盘，杜绝本机撤销失败导致重启误删）；扩展 `curl` 解析器识别绝对与相对路径调用（`/usr/bin/curl`、`./curl`、`../bin/curl`、`~/bin/curl`、`C:\Windows\System32\curl.exe`、带引号路径及内联代码/JSON），在保存与复盘全链路逐项检查并脱敏 Cookie 参数；YAML 1.2 frontmatter 解析器支持下一行独立缩进的中文别名（`*默认作者` 等）直走现有别名解析流程，固化 40 组自动化门禁测试。

- **v1.1.5**：针对安全审核 5 项深度加固——本机副本与同名共享隔离副本分别展示并独立确认，删除本机技能不再误删或墓碑化未经单独确认的共享副本；确认移除共享副本时在写回前校验共享空间版本，发生并发冲突自动重新合并重试（最多 3 次），并将共享空间写回结果与本机持久化结果解耦分别上报（杜绝已移除却误报失败）；`Set-Cookie` 响应头始终校验每条的首个键值对（含逗号拼接多条 Cookie），仅对后续位置识别 `Path`/`Domain`/`Expires`/`HttpOnly` 等属性；重写 `curl` 短选项 O(n) 解析器，逐个解析同一条命令内多个 `-b`、合并短选项（`-sLb`）、紧贴参数（`-bsid=...` / `-b"..."`）与 `\` 换行续行，覆盖技能保存与复盘脱敏全链路；YAML 1.2 导出为纯数字/数值形态字符串（名称、标签、类别、触发词）自动加引号以保证原样往返导入，并补全合法中文 YAML 1.2 头部支持（无空格引号键 `"作者":"张三"`、含方括号块键、`!!str` 等核心标签、中文锚点/别名、显式键 `?`、`%YAML 1.2` 指令与多行流式集合），固化 38 组自动化门禁测试。

- **v1.1.4**：针对安全审核 5 项精准修复——按 Operit2 宿主提供的模块段与路由段校验「经验沉淀技能库」页面（兼容 `toolpkg_compose_dsl:`/`toolpkg_compose:`、`screen:`/`legacy:` 与 `toolpkg:<pkg>:ui:skill_library` 路由段及 3 段格式，同时继续阻断非界面/其他页面调用并保留删除二次确认）；同步时优先保留同名的共享空间隔离副本，禁止本机同名旧版未经确认覆盖；确认移除共享副本前先重读并合并最新共享空间以保留其他设备改动，且仅在 `Tools.Files.write` 成功写回后才提示已移除（写失败自动回滚状态）；逐项检查每条 `Cookie` / `Set-Cookie`（含 `curl -H` / JSON / 数组 / YAML 列表 / `--cookie` / `-b`）内的全部键值对，仅在全部为占位符时放行；升级 YAML 1.2 Core Schema frontmatter 解析器，完整支持合法中文元数据键/值与 `...` 结束标记，并严格校验 `name` 与 `description` 必须为非空字符串（拒绝未加引号的布尔值、数字与空值），固化 36 组自动化门禁测试。

- **v1.1.3**：针对安全审核 8 项加固——校验宿主提供的 `callerContextKey` 仅允许技能库 UI 页面读取隔离内容与二次确认删除；复盘翻页改用宿主验证会话身份（`getToolExecutionContext().chatId` / `getChatId()`），禁止跨会话伪造；同步时保留远端隔离项和待清理提示，经 UI 二次确认后再移除共享副本；补齐冒号后换行多行数组认证头扫描（覆盖保存/历史/同步）；整块遮盖多行 PEM/PGP 私钥（含未闭合区块）；删除提示遮盖敏感技能名并在写回前将旧明文删除记录转为 SHA-256 哈希；查重候选排除隔离技能并遮盖历史任务敏感名称；升级标准 YAML 1.2 frontmatter 解析器（支持标准嵌套元数据与行尾注释，非法描述严格阻断保存），固化 34 组自动化门禁测试。
- **v1.1.2**：全面对齐 Hermes 学习闭环并完成工程模块化重构——新增用中进化（`usedSkills` 回流 + `skill-refine` 快速通道）、错误恢复与跨会话重复模式触发、只读查询噪音抑制、跨轮近期工具与 `triggers` 路由、新技能冷启动保护与可疑降权、静态事实软警告、标准 `SKILL.md` 导入导出、单次多技能沉淀；平铺拆分 `src/service-*.js`（零 `../` 引用确保 Operit2 兼容）并固化发版前安全/功能/同步门禁测试；状态机重写认证头/外层与参数引号/HTML 实体/会话参数脱敏、消除反斜杠 ReDoS、加固旧记录清理；强化 Operit2 空间同步（零临时文件、本地统计与空间写入隔离、中途空文件保护、离线墓碑持久化、防时钟偏差/历史裁剪乒乓及自动推送熔断）；升级每周整理工作流（Curator）。
- **v1.0.11 ~ v1.0.2**：多技能沉淀初版、历次安全审核与空间同步加固迭代。

> **vibecoding 声明**：本项目由作者与 AI 结对开发完成，无商业 SLA；使用前请按需检查工作流与配置。
