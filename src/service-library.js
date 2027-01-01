"use strict";
/**
 * Plugin-internal distilled skill library operations: catalog assembly,
 * read/batch-read with usage & Refine-on-Use tracking, save, patch, L2
 * attachments, history rollback, archive, delete, search, and portable
 * SKILL.md export/import.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.getLibraryCatalog = getLibraryCatalog;
exports.recordSkillOutcome = recordSkillOutcome;
exports.peekChatReadSkills = peekChatReadSkills;
exports.recordUsageOutcome = recordUsageOutcome;
exports.libraryList = libraryList;
exports.libraryGet = libraryGet;
exports.libraryReadForModel = libraryReadForModel;
exports.libraryReadMany = libraryReadMany;
exports.librarySave = librarySave;
exports.libraryPatch = libraryPatch;
exports.libraryFileWrite = libraryFileWrite;
exports.libraryFileDelete = libraryFileDelete;
exports.libraryRestore = libraryRestore;
exports.librarySetEnabled = librarySetEnabled;
exports.libraryArchive = libraryArchive;
exports.libraryDelete = libraryDelete;
exports.librarySearch = librarySearch;
exports.libraryExportSkillMd = libraryExportSkillMd;
exports.libraryImportSkillMd = libraryImportSkillMd;
const model_js_1 = require("./model.js");
const lint_js_1 = require("./lint.js");
const logger_js_1 = require("./logger.js");
const runtime_js_1 = require("./service-runtime.js");
const traces_js_1 = require("./service-traces.js");
const sync_js_1 = require("./service-sync.js");
const store_js_1 = require("./service-store.js");
const MAX_CHAT_READS = 64;
const LINT_FIELD_LABELS = ["技能名", "标签", "触发短语", "类别", "平台", "所需工具", "附件路径"];
function cloneSkill(skill) {
    const usage = skill.usage;
    const clone = {
        ...skill,
        tags: skill.tags.slice(),
        triggers: Array.isArray(skill.triggers) ? skill.triggers.slice() : [],
        platforms: skill.platforms.slice(),
        requiresTools: skill.requiresTools.slice(),
        files: skill.files.map(file => ({ ...file })),
        usage: {
            reads: usage.reads,
            lastReadAt: usage.lastReadAt,
            outcomes: { ...usage.outcomes },
        },
        history: skill.history.map(snapshot => ({ ...snapshot })),
    };
    if (usage.lastOutcome)
        clone.usage.lastOutcome = { ...usage.lastOutcome };
    return clone;
}
/** Compact catalog for the system prompt; includes recent-tool context & cold-start ranking. */
function getLibraryCatalog(catalogInput = {}) {
    const build = () => {
        const current = (0, store_js_1.requireLibrary)();
        // Isolate the ENTIRE problem skill (body, description, metadata, files, OR history)
        // from system-prompt injection so legacy unsafe skills are never recommended to models.
        const safeCatalogLibrary = {
            version: current.version,
            skills: current.skills.filter(skill => !(0, lint_js_1.inspectSkillSafety)(skill).unsafe),
        };
        const availableTools = (0, traces_js_1.toolNamesFrom)(catalogInput.availableTools);
        const recentTools = (0, traces_js_1.getRecentToolNames)(catalogInput.chatId);
        const catalogCtx = {
            platform: typeof catalogInput.platform === "string" && catalogInput.platform.trim()
                ? catalogInput.platform.trim().toLowerCase()
                : (0, runtime_js_1.getCurrentPlatform)(),
            availableTools: availableTools.length > 0 ? availableTools : runtime_js_1.ctx.lastAvailableTools,
            queryKeywords: (0, traces_js_1.resolveQueryKeywords)(catalogInput.chatId),
            recentTools,
            now: typeof catalogInput.now === "number" ? catalogInput.now : Date.now(),
        };
        const text = (0, model_js_1.buildSkillCatalog)(safeCatalogLibrary, catalogCtx);
        if (!runtime_js_1.ctx.catalogLogged && text) {
            runtime_js_1.ctx.catalogLogged = true;
            (0, logger_js_1.logInfo)("library", "catalog", {
                skills: current.skills.length,
                active: current.skills.filter(skill => !skill.archived && skill.enabled).length,
                candidates: catalogCtx.queryKeywords && catalogCtx.queryKeywords.length > 0 ? catalogCtx.queryKeywords.length : 0,
                recentTools: recentTools.length,
                chars: text.length,
                platform: catalogCtx.platform,
                tools: catalogCtx.availableTools ? catalogCtx.availableTools.length : 0,
            });
        }
        return text;
    };
    if (runtime_js_1.ctx.library)
        return Promise.resolve(build());
    return (0, runtime_js_1.serial)(async () => {
        await (0, store_js_1.open)();
        return build();
    });
}
/** Tags the spawned job that owns the subagent conversation when it saves/patches/archives skills. */
async function recordSkillOutcome(originChatId, outcome) {
    if (!runtime_js_1.ctx.state || !originChatId)
        return;
    const job = runtime_js_1.ctx.state.jobs.find(item => item.status === "spawned" && (item.agentChatId === originChatId || item.agentId === originChatId));
    if (!job)
        return;
    const list = Array.isArray(job.skills) ? job.skills.slice() : (job.skill ? [{ ...job.skill }] : []);
    const existingIndex = list.findIndex(item => item.id === outcome.id);
    if (existingIndex >= 0) {
        const prev = list[existingIndex];
        if (outcome.action === "unchanged" && prev.action !== "unchanged")
            return;
        const mergedAction = prev.action === "created" && outcome.action === "updated" ? "created" : outcome.action;
        list[existingIndex] = { ...outcome, action: mergedAction };
    }
    else if (list.length < 8) {
        list.push({ ...outcome });
    }
    job.skills = list;
    const changed = list.filter(item => item.action !== "unchanged");
    job.skill = changed.length > 0 ? { ...changed[changed.length - 1] } : { ...list[list.length - 1] };
    job.updatedAt = Date.now();
}
function noteSkillRead(readerChatId, skillId) {
    if (!readerChatId)
        return;
    const existing = runtime_js_1.ctx.chatReadSkills.get(readerChatId);
    const ids = existing ? existing.ids : new Set();
    ids.add(skillId);
    runtime_js_1.ctx.chatReadSkills.delete(readerChatId);
    runtime_js_1.ctx.chatReadSkills.set(readerChatId, { ids, at: Date.now() });
    if (runtime_js_1.ctx.chatReadSkills.size > MAX_CHAT_READS) {
        const oldest = runtime_js_1.ctx.chatReadSkills.keys().next().value;
        if (typeof oldest === "string" && oldest !== readerChatId)
            runtime_js_1.ctx.chatReadSkills.delete(oldest);
    }
}
/** Non-destructively peeks skills read by the main model in this chat (feeds Refine-on-Use). */
function peekChatReadSkills(chatId) {
    const entry = runtime_js_1.ctx.chatReadSkills.get(chatId);
    if (!entry || entry.ids.size === 0)
        return [];
    return Array.from(entry.ids).filter(model_js_1.isValidSkillId).slice(0, 8);
}
/** Applies a task-end outcome to every skill the main model read in that chat. */
async function recordUsageOutcome(chatId, status, now) {
    const entry = runtime_js_1.ctx.chatReadSkills.get(chatId);
    if (!entry || entry.ids.size === 0)
        return;
    runtime_js_1.ctx.chatReadSkills.delete(chatId);
    const current = (0, store_js_1.requireLibrary)();
    let touched = false;
    for (const id of entry.ids) {
        const skill = current.skills.find(item => item.id === id);
        if (!skill)
            continue;
        skill.usage.outcomes[status] += 1;
        skill.usage.lastOutcome = { status, at: now };
        touched = true;
    }
    if (!touched)
        return;
    await (0, store_js_1.persistLibraryLocalOnly)();
    (0, logger_js_1.logInfo)("library", "outcome", { chat: chatId, status, skills: Array.from(entry.ids).join(",") });
}
function libraryList(options = {}) {
    const forModel = options?.forModel === true;
    return (0, runtime_js_1.serial)(async () => {
        await (0, store_js_1.open)();
        await (0, sync_js_1.refreshSpaceIfStale)();
        const skills = (0, store_js_1.requireLibrary)().skills
            .slice()
            .sort((left, right) => right.updatedAt - left.updatedAt);
        const out = [];
        for (const skill of skills) {
            const check = (0, lint_js_1.inspectSkillSafety)(skill);
            if (forModel && check.unsafe)
                continue;
            const summary = (0, model_js_1.summarizeSkill)(skill);
            if (!forModel) {
                summary.displayId = (0, lint_js_1.safeSkillLabel)(skill.id);
                if (check.unsafe) {
                    summary.unsafe = true;
                    summary.unsafeAreas = check.areas;
                }
            }
            out.push(summary);
        }
        return out;
    });
}
function libraryGet(idInput, options = {}) {
    const id = typeof idInput === "string" ? idInput.trim() : "";
    const allowUnsafe = options?.allowUnsafe === true;
    return (0, runtime_js_1.serial)(async () => {
        await (0, store_js_1.open)();
        await (0, sync_js_1.refreshSpaceIfStale)();
        const skill = (0, store_js_1.requireLibrary)().skills.find(item => item.id === id);
        if (!skill)
            return null;
        const check = (0, lint_js_1.inspectSkillSafety)(skill);
        if (check.unsafe && !allowUnsafe) {
            (0, logger_js_1.logWarn)("library", "get-blocked-unsafe", { id: (0, lint_js_1.safeSkillLabel)(id), areas: check.areas.join("/") });
            return {
                blocked: true,
                error: `该技能含敏感凭据（${check.areas.join("/")}），仅允许在宿主验证的「经验沉淀技能库」页面查看`,
            };
        }
        const cloned = cloneSkill(skill);
        cloned.displayId = (0, lint_js_1.safeSkillLabel)(skill.id);
        if (check.unsafe) {
            cloned.unsafe = true;
            cloned.unsafeAreas = check.areas;
        }
        return cloned;
    });
}
function libraryReadForModel(nameInput, readerChatId) {
    const id = typeof nameInput === "string" ? nameInput.trim() : "";
    const reader = typeof readerChatId === "string" ? readerChatId.trim() : "";
    return (0, runtime_js_1.serial)(async () => {
        await (0, store_js_1.open)();
        await (0, sync_js_1.refreshSpaceIfStale)();
        const skill = (0, store_js_1.requireLibrary)().skills.find(item => item.id === id);
        if (!skill) {
            (0, logger_js_1.logDebug)("library", "read-miss", (0, model_js_1.isValidSkillId)(id) ? { id: (0, lint_js_1.safeSkillLabel)(id) } : { idChars: id.length });
            return null;
        }
        const safety = (0, lint_js_1.inspectSkillSafety)(skill);
        if (safety.unsafe) {
            (0, logger_js_1.logWarn)("library", "read-blocked-unsafe", { id: (0, lint_js_1.safeSkillLabel)(id), areas: safety.areas.join("/") });
            return {
                blocked: true,
                error: `该技能含敏感凭据（${safety.areas.join("/")}），已从模型工具中隔离；请在本地「经验沉淀技能库」界面查看、清理或删除`,
            };
        }
        const fromSubagent = reader.length > 0 && runtime_js_1.ctx.state !== null && runtime_js_1.ctx.state.ignoreChatIds.includes(reader);
        if (!fromSubagent) {
            skill.usage.reads += 1;
            skill.usage.lastReadAt = Date.now();
            noteSkillRead(reader, id);
            await (0, store_js_1.persistLibraryLocalOnly)();
        }
        (0, logger_js_1.logDebug)("library", "read", { id, reads: skill.usage.reads, archived: skill.archived, counted: !fromSubagent });
        return cloneSkill(skill);
    });
}
function libraryReadMany(namesInput, readerChatId) {
    const source = Array.isArray(namesInput)
        ? namesInput
        : typeof namesInput === "string"
            ? namesInput.split(/[,，;；\s]+/)
            : [];
    const names = [];
    for (const item of source) {
        if (typeof item !== "string")
            continue;
        const id = item.trim();
        if (!id || names.includes(id))
            continue;
        names.push(id);
        if (names.length >= 5)
            break;
    }
    const reader = typeof readerChatId === "string" ? readerChatId.trim() : "";
    return (0, runtime_js_1.serial)(async () => {
        await (0, store_js_1.open)();
        await (0, sync_js_1.refreshSpaceIfStale)();
        const current = (0, store_js_1.requireLibrary)();
        const skills = [];
        const missing = [];
        let blockedCount = 0;
        let changed = false;
        for (const id of names) {
            const skill = current.skills.find(item => item.id === id);
            if (!skill) {
                missing.push((0, lint_js_1.safeSkillLabel)(id));
                continue;
            }
            if ((0, lint_js_1.inspectSkillSafety)(skill).unsafe) {
                blockedCount += 1;
                continue;
            }
            const fromSubagent = reader.length > 0 && runtime_js_1.ctx.state !== null && runtime_js_1.ctx.state.ignoreChatIds.includes(reader);
            if (!fromSubagent) {
                skill.usage.reads += 1;
                skill.usage.lastReadAt = Date.now();
                noteSkillRead(reader, id);
                changed = true;
            }
            skills.push(cloneSkill(skill));
        }
        if (changed)
            await (0, store_js_1.persistLibraryLocalOnly)();
        (0, logger_js_1.logDebug)("library", "read-many", { requested: names.length, found: skills.length, missing: missing.length, blocked: blockedCount || undefined });
        return { skills, missing, blockedCount };
    });
}
function parsePlatformsInput(raw) {
    if (raw === undefined || raw === null)
        return {};
    if (raw === "")
        return { value: [] };
    const source = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,，;；\s]+/) : [];
    const items = source.map(item => (typeof item === "string" ? item.trim().toLowerCase() : "")).filter(Boolean);
    if (items.length === 0)
        return { value: [] };
    for (const item of items) {
        if (!model_js_1.PLATFORM_PATTERN.test(item)) {
            return { error: `platforms 含非法值「${item}」：只接受小写字母、数字与 _ . -（如 android / windows / macos / ios / linux）`, reason: "invalid value" };
        }
    }
    if (Array.from(new Set(items)).length > model_js_1.MAX_PLATFORMS)
        return { error: `platforms 最多 ${model_js_1.MAX_PLATFORMS} 个`, reason: "too many" };
    return { value: (0, model_js_1.sanitizePlatforms)(items) };
}
function parseToolsInput(raw) {
    if (raw === undefined || raw === null)
        return {};
    if (raw === "")
        return { value: [] };
    const source = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,，;；\s]+/) : [];
    const items = source.map(item => (typeof item === "string" ? item.trim() : "")).filter(Boolean);
    if (items.length === 0)
        return { value: [] };
    for (const item of items) {
        if (!model_js_1.TOOL_NAME_PATTERN.test(item)) {
            return { error: `requires_tools 含非法值「${item}」：只接受字母、数字与 _ . : -（工具名或工具包 id，如 operit_editor、com.operit.subagents）`, reason: "invalid value" };
        }
    }
    if (Array.from(new Set(items.map(item => item.toLowerCase()))).length > model_js_1.MAX_REQUIRES_TOOLS) {
        return { error: `requires_tools 最多 ${model_js_1.MAX_REQUIRES_TOOLS} 个`, reason: "too many" };
    }
    return { value: (0, model_js_1.sanitizeRequiresTools)(items) };
}
function prepareText(input, maxContentChars) {
    const description = typeof input.description === "string" ? input.description.replace(/\s+/g, " ").trim() : "";
    const content = typeof input.content === "string" ? input.content.trim() : "";
    if (!description)
        return { error: "description 不能为空", failedField: "description" };
    if (description.length > model_js_1.MAX_SKILL_DESCRIPTION_CHARS) {
        return { error: `description 超过 ${model_js_1.MAX_SKILL_DESCRIPTION_CHARS} 字，请精简成触发场景`, failedField: "description" };
    }
    if (!content)
        return { error: "content 不能为空", failedField: "content" };
    if (content.length > maxContentChars) {
        return { error: `content 超过 ${maxContentChars} 字，请合并重复内容并删去一次性细节（长脚本放附件，预算可用环境变量 SKILL_DISTILLER_MAX_CONTENT_CHARS 调整）`, failedField: "content" };
    }
    const rawCategory = typeof input.category === "string" ? input.category.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim() : "";
    if (rawCategory.length > model_js_1.MAX_CATEGORY_CHARS) {
        return { error: `category 超过 ${model_js_1.MAX_CATEGORY_CHARS} 字`, failedField: "category" };
    }
    const category = (0, model_js_1.sanitizeCategory)(rawCategory);
    const tags = (0, model_js_1.sanitizeTags)(input.tags);
    if (Array.isArray(input.tags) && input.tags.filter(item => typeof item === "string" && item.trim()).length > model_js_1.MAX_TAGS) {
        return { error: `tags 最多 ${model_js_1.MAX_TAGS} 个`, failedField: "tags" };
    }
    const triggers = (0, model_js_1.sanitizeTriggers)(input.triggers);
    return { description, content, category, tags, triggers };
}
function nextSkillTimestamp(skill, now = Date.now()) {
    const prev = typeof skill?.updatedAt === "number" && Number.isFinite(skill.updatedAt) ? skill.updatedAt : 0;
    const tomb = typeof skill?.id === "string" ? (0, model_js_1.lookupTombstone)(runtime_js_1.ctx.spaceTombstones, skill.id, { scope: "remote" }) : undefined;
    const tombFloor = typeof tomb === "number" && Number.isFinite(tomb) ? tomb + 1 : 0;
    return Math.max(now, prev + 1, tombFloor);
}
function isSnapshotSafe(description, content) {
    const text = `${typeof description === "string" ? description : ""}\n${typeof content === "string" ? content : ""}`;
    if (!text.trim())
        return true;
    return (0, lint_js_1.scanSecrets)(text).length === 0 && (0, lint_js_1.scanInjection)(text).length === 0;
}
function pruneUnsafeHistory(skill) {
    if (!Array.isArray(skill?.history) || skill.history.length === 0)
        return 0;
    const before = skill.history.length;
    skill.history = skill.history.filter(snap => snap && isSnapshotSafe(snap.description, snap.content));
    const removed = before - skill.history.length;
    if (removed > 0)
        (0, logger_js_1.logInfo)("library", "history-pruned-unsafe", { id: skill.id, removed });
    return removed;
}
function pushHistory(skill, maxHistory) {
    pruneUnsafeHistory(skill);
    if (maxHistory <= 0) {
        skill.history = [];
        return;
    }
    if (!isSnapshotSafe(skill.description, skill.content)) {
        (0, logger_js_1.logInfo)("library", "history-skipped-unsafe", { id: skill.id, version: skill.version });
        skill.history = skill.history.slice(-maxHistory);
        return;
    }
    const snapshot = {
        version: skill.version,
        description: skill.description,
        content: skill.content,
        at: skill.updatedAt,
    };
    skill.history = [...skill.history, snapshot].slice(-maxHistory);
}
function lintCandidate(input) {
    // Exclude archived AND isolated/unsafe skills so similarity hints never leak quarantined skill names.
    const library = {
        skills: input.library.skills.filter(skill => !skill.archived
            && skill.id !== input.id
            && !(0, lint_js_1.inspectSkillSafety)(skill).unsafe),
    };
    return (0, lint_js_1.lintSkill)({
        id: input.id,
        description: input.description,
        content: input.content,
        category: input.category,
        tags: input.tags,
        triggers: input.triggers,
        platforms: input.platforms,
        requiresTools: input.requiresTools,
        path: input.path,
        files: input.files,
        library,
    });
}
function lintError(result) {
    return `内容未通过安全检查：${result.blockers.join("；")}`;
}
function blockedFieldsOf(blockers) {
    const fields = [];
    for (const blocker of blockers) {
        const label = LINT_FIELD_LABELS.find(item => blocker.startsWith(`${item}：`)) ?? "内容";
        if (!fields.includes(label))
            fields.push(label);
    }
    return fields.join(",");
}
function librarySave(input) {
    return (0, runtime_js_1.serial)(async () => {
        const config = await (0, runtime_js_1.readConfig)();
        const nameRaw = typeof input?.name === "string" ? input.name.trim() : "";
        const originChatId = typeof input?.originChatId === "string" ? input.originChatId.trim() : undefined;
        if (!(0, model_js_1.isValidSkillId)(nameRaw)) {
            (0, logger_js_1.logWarn)("library", "rejected", { field: "name", reason: "invalid id" });
            return { saved: false, error: "name 只能包含字母、数字、点、下划线、连字符并以字母或数字开头（≤64 字符），例如 pdf_merge" };
        }
        const prepared = prepareText(input ?? {}, config.maxContentChars);
        if (prepared.error) {
            (0, logger_js_1.logWarn)("library", "rejected", { field: prepared.failedField ?? "content", reason: (0, lint_js_1.redactSecrets)(prepared.error) });
            return { saved: false, error: prepared.error };
        }
        const platformsParsed = parsePlatformsInput(input.platforms);
        if (platformsParsed.error) {
            (0, logger_js_1.logWarn)("library", "rejected", { field: "platforms", reason: platformsParsed.reason ?? "invalid value" });
            return { saved: false, error: platformsParsed.error };
        }
        const toolsParsed = parseToolsInput(input.requiresTools);
        if (toolsParsed.error) {
            (0, logger_js_1.logWarn)("library", "rejected", { field: "requires_tools", reason: toolsParsed.reason ?? "invalid value" });
            return { saved: false, error: toolsParsed.error };
        }
        const description = prepared.description;
        const content = prepared.content;
        const categoryInput = typeof input.category === "string" ? prepared.category : undefined;
        const tagsInput = input.tags !== undefined ? prepared.tags : undefined;
        const triggersInput = input.triggers !== undefined ? prepared.triggers : undefined;
        const platformsInput = platformsParsed.value;
        const toolsInput = toolsParsed.value;
        await (0, store_js_1.open)();
        await (0, sync_js_1.runSpaceSync)();
        const current = (0, store_js_1.requireLibrary)();
        const now = Date.now();
        const index = current.skills.findIndex(item => item.id === nameRaw);
        const existing = index >= 0 ? current.skills[index] : undefined;
        const files = existing ? existing.files : [];
        const effectiveCategory = categoryInput !== undefined ? categoryInput : (existing ? existing.category : "");
        const effectiveTags = tagsInput !== undefined ? tagsInput : (existing ? existing.tags : []);
        const effectiveTriggers = triggersInput !== undefined ? triggersInput : (existing && Array.isArray(existing.triggers) ? existing.triggers : []);
        const effectivePlatforms = platformsInput !== undefined ? platformsInput : (existing ? existing.platforms : []);
        const effectiveTools = toolsInput !== undefined ? toolsInput : (existing ? existing.requiresTools : []);
        const lint = lintCandidate({
            id: nameRaw,
            description,
            content,
            category: effectiveCategory,
            tags: effectiveTags,
            triggers: effectiveTriggers,
            platforms: effectivePlatforms,
            requiresTools: effectiveTools,
            files,
            library: current,
        });
        if (lint.blockers.length > 0) {
            (0, logger_js_1.logWarn)("library", "rejected", { field: "safety", fields: blockedFieldsOf(lint.blockers), reason: lint.blockers.join("; ") });
            return { saved: false, error: lintError(lint), blockers: lint.blockers };
        }
        const saveFields = { id: nameRaw, chars: content.length, descChars: description.length, chat: originChatId };
        const meta = { warnings: lint.warnings, similarity: lint.similarity };
        if (existing) {
            const nextCategory = categoryInput !== undefined ? categoryInput : existing.category;
            const nextTags = tagsInput !== undefined ? tagsInput : existing.tags;
            const nextTriggers = triggersInput !== undefined ? triggersInput : (Array.isArray(existing.triggers) ? existing.triggers : []);
            const nextPlatforms = platformsInput !== undefined ? platformsInput : existing.platforms;
            const nextTools = toolsInput !== undefined ? toolsInput : existing.requiresTools;
            const existingTriggers = Array.isArray(existing.triggers) ? existing.triggers : [];
            const prunedHistory = pruneUnsafeHistory(existing);
            const unchanged = existing.content === content
                && existing.description === description
                && existing.category === nextCategory
                && existing.tags.join("\u0001") === nextTags.join("\u0001")
                && existingTriggers.join("\u0001") === nextTriggers.join("\u0001")
                && existing.platforms.join("\u0001") === nextPlatforms.join("\u0001")
                && existing.requiresTools.join("\u0001") === nextTools.join("\u0001");
            if (unchanged) {
                if (prunedHistory > 0)
                    existing.updatedAt = nextSkillTimestamp(existing, now);
                const outcome = { id: existing.id, action: prunedHistory > 0 ? "updated" : "unchanged", version: existing.version, description: existing.description };
                await recordSkillOutcome(originChatId, outcome);
                await (0, store_js_1.persistIfChanged)();
                await (0, store_js_1.persistLibraryIfChanged)();
                (0, logger_js_1.logInfo)("library", "saved", { ...saveFields, action: outcome.action, mode: "save", version: existing.version });
                return { saved: true, id: existing.id, action: outcome.action, mode: "save", version: existing.version, description: existing.description, chars: content.length, ...meta };
            }
            pushHistory(existing, config.maxHistory);
            existing.description = description;
            existing.content = content;
            existing.category = nextCategory;
            existing.tags = nextTags;
            existing.triggers = nextTriggers;
            existing.platforms = nextPlatforms;
            existing.requiresTools = nextTools;
            existing.version += 1;
            existing.updatedAt = nextSkillTimestamp(existing, now);
            (0, model_js_1.pruneHistoryBudget)(current);
            const outcome = { id: existing.id, action: "updated", version: existing.version, description: existing.description };
            await recordSkillOutcome(originChatId, outcome);
            await (0, store_js_1.persistLibraryIfChanged)();
            await (0, store_js_1.persistIfChanged)();
            (0, logger_js_1.logInfo)("library", "saved", { ...saveFields, action: "updated", mode: "save", version: existing.version });
            return { saved: true, id: existing.id, action: "updated", mode: "save", version: existing.version, description: existing.description, chars: content.length, ...meta };
        }
        if (runtime_js_1.ctx.spaceOverflowPaused) {
            const info = runtime_js_1.ctx.spaceOverflowInfo;
            const hint = info?.message || `多设备技能总数已超过上限 ${model_js_1.LIBRARY_MAX_SKILLS} 条，请先删除或合并已有技能以恢复同步后再新建`;
            (0, logger_js_1.logWarn)("library", "rejected", { field: "overflow", id: nameRaw, reason: "space overflow paused" });
            return { saved: false, error: `暂不可新建技能：${hint}` };
        }
        if (current.skills.length >= model_js_1.LIBRARY_MAX_SKILLS) {
            (0, logger_js_1.logWarn)("library", "full", { id: nameRaw, count: current.skills.length, max: model_js_1.LIBRARY_MAX_SKILLS });
            return { saved: false, error: `技能库已满（${model_js_1.LIBRARY_MAX_SKILLS} 个），请先在「经验沉淀技能库」里删除、合并或归档不用的技能` };
        }
        const created = {
            id: nameRaw,
            description,
            content,
            enabled: true,
            createdAt: now,
            updatedAt: now,
            version: 1,
            category: categoryInput ?? "",
            tags: tagsInput ?? [],
            triggers: triggersInput ?? [],
            platforms: platformsInput ?? [],
            requiresTools: toolsInput ?? [],
            files: [],
            usage: (0, model_js_1.emptyUsage)(),
            archived: false,
            history: [],
        };
        current.skills.push(created);
        (0, model_js_1.clearTombstone)(runtime_js_1.ctx.spaceTombstones, nameRaw, "all");
        const outcome = { id: created.id, action: "created", version: 1, description: created.description };
        await recordSkillOutcome(originChatId, outcome);
        await (0, store_js_1.persistLibraryIfChanged)();
        await (0, store_js_1.persistIfChanged)();
        (0, logger_js_1.logInfo)("library", "saved", { ...saveFields, action: "created", mode: "save", version: 1 });
        return { saved: true, id: created.id, action: "created", mode: "save", version: 1, description: created.description, chars: content.length, ...meta };
    });
}
function libraryPatch(input) {
    return (0, runtime_js_1.serial)(async () => {
        const config = await (0, runtime_js_1.readConfig)();
        const nameRaw = typeof input?.name === "string" ? input.name.trim() : "";
        const originChatId = typeof input?.originChatId === "string" ? input.originChatId.trim() : undefined;
        if (!(0, model_js_1.isValidSkillId)(nameRaw)) {
            (0, logger_js_1.logWarn)("library", "rejected", { field: "name", reason: "invalid id" });
            return { saved: false, error: "name 只能包含字母、数字、点、下划线、连字符并以字母或数字开头（≤64 字符）" };
        }
        const oldText = typeof input?.old === "string" ? input.old : "";
        if (!oldText)
            return { saved: false, error: "old 不能为空（整段删除时请把 old 设为要删除的原文、new 设为空字符串）" };
        if (typeof input?.new !== "string")
            return { saved: false, error: "new 必须是字符串（整段删除请传空字符串）" };
        const newText = input.new;
        const platformsParsed = parsePlatformsInput(input.platforms);
        if (platformsParsed.error)
            return { saved: false, error: platformsParsed.error };
        const toolsParsed = parseToolsInput(input.requiresTools);
        if (toolsParsed.error)
            return { saved: false, error: toolsParsed.error };
        await (0, store_js_1.open)();
        await (0, sync_js_1.runSpaceSync)();
        const current = (0, store_js_1.requireLibrary)();
        const existing = current.skills.find(item => item.id === nameRaw);
        if (!existing) {
            (0, logger_js_1.logWarn)("library", "not-found", { action: "patch", id: nameRaw });
            return { saved: false, error: `技能不存在：${nameRaw}（新建请用 distilled_skill_save，先 distilled_skill_list 查重）` };
        }
        const occurrences = existing.content.split(oldText).length - 1;
        if (occurrences === 0) {
            (0, logger_js_1.logWarn)("library", "rejected", { field: "old", reason: "not found", id: nameRaw });
            return { saved: false, error: `old 未在技能「${nameRaw}」正文中找到（请先 distilled_skill_read 确认原文，空白/标点需完全一致）` };
        }
        if (occurrences > 1) {
            (0, logger_js_1.logWarn)("library", "rejected", { field: "old", reason: "not unique", id: nameRaw, occurrences });
            return { saved: false, error: `old 在正文中出现 ${occurrences} 次，不唯一（请带更多上下文使 old 恰好命中一次）` };
        }
        const nextContent = existing.content.split(oldText).join(newText).trim();
        if (!nextContent)
            return { saved: false, error: "补丁后正文为空；整篇重写请用 distilled_skill_save" };
        if (nextContent.length > config.maxContentChars) {
            (0, logger_js_1.logWarn)("library", "rejected", { field: "content", reason: "too long after patch", id: nameRaw, chars: nextContent.length, max: config.maxContentChars });
            return { saved: false, error: `补丁后正文 ${nextContent.length} 字，超过 ${config.maxContentChars} 字；请合并重复内容或把长内容移到附件` };
        }
        let description = existing.description;
        if (input.description !== undefined) {
            const desc = typeof input.description === "string" ? input.description.replace(/\s+/g, " ").trim() : "";
            if (!desc)
                return { saved: false, error: "description 不能为空" };
            if (desc.length > model_js_1.MAX_SKILL_DESCRIPTION_CHARS)
                return { saved: false, error: `description 超过 ${model_js_1.MAX_SKILL_DESCRIPTION_CHARS} 字，请精简成触发场景` };
            description = desc;
        }
        if (input.category !== undefined) {
            const rawCat = typeof input.category === "string" ? input.category.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim() : "";
            if (rawCat.length > model_js_1.MAX_CATEGORY_CHARS)
                return { saved: false, error: `category 超过 ${model_js_1.MAX_CATEGORY_CHARS} 字` };
        }
        if (Array.isArray(input.tags) && input.tags.filter(item => typeof item === "string" && item.trim()).length > model_js_1.MAX_TAGS) {
            return { saved: false, error: `tags 最多 ${model_js_1.MAX_TAGS} 个` };
        }
        const category = input.category !== undefined ? (0, model_js_1.sanitizeCategory)(input.category) : existing.category;
        const tags = input.tags !== undefined ? (0, model_js_1.sanitizeTags)(input.tags) : existing.tags;
        const existingTriggers = Array.isArray(existing.triggers) ? existing.triggers : [];
        const triggers = input.triggers !== undefined ? (0, model_js_1.sanitizeTriggers)(input.triggers) : existingTriggers;
        const platforms = platformsParsed.value !== undefined ? platformsParsed.value : existing.platforms;
        const requiresTools = toolsParsed.value !== undefined ? toolsParsed.value : existing.requiresTools;
        const lint = lintCandidate({
            id: nameRaw,
            description,
            content: nextContent,
            category,
            tags,
            triggers,
            platforms,
            requiresTools,
            files: existing.files,
            library: current,
        });
        if (lint.blockers.length > 0) {
            (0, logger_js_1.logWarn)("library", "rejected", { field: "safety", fields: blockedFieldsOf(lint.blockers), reason: lint.blockers.join("; ") });
            return { saved: false, error: lintError(lint), blockers: lint.blockers };
        }
        const meta = { warnings: lint.warnings, similarity: lint.similarity };
        const prunedHistory = pruneUnsafeHistory(existing);
        if (existing.content === nextContent && existing.description === description
            && existing.category === category && existing.tags.join("\u0001") === tags.join("\u0001")
            && existingTriggers.join("\u0001") === triggers.join("\u0001")
            && existing.platforms.join("\u0001") === platforms.join("\u0001")
            && existing.requiresTools.join("\u0001") === requiresTools.join("\u0001")) {
            if (prunedHistory > 0)
                existing.updatedAt = nextSkillTimestamp(existing);
            const outcome = { id: existing.id, action: prunedHistory > 0 ? "updated" : "unchanged", version: existing.version, description: existing.description };
            await recordSkillOutcome(originChatId, outcome);
            await (0, store_js_1.persistIfChanged)();
            await (0, store_js_1.persistLibraryIfChanged)();
            (0, logger_js_1.logInfo)("library", "saved", { id: nameRaw, action: outcome.action, mode: "patch", version: existing.version, chat: originChatId });
            return { saved: true, id: existing.id, action: outcome.action, mode: "patch", version: existing.version, description: existing.description, chars: nextContent.length, ...meta };
        }
        pushHistory(existing, config.maxHistory);
        existing.content = nextContent;
        existing.description = description;
        existing.category = category;
        existing.tags = tags;
        existing.triggers = triggers;
        existing.platforms = platforms;
        existing.requiresTools = requiresTools;
        existing.version += 1;
        existing.updatedAt = nextSkillTimestamp(existing);
        (0, model_js_1.pruneHistoryBudget)(current);
        const outcome = { id: existing.id, action: "updated", version: existing.version, description: existing.description };
        await recordSkillOutcome(originChatId, outcome);
        await (0, store_js_1.persistLibraryIfChanged)();
        await (0, store_js_1.persistIfChanged)();
        (0, logger_js_1.logInfo)("library", "saved", { id: nameRaw, action: "updated", mode: "patch", version: existing.version, chars: nextContent.length, chat: originChatId });
        return { saved: true, id: existing.id, action: "updated", mode: "patch", version: existing.version, description: existing.description, chars: nextContent.length, ...meta };
    });
}
function libraryFileWrite(input) {
    return (0, runtime_js_1.serial)(async () => {
        const config = await (0, runtime_js_1.readConfig)();
        const nameRaw = typeof input?.name === "string" ? input.name.trim() : "";
        const pathRaw = typeof input?.path === "string" ? input.path.trim() : "";
        const content = typeof input?.content === "string" ? input.content.trim() : "";
        const originChatId = typeof input?.originChatId === "string" ? input.originChatId.trim() : "";
        if (!(0, model_js_1.isValidSkillId)(nameRaw))
            return { saved: false, error: "name 非法" };
        if (!(0, model_js_1.isValidSkillFilePath)(pathRaw)) {
            return { saved: false, error: "path 必须以 references/、templates/、scripts/ 或 assets/ 开头，只含字母数字 . _ - 与 /（≤80 字符），不含空段或 .." };
        }
        if (!content)
            return { saved: false, error: "content 不能为空" };
        if (content.length > model_js_1.MAX_SKILL_FILE_CHARS) {
            return { saved: false, error: `附件 ${pathRaw} 超过 ${model_js_1.MAX_SKILL_FILE_CHARS} 字；长内容请拆分或精简` };
        }
        await (0, store_js_1.open)();
        await (0, sync_js_1.runSpaceSync)();
        const current = (0, store_js_1.requireLibrary)();
        const existing = current.skills.find(item => item.id === nameRaw);
        if (!existing) {
            (0, logger_js_1.logWarn)("library", "not-found", { action: "file-write", id: nameRaw });
            return { saved: false, error: `技能不存在：${nameRaw}` };
        }
        const previous = existing.files.find(file => file.path === pathRaw);
        if (previous && previous.content === content) {
            (0, logger_js_1.logDebug)("library", "file-unchanged", { id: nameRaw, path: pathRaw });
            return { saved: true, unchanged: true, id: existing.id, path: pathRaw, files: existing.files.length, chars: content.length };
        }
        const others = existing.files.filter(file => file.path !== pathRaw);
        if (others.length + 1 > model_js_1.MAX_SKILL_FILES) {
            return { saved: false, error: `附件数量超过 ${model_js_1.MAX_SKILL_FILES} 个；请合并或删除旧附件（distilled_skill_file_delete）` };
        }
        const total = others.reduce((sum, file) => sum + file.content.length, 0) + content.length;
        if (total > config.maxFilesChars) {
            return { saved: false, error: `附件合计 ${total} 字，超过 ${config.maxFilesChars} 字预算；请精简或拆分到其他技能（预算可用 SKILL_DISTILLER_MAX_FILES_TOTAL_CHARS 调整）` };
        }
        const lint = lintCandidate({
            id: nameRaw,
            description: existing.description,
            content,
            category: existing.category,
            tags: existing.tags,
            triggers: existing.triggers,
            platforms: existing.platforms,
            requiresTools: existing.requiresTools,
            path: pathRaw,
            files: [],
            library: current,
        });
        if (lint.blockers.length > 0) {
            (0, logger_js_1.logWarn)("library", "rejected", { field: "safety", fields: blockedFieldsOf(lint.blockers), reason: lint.blockers.join("; ") });
            return { saved: false, error: lintError(lint), blockers: lint.blockers };
        }
        const nextFiles = [...others, { path: pathRaw, content }].sort((left, right) => left.path.localeCompare(right.path));
        existing.files = nextFiles;
        pruneUnsafeHistory(existing);
        existing.version += 1;
        existing.updatedAt = nextSkillTimestamp(existing);
        await recordSkillOutcome(originChatId || undefined, { id: existing.id, action: "updated", version: existing.version, description: existing.description });
        await (0, store_js_1.persistLibraryIfChanged)();
        await (0, store_js_1.persistIfChanged)();
        (0, logger_js_1.logInfo)("library", "file-saved", { id: nameRaw, path: pathRaw, chars: content.length, files: nextFiles.length, version: existing.version });
        return { saved: true, id: existing.id, path: pathRaw, files: nextFiles.length, chars: content.length };
    });
}
function libraryFileDelete(input) {
    const nameRaw = typeof input?.name === "string" ? input.name.trim() : "";
    const pathRaw = typeof input?.path === "string" ? input.path.trim() : "";
    const originChatId = typeof input?.originChatId === "string" ? input.originChatId.trim() : undefined;
    if (!(0, model_js_1.isValidSkillId)(nameRaw))
        return Promise.resolve({ saved: false, error: "name 非法" });
    return (0, runtime_js_1.serial)(async () => {
        await (0, store_js_1.open)();
        await (0, sync_js_1.runSpaceSync)();
        const current = (0, store_js_1.requireLibrary)();
        const existing = current.skills.find(item => item.id === nameRaw);
        if (!existing)
            return { saved: false, error: `技能不存在：${nameRaw}` };
        const index = existing.files.findIndex(file => file.path === pathRaw);
        if (index < 0)
            return { saved: false, error: `附件不存在：${pathRaw}` };
        existing.files.splice(index, 1);
        pruneUnsafeHistory(existing);
        existing.version += 1;
        existing.updatedAt = nextSkillTimestamp(existing);
        await recordSkillOutcome(originChatId, { id: existing.id, action: "updated", version: existing.version, description: existing.description });
        await (0, store_js_1.persistLibraryIfChanged)();
        await (0, store_js_1.persistIfChanged)();
        (0, logger_js_1.logInfo)("library", "file-deleted", { id: nameRaw, path: pathRaw, files: existing.files.length });
        return { saved: true, id: existing.id, path: pathRaw, files: existing.files.length };
    });
}
function libraryRestore(input) {
    const nameRaw = typeof input?.name === "string" ? input.name.trim() : "";
    const target = typeof input?.version === "number" && Number.isFinite(input.version) ? Math.trunc(input.version) : -1;
    const originChatId = typeof input?.originChatId === "string" ? input.originChatId.trim() : undefined;
    if (!(0, model_js_1.isValidSkillId)(nameRaw))
        return Promise.resolve({ saved: false, error: "name 非法" });
    return (0, runtime_js_1.serial)(async () => {
        const config = await (0, runtime_js_1.readConfig)();
        await (0, store_js_1.open)();
        await (0, sync_js_1.runSpaceSync)();
        const current = (0, store_js_1.requireLibrary)();
        const existing = current.skills.find(item => item.id === nameRaw);
        if (!existing)
            return { saved: false, error: `技能不存在：${nameRaw}` };
        const snapshot = existing.history.find(item => item.version === target);
        if (!snapshot) {
            const available = existing.history.map(item => item.version).join(", ") || "无";
            return { saved: false, error: `历史版本 v${target} 不存在（可用：${available}；当前 v${existing.version}）` };
        }
        const lint = lintCandidate({
            id: nameRaw,
            description: snapshot.description,
            content: snapshot.content,
            category: existing.category,
            tags: existing.tags,
            triggers: existing.triggers,
            platforms: existing.platforms,
            requiresTools: existing.requiresTools,
            files: existing.files,
            library: current,
        });
        if (lint.blockers.length > 0)
            return { saved: false, error: lintError(lint), blockers: lint.blockers };
        pushHistory(existing, config.maxHistory);
        existing.content = snapshot.content;
        existing.description = snapshot.description;
        existing.version += 1;
        existing.updatedAt = nextSkillTimestamp(existing);
        (0, model_js_1.pruneHistoryBudget)(current);
        await recordSkillOutcome(originChatId, { id: existing.id, action: "updated", version: existing.version, description: existing.description });
        await (0, store_js_1.persistLibraryIfChanged)();
        await (0, store_js_1.persistIfChanged)();
        (0, logger_js_1.logInfo)("library", "restored", { id: nameRaw, from: target, version: existing.version });
        return { saved: true, id: existing.id, version: existing.version, restoredFrom: target, action: "updated" };
    });
}
function librarySetEnabled(idInput, enabled) {
    const id = typeof idInput === "string" ? idInput.trim() : "";
    return (0, runtime_js_1.serial)(async () => {
        await (0, store_js_1.open)();
        await (0, sync_js_1.runSpaceSync)();
        const skill = (0, store_js_1.requireLibrary)().skills.find(item => item.id === id);
        if (!skill) {
            (0, logger_js_1.logWarn)("library", "not-found", (0, model_js_1.isValidSkillId)(id) ? { action: "toggle", id } : { action: "toggle", idChars: id.length });
            return { ok: false, error: "技能不存在" };
        }
        const next = enabled === true;
        if (skill.enabled !== next) {
            skill.enabled = next;
            skill.updatedAt = nextSkillTimestamp(skill);
            await (0, store_js_1.persistLibraryIfChanged)();
            (0, logger_js_1.logInfo)("library", "toggle", { id, enabled: next });
        }
        return { ok: true, id, enabled: skill.enabled };
    });
}
function libraryArchive(idInput, archived, originChatIdInput) {
    const id = typeof idInput === "string" ? idInput.trim() : "";
    const originChatId = typeof originChatIdInput === "string" ? originChatIdInput.trim() : undefined;
    return (0, runtime_js_1.serial)(async () => {
        await (0, store_js_1.open)();
        await (0, sync_js_1.runSpaceSync)();
        const skill = (0, store_js_1.requireLibrary)().skills.find(item => item.id === id);
        if (!skill) {
            (0, logger_js_1.logWarn)("library", "not-found", (0, model_js_1.isValidSkillId)(id) ? { action: "archive", id } : { action: "archive", idChars: id.length });
            return { ok: false, error: "技能不存在" };
        }
        const next = archived === true;
        if (skill.archived !== next) {
            skill.archived = next;
            skill.updatedAt = nextSkillTimestamp(skill);
            if (next && originChatId) {
                await recordSkillOutcome(originChatId, { id: skill.id, action: "archived", version: skill.version, description: skill.description });
                await (0, store_js_1.persistIfChanged)();
            }
            await (0, store_js_1.persistLibraryIfChanged)();
            (0, logger_js_1.logInfo)("library", "archive", { id: (0, lint_js_1.safeSkillLabel)(id), archived: next });
        }
        const displayId = (0, lint_js_1.safeSkillLabel)(id);
        return { ok: true, id: displayId, displayId, archived: skill.archived };
    });
}
function libraryDelete(idInput) {
    const id = typeof idInput === "string" ? idInput.trim() : "";
    return (0, runtime_js_1.serial)(async () => {
        await (0, store_js_1.open)();
        await (0, sync_js_1.runSpaceSync)();
        const current = (0, store_js_1.requireLibrary)();
        const index = current.skills.findIndex(item => item.id === id);
        if (index < 0) {
            (0, logger_js_1.logWarn)("library", "not-found", (0, model_js_1.isValidSkillId)(id) ? { action: "delete", id: (0, lint_js_1.safeSkillLabel)(id) } : { action: "delete", idChars: id.length });
            return { ok: false, error: "技能不存在" };
        }
        const wasOverflowPaused = runtime_js_1.ctx.spaceOverflowPaused === true;
        const spaceReadFailed = runtime_js_1.ctx.spaceReadFailed === true;
        const removedSkill = current.skills[index];
        const useHashedTombstone = (0, lint_js_1.isSensitiveSkillId)(id) || (0, lint_js_1.inspectSkillSafety)(removedSkill).unsafe;
        const remoteEntry = runtime_js_1.ctx.remoteUnsafeSkills.get(id);
        current.skills.splice(index, 1);
        const now = Date.now();
        let preservedRemoteUnsafe = false;
        let localOnlyDelete = false;
        if (spaceReadFailed) {
            // Shared Space could not be read: we cannot tell whether a same-name shared copy
            // (including a quarantined shared copy) exists. Delete ONLY the local copy without
            // recording any tombstone; any shared copy must be confirmed separately once sync recovers.
            localOnlyDelete = true;
        }
        else if (remoteEntry) {
            // Preserve the unconfirmed same-name remote quarantined copy in Space:
            // deleting the local copy MUST NOT delete or tombstone the shared copy until
            // the user separately confirms removing the shared copy.
            preservedRemoteUnsafe = true;
        }
        else {
            const tombAt = Math.max(now, (typeof removedSkill.updatedAt === "number" ? removedSkill.updatedAt : 0) + 1);
            if (useHashedTombstone) {
                // Sync deletion using a non-reversible SHA-256 hash so sensitive skill names never leave the device.
                runtime_js_1.ctx.spaceTombstones.delete(id);
                (0, model_js_1.setTombstone)(runtime_js_1.ctx.spaceTombstones, (0, model_js_1.tombstoneHashFor)(id), tombAt, "all");
            }
            else {
                (0, model_js_1.setTombstone)(runtime_js_1.ctx.spaceTombstones, id, tombAt, "all");
            }
        }
        if (localOnlyDelete) {
            await (0, store_js_1.persistLibraryLocalOnly)();
        }
        else if (wasOverflowPaused) {
            await (0, store_js_1.persistLibraryLocalOnly)();
            await (0, sync_js_1.runSpaceSync)();
        }
        else {
            await (0, store_js_1.persistLibraryIfChanged)();
        }
        const displayId = (0, lint_js_1.safeSkillLabel)(id);
        (0, logger_js_1.logInfo)("library", "deleted", {
            id: displayId,
            hashed: (!localOnlyDelete && !preservedRemoteUnsafe && useHashedTombstone) || undefined,
            preservedRemoteUnsafe: preservedRemoteUnsafe || undefined,
            localOnlyDelete: localOnlyDelete || undefined,
            remaining: current.skills.length,
        });
        return {
            ok: true,
            id: displayId,
            displayId,
            ...(preservedRemoteUnsafe ? { preservedRemoteUnsafe: true } : {}),
            ...(localOnlyDelete ? { localOnlyDelete: true, spaceReadFailed: true } : {}),
        };
    });
}
function librarySearch(options) {
    const query = typeof options?.query === "string" ? options.query.trim().toLowerCase() : "";
    const tokens = query.split(/\s+/).filter(token => token.length > 0);
    const tags = (0, model_js_1.sanitizeTags)(options?.tags);
    const category = typeof options?.category === "string" ? options.category.trim().toLowerCase() : "";
    const includeArchived = options?.includeArchived === true;
    const includeUnavailable = options?.includeUnavailable === true;
    const limit = Math.min(20, Math.max(1, Math.trunc(typeof options?.limit === "number" && Number.isFinite(options.limit) ? options.limit : 8)));
    return (0, runtime_js_1.serial)(async () => {
        await (0, store_js_1.open)();
        await (0, sync_js_1.refreshSpaceIfStale)();
        const current = (0, store_js_1.requireLibrary)();
        const platform = typeof options?.platform === "string" && options.platform.trim()
            ? options.platform.trim().toLowerCase()
            : (0, runtime_js_1.getCurrentPlatform)();
        const availableTools = Array.isArray(options?.availableTools) && options.availableTools.length > 0
            ? options.availableTools
            : runtime_js_1.ctx.lastAvailableTools;
        const hits = [];
        for (const skill of current.skills) {
            if ((0, lint_js_1.inspectSkillSafety)(skill).unsafe)
                continue;
            if (skill.archived && !includeArchived)
                continue;
            if (!includeUnavailable && !(0, model_js_1.skillAvailableFor)(skill, { platform, availableTools }))
                continue;
            if (category && skill.category.toLowerCase() !== category)
                continue;
            if (tags.length > 0 && !tags.every(tag => skill.tags.some(item => item.toLowerCase() === tag.toLowerCase())))
                continue;
            let score = 0;
            let snippet;
            if (tokens.length === 0) {
                score = 1;
            }
            else {
                const idLower = skill.id.toLowerCase();
                const descriptionLower = skill.description.toLowerCase();
                const contentLower = skill.content.toLowerCase();
                const triggersLower = (Array.isArray(skill.triggers) ? skill.triggers : []).map(item => item.toLowerCase());
                const filesLower = skill.files.map(file => `${file.path}\n${file.content}`.toLowerCase()).join("\n");
                for (const token of tokens) {
                    if (idLower === token)
                        score += 12;
                    else if (idLower.includes(token))
                        score += 4;
                    if (triggersLower.some(item => item === token))
                        score += 5;
                    else if (triggersLower.some(item => item.includes(token)))
                        score += 3;
                    if (skill.tags.some(tag => tag.toLowerCase() === token))
                        score += 3;
                    else if (skill.tags.some(tag => tag.toLowerCase().includes(token)))
                        score += 1;
                    if (descriptionLower.includes(token))
                        score += 2;
                    if (contentLower.includes(token))
                        score += 1;
                    if (filesLower.includes(token))
                        score += 1;
                    if (!snippet && contentLower.includes(token)) {
                        const at = contentLower.indexOf(token);
                        snippet = (0, model_js_1.truncateText)(skill.content.slice(Math.max(0, at - 40), at + 90).replace(/\s+/g, " ").trim(), 120);
                    }
                }
            }
            if (tokens.length > 0 && score === 0)
                continue;
            const hit = { ...(0, model_js_1.summarizeSkill)(skill), score };
            if (snippet)
                hit.snippet = snippet;
            hits.push(hit);
        }
        hits.sort((left, right) => Number(left.suspicious) - Number(right.suspicious)
            || right.score - left.score
            || right.reads - left.reads
            || right.updatedAt - left.updatedAt);
        const results = hits.slice(0, limit);
        (0, logger_js_1.logDebug)("library", "search", { queryChars: (query || "").length, hits: results.length, tokens: tokens.length });
        return results;
    });
}
/** Exports one skill to a portable agentskills.io / Operit2 SKILL.md document. */
function libraryExportSkillMd(nameInput) {
    const id = typeof nameInput === "string" ? nameInput.trim() : "";
    return (0, runtime_js_1.serial)(async () => {
        await (0, store_js_1.open)();
        await (0, sync_js_1.refreshSpaceIfStale)();
        const skill = (0, store_js_1.requireLibrary)().skills.find(item => item.id === id);
        if (!skill) {
            (0, logger_js_1.logWarn)("library", "not-found", (0, model_js_1.isValidSkillId)(id) ? { action: "export", id: (0, lint_js_1.safeSkillLabel)(id) } : { action: "export", idChars: id.length });
            return { ok: false, error: `技能不存在：${(0, lint_js_1.safeSkillLabel)(id)}` };
        }
        const safety = (0, lint_js_1.inspectSkillSafety)(skill);
        if (safety.unsafe) {
            (0, logger_js_1.logWarn)("library", "export-blocked-unsafe", { id: (0, lint_js_1.safeSkillLabel)(id), areas: safety.areas.join("/") });
            return {
                ok: false,
                blocked: true,
                error: `该技能含敏感凭据（${safety.areas.join("/")}），已禁止模型导出；请先在本地「经验沉淀技能库」清理凭据`,
            };
        }
        const markdown = (0, model_js_1.renderSkillMarkdown)(skill);
        (0, logger_js_1.logInfo)("library", "exported", { id: skill.id, version: skill.version, chars: markdown.length, files: skill.files.length });
        return {
            ok: true,
            id: skill.id,
            version: skill.version,
            filename: "SKILL.md",
            markdown,
            files: skill.files.map(file => ({ path: file.path, content: file.content })),
        };
    });
}
/** Imports a standard SKILL.md document through the full librarySave safety & validation gate. */
function libraryImportSkillMd(input) {
    const parsed = (0, model_js_1.parseSkillMarkdown)(input?.markdown);
    if (parsed.error) {
        (0, logger_js_1.logWarn)("library", "rejected", { field: "markdown", reason: "invalid frontmatter" });
        return Promise.resolve({ saved: false, error: parsed.error });
    }
    const nameOverride = typeof input?.name === "string" && input.name.trim() ? input.name.trim() : parsed.name;
    return librarySave({
        name: nameOverride,
        description: parsed.description,
        content: parsed.content,
        category: parsed.category,
        tags: parsed.tags,
        triggers: parsed.triggers,
        platforms: parsed.platforms,
        requiresTools: parsed.requiresTools,
        originChatId: typeof input?.originChatId === "string" ? input.originChatId : undefined,
    });
}
