# 安装说明 · Operit2 Skill Distiller（经验沉淀器）v1.0.10

这份文档既是给人看的说明，也是**给模型执行的安装脚本**：每一步都写成了 `operit_editor` / `workflow` 可直接执行的命令。

**推荐用法**：把整篇文档（或下面这个地址）交给 Operit2 的 AI，说一句「按这份安装说明帮我安装」，让它逐步执行并在每一步回报结果：

- 安装说明地址（中文）：https://raw.githubusercontent.com/OMOX563/operit-skill-distiller/main/INSTALL.md（也可直接下载 Release 资产 `INSTALL.md`：https://github.com/OMOX563/operit-skill-distiller/releases/download/v1.0.10/INSTALL.md ）
- 安装说明地址（English）：https://raw.githubusercontent.com/OMOX563/operit-skill-distiller/main/INSTALL.en.md

## 0. 你需要的东西（全部）

| 组件 | 从哪来 | 必需 |
| --- | --- | --- |
| 插件 `skill_distiller-v1.0.10.toolpkg` | Release：https://github.com/OMOX563/operit-skill-distiller/releases/download/v1.0.10/skill_distiller-v1.0.10.toolpkg<br>或插件商店（见 0.3） | **必需** |
| 配套 Skill `SKILL.md`（`skill_creator`） | https://raw.githubusercontent.com/OMOX563/operit-skill-distiller/main/SKILL.md | **必需（与插件强关联）** |
| 官方子代理插件 `com.operit.subagents ≥ 0.1.7` | 插件商店 / 包管理 | **必需** |
| 工作流 `workflows/skill-library-weekly-curator.json` | https://raw.githubusercontent.com/OMOX563/operit-skill-distiller/main/workflows/skill-library-weekly-curator.json | 推荐（每周自动整理技能库） |

- 项目主页：https://github.com/OMOX563/operit-skill-distiller
- 全部 Release：https://github.com/OMOX563/operit-skill-distiller/releases
- Release 资产里直接有：`skill_distiller-v1.0.10.toolpkg`、`SKILL.md`、`INSTALL.md`、`INSTALL.en.md`、`skill-library-weekly-curator.json`（可直接下载，无需克隆仓库）
- 纯英文仓库（English-only docs）：https://github.com/OMOX563/operit-skill-distiller-en

### 0.1 下载文件

人类：浏览器打开 Release 页面，下载 `skill_distiller-v1.0.10.toolpkg` 和 `SKILL.md` 到手机（如 `/sdcard/Download/`）。

模型：可以用终端直接下载：

```bash
curl -L -o /sdcard/Download/skill_distiller-v1.0.10.toolpkg \
  https://github.com/OMOX563/operit-skill-distiller/releases/download/v1.0.10/skill_distiller-v1.0.10.toolpkg
curl -L -o /sdcard/Download/SKILL.md \
  https://github.com/OMOX563/operit-skill-distiller/releases/download/v1.0.10/SKILL.md
curl -L -o /sdcard/Download/skill-library-weekly-curator.json \
  https://github.com/OMOX563/operit-skill-distiller/releases/download/v1.0.10/skill-library-weekly-curator.json
```

> 手机上的 GitHub 直连不稳定时，可在任意能访问 GitHub 的机器上下载后再传到手机；也可以用插件商店（0.3）只装插件，但 **Skill 仍必须按第 1 步手动安装**。

### 0.2 强制关联提醒（重要）

插件与配套 Skill **强关联**：没有 `skill_creator` 时，子代理会退回插件内嵌的精简兜底规则，属于**未完成安装**。请务必执行第 1 步。

### 0.3 从 Operit2 插件商店安装（只含插件本体）

- 商店搜索：**经验沉淀器**（英文名 **Skill Distiller**）
- 条目 ID：`package-com-operit2-skill-distiller-artifact-1-0-0`
- 作者：OMOX563
- 简介：让 Operit2 越用越聪明：仿 Hermes 机制，在完成复杂任务后自动复盘并沉淀为可复用的 Skill。

流程：插件商店 → 搜索并安装「经验沉淀器」→ 启用 `com.operit2.skill_distiller` → **回到第 1 步安装 `skill_creator`** → 第 4 步验证。
（商店只分发插件 `.toolpkg`，配套 Skill 需要按第 1 步从本仓库下载 `SKILL.md`。）

## 1. 装元技能 `skill_creator`

在 Operit2 里让 AI 用 `operit_editor` 工具依次执行：

