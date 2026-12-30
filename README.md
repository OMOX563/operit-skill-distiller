# Operit2 Skill Distiller（经验沉淀器）· v1.0.11

> 仿 Hermes 记忆沉淀机制：在 Operit2 完成复杂任务后，自动派子代理复盘、筛选真正可复用的经验，并沉淀为插件内置 Skill，让 AI 越用越顺手。

| 项目 | 说明 |
| --- | --- |
| 最新版本 | **v1.0.11**（`com.operit2.skill_distiller`，`installation_scope: space`，API `2.0.1`） |
| 项目仓库 | https://github.com/OMOX563/operit-skill-distiller |
| 最新 Release | https://github.com/OMOX563/operit-skill-distiller/releases/tag/v1.0.11 |
| 插件成品 | `dist/skill_distiller-v1.0.11.toolpkg`（插件商店搜索「经验沉淀器」/「Skill Distiller」） |
| 配套文档 | [安装说明（中文 / AI 可执行）](INSTALL.md) ・ [Install Guide (EN)](INSTALL.en.md) ・ [English README](README.en.md) |
| 配套文件 | 元技能 [`SKILL.md`](SKILL.md)（`skill_creator`） ・ 整理工作流 [`workflows/skill-library-weekly-curator.json`](workflows/skill-library-weekly-curator.json) |

---

## 工作原理

```text
复杂任务结束（有效工具调用 ≥ 5 且 模型轮次 ≥ 3）
  │
  ▼ 等待 N 分钟（默认 3 分钟；若对话重新活跃则自动顺延）
后台派发复盘子代理（嵌入最近对话摘录 + 脱敏工具证据，支持翻页）
  │
  ▼ AI 价值判断（可复用 · 已验证 · 未来会用 · 有增量，缺一不可）
  ├── 均不满足 → 回复「不值得沉淀」并静默结束
  └── 满足条件 → 先查后写、维护优先（补丁 → 合并/归档 → 才新建）
                 支持一次复杂任务沉淀多个彼此独立的技能（单技能只做一件事）
  │
  ▼ 安全扫描拦截 → 写入插件内置技能库（不污染 Operit2 正式技能列表）
发送完成提醒 + 自动按输入关键词 / 平台 / 可用工具注入系统提示目录
```

> **多种触发入口**：除复杂任务自动触发外，还可对 AI 说「把刚才的做法总结成技能」手动触发（`skill_distill_now`），或由主 AI 在复杂排障后主动调用 `distilled_skill_patch` / `distilled_skill_save` 沉淀。

---

## ⚠️ 必装组件（插件与配套 Skill 强关联）

本插件与元技能 `skill_creator` 是一套完整方案，**只装 `.toolpkg` 视为安装未完成**：

| 组件 | 来源 | 必需 | 缺失影响 |
| --- | --- | --- | --- |
| 插件 `skill_distiller-v1.0.11.toolpkg` | Release / 插件商店 | **必需** | 无任何功能 |
| 配套元技能 `SKILL.md`（`skill_creator`） | 本仓库 [`SKILL.md`](SKILL.md) | **必需** | 子代理退回内嵌精简规则，沉淀与维护质量明显下降 |
| 官方子代理插件 `com.operit.subagents ≥ 0.1.7` | 插件商店 / 包管理 | **必需** | 无法派发复盘子代理，任务最终 `failed` |
| 每周整理工作流（Curator） | [`workflows/skill-library-weekly-curator.json`](workflows/skill-library-weekly-curator.json) | 推荐 | 仍可手动整理，仅少每周日 04:00 自动整理 |

### 一分钟上手

1. 确认已安装并启用 `com.operit.subagents ≥ 0.1.7`。
2. 安装元技能：将 `SKILL.md` 放到 `<skills_dir>/skill_creator/SKILL.md` 并设置 `visible true`。
3. 导入并启用 `skill_distiller-v1.0.11.toolpkg`。
4. 验收：调用 `skill_distill_status` 返回 `config`；工具箱出现 **「经验沉淀技能库」**。

