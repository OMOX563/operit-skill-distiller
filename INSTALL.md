# 安装说明 · Operit2 Skill Distiller（经验沉淀器）v1.0.11

本文档同时面向 **人类用户** 与 **Operit2 AI 模型**。把本文件直接交给 Operit2 的 AI 并说「按这份安装说明帮我安装」，AI 即可按以下固定步骤自动完成插件与配套 Skill 的安装与验收。

---

## 🤖 给 AI 模型的执行协议（AI Agent Protocol）

如果你是正在替用户安装本插件的 AI 助手，请严格遵守：
1. **按顺序执行**：`步骤 0（前置检查与文件定位）→ 步骤 1（装元技能 skill_creator）→ 步骤 2（导包并启用插件）→ 步骤 3（可选工作流）→ 步骤 4（验收）`，**不可跳过步骤 1**（插件与 `skill_creator` 强关联）。
2. **本地文件优先**：若用户已告知本地目录（如手机 `/sdcard/Download/` 或已发送文件），直接使用该路径；未提供本地文件时，再按步骤 0.2 从 GitHub Release 下载。
3. **逐步汇报与止损**：每一步执行后输出实际结果；若缺少前置依赖 `com.operit.subagents ≥ 0.1.7` 或命令报错，立即告知用户原因与修复动作，不要假装成功。
4. **严禁混淆技能位置**：`skill_creator` 安装到 Operit2 正式技能目录（`<skills_dir>/skill_creator/SKILL.md`）；以后沉淀出的技能由插件自动存进内置技能库，安装阶段不要创建其他正式技能。

---

## 安装清单

| 组件 | 文件名 | 下载地址（无本地文件时使用） | 必需 |
| --- | --- | --- | --- |
| 插件本体 | `skill_distiller-v1.0.11.toolpkg` | https://github.com/OMOX563/operit-skill-distiller/releases/download/v1.0.11/skill_distiller-v1.0.11.toolpkg | **必需** |
| 配套元技能 | `SKILL.md`（`skill_creator`） | https://raw.githubusercontent.com/OMOX563/operit-skill-distiller/main/SKILL.md | **必需** |
| 官方子代理插件 | `com.operit.subagents ≥ 0.1.7` | Operit2 插件商店 / 包管理 | **必需** |
| 每周整理工作流 | `skill-library-weekly-curator.json` | https://raw.githubusercontent.com/OMOX563/operit-skill-distiller/main/workflows/skill-library-weekly-curator.json | 可选推荐 |

> 若通过 **Operit2 插件商店** 安装插件（搜索「经验沉淀器」/「Skill Distiller」，条目 ID `package-com-operit2-skill-distiller-artifact-1-0-0`），商店只含插件本体，仍**必须执行步骤 1** 安装 `SKILL.md`。

---

## 步骤 0：前置检查与准备文件

### 0.1 检查官方子代理依赖（必做）
调用 `operit_editor`：
```json
{ "args": ["package", "list"] }
```
- **通过条件**：列表中存在 `com.operit.subagents`（版本 `≥ 0.1.7`）且 `enabled: true`。
- **未满足处理**：请先在插件商店安装并启用 `com.operit.subagents`，再继续。

### 0.2 准备安装文件（已有本地文件可跳过）
假设下载到 `/sdcard/Download/`（桌面/其他环境请替换为实际目录，下文记为 `<PKG_PATH>`、`<SKILL_PATH>`、`<WF_PATH>`）：
```bash
curl -L -o /sdcard/Download/skill_distiller-v1.0.11.toolpkg \
  https://github.com/OMOX563/operit-skill-distiller/releases/download/v1.0.11/skill_distiller-v1.0.11.toolpkg
curl -L -o /sdcard/Download/SKILL.md \
  https://raw.githubusercontent.com/OMOX563/operit-skill-distiller/main/SKILL.md
# 可选：每周整理工作流
curl -L -o /sdcard/Download/skill-library-weekly-curator.json \
  https://raw.githubusercontent.com/OMOX563/operit-skill-distiller/main/workflows/skill-library-weekly-curator.json
```

---

## 步骤 1：安装配套元技能 `skill_creator`（必做）

依次执行以下 4 步：

1. **查询正式技能目录**（调用 `operit_editor`）：
   ```json
   { "args": ["skill", "dir"] }
   ```
   记下返回路径为 `<SKILLS_DIR>`。