1. `args: ["skill","dir"]` → 得到 `<skills_dir>`
2. 终端 shell：`mkdir -p "<skills_dir>/skill_creator" && cp "<手机上的 SKILL.md 路径>" "<skills_dir>/skill_creator/SKILL.md"`
3. `args: ["skill","visible","skill_creator","true"]`
4. `args: ["skill","list"]` → 能看到 `skill_creator` 且 `visible: true`；`args: ["skill","errors"]` 无报错

> 也可用 `args: ["skill","create","skill_creator","<描述>","@<去掉 frontmatter 的正文文件>"]` 新建，但 `create` 不会设置可见性，之后仍要 `visible ... true`。没有 `skill_creator` 时插件仍可用（任务文本内嵌精简规则兜底），只是效果差一些。

## 2. 装插件 `com.operit2.skill_distiller`

> **安装范围**：本包 `manifest.json` 声明 `installation_scope: "space"`，插件本体随空间分发（导入后可「移到空间」，或导入时直接选空间）。旧版 `device` 范围的包无法移到空间（核心报 `only supports device installation scope`），请用新包覆盖导入。安装范围只影响插件本体落点：队列状态与使用统计仍在设备本地 `plugin_data/device`，技能库内容的跨设备同步仍走空间文件 `plugin_data/space/.../skill-library.json`。

让 AI 用 `operit_editor` 工具依次执行：

```
args: ["package","import","<手机上的 toolpkg 路径>"]
args: ["package","enable","com.operit2.skill_distiller"]
args: ["package","list"]                     # 确认 enabled: true
args: ["package","show","com.operit2.skill_distiller"]   # 看子包 skill_distiller 与工具名
```

工具名一般为 `skill_distiller:skill_distill_now`、`skill_distiller:skill_distill_status`、`skill_distiller:distilled_skill_list`、`skill_distiller:distilled_skill_read`、`skill_distiller:distilled_skill_save`。

启用后工具箱里会出现「经验沉淀技能库」入口（Compose DSL 页面，仿世界书管理页）。

## 3. 配置（Operit2 统一环境变量入口）

包管理 → 经验沉淀器 → 环境变量（子包 `skill_distiller` 已声明的 9 个键，可直接填值覆盖默认）：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `SKILL_DISTILLER_ENABLED` | `true` | 任务结束后是否自动沉淀 |
| `SKILL_DISTILLER_DELAY_MINUTES` | `3` | 任务结束后等待多少分钟再触发（0–120） |
| `SKILL_DISTILLER_MIN_TOOL_CALLS` | `5` | 本轮有效工具调用 ≥ 该值才视为复杂任务（0–100）。有效次数 = max(宿主 turn 计数, 插件自数 `tool_execution_started` 次数)，两者都为 0 时用 `currentRound` 兜底（兼容 turn 计数恒为 0 的宿主版本） |
| `SKILL_DISTILLER_MIN_ROUNDS` | `3` | 本轮模型轮次 ≥ 该值才视为复杂任务（0–50）；`0` 关闭轮次门槛，宿主不报送轮次时只按工具次数判断 |
| `SKILL_DISTILLER_SKILL_NAME` | `skill_creator` | 子代理优先加载的元技能名 |
| `SKILL_DISTILLER_DEBUG` | `false` | 输出 DEBUG 日志：每次 `state_changed` 原始字段、工具计数增量、子代理轮询、IPC 请求、提示注入、输入关键词（排查时临时开） |
| `SKILL_DISTILLER_MAX_CONTENT_CHARS` | `6000` | 单个技能正文上限（1000–12000）；长脚本/模板请放附件 |
| `SKILL_DISTILLER_MAX_FILES_TOTAL_CHARS` | `6000` | 单个技能所有附件合计上限（500–12000） |
| `SKILL_DISTILLER_MAX_HISTORY` | `2` | 每技能保留的回滚历史版本数（0–5；0 关闭历史；200KB 全局字节上限始终兜底） |

每次 tick（约每分钟）都会重新读取，改完保存即生效。

**落点**：自动沉淀出的“技能”存在插件自己的技能库里（同一偏好文件的 `library` 键，工具箱 → 经验沉淀技能库 查看），
**不再写进 Operit2 正式技能列表**，不会和正常安装的 Skill 混在一起。