> **懒人安装**：直接把 [`INSTALL.md`](INSTALL.md) 发给 Operit2 的 AI，说「按这份安装说明帮我安装」，AI 会自动按步骤执行并逐项验收。

---

## 核心特性

### 1. 智能复盘与多技能维护
- **先判断价值，宁缺毋滥**：必须同时满足「可复用、已验证、未来会再用、有增量」，一次性任务或闲聊直接静默跳过。
- **支持单次多技能沉淀**：一次复杂任务若包含多个彼此独立的可复用经验，子代理可在同一次复盘中分别更新或新建多个技能（单次建议 ≤3 个，追踪全部变更并在通知与状态中汇总展示）。
- **补丁优先 + 版本回滚**：默认用 `distilled_skill_patch` 做局部精准替换，避免整篇重写丢失已验证内容；每次修改自动保留历史快照（默认 2 版，全局 200KB 兜底），支持一键回滚。
- **L2 渐进披露附件**：长脚本、模板、参考表存放在 `references/`、`templates/`、`scripts/`、`assets/`（单文件 ≤3000 字、每技能 ≤8 个），正文保持精简、按需读取。
- **兼容宿主计数差异**：自动按「宿主 turn 计数 → 插件工具生命周期自计数 → `currentRound` 兜底」解析有效工具次数，兼容 turn 计数恒为 0 的宿主版本。

### 2. 精准检索、条件激活与质量反馈
- **候选技能推荐**：根据当前用户输入提取关键词，在系统提示目录顶部优先推荐最多 3 条相关候选技能；支持 `distilled_skill_read({names:"a,b"})` 一次批量读取最多 5 个技能。
- **条件激活**：支持 `platforms`（如 `android`）与 `requires_tools`（如 `operit_editor`）过滤，仅在当前平台和工具满足时注入目录与默认搜索。
- **使用统计与可疑预警**：自动记录主模型读取次数及后续任务成功/失败反馈（子代理复盘不计入）；失败次数 ≥ 成功次数时在技能库 UI 标为「可疑」，方便回滚、修正或归档。
- **独立管理页**：工具箱 → **「经验沉淀技能库」** 可查看正文/附件/历史、开关注入、一键回滚、归档或两步确认删除（停用仅停止自动注入，彻底停用请归档或删除）。

### 3. 跨设备空间同步（Space Sync）
- **本地与共享分离**：
  - 设备本地：`<localDataDir>/skill-distiller.preferences.json`（队列、忽略会话、日志与各设备独立使用统计）。
  - 空间共享：`<spaceDataDir>/skill-library.json`（仅技能内容，不含 usage，随 Operit2 空间文件自动同步）。
- **安全合并策略**：按技能 `updatedAt` 后写优先（LWW），删除通过 30 天墓碑传播；具备**防误删保险**（无墓碑的意外缺失会拦截推送）与**损坏降级**（读失败/损坏时仅写本地，待下次成功合并后再推）。

### 4. 安全扫描与全链路脱敏
- **写入阻断**：保存、补丁、附件与回滚前自动拦截私钥、`sk-/ghp_/AKIA/xox-/JWT`、`Bearer`/`Basic` 令牌、明文凭据与会话参数赋值（完整占位符如 `<你的密码>`、`your_token_here` 放行）、URL 内嵌密码、中国大陆手机号、身份证号与提示注入语句；校验同时覆盖正文及全部元数据（技能名、标签、类别、平台、所需工具、附件路径）。
- **全链路脱敏与旧记录清理**：采用外层引号/参数引号区分状态机，对 `Authorization` / `Proxy-Authorization` / `Cookie` / `Set-Cookie` / `X-Auth-*` / `X-Session-*`、独立加引号认证值、会话参数（`session` / `session_id` / `session-id` / `sid` / `csrf` 等）、转义 JSON 与 `curl -u/--cookie` 整段脱敏；覆盖状态返回、内存日志、工具证据与完成通知，并在插件打开时先脱敏再截断，自动清理旧版残留记录并幂等落盘。

---

## 模型工具速查（子包 `skill_distiller`）

