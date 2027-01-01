"use strict";
/**
 * Shared in-memory runtime context, serial execution queue, environment config
 * reader, and host platform detection used across all `src/service/*` modules.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.ctx = void 0;
exports.flag = flag;
exports.noteSkip = noteSkip;
exports.serial = serial;
exports.readConfig = readConfig;
exports.ensureDeviceContext = ensureDeviceContext;
exports.getCurrentPlatform = getCurrentPlatform;
exports.resolveHostChatId = resolveHostChatId;
exports.resetRuntime = resetRuntime;
const model_js_1 = require("./model.js");
const config_js_1 = require("./config.js");
const logger_js_1 = require("./logger.js");
const ctx = {
    state: null,
    library: null,
    store: null,
    queue: Promise.resolve(),
    lastSavedJson: null,
    lastSavedLibraryJson: null,
    promptKeywords: new Map(),
    lastPromptKeywords: null,
    lastAvailableTools: [],
    platformCache: null,
    platformProbed: false,
    probedDeviceId: "",
    chatReadSkills: new Map(),
    spaceTombstones: new Map(),
    spaceObjectDb: null,
    spaceObjectDbPath: "",
    lastSpaceVersion: null,
    lastSpacePushedSig: null,
    lastSpaceRawSnapshot: null,
    lastSpaceSyncAt: 0,
    spaceSyncWarned: false,
    spaceReadFailed: false,
    lastKnownSpaceSkillIds: null,
    spaceOverflowDropped: [],
    spaceOverflowPaused: false,
    spaceOverflowInfo: null,
    spaceOverflowNotified: false,
    spaceUnsafeSkills: [],
    spaceUnsafeNotifiedKey: "",
    remoteCleanSkills: new Map(),
    remoteUnsafeSkills: new Map(),
    recentAutoSpacePushes: [],
    spaceAutoPushPausedUntil: 0,
    catalogLogged: false,
    lastLoggedConfig: null,
    activity: new Map(),
    toolCounts: new Map(),
    toolTraces: new Map(),
    recentTools: new Map(),
    repeatPatterns: new Map(),
    skipStats: new Map(),
    busyNotified: new Set(),
};
exports.ctx = ctx;
/** Tolerant boolean parsing for IPC payloads (models sometimes send "true" or 1). */
function flag(value) {
    return value === true || value === "true" || value === 1 || value === "1";
}
/** Increments one skip bucket; used by status() so gate decisions are visible. */
function noteSkip(reason) {
    const bucket = (0, model_js_1.skipBucket)(reason);
    ctx.skipStats.set(bucket, (ctx.skipStats.get(bucket) ?? 0) + 1);
}
/** Serializes every state mutation and host call on the package main runtime. */
function serial(action) {
    const result = ctx.queue.then(action);
    ctx.queue = result.then(() => undefined, error => {
        (0, logger_js_1.logError)("boot", "serial-failed", { error: (0, model_js_1.errorText)(error) });
    });
    return result;
}
/** Reads the environment config and logs it once per change (also drives DEBUG logging). */
async function readConfig() {
    const config = await (0, config_js_1.loadConfig)();
    const json = JSON.stringify(config);
    if (json !== ctx.lastLoggedConfig) {
        ctx.lastLoggedConfig = json;
        (0, logger_js_1.setDebugLogging)(config.debug);
        (0, logger_js_1.logInfo)("config", "loaded", {
            enabled: config.enabled,
            delayMinutes: config.delayMinutes,
            minToolCalls: config.minToolCalls,
            minRounds: config.minRounds,
            metaSkill: config.skillName,
            debug: config.debug,
            maxContentChars: config.maxContentChars,
            maxFilesChars: config.maxFilesChars,
            maxHistory: config.maxHistory,
        });
    }
    return config;
}
async function ensureDeviceContext() {
    if (ctx.platformProbed)
        return;
    ctx.platformProbed = true;
    ctx.platformCache = "android";
    try {
        const info = await Tools.System.getDeviceInfo();
        if (info && typeof info.androidVersion === "string" && info.androidVersion.trim())
            ctx.platformCache = "android";
        if (info && typeof info.deviceId === "string" && info.deviceId.trim())
            ctx.probedDeviceId = info.deviceId.trim();
    }
    catch (error) {
        (0, logger_js_1.logDebug)("boot", "device-info-unavailable", { error: (0, model_js_1.errorText)(error) });
    }
}
/** Current host platform (lowercase); defaults to android when device info is unavailable. */
function getCurrentPlatform() {
    return ctx.platformCache || "android";
}
/**
 * Reads the host-verified caller chat identity from Operit2's execution context
 * (`getToolExecutionContext().chatId` / `getChatId()`, or host-supplied IPC `meta`).
 * Never reads untrusted payload fields.
 */
function resolveHostChatId(meta) {
    try {
        if (typeof getToolExecutionContext === "function") {
            const execCtx = getToolExecutionContext();
            if (execCtx && typeof execCtx.chatId === "string" && execCtx.chatId.trim())
                return execCtx.chatId.trim();
        }
    }
    catch {
        /* ignore unavailable host API */
    }
    try {
        if (typeof getChatId === "function") {
            const cid = getChatId();
            if (typeof cid === "string" && cid.trim())
                return cid.trim();
        }
    }
    catch {
        /* ignore unavailable host API */
    }
    if (meta && typeof meta === "object") {
        const metaChat = typeof meta.chatId === "string" && meta.chatId.trim()
            ? meta.chatId.trim()
            : (typeof meta.callerChatId === "string" && meta.callerChatId.trim() ? meta.callerChatId.trim() : "");
        if (metaChat)
            return metaChat;
    }
    return "";
}
function resetRuntime() {
    ctx.state = null;
    ctx.library = null;
    ctx.store = null;
    ctx.queue = Promise.resolve();
    ctx.lastSavedJson = null;
    ctx.lastSavedLibraryJson = null;
    ctx.lastLoggedConfig = null;
    ctx.platformCache = null;
    ctx.platformProbed = false;
    ctx.probedDeviceId = "";
    ctx.lastAvailableTools = [];
    ctx.lastPromptKeywords = null;
    ctx.promptKeywords.clear();
    ctx.chatReadSkills.clear();
    ctx.spaceTombstones = new Map();
    ctx.spaceObjectDb = null;
    ctx.spaceObjectDbPath = "";
    ctx.lastSpaceVersion = null;
    ctx.lastSpacePushedSig = null;
    ctx.lastSpaceRawSnapshot = null;
    ctx.lastSpaceSyncAt = 0;
    ctx.spaceSyncWarned = false;
    ctx.spaceReadFailed = false;
    ctx.lastKnownSpaceSkillIds = null;
    ctx.spaceOverflowDropped = [];
    ctx.spaceOverflowPaused = false;
    ctx.spaceOverflowInfo = null;
    ctx.spaceOverflowNotified = false;
    ctx.spaceUnsafeSkills = [];
    ctx.spaceUnsafeNotifiedKey = "";
    ctx.remoteCleanSkills = new Map();
    ctx.remoteUnsafeSkills = new Map();
    ctx.recentAutoSpacePushes = [];
    ctx.spaceAutoPushPausedUntil = 0;
    ctx.catalogLogged = false;
    (0, logger_js_1.setDebugLogging)(false);
    (0, logger_js_1.clearRecentLogs)();
    ctx.activity.clear();
    ctx.toolCounts.clear();
    ctx.toolTraces.clear();
    ctx.recentTools.clear();
    ctx.repeatPatterns.clear();
    ctx.skipStats.clear();
    ctx.busyNotified.clear();
}