**多端同步**：技能库内容（不含使用统计）会写到共享空间目录的唯一文件 `<空间插件数据目录>/skill-library.json`
（`ToolPkg.getSpaceDataDir()` → `runtime/plugin_data/space`，由 Operit2 空间文件同步带到其它设备）；队列状态与
使用统计仍只留在设备本地偏好文件 `<设备本地插件数据目录>/skill-distiller.preferences.json`
（`ToolPkg.getLocalDataDir()` → `runtime/plugin_data/device`），不写工作区、不产生临时文件，只在内容真正变化时改写。
- 新设备首次打开 / 回到前台 / 每 15 秒内的首次读取会自动拉取；每次写入技能前先与空间文件合并（按 updatedAt 后写优先，
  版本与内容相同按规范化 JSON 收敛）；删除通过 30 天墓碑传播；合并/修剪细节见 README。
- 同一任务只在本机执行结束时触发，不会在多台设备上重复沉淀；使用次数/成功失败反馈按设备各自统计。
- 没有空间目录或宿主文件接口不可用时自动退化为纯本地，不影响使用。
- 插件本体为 `space` 安装范围：同一空间内的其它节点（含 Linux headless 节点）会自动看到插件；这些节点需要同样安装并启用 `com.operit.subagents ≥ 0.1.7` 才能派发子代理；headless 节点没有 Compose DSL 页面时，UI 注册失败只打 WARN（`ui-route-register-failed` / `ui-nav-register-failed`），不影响 hook、工具与空间库文件读写。

## 4. 验证

0. 范围检查：导入新包后「插件详情 → 安装范围」应显示为「空间」（或可成功「移到空间」）；client.log 不再出现 `only supports device installation scope`；其它节点能看到该插件包且同一空间文件 `skill-library.json` 同步更新；本地 `plugin_data/device/.../skill-distiller.preferences.json` 仍在设备目录。
1. 让 AI 调 `skill_distill_status`（或 `operit_editor args: ["package","exec","skill_distiller:skill_distill_status","{}"]`）→ 应返回 `config`（enabled/delayMinutes/minToolCalls/skillName）、`active`、`recent`。
2. 做一个需要 ≥5 次工具调用的任务并完成，等 N 分钟：
   - 子代理面板（输入框上方）出现 `经验沉淀 · <标题>`；
   - `skill_distill_status` 的 `active` 里有 `status: "spawned"` 的任务；
   - 子代理结束后 `recent` 里出现 `status: "done"`、结果摘录与 `skill`（新建/更新/无需更新 + id + 版本）；
   - 手机会弹出提醒「经验沉淀：已新建技能 / 已更新技能 / 无需更新」（与 AI 回复完成同一通知通道）；
   - 工具箱 → 经验沉淀技能库 里出现新技能，或已有技能版本 +1（`distilled_skill_list` 也能查到）。
   - **不该沉淀时**：子代理回复 `不值得沉淀：<原因>` 且不弹提醒、技能库不变——这是正常的“价值判断未通过”，不是故障。
   - **不会强制的保证**：一次只有 2 轮但调了 6 次工具的任务（`rounds 2 < 3`）不会入队；日志里 `trigger  skip | … reason="rounds 2 < 3"` 或 `reason="tool calls 3 < 5"` 会写明没过哪道门槛。
3. 手动触发：对 AI 说“把刚才的做法总结成技能”，它应调用 `skill_distill_now`，无需等 N 分钟（`SKILL_DISTILLER_ENABLED=false` 时也能手动触发）。
4. 主 AI 主动沉淀：完成复杂任务后，若它判断经验重要且以后还会用，会自己调用 `distilled_skill_save`（先 `distilled_skill_list`/`read`，优先补全/合并已有技能）；判断不成立则不调用。这依赖 `distilled_skill_save` 的工具描述和系统提示里技能库目录的“维护原则”一行。
5. 旧版遗留清理：之前已经写进正式技能列表的自动沉淀技能不会被自动迁移或删除；在技能页删掉，或让 AI 执行 `operit_editor args: ["skill","delete","<id>"]`。`skill_creator` 是手动装的规则技能，保留即可。

## 5. 查看与管理：工具箱 → 经验沉淀技能库