2. **写入 `SKILL.md`**（终端执行，替换 `<SKILLS_DIR>` 与 `<SKILL_PATH>`）：
   ```bash
   mkdir -p "<SKILLS_DIR>/skill_creator" && cp "<SKILL_PATH>" "<SKILLS_DIR>/skill_creator/SKILL.md"
   ```

3. **开启技能可见性**（调用 `operit_editor`）：
   ```json
   { "args": ["skill", "visible", "skill_creator", "true"] }
   ```

4. **校验无报错**（调用 `operit_editor`）：
   ```json
   { "args": ["skill", "list"] }
   { "args": ["skill", "errors"] }
   ```
   - **通过条件**：`skill list` 包含 `skill_creator` 且 `visible: true`；`skill errors` 为空/无 `skill_creator` 报错。

---

## 步骤 2：导入并启用插件 `com.operit2.skill_distiller`（必做）

依次调用 `operit_editor`（把 `<PKG_PATH>` 替换为 `skill_distiller-v1.0.11.toolpkg` 实际路径）：

```json
{ "args": ["package", "import", "<PKG_PATH>"] }
{ "args": ["package", "enable", "com.operit2.skill_distiller"] }
{ "args": ["package", "list"] }
{ "args": ["package", "show", "com.operit2.skill_distiller"] }
```

- **通过条件**：`package list` 显示 `com.operit2.skill_distiller` 为 `enabled: true`；`package show` 可见子包 `skill_distiller` 及 12 个工具（`skill_distill_status`、`distilled_skill_save` 等）。
- **空间同步说明**：插件声明 `installation_scope: "space"`，同一空间的其他节点会自动同步插件与 `skill-library.json`；若旧版是 `device` 范围无法移到空间，直接用本包覆盖导入即可。

---

## 步骤 3：导入每周整理工作流（可选推荐）

仅在用户需要「每周日 04:00 自动合并/归档/精简技能库」时执行：

1. 读取 `<WF_PATH>`（`skill-library-weekly-curator.json`）全文。
2. 调用 `workflow:import_workflow` 传入 `{ "json": "<完整 JSON>" }`。
3. 调用 `workflow:list` 找到刚导入的工作流对象（含 `id` 与 `revision`）。
4. 将该对象中 `enabled` 改为 `true`（保留 `revision`），调用 `workflow:save` 保存。
5. 调用 `workflow:run` `{ "id": "<工作流 ID>" }` 做一次试跑——活跃技能 `< 5` 且无异常时，`preflight` 输出 `shouldRun=false` 并自动跳过 AI 节点，属于正常通过。

---

## 步骤 4：最终验收（AI 必须执行）

调用工具 `skill_distill_status`（或 `operit_editor`）：
```json
{ "args": ["package", "exec", "skill_distiller:skill_distill_status", "{}"] }
```

核对以下 4 项均满足即安装完成：
- [ ] `skill_distill_status` 成功返回 `config`、`active`、`recent`、`skipStats`；
- [ ] `config.skillName` 为 `skill_creator`、`config.enabled` 为 `true`；
- [ ] `skill_creator` 在 `skill list` 中可见且无 `skill errors`；
- [ ] Operit2 工具箱中可见 **「经验沉淀技能库」** 页面（无头 CLI 节点忽略此项）。

---

## 日常使用与配置速查

| 常见需求 | 做法 |
| --- | --- |
| 马上沉淀当前对话 | 对 AI 说「把刚才的做法总结成技能」（触发 `skill_distill_now`） |
| 浏览/管理沉淀技能 | 工具箱 → **经验沉淀技能库**，或调用 `distilled_skill_list` |
| 调触发门槛或字数预算 | 包管理 → 经验沉淀器 → 环境变量（`SKILL_DISTILLER_MIN_TOOL_CALLS` 默认 5、`SKILL_DISTILLER_MIN_ROUNDS` 默认 3、`SKILL_DISTILLER_DELAY_MINUTES` 默认 3；保存后约 1 分钟生效） |
| 排查未自动触发 | 调用 `skill_distill_status({include_logs: true, log_limit: 50})` 看 `skipStats` 与日志；必要时临时设 `SKILL_DISTILLER_DEBUG=true` |
| 升级插件/元技能 | 直接覆盖导入新版 `.toolpkg` 并重启启用；用新版 `SKILL.md` 覆盖原文件后重新执行 `skill visible skill_creator true` |
| 卸载清理 | `package disable` / 删除包即可（不会动 Operit2 正式技能列表）；数据文件位于 `<localDataDir>/skill-distiller.preferences.json` 与 `<spaceDataDir>/skill-library.json` |