| 工具 | 作用 |
| --- | --- |
| `skill_distill_now` | 立即为当前对话排队一次沉淀（自动沉淀关闭时也可用） |
| `skill_distill_status` | 查看配置、进行中/最近任务（含 `skill`/`skills`）、`skipStats` 与可选最近日志 |
| `distilled_skill_list` | 列出技能库全部技能摘要与统计 |
| `distilled_skill_read` | 读取单个技能、指定 `path` 附件，或通过 `names` 一次读多个（≤5 个） |
| `distilled_skill_search` | 按关键词 / 标签 / 类别检索（默认按平台与可用工具过滤） |
| `distilled_skill_patch` | **更新首选**：对已有技能做唯一命中局部替换，可同步改元数据 |
| `distilled_skill_save` | 新建技能，或整篇重写已有技能（仅限误导/大改） |
| `distilled_skill_file_write` / `delete` | 写入、覆盖或删除 L2 附件 |
| `distilled_skill_restore` | 从历史快照回滚为新版本 |
| `distilled_skill_archive` | 归档或恢复技能（归档后退出目录与默认搜索） |
| `distilled_chat_page` | 复盘子代理专用：按页翻看父对话更早消息（非子代理调用被拒） |

---

## 环境变量配置（包管理 → 环境变量）

修改保存后下一次 tick（约 1 分钟）即生效：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SKILL_DISTILLER_ENABLED` | `true` | 是否在复杂任务结束后自动沉淀 |
| `SKILL_DISTILLER_DELAY_MINUTES` | `3` | 任务结束后等待分钟数（0–120） |
| `SKILL_DISTILLER_MIN_TOOL_CALLS` | `5` | 有效工具调用次数门槛（0–100） |
| `SKILL_DISTILLER_MIN_ROUNDS` | `3` | 模型轮次门槛（0–50，0 表示关闭轮次门槛） |
| `SKILL_DISTILLER_SKILL_NAME` | `skill_creator` | 子代理优先加载的元技能名 |
| `SKILL_DISTILLER_DEBUG` | `false` | 输出详细 DEBUG 日志（排障时临时开启） |
| `SKILL_DISTILLER_MAX_CONTENT_CHARS` | `6000` | 单技能正文上限（1000–12000） |
| `SKILL_DISTILLER_MAX_FILES_TOTAL_CHARS` | `6000` | 单技能附件合计上限（500–12000） |
| `SKILL_DISTILLER_MAX_HISTORY` | `2` | 每技能保留回滚快照数（0–5，0 关闭历史） |

---

## 排查与已知边界

- **快速排障**：调用 `skill_distill_status({include_logs: true, log_limit: 50})` 即可查看配置、任务状态、`skipStats` 与最近 200 行内的内存日志；宿主包日志可运行 `operit_editor ["log","package"]` 过滤 `[skill_distiller]`。
- **常见边界**：
  - 安全检查为规则/正则启发式，遇到误报请把示例凭据改成完整占位符（如 `<你的 token>`）。
  - 技能库上限 40 条、未完成队列上限 8 条、超时 60 分钟未派发自动标记 `expired`。
  - 后台调度依赖宿主 interval 钩子；部分 UI 交互、输入钩子字段与双端并发同步细节可能随宿主版本差异而略有不同。

---

## 版本记录与声明

- **v1.0.11**：支持单次复盘沉淀多个独立技能（`job.skills` 全链路跟踪、聚合通知与提示词升级）；重写认证头/引号脱敏状态机，严格区分外层引号与参数/值引号并完整遮盖认证头与会话参数；升级 `open()` 截断前全量清理旧记录并幂等落盘；补齐工具证据、通知、日志与空间同步脱敏加固；重构文档与 AI 可执行安装指南。
- **v1.0.10 ~ v1.0.2**：历次安全审核与功能迭代（认证头与 Cookie 脱敏、先脱敏再截断、占位符白名单、元数据安全扫描、只记字数与脱敏日志、空间同步本地降级保护）。

> **vibecoding 声明**：本项目由作者与 AI 结对开发完成，无传统工程团队流程与商用 SLA；使用前请按需检查工作流与配置。