- 列表：每条显示 id、版本、是否启用、description、更新时间；右上角刷新按钮重新读取。
- 开关：列表或详情里切换「注入系统提示」——启用的技能会以一行 `id : description` 追加到系统提示，模型命中时可调用 `distilled_skill_read` 读全文；**停用后不再自动注入系统提示（不会出现在系统提示目录里），但模型仍可用 `distilled_skill_search` / `distilled_skill_read` 主动搜索和读取这条技能**；要彻底退出请用「归档技能」或删除。
- 详情：点卡片进入，查看触发描述与完整正文、来源会话标题、更新时间；底部「删除技能」需要再点一次确认。
- 详情页另有：类别/标签、读取次数与最近使用时间、附件清单（references/templates/scripts/assets）、历史版本列表（「恢复此版」一键回滚）、「归档技能 / 恢复归档」、两步确认删除。
- 新徽标与卡片：列表/详情会显示「仅在平台生效 / 需要工具可用」条件（不满足时不会注入系统提示，搜索默认也不返回，传 `include_unavailable` 可临时查看）；「任务反馈」卡片显示成功/失败/未判定次数与最近结果，失败次数 ≥ 成功次数时标「可疑」；列表的「读取 N 次」只统计主模型读取，不含沉淀子代理的复盘读取。
- 候选技能：每轮用户提问会在系统提示目录顶部多一行「候选技能（与本次提问相关，可优先 distilled_skill_read 查看）：id1、id2」；想让 AI 一次读多个技能可让它在 `distilled_skill_read` 里传 `names:"a,b"`（≤5 个）。
- 模型侧入口：`distilled_skill_list` / `distilled_skill_search`（关键词/标签/类别）/ `distilled_skill_read`（`path` 读附件、累计读取次数）/ `distilled_skill_patch`（默认局部更新）/ `distilled_skill_save` / `distilled_skill_file_write|delete` / `distilled_skill_restore` / `distilled_skill_archive`；子代理翻页用 `distilled_chat_page`。
- 内容规则：正文默认 ≤6000 字（`SKILL_DISTILLER_MAX_CONTENT_CHARS` 可调 1000–12000）；附件单文件 ≤3000 字、每技能 ≤8 个、合计默认 ≤6000 字（`SKILL_DISTILLER_MAX_FILES_TOTAL_CHARS` 可调 500–12000）；历史默认留 2 版（`SKILL_DISTILLER_MAX_HISTORY` 0–5，0 关闭；200KB 全局兜底）；写入前自动安全检查（明文密码/令牌/手机号/身份证/私钥/提示注入语句直接拒绝并返回原因；**技能名、标签、类别与附件路径同样受这套检查约束**），质量警告（缺小节、相似、PR/issue 痕迹等）在工具返回值 `warnings` 里。

## 6. 排查

- `skill_distill_status` 的 `active/recent` 里 `error` 会写原因：
  - `Subagent concurrency limit reached`：子代理并发已满，插件会按 1/2/3 分钟退避重试，最多 4 次；
  - 依赖未启用或版本过旧：先启用/更新 `com.operit.subagents`；
  - `queue full`：未完成任务已达上限 8，等已有任务完成后再试；
  - `already queued`：该对话已有进行中的沉淀任务；
  - `ignored chat`：该会话是本插件派生的子代理会话，不重复沉淀；
  - `rounds N < M`：模型轮次不够，说明这不是“连续多轮工具调用”的复杂任务；嫌触发太少可调低 `SKILL_DISTILLER_MIN_ROUNDS`（或设 0 关闭）；
  - `missed due time beyond grace window`：App 被杀超过 60 分钟，该任务已过期（不补发，等下次任务）。
- **技能库被塞进很多无关技能**：确认手机上是新包 + 新 `SKILL.md`（旧版提示词会强制保存、没有价值判断）。新版已内置 4 条价值判断（可复用/已验证/以后很可能再用/有增量）与“维护优先：补全·修改·精简·合并，才考虑新建”。历史垃圾条目在「经验沉淀技能库」里删除，或停用；觉得触发仍太频繁可调高 `SKILL_DISTILLER_MIN_TOOL_CALLS` / `SKILL_DISTILLER_MIN_ROUNDS`，或把 `SKILL_DISTILLER_ENABLED` 设为 `false`（手动触发仍可用）。
- 子代理回报“合并了 X，建议删除 Y”时，插件不会自动删技能；按回报在技能库页面手动删除 Y（或让 AI 执行 `skill_distill_status` 查看后自行决定）。
- 对话在等待期间又继续处理时，任务会每分钟顺延，等空闲后再派发（不会蒸馏半成品）。
- 日志里 `trigger  skip | chat=… reason="rounds 2 < 3" …` 或 `reason="tool calls 3 < 5" …` 说明门槛没过：
  `host` 是宿主 `currentTurnToolInvocationCount`（某些宿主版本恒为 0，正常现象）；`counted` 是插件通过工具生命周期钩子自数的本任务工具执行次数，`round` 是宿主轮次。只要 `counted ≥ 5`（或 `counted=0` 且 `round ≥ 5`）就会入队；三者都上不去而任务确实调了很多工具，说明该宿主版本既没填计数、工具生命周期钩子也没送达，可暂时把 `SKILL_DISTILLER_MIN_TOOL_CALLS` 设为 0（同时把 `SKILL_DISTILLER_MIN_ROUNDS` 设为 0 才不限轮次），或改用“把刚才的做法总结成技能”走 `skill_distill_now` 手动触发。
