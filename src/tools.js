"use strict";
/* METADATA
{
  "api_version": "2.0.1",
  "name": "skill_distiller",
  "enabled_by_default": true,
  "display_name": { "zh": "经验沉淀器", "en": "Skill Distiller" },
  "description": {
    "zh": "复杂任务（连续多轮工具调用，达到工具次数与轮次门槛）结束 N 分钟后派子代理复盘：由 AI 判断这次经验是否重要、以后是否很可能还会用到，值得才写入插件内置技能库（工具箱 → 经验沉淀技能库 查看）；默认用局部补丁维护已有技能、整篇重写仅在技能误导/错误时，支持附件（references/templates/scripts/assets）、版本历史回滚、分类标签/平台与工具条件激活、使用反馈统计、归档与安全校验；技能库通过共享 Space 目录在多设备间同步（按 updatedAt 后写优先合并，使用统计保留在各设备本地）。也可在用户要求时立即沉淀当前对话。配置通过本包的环境变量修改：SKILL_DISTILLER_ENABLED、SKILL_DISTILLER_DELAY_MINUTES、SKILL_DISTILLER_MIN_TOOL_CALLS、SKILL_DISTILLER_MIN_ROUNDS、SKILL_DISTILLER_SKILL_NAME、SKILL_DISTILLER_DEBUG、SKILL_DISTILLER_MAX_CONTENT_CHARS、SKILL_DISTILLER_MAX_FILES_TOTAL_CHARS、SKILL_DISTILLER_MAX_HISTORY。依赖官方子代理插件（com.operit.subagents）。",
    "en": "After a complex chat task (multiple tool rounds meeting the tool-count and round thresholds) ends, waits N minutes and spawns a subagent that judges whether the lesson is important and likely to be needed again; only then does it write to the plugin's internal skill library (Toolbox → Distilled Skills). Updates default to targeted patches (full rewrites only when a skill is misleading/wrong); supports attachments, version history/rollback, category/tags, usage stats, archive and content safety checks. Configure through this package's environment variables: SKILL_DISTILLER_ENABLED, SKILL_DISTILLER_DELAY_MINUTES, SKILL_DISTILLER_MIN_TOOL_CALLS, SKILL_DISTILLER_MIN_ROUNDS, SKILL_DISTILLER_SKILL_NAME, SKILL_DISTILLER_DEBUG, SKILL_DISTILLER_MAX_CONTENT_CHARS, SKILL_DISTILLER_MAX_FILES_TOTAL_CHARS, SKILL_DISTILLER_MAX_HISTORY."
  },
  "env": [
    {
      "name": "SKILL_DISTILLER_ENABLED",
      "description": { "zh": "任务结束后是否自动沉淀（true / false，默认 true）", "en": "Enable automatic distillation after a task ends (true / false, default true)" },
      "required": false,
      "defaultValue": "true"
    },
    {
      "name": "SKILL_DISTILLER_DELAY_MINUTES",
      "description": { "zh": "任务结束后等待多少分钟再触发（0-120，默认 3）", "en": "Minutes to wait after the task ends before triggering (0-120, default 3)" },
      "required": false,
      "defaultValue": "3"
    },
    {
      "name": "SKILL_DISTILLER_MIN_TOOL_CALLS",
      "description": { "zh": "本轮有效工具调用次数达到该门槛才视为复杂任务（0-100，默认 5）", "en": "Minimum effective tool calls in the ended task before reviewing it (0-100, default 5)" },
      "required": false,
      "defaultValue": "5"
    },
    {
      "name": "SKILL_DISTILLER_MIN_ROUNDS",
      "description": { "zh": "本轮模型轮次达到该门槛才视为复杂任务；0 关闭轮次门槛，宿主不报送轮次时只按工具次数判断（0-50，默认 3）", "en": "Minimum model rounds for the ended task to count as complex; 0 disables the round gate; when the host reports no round counter only the tool gate applies (0-50, default 3)" },
      "required": false,
      "defaultValue": "3"
    },
    {
      "name": "SKILL_DISTILLER_SKILL_NAME",
      "description": { "zh": "子代理优先加载的元技能名（默认 skill_creator）", "en": "Meta-skill name the subagent loads first (default skill_creator)" },
      "required": false,
      "defaultValue": "skill_creator"
    },
    {
      "name": "SKILL_DISTILLER_DEBUG",
      "description": { "zh": "输出调试日志：每次 state_changed 事件、工具计数增量、子代理轮询、IPC 请求、提示注入等（默认 false，排查问题时临时设为 true）", "en": "Emit debug logs: every state_changed event, tool counter increments, subagent polling, IPC requests, prompt injection (default false; enable temporarily when diagnosing)" },
      "required": false,
      "defaultValue": "false"
    },
    {
      "name": "SKILL_DISTILLER_MAX_CONTENT_CHARS",
      "description": { "zh": "单个技能正文上限字数（1000-12000，默认 6000）；长脚本/模板请放附件", "en": "Max chars of a skill body (1000-12000, default 6000); put long scripts/templates into attachments" },
      "required": false,
      "defaultValue": "6000"
    },
    {
      "name": "SKILL_DISTILLER_MAX_FILES_TOTAL_CHARS",
      "description": { "zh": "单个技能所有附件合计字数上限（500-12000，默认 6000）", "en": "Max total chars across all attachments of one skill (500-12000, default 6000)" },
      "required": false,
      "defaultValue": "6000"
    },
    {
      "name": "SKILL_DISTILLER_MAX_HISTORY",
      "description": { "zh": "每个技能保留的回滚历史版本数（0-5，默认 2；0 关闭历史；另有 200KB 全局字节上限兜底）", "en": "Rollback snapshots kept per skill (0-5, default 2; 0 disables history; a 200KB global byte cap still applies)" },
      "required": false,
      "defaultValue": "2"
    }
  ],
  "tools": [
    {
      "name": "skill_distill_now",
      "description": "立即为当前对话排队一次经验沉淀（不需要等待延迟，自动沉淀关闭时也能用）。仅在用户明确要求“把刚才的做法总结成技能 / 沉淀一下 / 记成 skill”时调用；不要主动调用。",
      "parameters": [
        { "name": "delay_minutes", "type": "integer", "required": false, "description": "等待多少分钟后再触发，默认 0（立即）" }
      ]
    },
    {
      "name": "skill_distill_status",
      "description": "查看经验沉淀器配置（环境变量）、进行中/最近任务（含本次沉淀的所有 skill/skills 结果）、跳过计数（skipStats）及可选最近日志（include_logs=true，最多 200 行）。用于核对配置或排查未触发原因。",
      "parameters": [
        { "name": "include_logs", "type": "boolean", "required": false, "description": "是否附带最近的日志行，默认 false" },
        { "name": "log_limit", "type": "integer", "required": false, "description": "附带日志的最大行数（1-200，默认 50）" }
      ]
    },
    {
      "name": "distilled_skill_list",
      "description": "列出插件内置「经验沉淀技能库」里的所有技能（id、description、版本、启用/归档状态、类别、标签、读取次数、附件数）。写作前查重、想总览技能库或找可归档/合并的旧技能时调用。",
      "parameters": []
    },
    {
      "name": "distilled_skill_read",
      "description": "读取插件内置「经验沉淀技能库」某个技能的全文（含附件清单、使用统计与历史版本摘要），读取会累计使用次数与任务结果反馈。系统提示列出经验沉淀技能且命中其触发场景时（含“候选技能”），先读全文再照做；更新技能前也先读原文；带 path 时只读取该附件；传 names 可一次读多个技能（轻量 bundle，最多 5 个，逗号分隔）。",
      "parameters": [
        { "name": "name", "type": "string", "required": false, "description": "技能 id（如 pdf_merge）；传 names 时可不填" },
        { "name": "path", "type": "string", "required": false, "description": "可选：附件路径（如 references/merge-order.md），只读取该附件内容（仅单个 name 时有效）" },
        { "name": "names", "type": "string", "required": false, "description": "可选：一次读取多个技能，逗号分隔，最多 5 个（如 pdf_merge,excel_export）" }
      ]
    },
    {
      "name": "distilled_skill_search",
      "description": "按关键词 / 标签 / 类别搜索插件内置「经验沉淀技能库」（默认不含已归档，并按当前平台与已启用工具过滤 requires_tools 不满足的技能），返回带匹配分和正文片段的摘要。技能很多、目录未列出全部、或想快速找相关技能时使用。",
      "parameters": [
        { "name": "query", "type": "string", "required": false, "description": "关键词，空格分隔多个词（可匹配 id、标签、描述、正文、附件）" },
        { "name": "tags", "type": "string", "required": false, "description": "过滤标签，逗号分隔（需全部命中）" },
        { "name": "category", "type": "string", "required": false, "description": "按类别精确过滤" },
        { "name": "include_archived", "type": "boolean", "required": false, "description": "是否包含已归档技能，默认 false" },
        { "name": "include_unavailable", "type": "boolean", "required": false, "description": "是否包含当前平台或工具条件不满足的技能，默认 false" },
        { "name": "limit", "type": "integer", "required": false, "description": "最多返回条数（1-20，默认 8）" }
      ]
    },
    {
      "name": "distilled_skill_save",
      "description": "新建技能，或整篇重写已有技能（同名版本 +1，旧版进历史可回滚；无变化返回 unchanged）。日常维护优先用 distilled_skill_patch，仅新建或整篇误导/过时才用本工具。主 AI 完成复杂任务且确认经验重要、已验证、以后还会用时可主动调用（支持同一次复杂任务沉淀多个彼此独立的技能，但必须先 list/search/read 查重并维护优先）。不要用 operit_editor 写正式技能。",
      "parameters": [
        { "name": "name", "type": "string", "required": true, "description": "技能 id：小写字母、数字、下划线，≤64 字符，见名知意，如 pdf_merge" },
        { "name": "description", "type": "string", "required": true, "description": "唯一触发依据：“<做什么>。当<场景/用户说法/关键词>时使用。”（≤300 字）" },
        { "name": "content", "type": "string", "required": true, "description": "技能正文 markdown（# 标题 / ## 何时使用 / ## 前置检查 / ## 步骤 / ## 约束与坑 / ## 验证，≤6000 字；长脚本/模板放附件）" },
        { "name": "category", "type": "string", "required": false, "description": "可选：简短分类（如 pdf / android / network），≤32 字" },
        { "name": "tags", "type": "string", "required": false, "description": "可选：标签，逗号分隔，≤8 个（每个 ≤24 字）" },
        { "name": "triggers", "type": "string", "required": false, "description": "可选：典型触发短语/别名，逗号分隔，≤6 个（每个 ≤32 字，提升检索召回）" },
        { "name": "platforms", "type": "string", "required": false, "description": "可选：仅在这些平台展示/生效，逗号分隔，≤6 个（android / windows / macos / linux / ios 等）；留空=全部平台" },
        { "name": "requires_tools", "type": "string", "required": false, "description": "可选：需要这些工具名或工具包 id 可用时才展示，逗号分隔，≤8 个（如 operit_editor,com.operit.subagents）；留空=不限" }
      ]
    },
    {
      "name": "distilled_skill_patch",
      "description": "【更新已有技能的首选工具】对插件技能库里某个已有技能的正文做一次局部替换：old 必须在正文中恰好出现一次，new 为替换内容（传空字符串即删除该段）；可同时更新 description / category / tags / platforms / requires_tools。改动后版本 +1，上一版进历史。比整篇重写省 token、防丢已验证内容。技能正文查不到或出现多次时会返回错误，请先 distilled_skill_read 确认原文。",
      "parameters": [
        { "name": "name", "type": "string", "required": true, "description": "要更新的已有技能 id" },
        { "name": "old", "type": "string", "required": true, "description": "要替换的原文片段，必须在正文中恰好出现一次（空白/标点需完全一致）" },
        { "name": "new", "type": "string", "required": true, "description": "替换后的内容；整段删除时传空字符串 \"\"" },
        { "name": "description", "type": "string", "required": false, "description": "可选：只在触发条件变化时更新 description（≤300 字）" },
        { "name": "category", "type": "string", "required": false, "description": "可选：更新类别" },
        { "name": "tags", "type": "string", "required": false, "description": "可选：更新标签（逗号分隔，全量替换）" },
        { "name": "triggers", "type": "string", "required": false, "description": "可选：更新触发短语/别名（逗号分隔，全量替换；传空字符串清除）" },
        { "name": "platforms", "type": "string", "required": false, "description": "可选：更新平台限制（逗号分隔，全量替换；传空字符串清除限制）" },
        { "name": "requires_tools", "type": "string", "required": false, "description": "可选：更新所需工具（逗号分隔，全量替换；传空字符串清除限制）" }
      ]
    },
    {
      "name": "distilled_skill_file_write",
      "description": "为插件技能库里的某个技能写入或覆盖一个附件（L2 渐进披露）：path 必须以 references/、templates/、scripts/ 或 assets/ 开头；单文件 ≤3000 字，每个技能最多 8 个、合计 ≤6000 字。长脚本、模板、参考资料放附件，正文保持精简并说明何时读哪个附件（主 AI 用 distilled_skill_read(name, path) 按需读取）。",
      "parameters": [
        { "name": "name", "type": "string", "required": true, "description": "技能 id" },
        { "name": "path", "type": "string", "required": true, "description": "附件路径，如 references/order.md、templates/report.md、scripts/merge.sh" },
        { "name": "content", "type": "string", "required": true, "description": "附件内容（≤3000 字）；不得包含真实密码/令牌/手机号等敏感信息" }
      ]
    },
    {
      "name": "distilled_skill_file_delete",
      "description": "删除插件技能库里某个技能的一个附件（正文保留）。",
      "parameters": [
        { "name": "name", "type": "string", "required": true, "description": "技能 id" },
        { "name": "path", "type": "string", "required": true, "description": "要删除的附件路径" }
      ]
    },
    {
      "name": "distilled_skill_restore",
      "description": "把插件技能库里的某个技能回滚到某个历史版本（历史保留最近 SKILL_DISTILLER_MAX_HISTORY 版，默认 2；回滚本身生成一个新版本）。",
      "parameters": [
        { "name": "name", "type": "string", "required": true, "description": "技能 id" },
        { "name": "version", "type": "integer", "required": true, "description": "要恢复的历史版本号（见 distilled_skill_read 返回的 history）" }
      ]
    },
    {
      "name": "distilled_skill_archive",
      "description": "归档或恢复插件技能库里的某个技能：归档后不再注入系统提示、不出现在搜索默认结果，但保留内容可随时恢复；适合合并/淘汰后的旧技能。",
      "parameters": [
        { "name": "name", "type": "string", "required": true, "description": "技能 id" },
        { "name": "archived", "type": "boolean", "required": true, "description": "true 归档，false 恢复" }
      ]
    },
    {
      "name": "distilled_skill_export",
      "description": "将插件技能库中的某个技能导出为标准 YAML frontmatter 的 SKILL.md 文本及附件清单（兼容 agentskills.io / Operit2 正式技能格式），方便分享、备份或晋升为正式技能。",
      "parameters": [
        { "name": "name", "type": "string", "required": true, "description": "要导出的技能 id" }
      ]
    },
    {
      "name": "distilled_skill_import",
      "description": "从标准 YAML frontmatter 的 SKILL.md 文本导入技能到插件内置技能库（走完整格式校验与安全扫描，同名则按版本递增更新）。",
      "parameters": [
        { "name": "markdown", "type": "string", "required": true, "description": "带 --- frontmatter（含 name 与 description）与正文的完整 SKILL.md 文本" },
        { "name": "name", "type": "string", "required": false, "description": "可选：覆盖 frontmatter 中的技能 id" }
      ]
    },
    {
      "name": "distilled_chat_page",
      "description": "复盘子代理专用：按页读取父对话更早的消息（任务文本里只嵌入了最近 30 条；page=0 即最近一页，最大 3；limit 5-30 默认 15）。需要更多上下文时调用；非子代理会话调用会被拒绝。",
      "parameters": [
        { "name": "page", "type": "integer", "required": false, "description": "页码（0 = 最近一页，1/2/3 = 更早），默认 0" },
        { "name": "limit", "type": "integer", "required": false, "description": "每页条数（5-30，默认 15）" }
      ]
    }
  ]
}
*/
Object.defineProperty(exports, "__esModule", { value: true });
exports.skill_distill_now = skill_distill_now;
exports.skill_distill_status = skill_distill_status;
exports.distilled_skill_list = distilled_skill_list;
exports.distilled_skill_read = distilled_skill_read;
exports.distilled_skill_search = distilled_skill_search;
exports.distilled_skill_save = distilled_skill_save;
exports.distilled_skill_patch = distilled_skill_patch;
exports.distilled_skill_file_write = distilled_skill_file_write;
exports.distilled_skill_file_delete = distilled_skill_file_delete;
exports.distilled_skill_restore = distilled_skill_restore;
exports.distilled_skill_archive = distilled_skill_archive;
exports.distilled_skill_export = distilled_skill_export;
exports.distilled_skill_import = distilled_skill_import;
exports.distilled_chat_page = distilled_chat_page;
const service_js_1 = require("./service.js");
/** Sends a request to the main runtime owner that holds the queue and library state. */
function mainCall(payload) {
    return ToolPkg.ipc.call("skill_distiller.request", payload, { targetRuntime: "main" });
}
function currentChatId() {
    try {
        if (typeof getToolExecutionContext === "function") {
            const execCtx = getToolExecutionContext();
            if (execCtx && typeof execCtx.chatId === "string" && execCtx.chatId.trim())
                return execCtx.chatId.trim();
        }
    }
    catch {
        /* fallback to getChatId */
    }
    try {
        const chatId = getChatId();
        return typeof chatId === "string" ? chatId : "";
    }
    catch {
        return "";
    }
}
/** Tolerant boolean coercion for model-supplied args ("true" / 1 also accepted). */
function toBool(value) {
    if (value === undefined || value === null)
        return undefined;
    if (value === true || value === "true" || value === 1 || value === "1")
        return true;
    if (value === false || value === "false" || value === 0 || value === "0")
        return false;
    return Boolean(value);
}
/** Tolerant integer coercion for model-supplied args ("2" also accepted). */
function toInt(value, fallback) {
    if (typeof value === "number" && Number.isFinite(value))
        return Math.trunc(value);
    if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
        const parsed = Number(value.trim());
        if (Number.isFinite(parsed))
            return Math.trunc(parsed);
    }
    return fallback;
}
/** Accepts a string or string array (models often pass array args for tags/triggers/platforms). */
function toStringOrArray(value) {
    if (typeof value === "string")
        return value;
    if (Array.isArray(value))
        return value.filter(item => typeof item === "string");
    return undefined;
}
/** Queues one distillation for the current conversation. */
async function skill_distill_now(params) {
    const chatId = currentChatId();
    if (!chatId.trim())
        throw new Error("无法取得当前对话 ID");
    const delayMinutes = toInt(params?.delay_minutes, 0);
    return mainCall({ action: "queue_now", chatId, delayMinutes });
}
/** Reads config, active jobs, recent outcomes, skip stats and (optionally) recent logs. */
async function skill_distill_status(params) {
    return mainCall({
        action: "status",
        includeLogs: toBool(params?.include_logs) === true,
        logLimit: toInt(params?.log_limit, undefined),
    });
}
/** Lists plugin-internal distilled skills. */
async function distilled_skill_list() {
    return mainCall({ action: "distilled_list" });
}
function compactSkillView(skill) {
    const files = Array.isArray(skill.files) ? skill.files : [];
    const history = Array.isArray(skill.history)
        ? skill.history
        : [];
    return {
        id: skill.id,
        description: skill.description,
        content: skill.content,
        version: skill.version,
        updatedAt: skill.updatedAt,
        enabled: skill.enabled,
        archived: skill.archived === true,
        category: skill.category,
        tags: skill.tags,
        triggers: skill.triggers,
        platforms: skill.platforms,
        requiresTools: skill.requiresTools ?? skill.requires_tools,
        usage: skill.usage,
        sourceTitle: skill.sourceTitle,
        files: files.map(item => ({ path: item.path, chars: typeof item.content === "string" ? item.content.length : 0 })),
        history: history.map(item => ({
            version: item.version,
            description: item.description,
            at: item.at,
            chars: typeof item.content === "string" ? item.content.length : 0,
        })),
    };
}
/** Reads one plugin-internal distilled skill (or one attachment by path), or several skills via names. */
async function distilled_skill_read(params) {
    const chatId = currentChatId();
    const namesRaw = params?.names;
    const multi = Array.isArray(namesRaw)
        ? namesRaw
        : typeof namesRaw === "string"
            ? namesRaw.split(/[,，;；\s]+/)
            : [];
    const names = multi.map(item => (typeof item === "string" ? item.trim() : "")).filter(item => item.length > 0);
    if (names.length > 0) {
        const batch = await mainCall({
            action: "distilled_get_many",
            names: names.slice(0, 5),
            chatId,
        });
        const skills = Array.isArray(batch?.skills) ? batch.skills : [];
        const missing = Array.isArray(batch?.missing) ? batch.missing : [];
        const blockedCount = typeof batch?.blockedCount === "number" ? batch.blockedCount : 0;
        const notes = [];
        if (missing.length > 0)
            notes.push(`未找到：${missing.join(", ")}（用 distilled_skill_list 查看全部 id）`);
        if (blockedCount > 0)
            notes.push(`另有 ${blockedCount} 个技能含敏感凭据，已从模型访问中隔离（请在本地「经验沉淀技能库」清理）`);
        return {
            skills: skills.map(compactSkillView),
            missing,
            blockedCount: blockedCount > 0 ? blockedCount : undefined,
            note: notes.length > 0 ? notes.join("；") : undefined,
        };
    }
    const name = typeof params?.name === "string" ? params.name.trim() : "";
    if (!name)
        throw new Error("name 或 names 至少填一个");
    const skill = await mainCall({ action: "distilled_get", name, chatId });
    if (!skill || typeof skill !== "object")
        throw new Error(`技能不存在：${name}`);
    if (skill.blocked)
        throw new Error(typeof skill.error === "string" && skill.error ? skill.error : "该技能含敏感凭据，已从模型访问中隔离");
    const files = Array.isArray(skill.files) ? skill.files : [];
    const path = typeof params?.path === "string" ? params.path.trim() : "";
    if (path) {
        const file = files.find(item => item && item.path === path);
        if (!file) {
            throw new Error(`附件不存在：${path}（可用：${files.map(item => item.path).join(", ") || "无"}）`);
        }
        return {
            id: skill.id,
            path: file.path,
            content: file.content,
            files: files.map(item => item.path),
            version: skill.version,
            updatedAt: skill.updatedAt,
        };
    }
    // Model-facing view stays compact: attachment bodies and history bodies are only
    // loaded on demand (path) / summarized, so skill reads do not flood the context.
    return compactSkillView(skill);
}
/** Keyword / tag / category search over the plugin library. */
async function distilled_skill_search(params) {
    return mainCall({
        action: "distilled_search",
        query: typeof params?.query === "string" ? params.query : "",
        tags: toStringOrArray(params?.tags),
        category: typeof params?.category === "string" ? params.category : undefined,
        includeArchived: toBool(params?.include_archived) === true,
        includeUnavailable: toBool(params?.include_unavailable) === true,
        limit: toInt(params?.limit, undefined),
    });
}
/** Creates a skill, or fully rewrites an existing one (escape hatch; routine updates use patch). */
async function distilled_skill_save(params) {
    return mainCall({
        action: "distilled_save",
        name: typeof params?.name === "string" ? params.name : "",
        description: typeof params?.description === "string" ? params.description : "",
        content: typeof params?.content === "string" ? params.content : "",
        category: typeof params?.category === "string" ? params.category : undefined,
        tags: toStringOrArray(params?.tags),
        triggers: toStringOrArray(params?.triggers),
        platforms: toStringOrArray(params?.platforms),
        requiresTools: toStringOrArray(params?.requires_tools),
        chatId: currentChatId(),
    });
}
/** Applies one targeted replacement to an existing skill (default maintenance path). */
async function distilled_skill_patch(params) {
    return mainCall({
        action: "distilled_patch",
        name: typeof params?.name === "string" ? params.name : "",
        old: typeof params?.old === "string" ? params.old : "",
        new: typeof params?.new === "string" ? params.new : undefined,
        description: typeof params?.description === "string" ? params.description : undefined,
        category: typeof params?.category === "string" ? params.category : undefined,
        tags: toStringOrArray(params?.tags),
        triggers: toStringOrArray(params?.triggers),
        platforms: toStringOrArray(params?.platforms),
        requiresTools: toStringOrArray(params?.requires_tools),
        chatId: currentChatId(),
    });
}
/** Writes/overwrites one L2 attachment of a skill. */
async function distilled_skill_file_write(params) {
    return mainCall({
        action: "distilled_file_write",
        name: typeof params?.name === "string" ? params.name : "",
        path: typeof params?.path === "string" ? params.path : "",
        content: typeof params?.content === "string" ? params.content : "",
        chatId: currentChatId(),
    });
}
/** Deletes one L2 attachment of a skill. */
async function distilled_skill_file_delete(params) {
    return mainCall({
        action: "distilled_file_delete",
        name: typeof params?.name === "string" ? params.name : "",
        path: typeof params?.path === "string" ? params.path : "",
        chatId: currentChatId(),
    });
}
/** Rolls a skill back to a history snapshot (as a new version). */
async function distilled_skill_restore(params) {
    return mainCall({
        action: "distilled_restore",
        name: typeof params?.name === "string" ? params.name : "",
        version: toInt(params?.version, -1),
        chatId: currentChatId(),
    });
}
/** Archives or restores a skill (hidden from catalog/search, content kept). */
async function distilled_skill_archive(params) {
    return mainCall({
        action: "distilled_archive",
        name: typeof params?.name === "string" ? params.name : "",
        archived: toBool(params?.archived) === true,
        chatId: currentChatId(),
    });
}
/** Exports one distilled skill as a portable SKILL.md document + attachment list. */
async function distilled_skill_export(params) {
    return mainCall({
        action: "distilled_export",
        name: typeof params?.name === "string" ? params.name : "",
    });
}
/** Imports a standard SKILL.md document into the plugin library (runs full validation & safety lint). */
async function distilled_skill_import(params) {
    return mainCall({
        action: "distilled_import",
        markdown: typeof params?.markdown === "string" ? params.markdown : "",
        name: typeof params?.name === "string" ? params.name : undefined,
        chatId: currentChatId(),
    });
}
/**
 * Reads an older page of the parent conversation (review subagent only).
 * Invokes `service.chatPageForHost` directly inside the tool call's host-verified
 * execution context (`toolpkg_main`) so the host-provided chat identity is checked
 * directly rather than accepting an unverified chatId over IPC.
 */
async function distilled_chat_page(params) {
    return (0, service_js_1.chatPageForHost)(toInt(params?.page, 0), toInt(params?.limit, undefined));
}
