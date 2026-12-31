"use strict";
/**
 * Public facade for the runtime service: manual queueing, redacted status
 * snapshots, IPC request routing, and re-exports of the modular service layer.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordToolLifecycle = void 0;
exports.getCurrentPlatform = void 0;
exports.syncLibraryFromSpace = void 0;
exports.onRuntimeEvent = void 0;
exports.tick = void 0;
exports.chatPage = void 0;
exports.recordAvailableTools = void 0;
exports.recordPromptInput = void 0;
exports.getLibraryCatalog = void 0;
exports.libraryList = void 0;
exports.libraryGet = void 0;
exports.libraryReadForModel = void 0;
exports.libraryReadMany = void 0;
exports.librarySave = void 0;
exports.libraryPatch = void 0;
exports.libraryFileWrite = void 0;
exports.libraryFileDelete = void 0;
exports.libraryRestore = void 0;
exports.librarySetEnabled = void 0;
exports.libraryArchive = void 0;
exports.libraryDelete = void 0;
exports.librarySearch = void 0;
exports.libraryExportSkillMd = void 0;
exports.libraryImportSkillMd = void 0;
exports.queueManual = queueManual;
exports.status = status;
exports.handleToolRequest = handleToolRequest;
exports.resetForTests = resetForTests;
const model_js_1 = require("./model.js");
const lint_js_1 = require("./lint.js");
const logger_js_1 = require("./logger.js");
const runtime_js_1 = require("./service-runtime.js");
const traces_js_1 = require("./service-traces.js");
const store_js_1 = require("./service-store.js");
const sync_js_1 = require("./service-sync.js");
const library_js_1 = require("./service-library.js");
const scheduler_js_1 = require("./service-scheduler.js");
const MAX_LOG_LIMIT = 200;
exports.recordToolLifecycle = traces_js_1.recordToolLifecycle;
exports.recordAvailableTools = traces_js_1.recordAvailableTools;
exports.recordPromptInput = traces_js_1.recordPromptInput;
exports.getCurrentPlatform = runtime_js_1.getCurrentPlatform;
exports.syncLibraryFromSpace = store_js_1.syncLibraryFromSpace;
exports.onRuntimeEvent = scheduler_js_1.onRuntimeEvent;
exports.tick = scheduler_js_1.tick;
exports.chatPage = scheduler_js_1.chatPage;
exports.getLibraryCatalog = library_js_1.getLibraryCatalog;
exports.libraryList = library_js_1.libraryList;
exports.libraryGet = library_js_1.libraryGet;
exports.libraryReadForModel = library_js_1.libraryReadForModel;
exports.libraryReadMany = library_js_1.libraryReadMany;
exports.librarySave = library_js_1.librarySave;
exports.libraryPatch = library_js_1.libraryPatch;
exports.libraryFileWrite = library_js_1.libraryFileWrite;
exports.libraryFileDelete = library_js_1.libraryFileDelete;
exports.libraryRestore = library_js_1.libraryRestore;
exports.librarySetEnabled = library_js_1.librarySetEnabled;
exports.libraryArchive = library_js_1.libraryArchive;
exports.libraryDelete = library_js_1.libraryDelete;
exports.librarySearch = library_js_1.librarySearch;
exports.libraryExportSkillMd = library_js_1.libraryExportSkillMd;
exports.libraryImportSkillMd = library_js_1.libraryImportSkillMd;
/** Queues one distillation for a conversation right away (or after a delay). */
function queueManual(chatIdInput, delayMinutes) {
    const chatId = typeof chatIdInput === "string" ? chatIdInput.trim() : "";
    if (!chatId) {
        (0, logger_js_1.logWarn)("ipc", "queue-rejected", { action: "queue_now", reason: "missing chatId" });
        return Promise.resolve({ queued: false, reason: "missing chatId" });
    }
    if (chatId.length > model_js_1.MAX_CHAT_ID_CHARS) {
        (0, logger_js_1.logWarn)("ipc", "queue-rejected", { action: "queue_now", reason: "invalid chatId" });
        return Promise.resolve({ queued: false, reason: "invalid chatId" });
    }
    const delay = typeof delayMinutes === "number" && Number.isFinite(delayMinutes)
        ? Math.min(model_js_1.MAX_DELAY_MINUTES, Math.max(0, Math.trunc(delayMinutes)))
        : 0;
    return (0, runtime_js_1.serial)(async () => {
        const current = await (0, store_js_1.open)();
        if (current.ignoreChatIds.includes(chatId)) {
            (0, logger_js_1.logInfo)("ipc", "queue-rejected", { chat: chatId, reason: "ignored chat" });
            return { queued: false, reason: "ignored chat" };
        }
        const existing = (0, model_js_1.findActiveJob)(current, chatId);
        if (existing) {
            (0, logger_js_1.logInfo)("ipc", "queue-rejected", { chat: chatId, reason: "already queued", job: existing.id });
            return { queued: false, reason: "already queued", jobId: existing.id, dueAt: existing.dueAt };
        }
        if ((0, model_js_1.activeJobCount)(current) >= model_js_1.MAX_ACTIVE_JOBS) {
            (0, logger_js_1.logWarn)("ipc", "queue-rejected", { chat: chatId, reason: "queue full" });
            return { queued: false, reason: "queue full" };
        }
        const now = Date.now();
        const usedSkills = (0, library_js_1.peekChatReadSkills)(chatId);
        const traceEntries = (0, traces_js_1.getTrace)(chatId);
        const evidence = (0, model_js_1.buildEvidence)(traceEntries);
        const counted = runtime_js_1.ctx.toolCounts.get(chatId) ?? 0;
        const job = (0, model_js_1.createJob)({
            chatId,
            title: "",
            toolCount: counted,
            createdAt: now,
            dueAt: now + delay * 60000,
            manual: true,
            signal: "manual",
            usedSkills,
        });
        if (evidence)
            job.evidence = evidence;
        current.jobs.push(job);
        (0, model_js_1.pruneJobs)(current);
        await (0, store_js_1.persistIfChanged)();
        (0, logger_js_1.logInfo)("trigger", "manual-queued", { chat: chatId, job: job.id, delayMin: delay, due: (0, logger_js_1.formatLogTime)(job.dueAt) });
        return { queued: true, jobId: job.id, dueAt: job.dueAt };
    }).then(async (result) => {
        if (result.queued)
            await (0, scheduler_js_1.tick)();
        return result;
    });
}
function summarize(job) {
    const item = {
        id: job.id,
        chatId: job.chatId,
        title: (0, lint_js_1.redactSecrets)(job.title),
        status: job.status,
        toolCount: job.toolCount,
        dueAt: job.dueAt,
        attempts: job.attempts,
    };
    if (job.manual)
        item.manual = true;
    if (job.signal)
        item.signal = job.signal;
    if (Array.isArray(job.usedSkills) && job.usedSkills.length > 0)
        item.usedSkills = job.usedSkills.slice();
    if (job.agentId)
        item.agentId = job.agentId;
    if (job.skill)
        item.skill = (0, lint_js_1.redactDeep)(job.skill);
    if (Array.isArray(job.skills) && job.skills.length > 0)
        item.skills = (0, lint_js_1.redactDeep)(job.skills);
    if (job.error)
        item.error = (0, lint_js_1.redactSecrets)(job.error);
    if (job.result)
        item.result = (0, lint_js_1.redactDeep)(job.result);
    return item;
}
function status(options = {}) {
    return (0, runtime_js_1.serial)(async () => {
        const config = await (0, runtime_js_1.readConfig)();
        const current = await (0, store_js_1.open)();
        const active = current.jobs.filter(job => (0, model_js_1.isActiveStatus)(job.status)).sort((a, b) => a.dueAt - b.dueAt).map(summarize);
        const recent = current.jobs.filter(job => !(0, model_js_1.isActiveStatus)(job.status)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 12).map(summarize);
        const skipObject = {};
        for (const key of Array.from(runtime_js_1.ctx.skipStats.keys()).sort())
            skipObject[key] = runtime_js_1.ctx.skipStats.get(key) ?? 0;
        const snapshot = { config, active, recent, skipStats: skipObject, now: Date.now() };
        const syncState = (0, sync_js_1.getSpaceSyncStatus)();
        if (syncState.paused || (Array.isArray(syncState.unsafeSkills) && syncState.unsafeSkills.length > 0))
            snapshot.spaceSync = syncState;
        if (options.includeLogs === true) {
            const limit = Math.min(MAX_LOG_LIMIT, Math.max(1, Math.trunc(typeof options.logLimit === "number" && Number.isFinite(options.logLimit) ? options.logLimit : 50)));
            snapshot.logs = (0, logger_js_1.getRecentLogs)(limit);
        }
        return snapshot;
    });
}
function handleToolRequest(payload) {
    const request = payload !== null && typeof payload === "object" && !Array.isArray(payload)
        ? payload
        : {};
    const idOrName = typeof request.id === "string" && request.id.trim()
        ? request.id
        : (typeof request.name === "string" ? request.name : "");
    (0, logger_js_1.logDebug)("ipc", "request", {
        action: typeof request.action === "string" ? request.action : "-",
        chat: typeof request.chatId === "string" ? request.chatId : undefined,
        id: typeof request.id === "string" ? (0, lint_js_1.redactSecrets)(request.id) : undefined,
        name: typeof request.name === "string" ? (0, lint_js_1.redactSecrets)(request.name) : undefined,
    });
    switch (request.action) {
        case "queue_now":
            return queueManual(typeof request.chatId === "string" ? request.chatId : "", typeof request.delayMinutes === "number" ? request.delayMinutes : undefined);
        case "status":
            return status({
                includeLogs: (0, runtime_js_1.flag)(request.includeLogs) || (0, runtime_js_1.flag)(request.include_logs) || (0, runtime_js_1.flag)(request.verbose),
                logLimit: typeof request.logLimit === "number"
                    ? request.logLimit
                    : (typeof request.log_limit === "number" ? request.log_limit : undefined),
            });
        case "library_list":
            return (0, library_js_1.libraryList)({ forModel: false });
        case "library_get":
            return (0, library_js_1.libraryGet)(idOrName);
        case "library_set_enabled":
            return (0, library_js_1.librarySetEnabled)(idOrName, (0, runtime_js_1.flag)(request.enabled));
        case "library_archive":
            return (0, library_js_1.libraryArchive)(idOrName, (0, runtime_js_1.flag)(request.archived));
        case "library_restore":
            return (0, library_js_1.libraryRestore)({ name: idOrName, version: typeof request.version === "number" ? request.version : -1 });
        case "library_delete":
            return (0, library_js_1.libraryDelete)(idOrName);
        case "library_sync":
        case "sync_now":
            return (0, store_js_1.syncLibraryFromSpace)();
        case "sync_status":
            return Promise.resolve((0, sync_js_1.getSpaceSyncStatus)());
        case "distilled_list":
            return (0, library_js_1.libraryList)({ forModel: true });
        case "distilled_get":
            return (0, library_js_1.libraryReadForModel)(typeof request.name === "string" ? request.name : "", typeof request.chatId === "string" ? request.chatId : undefined);
        case "distilled_get_many":
            return (0, library_js_1.libraryReadMany)(request.names, typeof request.chatId === "string" ? request.chatId : undefined);
        case "distilled_search":
            return (0, library_js_1.librarySearch)({
                query: typeof request.query === "string" ? request.query : "",
                tags: request.tags,
                category: typeof request.category === "string" ? request.category : "",
                includeArchived: (0, runtime_js_1.flag)(request.includeArchived),
                includeUnavailable: (0, runtime_js_1.flag)(request.includeUnavailable) || (0, runtime_js_1.flag)(request.include_unavailable),
                limit: typeof request.limit === "number" ? request.limit : undefined,
            });
        case "distilled_save":
            return (0, library_js_1.librarySave)({
                name: typeof request.name === "string" ? request.name : "",
                description: typeof request.description === "string" ? request.description : "",
                content: typeof request.content === "string" ? request.content : "",
                category: request.category,
                tags: request.tags,
                triggers: request.triggers,
                platforms: request.platforms,
                requiresTools: request.requiresTools !== undefined ? request.requiresTools : request.requires_tools,
                originChatId: typeof request.chatId === "string" ? request.chatId : undefined,
            });
        case "distilled_patch":
            return (0, library_js_1.libraryPatch)({
                name: typeof request.name === "string" ? request.name : "",
                old: typeof request.old === "string" ? request.old : "",
                new: typeof request.new === "string" ? request.new : undefined,
                description: request.description,
                category: request.category,
                tags: request.tags,
                triggers: request.triggers,
                platforms: request.platforms,
                requiresTools: request.requiresTools !== undefined ? request.requiresTools : request.requires_tools,
                originChatId: typeof request.chatId === "string" ? request.chatId : undefined,
            });
        case "distilled_file_write":
            return (0, library_js_1.libraryFileWrite)({
                name: typeof request.name === "string" ? request.name : "",
                path: typeof request.path === "string" ? request.path : "",
                content: typeof request.content === "string" ? request.content : "",
                originChatId: typeof request.chatId === "string" ? request.chatId : undefined,
            });
        case "distilled_file_delete":
            return (0, library_js_1.libraryFileDelete)({
                name: typeof request.name === "string" ? request.name : "",
                path: typeof request.path === "string" ? request.path : "",
                originChatId: typeof request.chatId === "string" ? request.chatId : undefined,
            });
        case "distilled_restore":
            return (0, library_js_1.libraryRestore)({
                name: typeof request.name === "string" ? request.name : "",
                version: typeof request.version === "number" ? request.version : -1,
                originChatId: typeof request.chatId === "string" ? request.chatId : undefined,
            });
        case "distilled_archive":
            return (0, library_js_1.libraryArchive)(typeof request.name === "string" ? request.name : "", (0, runtime_js_1.flag)(request.archived), typeof request.chatId === "string" ? request.chatId : undefined);
        case "distilled_export":
            return (0, library_js_1.libraryExportSkillMd)(typeof request.name === "string" ? request.name : "");
        case "distilled_import":
            return (0, library_js_1.libraryImportSkillMd)({
                markdown: typeof request.markdown === "string" ? request.markdown : "",
                name: typeof request.name === "string" ? request.name : undefined,
                originChatId: typeof request.chatId === "string" ? request.chatId : undefined,
            });
        case "chat_page":
            return (0, scheduler_js_1.chatPage)(typeof request.chatId === "string" ? request.chatId : "", typeof request.page === "number" ? request.page : 0, typeof request.limit === "number" ? request.limit : undefined);
        default:
            (0, logger_js_1.logWarn)("ipc", "unknown-action", { action: typeof request.action === "string" ? request.action : "-" });
            return Promise.reject(new Error("unknown skill_distiller action"));
    }
}
function resetForTests() {
    (0, runtime_js_1.resetRuntime)();
}