- 触发只在本机、对话真正结束（`isActive` 变 false / `completed`）时发生；子代理用的 `distilled_skill_save` 以 `getChatId()` 关联到派生子代理的会话，若想核对最近结果可直接看 `skill_distill_status` 的 `recent[].skill`。
- 插件日志：`operit_editor args: ["log","package"]`，看 `[skill_distiller]` 开头的行。每行格式
  `[skill_distiller] YYYY-MM-DD HH:mm:ss LEVEL  category  message | k=v …`（字段按 key 排序、含空格会加引号），可直接按关键字 grep：
  `trigger  queued`（入队及门槛字段）、`trigger  skip | … reason=`（被挡原因）、`skip | … reason="ignored chat"`（子代理会话跳过）、
  `spawn    attempt/spawned/retry/failed`（派发链路）、`subagent closed/already-closed/unreachable`（跟踪收尾）、
  `notify   sent/notification-failed/toast-fallback`（提醒）、`library  saved/rejected/toggle/deleted/catalog`（技能库变更）、`store    wrote`（真正写盘）。
  想看原始事件/每一步细节，把 `SKILL_DISTILLER_DEBUG` 临时设为 `true` 即可看到 `DEBUG trigger  event | chat=… state=… active=… round=… hostTurn=…`、`DEBUG trigger  tool-count`、`DEBUG subagent polled`、`DEBUG ipc request` 等，排查完改回 `false`。
- 子代理没写技能：看子代理会话（点击子代理面板里的任务行）确认 `operit_editor` 可用；或在子代理会话里回复补充要求。
- 被门槛/校验跳过但没派子代理的任务：`skill_distill_status` 的 `recent` 里 `status: "skipped"`（`error: no final assistant reply`）表示任务没有最终回复（被中断/出错），属正常跳过；`skipStats` 可看各原因的累计次数（`threshold (tool calls)`、`threshold (rounds)`、`run error`、`no final reply`、`ignored chat`、`already queued`、`queue full`、`expired …`）。
- 不用翻宿主日志也能排障：`skill_distill_status({include_logs: true, log_limit: 50})` 会返回最近的内存日志行（最近 200 行环形缓冲）；要更细的原始事件再开 `SKILL_DISTILLER_DEBUG=true`。
- 安全拒绝：保存返回 `saved:false` 且 `error` 以「内容未通过安全检查」开头（`blockers` 列原因）——把凭据换成 `<占位符>`、删掉提示注入式语句后重试；需要改**技能名时把手机号/凭据去掉**、改 tags/category、改附件路径同理（这几处也过同一套检查）；日志里不会记录被拒的原值（字段值脱敏为 `[redacted]`，拒绝日志只写 `fields=…` 与 `reason=…`）；格式校验失败（如技能名不合法）的拒绝日志只写 `field` 与 `reason`；`skill_distill_status` 返回的任务标题、错误与回复摘要已脱敏（v1.0.4）；平台与所需工具逐项过同一套敏感信息检查，调试日志只记关键词数量（v1.0.5）；平台与所需工具逐项过同一套敏感信息检查，调试日志只记关键词数量（v1.0.5）；质量警告不阻止保存，可按 `warnings` 用 `distilled_skill_patch` 补一个小节或合并进相似技能。
- 无法「移到空间」/ client.log 出现 `only supports device installation scope`：装的是旧 `device` 范围的包，用新包（`installation_scope: "space"`）覆盖导入；数据文件不需要手工搬动，本地 prefs 仍在 device 目录、空间库仍在 space 目录。
- 跨设备同步没生效：先确认两台设备在同一个空间且已开启文件同步；日志过滤 `[skill_distiller]` 看 `sync  pushed/pulled` 是否出现，`space-read-failed`/`space-write-failed` 表示宿主文件接口或权限问题（此时只写本机，`push-skipped-local-only` 表示已读失败、暂不推共享文件，等下次读取+合并成功后才推送）；`space-corrupt` 表示空间文件无法解析，同样暂停推送并保留本机内容，需要时删除该共享文件后再同步。`skill_distill_status` 的 `config` 里能看当前各预算值。
- 目录（系统提示）里看不到某个技能：检查它是否已停用（停用只是不再自动注入系统提示，模型仍可主动搜索/读取）、已归档、`platforms`（如仅 windows 的技能在 android 不显示）、`requires_tools`（所需工具当前请求里不可用时不显示）；用 `distilled_skill_search({query, include_unavailable: "true"})` 或 `distilled_skill_list` 可绕开过滤确认它还在。

## 7. 可选但推荐：导入「技能库每周整理（Curator）」工作流

文件：`workflows/skill-library-weekly-curator.json`（从 Release 或仓库下载到手机，如 `/sdcard/Download/skill-library-weekly-curator.json`）。

让 AI 用 `workflow` 工具执行：

```
workflow:import_workflow { "json": "<该 JSON 文件的完整内容>" }
workflow:list                                  # 找到新导入的工作流 ID（enabled 为 false，属正常）
wf = (上面返回的该工作流完整对象，带上 revision)
工作流需要检查的节点：
  - 触发：手动触发（测试）+ 每周日 04:00（cron 0 4 * * 0）
  - preflight（jsCode）：调用 skill_distiller:distilled_skill_list，统计活跃/归档/可疑技能，判断是否需要整理并生成中文整理指令
  - ex_should / cond_run / ex_prompt / start_svc / new_chat / send_ai：达标时在工作流会话里派 AI 整理
workflow:save { "json": "<把 enabled 改为 true 后的完整工作流 JSON（保留 revision）>" }
workflow:run  { "id": "<工作流 ID>" }
```

也可以纯手动界面操作：工作流插件 → 导入工作流 → 选择 JSON 文件 → 检查节点 → 启用 → 触发。

验收：

- 手动运行一次应返回 `SUCCESS`；技能库活跃技能 < 5 条且没有 `suspicious=true` 或失败反馈偏多的技能时，`preflight` 输出 `shouldRun=false`，后面的 AI 派发节点显示 `skipped` —— 这是**正常跳过**，没有产生多余会话。
- 技能库变大或出现异常后，它会自己派 AI 在「workflow」分组的新会话里按约束整理（只用 `skill_distiller` 的 list/read/search/patch/save/archive，优先 patch，只归档不删除，一次最多 3 项），最后用 2–5 行中文回报。
- 不装这个工作流不影响插件核心功能；也可以随时手动说「整理一下技能库」或手动触发该工作流。

## 8. 更新与卸载

- **更新插件**：从 Release 下载新版 `.toolpkg`，重新 `package import` 同名/新版包 → `package enable com.operit2.skill_distiller`。空间安装范围下，同一空间的其它节点（含 Linux 节点）会自动同步到新包；若另一个节点没及时出现包本体，把同一个 `.toolpkg` 再 `package import` 一次即可触发空间文件同步。
- **更新 Skill**：用新版 `SKILL.md` 覆盖 `<skills_dir>/skill_creator/SKILL.md`，再 `operit_editor args: ["skill","visible","skill_creator","true"]`；`args: ["skill","errors"]` 无报错。
- **卸载**：`operit_editor args: ["package","disable","com.operit2.skill_distiller"]`（或删除包）；技能库数据在 `<ToolPkg.getLocalDataDir()>/skill-distiller.preferences.json` 与空间文件 `<ToolPkg.getSpaceDataDir()>/skill-library.json`，需要时手动删除。已沉淀的技能是插件自有格式，删除插件不会动 Operit2 正式技能列表。

## 9. 一页速查

| 我要做的事 | 怎么做 |
| --- | --- |
| 看配置/队列/跳过统计 | `skill_distill_status` |
| 马上沉淀当前对话 | 对 AI 说「把刚才的做法总结成技能」（调 `skill_distill_now`） |
| 看沉淀出来的技能 | 工具箱 → 经验沉淀技能库，或 `distilled_skill_list` |
| 关掉某条技能的注入 | 技能库页面开关（或 `distilled_skill_archive` 归档） |
| 让 AI 用旧经验 | 直接问，系统提示会列出目录与「候选技能」，模型自动 `distilled_skill_read` |
| 调门槛 | 包环境变量 `SKILL_DISTILLER_MIN_TOOL_CALLS` / `SKILL_DISTILLER_MIN_ROUNDS`（每次 tick 重新读取，保存即生效） |
| 排障 | 看 `skill_distill_status({include_logs:true})`，必要时 `SKILL_DISTILLER_DEBUG=true` |
