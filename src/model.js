"use strict";
/**
 * Pure configuration, job-queue and state rules shared by the runtime and the
 * local tests. No host API is touched here.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_CATALOG_CHARS = exports.MAX_CATALOG_DESCRIPTION_CHARS = exports.MAX_CATALOG_SKILLS = exports.TOOL_NAME_PATTERN = exports.MAX_TOOL_NAME_CHARS = exports.MAX_REQUIRES_TOOLS = exports.PLATFORM_PATTERN = exports.MAX_PLATFORM_CHARS = exports.MAX_PLATFORMS = exports.MAX_TRIGGER_CHARS = exports.MAX_TRIGGERS = exports.MAX_TAG_CHARS = exports.MAX_TAGS = exports.MAX_CATEGORY_CHARS = exports.MAX_HISTORY_BYTES = exports.MAX_SKILL_HISTORY_HARD_LIMIT = exports.MAX_SKILL_HISTORY = exports.MAX_SKILL_FILES_TOTAL_HARD_LIMIT = exports.MIN_SKILL_FILES_TOTAL_CHARS = exports.MAX_SKILL_FILES_TOTAL_CHARS = exports.MAX_SKILL_FILE_CHARS = exports.MAX_SKILL_FILES = exports.MAX_STORED_SKILL_CONTENT_CHARS = exports.MAX_SKILL_CONTENT_HARD_LIMIT = exports.MIN_SKILL_CONTENT_CHARS = exports.MAX_SKILL_CONTENT_CHARS = exports.MAX_SKILL_DESCRIPTION_CHARS = exports.SKILL_FILE_PATH_PATTERN = exports.SKILL_ID_PATTERN = exports.LIBRARY_MAX_SKILLS = exports.DEFAULT_CONFIG = exports.MAX_MIN_ROUNDS = exports.MAX_MIN_TOOL_CALLS = exports.MAX_DELAY_MINUTES = exports.STATE_VERSION = exports.MAX_RESULT_CHARS = exports.MAX_ERROR_CHARS = exports.MAX_TITLE_CHARS = exports.MAX_CHAT_ID_CHARS = exports.MAX_DISPATCH_PER_TICK = exports.MAX_ACTIVE_JOBS = exports.MAX_IGNORED_CHATS = exports.MAX_JOBS_KEPT = exports.MAX_TRANSCRIPT_CHARS = exports.MAX_RETRIES = exports.RETRY_BASE_MS = exports.STALE_SPAWN_MS = exports.JOB_GRACE_MS = exports.CLOCK_INTERVAL_MS = exports.ENV_KEYS = exports.SUBPACKAGE_NAME = exports.PLUGIN_ID = void 0;
exports.MAX_SPACE_TOMBSTONES = exports.SPACE_TOMBSTONE_TTL_MS = exports.LIBRARY_SPACE_VERSION = exports.SILENT_REPLY_PATTERN = exports.LIBRARY_VERSION = exports.MAX_EVIDENCE_CHARS = exports.MAX_NOTICE_CHARS = exports.MAX_KEYWORDS = exports.MAX_CATALOG_CANDIDATES = void 0;
exports.errorText = errorText;
exports.truncateText = truncateText;
exports.sanitizeTitle = sanitizeTitle;
exports.parseBoolean = parseBoolean;
exports.parseInteger = parseInteger;
exports.sanitizeSkillName = sanitizeSkillName;
exports.parseConfig = parseConfig;
exports.emptyState = emptyState;
exports.isActiveStatus = isActiveStatus;
exports.activeJobCount = activeJobCount;
exports.createJob = createJob;
exports.normalizeState = normalizeState;
exports.findActiveJob = findActiveJob;
exports.rememberIgnoredChat = rememberIgnoredChat;
exports.pruneJobs = pruneJobs;
exports.emptyUsage = emptyUsage;
exports.isSuspiciousUsage = isSuspiciousUsage;
exports.emptyLibrary = emptyLibrary;
exports.isValidSkillId = isValidSkillId;
exports.isValidSkillFilePath = isValidSkillFilePath;
exports.sanitizeCategory = sanitizeCategory;
exports.sanitizeTags = sanitizeTags;
exports.sanitizeTriggers = sanitizeTriggers;
exports.sanitizePlatforms = sanitizePlatforms;
exports.sanitizeRequiresTools = sanitizeRequiresTools;
exports.trimHistoryTo = trimHistoryTo;
exports.pruneHistoryBudget = pruneHistoryBudget;
exports.normalizeLibrary = normalizeLibrary;
exports.summarizeSkill = summarizeSkill;
exports.skillAvailableFor = skillAvailableFor;
exports.skillActiveFor = skillActiveFor;
exports.extractQueryKeywords = extractQueryKeywords;
exports.skillKeywordScore = skillKeywordScore;
exports.buildSkillCatalog = buildSkillCatalog;
exports.buildEvidence = buildEvidence;
exports.skipBucket = skipBucket;
exports.buildCompletionNotice = buildCompletionNotice;
exports.renderSkillMarkdown = renderSkillMarkdown;
exports.parseSkillMarkdown = parseSkillMarkdown;
exports.sha256Hex = sha256Hex;
exports.tombstoneHashFor = tombstoneHashFor;
exports.isTombstoneHash = isTombstoneHash;
exports.normalizeTombstoneMapValue = normalizeTombstoneMapValue;
exports.setTombstone = setTombstone;
exports.clearTombstone = clearTombstone;
exports.serializeTombstoneEntries = serializeTombstoneEntries;
exports.serializeSharedPurgeEntries = serializeSharedPurgeEntries;
exports.lookupTombstone = lookupTombstone;
exports.stripSkillUsage = stripSkillUsage;
exports.buildSpaceDocument = buildSpaceDocument;
exports.spaceDocumentSignature = spaceDocumentSignature;
exports.normalizeSpaceDocument = normalizeSpaceDocument;
exports.compareSpaceSkill = compareSpaceSkill;
exports.findUnexpectedDeletes = findUnexpectedDeletes;
exports.mergeSpaceLibrary = mergeSpaceLibrary;
exports.collectRemoteTombstones = collectRemoteTombstones;
/** ToolPkg container id declared in manifest.json. */
exports.PLUGIN_ID = "com.operit2.skill_distiller";
/** Executable subpackage name that owns the declared environment variables. */
exports.SUBPACKAGE_NAME = "skill_distiller";
/** Environment variable names declared in the subpackage METADATA. */
exports.ENV_KEYS = {
    enabled: "SKILL_DISTILLER_ENABLED",
    delayMinutes: "SKILL_DISTILLER_DELAY_MINUTES",
    minToolCalls: "SKILL_DISTILLER_MIN_TOOL_CALLS",
    minRounds: "SKILL_DISTILLER_MIN_ROUNDS",
    skillName: "SKILL_DISTILLER_SKILL_NAME",
    debug: "SKILL_DISTILLER_DEBUG",
    maxContentChars: "SKILL_DISTILLER_MAX_CONTENT_CHARS",
    maxFilesChars: "SKILL_DISTILLER_MAX_FILES_TOTAL_CHARS",
    maxHistory: "SKILL_DISTILLER_MAX_HISTORY",
};
/** One clock tick per minute mirrors the bundled proactive-message plugin. */
exports.CLOCK_INTERVAL_MS = 60000;
/** Pending jobs that miss their due time by more than this are dropped. */
exports.JOB_GRACE_MS = 60 * 60 * 1000;
/** Spawned jobs whose subagent cannot be listed for this long are closed out. */
exports.STALE_SPAWN_MS = 24 * 60 * 60 * 1000;
/** Backoff step for failed spawn attempts. */
exports.RETRY_BASE_MS = 60000;
/** Failed spawn attempts before a job is marked failed. */
exports.MAX_RETRIES = 4;
/** Transcript budget passed to the subagent task text. */
exports.MAX_TRANSCRIPT_CHARS = 6000;
/** Finished jobs retained for status inspection. */
exports.MAX_JOBS_KEPT = 60;
/** Chat ids remembered as distiller-owned subagent conversations. */
exports.MAX_IGNORED_CHATS = 100;
/** Unfinished jobs allowed at once, bounding disk state and subagent bursts. */
exports.MAX_ACTIVE_JOBS = 8;
/** Spawns attempted in one clock tick. */
exports.MAX_DISPATCH_PER_TICK = 3;
exports.MAX_CHAT_ID_CHARS = 256;
exports.MAX_TITLE_CHARS = 80;
exports.MAX_ERROR_CHARS = 300;
exports.MAX_RESULT_CHARS = 400;
exports.STATE_VERSION = 1;
exports.MAX_DELAY_MINUTES = 120;
exports.MAX_MIN_TOOL_CALLS = 100;
exports.MAX_MIN_ROUNDS = 50;
exports.DEFAULT_CONFIG = {
    enabled: true,
    delayMinutes: 3,
    minToolCalls: 5,
    minRounds: 3,
    skillName: "skill_creator",
    debug: false,
    maxContentChars: 6000,
    maxFilesChars: 6000,
    maxHistory: 2,
};
function errorText(error) {
    return error instanceof Error ? error.message : String(error);
}
/** Truncates text without splitting a UTF-16 surrogate pair. */
function truncateText(value, maxChars) {
    if (maxChars <= 0)
        return "";
    if (value.length <= maxChars)
        return value;
    let cut = value.slice(0, maxChars);
    const last = cut.charCodeAt(cut.length - 1);
    if (last >= 0xd800 && last <= 0xdbff)
        cut = cut.slice(0, -1);
    return cut;
}
/** Normalizes a chat title into a short single-line label. */
function sanitizeTitle(raw) {
    if (typeof raw !== "string")
        return "";
    const clean = raw.replace(/\s+/g, " ").trim();
    return truncateText(clean, exports.MAX_TITLE_CHARS);
}
/** Parses a boolean environment value, keeping the fallback for unknown text. */
function parseBoolean(raw, fallback) {
    if (raw === null || raw === undefined)
        return fallback;
    const value = String(raw).trim().toLowerCase();
    if (["1", "true", "on", "yes", "y", "enable", "enabled"].includes(value))
        return true;
    if (["0", "false", "off", "no", "n", "disable", "disabled"].includes(value))
        return false;
    return fallback;
}
/** Parses an integer environment value and clamps it into [min, max]. */
function parseInteger(raw, fallback, min, max) {
    if (raw === null || raw === undefined)
        return fallback;
    const text = String(raw).trim();
    if (text === "" || !/^-?\d+$/.test(text))
        return fallback;
    const value = Number(text);
    if (!Number.isFinite(value))
        return fallback;
    return Math.min(max, Math.max(min, Math.trunc(value)));
}
/** Accepts only a plain Operit2 skill id; anything else falls back. */
function sanitizeSkillName(raw, fallback) {
    if (raw === null || raw === undefined)
        return fallback;
    const value = String(raw).trim();
    if (!/^[A-Za-z0-9._-]+$/.test(value))
        return fallback;
    return value;
}
/** Converts raw environment values into a complete, validated config. */
function parseConfig(raw) {
    return {
        enabled: parseBoolean(raw.enabled, exports.DEFAULT_CONFIG.enabled),
        delayMinutes: parseInteger(raw.delayMinutes, exports.DEFAULT_CONFIG.delayMinutes, 0, exports.MAX_DELAY_MINUTES),
        minToolCalls: parseInteger(raw.minToolCalls, exports.DEFAULT_CONFIG.minToolCalls, 0, exports.MAX_MIN_TOOL_CALLS),
        minRounds: parseInteger(raw.minRounds, exports.DEFAULT_CONFIG.minRounds, 0, exports.MAX_MIN_ROUNDS),
        skillName: sanitizeSkillName(raw.skillName, exports.DEFAULT_CONFIG.skillName),
        debug: parseBoolean(raw.debug, exports.DEFAULT_CONFIG.debug),
        maxContentChars: parseInteger(raw.maxContentChars, exports.DEFAULT_CONFIG.maxContentChars, exports.MIN_SKILL_CONTENT_CHARS, exports.MAX_SKILL_CONTENT_HARD_LIMIT),
        maxFilesChars: parseInteger(raw.maxFilesChars, exports.DEFAULT_CONFIG.maxFilesChars, exports.MIN_SKILL_FILES_TOTAL_CHARS, exports.MAX_SKILL_FILES_TOTAL_HARD_LIMIT),
        maxHistory: parseInteger(raw.maxHistory, exports.DEFAULT_CONFIG.maxHistory, 0, exports.MAX_SKILL_HISTORY_HARD_LIMIT),
    };
}
const JOB_STATUSES = ["pending", "spawning", "spawned", "done", "failed", "expired", "skipped"];
function emptyState() {
    return { version: exports.STATE_VERSION, jobs: [], ignoreChatIds: [] };
}
function isActiveStatus(status) {
    return status === "pending" || status === "spawning" || status === "spawned";
}
/** Counts unfinished jobs; used by admission limits. */
function activeJobCount(state) {
    return state.jobs.filter(job => isActiveStatus(job.status)).length;
}
function normalizeJobCutoff(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const out = {};
    if (typeof value.lastMessageId === "string" && value.lastMessageId.trim())
        out.lastMessageId = truncateText(value.lastMessageId.trim(), 128);
    else if (typeof value.lastMessageId === "number" && Number.isFinite(value.lastMessageId))
        out.lastMessageId = String(value.lastMessageId);
    if (typeof value.lastTimestamp === "number" && Number.isFinite(value.lastTimestamp) && value.lastTimestamp > 0)
        out.lastTimestamp = Math.trunc(value.lastTimestamp);
    if (Array.isArray(value.tailFingerprints)) {
        const fps = value.tailFingerprints
            .filter(item => typeof item === "string" && /^[0-9a-f]{8,64}$/i.test(item))
            .slice(-5);
        if (fps.length > 0)
            out.tailFingerprints = fps;
    }
    if (typeof value.totalCount === "number" && Number.isFinite(value.totalCount) && value.totalCount >= 0)
        out.totalCount = Math.trunc(value.totalCount);
    if (typeof value.hadMessages === "boolean")
        out.hadMessages = value.hadMessages;
    if (typeof value.queuedAt === "number" && Number.isFinite(value.queuedAt) && value.queuedAt > 0)
        out.queuedAt = Math.trunc(value.queuedAt);
    if (value.captureFailed === true)
        out.captureFailed = true;
    return Object.keys(out).length > 0 ? out : undefined;
}
/** Builds one pending job with a unique id. */
function createJob(input) {
    const job = {
        id: `${input.chatId}:${input.createdAt}:${Math.random().toString(36).slice(2, 10)}`,
        chatId: input.chatId,
        title: input.title,
        toolCount: input.toolCount,
        createdAt: input.createdAt,
        dueAt: input.dueAt,
        status: "pending",
        attempts: 0,
        updatedAt: input.createdAt,
    };
    if (input.manual)
        job.manual = true;
    if (typeof input.signal === "string" && JOB_SIGNALS.includes(input.signal))
        job.signal = input.signal;
    if (Array.isArray(input.usedSkills)) {
        const used = Array.from(new Set(input.usedSkills.filter(isValidSkillId))).slice(0, MAX_JOB_SKILLS);
        if (used.length > 0)
            job.usedSkills = used;
    }
    const cutoff = normalizeJobCutoff(input.cutoff);
    if (cutoff)
        job.cutoff = cutoff;
    return job;
}
const SKILL_OUTCOME_ACTIONS = ["created", "updated", "unchanged", "archived"];
const JOB_SIGNALS = ["normal", "error-recovery", "skill-refine", "repeat-pattern", "manual"];
const MAX_JOB_SKILLS = 8;
function normalizeSkillOutcome(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value))
        return null;
    const rawSkill = value;
    const action = rawSkill.action;
    if (!isValidSkillId(rawSkill.id) || !SKILL_OUTCOME_ACTIONS.includes(action))
        return null;
    return {
        id: rawSkill.id,
        action,
        version: typeof rawSkill.version === "number" && Number.isFinite(rawSkill.version) ? Math.max(1, Math.trunc(rawSkill.version)) : 1,
        description: typeof rawSkill.description === "string" ? rawSkill.description : "",
    };
}
function normalizeJob(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value))
        return null;
    const item = value;
    const chatId = typeof item.chatId === "string" ? item.chatId.trim() : "";
    const id = typeof item.id === "string" ? item.id.trim() : "";
    if (!chatId || !id)
        return null;
    const rawStatus = typeof item.status === "string" ? item.status : "";
    const status = JOB_STATUSES.includes(rawStatus) ? rawStatus : "pending";
    const createdAt = typeof item.createdAt === "number" && Number.isFinite(item.createdAt) ? item.createdAt : 0;
    const dueAt = typeof item.dueAt === "number" && Number.isFinite(item.dueAt) ? item.dueAt : createdAt;
    const job = {
        id,
        chatId,
        title: sanitizeTitle(item.title),
        toolCount: typeof item.toolCount === "number" && Number.isFinite(item.toolCount) ? Math.max(0, Math.trunc(item.toolCount)) : 0,
        createdAt,
        dueAt,
        status,
        attempts: typeof item.attempts === "number" && Number.isFinite(item.attempts) ? Math.max(0, Math.trunc(item.attempts)) : 0,
        updatedAt: typeof item.updatedAt === "number" && Number.isFinite(item.updatedAt) ? item.updatedAt : dueAt,
    };
    if (item.manual === true)
        job.manual = true;
    if (typeof item.agentId === "string" && item.agentId)
        job.agentId = item.agentId;
    if (typeof item.agentChatId === "string" && item.agentChatId)
        job.agentChatId = item.agentChatId;
    const normalizedSkill = normalizeSkillOutcome(item.skill);
    if (normalizedSkill)
        job.skill = normalizedSkill;
    if (Array.isArray(item.skills)) {
        const list = [];
        const seen = new Set();
        for (const rawEntry of item.skills) {
            const entry = normalizeSkillOutcome(rawEntry);
            if (!entry || seen.has(entry.id))
                continue;
            seen.add(entry.id);
            list.push(entry);
            if (list.length >= MAX_JOB_SKILLS)
                break;
        }
        if (list.length > 0) {
            job.skills = list;
            if (!job.skill)
                job.skill = list[list.length - 1];
        }
    }
    if (typeof item.signal === "string" && JOB_SIGNALS.includes(item.signal))
        job.signal = item.signal;
    if (Array.isArray(item.usedSkills)) {
        const used = Array.from(new Set(item.usedSkills.filter(isValidSkillId))).slice(0, MAX_JOB_SKILLS);
        if (used.length > 0)
            job.usedSkills = used;
    }
    if (typeof item.evidence === "string" && item.evidence)
        job.evidence = truncateText(item.evidence, exports.MAX_EVIDENCE_CHARS);
    const cutoff = normalizeJobCutoff(item.cutoff);
    if (cutoff)
        job.cutoff = cutoff;
    if (typeof item.error === "string" && item.error)
        job.error = item.error;
    if (typeof item.result === "string" && item.result)
        job.result = item.result;
    return job;
}
/**
 * Validates stored JSON without trusting its shape. A job interrupted while it
 * was being spawned returns to the pending queue.
 */
function normalizeState(value) {
    const state = emptyState();
    if (value === null || typeof value !== "object" || Array.isArray(value))
        return state;
    const input = value;
    const rawJobs = Array.isArray(input.jobs) ? input.jobs : [];
    for (const item of rawJobs) {
        const job = normalizeJob(item);
        if (!job)
            continue;
        // An interrupted spawn returns to the queue; a "spawned" job without an
        // agent id can never be reconciled, so it is re-queued instead of leaking a slot.
        if (job.status === "spawning" || (job.status === "spawned" && !job.agentId))
            job.status = "pending";
        if (!isActiveStatus(job.status))
            delete job.evidence;
        state.jobs.push(job);
    }
    const rawIgnore = Array.isArray(input.ignoreChatIds) ? input.ignoreChatIds : [];
    for (const chatId of rawIgnore) {
        if (typeof chatId !== "string")
            continue;
        const trimmed = chatId.trim();
        if (trimmed && !state.ignoreChatIds.includes(trimmed))
            state.ignoreChatIds.push(trimmed);
    }
    if (state.ignoreChatIds.length > exports.MAX_IGNORED_CHATS) {
        state.ignoreChatIds.splice(0, state.ignoreChatIds.length - exports.MAX_IGNORED_CHATS);
    }
    if (typeof input.deviceId === "string" && input.deviceId.trim()) {
        state.deviceId = truncateText(input.deviceId.trim(), 64);
    }
    const pendingGlobal = [];
    const seenGlobal = new Set();
    const pendingShared = [];
    const seenShared = new Set();
    const addPendingRecord = (item, forceRemote) => {
        if (item === null || typeof item !== "object" || Array.isArray(item))
            return;
        const at = typeof item.at === "number" && Number.isFinite(item.at) ? Math.max(0, item.at) : 0;
        if (at <= 0)
            return;
        const isRemote = forceRemote || item.scope === "remote";
        const idHash = typeof item.idHash === "string" ? item.idHash.trim() : "";
        const id = typeof item.id === "string" ? item.id.trim() : "";
        const key = isTombstoneHash(idHash) ? idHash : (isValidSkillId(id) ? id : "");
        if (!key)
            return;
        const entry = isTombstoneHash(key) ? { idHash: key, at } : { id: key, at };
        if (isRemote) {
            if (seenShared.has(key) || pendingShared.length >= exports.MAX_SPACE_TOMBSTONES)
                return;
            seenShared.add(key);
            pendingShared.push(entry);
        }
        else {
            if (seenGlobal.has(key) || pendingGlobal.length >= exports.MAX_SPACE_TOMBSTONES)
                return;
            seenGlobal.add(key);
            pendingGlobal.push(entry);
        }
    };
    if (Array.isArray(input.pendingTombstones)) {
        for (const item of input.pendingTombstones)
            addPendingRecord(item, false);
    }
    if (Array.isArray(input.pendingSharedPurges)) {
        for (const item of input.pendingSharedPurges)
            addPendingRecord(item, true);
    }
    if (pendingGlobal.length > 0)
        state.pendingTombstones = pendingGlobal;
    if (pendingShared.length > 0)
        state.pendingSharedPurges = pendingShared;
    return state;
}
/** Finds an unfinished job that already owns the conversation. */
function findActiveJob(state, chatId) {
    return state.jobs.find(job => job.chatId === chatId && isActiveStatus(job.status));
}
/** Remembers a distiller-created subagent conversation so its own end is ignored. */
function rememberIgnoredChat(state, chatId) {
    if (!chatId)
        return;
    if (!state.ignoreChatIds.includes(chatId))
        state.ignoreChatIds.push(chatId);
    if (state.ignoreChatIds.length > exports.MAX_IGNORED_CHATS) {
        state.ignoreChatIds.splice(0, state.ignoreChatIds.length - exports.MAX_IGNORED_CHATS);
    }
}
/** Keeps every active job and the newest finished jobs. */
function pruneJobs(state) {
    const active = state.jobs.filter(job => isActiveStatus(job.status));
    const finished = state.jobs
        .filter(job => !isActiveStatus(job.status))
        .sort((left, right) => right.updatedAt - left.updatedAt);
    const room = Math.max(0, exports.MAX_JOBS_KEPT - active.length);
    state.jobs = [...finished.slice(0, room), ...active].sort((left, right) => left.createdAt - right.createdAt);
}
/* ------------------------------------------------------------------------- */
/* Plugin-internal distilled skill library (viewed in the toolbox UI)        */
/* ------------------------------------------------------------------------- */
/** Maximum entries kept inside the plugin library (viewed in the toolbox UI). */
exports.LIBRARY_MAX_SKILLS = 40;
/** Operit2-style skill id: letters, digits, dot, underscore, hyphen. */
exports.SKILL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** Path prefix for L2 attachments (references/, templates/, scripts/, assets/). */
exports.SKILL_FILE_PATH_PATTERN = /^(references|templates|scripts|assets)\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;
exports.MAX_SKILL_DESCRIPTION_CHARS = 300;
/** Default body budget (env SKILL_DISTILLER_MAX_CONTENT_CHARS overrides within bounds). */
exports.MAX_SKILL_CONTENT_CHARS = 6000;
exports.MIN_SKILL_CONTENT_CHARS = 1000;
exports.MAX_SKILL_CONTENT_HARD_LIMIT = 12000;
/** Hard storage bound when reading stored entries (legacy 8000 included). */
exports.MAX_STORED_SKILL_CONTENT_CHARS = 12000;
exports.MAX_SKILL_FILES = 8;
exports.MAX_SKILL_FILE_CHARS = 3000;
/** Default total attachment budget (env SKILL_DISTILLER_MAX_FILES_TOTAL_CHARS overrides). */
exports.MAX_SKILL_FILES_TOTAL_CHARS = 6000;
exports.MIN_SKILL_FILES_TOTAL_CHARS = 500;
exports.MAX_SKILL_FILES_TOTAL_HARD_LIMIT = 12000;
/** Default rollback snapshots per skill (env SKILL_DISTILLER_MAX_HISTORY overrides, 0..5). */
exports.MAX_SKILL_HISTORY = 2;
exports.MAX_SKILL_HISTORY_HARD_LIMIT = 5;
/** Global byte cap for all rollback history; always applied even when maxHistory is raised. */
exports.MAX_HISTORY_BYTES = 200000;
exports.MAX_CATEGORY_CHARS = 32;
exports.MAX_TAGS = 8;
exports.MAX_TAG_CHARS = 24;
exports.MAX_TRIGGERS = 6;
exports.MAX_TRIGGER_CHARS = 32;
exports.MAX_PLATFORMS = 6;
exports.MAX_PLATFORM_CHARS = 24;
exports.PLATFORM_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,23}$/;
exports.MAX_REQUIRES_TOOLS = 8;
exports.MAX_TOOL_NAME_CHARS = 64;
exports.TOOL_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
exports.MAX_CATALOG_SKILLS = 12;
exports.MAX_CATALOG_DESCRIPTION_CHARS = 120;
exports.MAX_CATALOG_CHARS = 1600;
exports.MAX_CATALOG_CANDIDATES = 3;
exports.MAX_KEYWORDS = 12;
exports.MAX_NOTICE_CHARS = 400;
exports.MAX_EVIDENCE_CHARS = 4000;
exports.LIBRARY_VERSION = 3;
function emptyUsage() {
    return { reads: 0, lastReadAt: 0, outcomes: { success: 0, failure: 0, unknown: 0 } };
}
/** A skill whose reads keep ending in failed tasks is flagged for review in the UI. */
function isSuspiciousUsage(usage) {
    return usage.outcomes.failure > 0 && usage.outcomes.failure >= usage.outcomes.success;
}
function emptyLibrary() {
    return { version: exports.LIBRARY_VERSION, skills: [] };
}
function isValidSkillId(raw) {
    return typeof raw === "string" && exports.SKILL_ID_PATTERN.test(raw);
}
/** L2 attachment path: `references/x.md`, `templates/a/b.txt`; no empty or dot segments. */
function isValidSkillFilePath(raw) {
    if (typeof raw !== "string")
        return false;
    const path = raw.trim();
    if (!path || path.length > 80)
        return false;
    if (path.split("/").some(segment => !segment || segment === "." || segment === ".."))
        return false;
    return exports.SKILL_FILE_PATH_PATTERN.test(path);
}
function sanitizeCategory(raw) {
    if (typeof raw !== "string")
        return "";
    const clean = raw.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
    return truncateText(clean, exports.MAX_CATEGORY_CHARS);
}
/** Accepts an array or a comma/semicolon/space separated string; `#` prefixes are stripped. */
function sanitizeTags(raw) {
    const source = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,，;；\s]+/) : [];
    const tags = [];
    const seen = new Set();
    for (const item of source) {
        if (typeof item !== "string")
            continue;
        const tag = truncateText(item.trim().replace(/^#+/, "").trim(), exports.MAX_TAG_CHARS);
        if (!tag)
            continue;
        const key = tag.toLowerCase();
        if (seen.has(key))
            continue;
        seen.add(key);
        tags.push(tag);
        if (tags.length >= exports.MAX_TAGS)
            break;
    }
    return tags;
}
/** Normalizes optional trigger phrases/aliases (comma/semicolon/newline separated). */
function sanitizeTriggers(raw) {
    const source = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,，;；\r\n]+/) : [];
    const result = [];
    const seen = new Set();
    for (const item of source) {
        if (typeof item !== "string")
            continue;
        const clean = truncateText(item.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim(), exports.MAX_TRIGGER_CHARS);
        if (!clean)
            continue;
        const key = clean.toLowerCase();
        if (seen.has(key))
            continue;
        seen.add(key);
        result.push(clean);
        if (result.length >= exports.MAX_TRIGGERS)
            break;
    }
    return result;
}
/** Normalizes platform ids (lowercase tokens like android / windows / macos). */
function sanitizePlatforms(raw) {
    const source = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,，;；\s]+/) : [];
    const result = [];
    for (const item of source) {
        if (typeof item !== "string")
            continue;
        const token = item.trim().toLowerCase();
        if (!token || !exports.PLATFORM_PATTERN.test(token))
            continue;
        if (result.includes(token))
            continue;
        result.push(token);
        if (result.length >= exports.MAX_PLATFORMS)
            break;
    }
    return result;
}
/** Normalizes required tool names / tool package ids; keeps original case for matching. */
function sanitizeRequiresTools(raw) {
    const source = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,，;；\s]+/) : [];
    const result = [];
    const seen = new Set();
    for (const item of source) {
        if (typeof item !== "string")
            continue;
        const token = truncateText(item.trim(), exports.MAX_TOOL_NAME_CHARS);
        if (!token || !exports.TOOL_NAME_PATTERN.test(token))
            continue;
        const key = token.toLowerCase();
        if (seen.has(key))
            continue;
        seen.add(key);
        result.push(token);
        if (result.length >= exports.MAX_REQUIRES_TOOLS)
            break;
    }
    return result;
}
function normalizeOutcomeCount(value) {
    return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1000000, Math.trunc(value))) : 0;
}
function normalizeUsage(value) {
    const item = value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
    const reads = normalizeOutcomeCount(item.reads);
    const lastReadAt = typeof item.lastReadAt === "number" && Number.isFinite(item.lastReadAt) ? Math.max(0, item.lastReadAt) : 0;
    const rawOutcomes = item.outcomes !== null && typeof item.outcomes === "object" && !Array.isArray(item.outcomes)
        ? item.outcomes
        : {};
    const usage = {
        reads,
        lastReadAt,
        outcomes: {
            success: normalizeOutcomeCount(rawOutcomes.success),
            failure: normalizeOutcomeCount(rawOutcomes.failure),
            unknown: normalizeOutcomeCount(rawOutcomes.unknown),
        },
    };
    const last = item.lastOutcome;
    if (last !== null && typeof last === "object" && !Array.isArray(last)) {
        const record = last;
        const status = record.status;
        if ((status === "success" || status === "failure" || status === "unknown")
            && typeof record.at === "number" && Number.isFinite(record.at)) {
            usage.lastOutcome = { status, at: Math.max(0, record.at) };
        }
    }
    return usage;
}
function normalizeFiles(value) {
    const files = [];
    if (!Array.isArray(value))
        return files;
    let total = 0;
    const seen = new Set();
    for (const item of value) {
        if (files.length >= exports.MAX_SKILL_FILES)
            break;
        if (item === null || typeof item !== "object")
            continue;
        const record = item;
        const path = typeof record.path === "string" ? record.path.trim() : "";
        if (!isValidSkillFilePath(path) || seen.has(path))
            continue;
        const content = typeof record.content === "string" ? record.content.trim() : "";
        if (!content)
            continue;
        const bounded = truncateText(content, exports.MAX_SKILL_FILE_CHARS);
        if (total + bounded.length > exports.MAX_SKILL_FILES_TOTAL_HARD_LIMIT)
            continue;
        seen.add(path);
        total += bounded.length;
        files.push({ path, content: bounded });
    }
    return files;
}
function normalizeHistory(value) {
    const snapshots = [];
    if (!Array.isArray(value))
        return snapshots;
    for (const item of value) {
        if (item === null || typeof item !== "object")
            continue;
        const record = item;
        const content = typeof record.content === "string" ? truncateText(record.content.trim(), exports.MAX_STORED_SKILL_CONTENT_CHARS) : "";
        const description = typeof record.description === "string"
            ? truncateText(record.description.replace(/\s+/g, " ").trim(), exports.MAX_SKILL_DESCRIPTION_CHARS)
            : "";
        if (!content || !description)
            continue;
        snapshots.push({
            version: typeof record.version === "number" && Number.isFinite(record.version) ? Math.max(1, Math.trunc(record.version)) : 1,
            description,
            content,
            at: typeof record.at === "number" && Number.isFinite(record.at) ? record.at : 0,
        });
    }
    return snapshots.slice(-exports.MAX_SKILL_HISTORY_HARD_LIMIT);
}
/** Trims every skill's history to at most `maxHistory` snapshots (0 clears it). */
function trimHistoryTo(library, maxHistory) {
    const keep = Math.max(0, Math.min(exports.MAX_SKILL_HISTORY_HARD_LIMIT, Math.trunc(maxHistory)));
    for (const skill of library.skills) {
        if (skill.history.length > keep)
            skill.history = skill.history.slice(-keep);
    }
}
/** Keeps total rollback data bounded; drops the oldest snapshots across all skills first. */
function pruneHistoryBudget(library, maxBytes = exports.MAX_HISTORY_BYTES) {
    const size = () => library.skills.reduce((sum, skill) => sum + JSON.stringify(skill.history).length, 0);
    while (size() > maxBytes) {
        let oldestSkill = null;
        let oldestAt = Number.POSITIVE_INFINITY;
        for (const skill of library.skills) {
            const oldest = skill.history[0];
            if (oldest && oldest.at <= oldestAt) {
                oldestAt = oldest.at;
                oldestSkill = skill;
            }
        }
        if (!oldestSkill)
            return;
        oldestSkill.history.shift();
    }
}
function normalizeSkill(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value))
        return null;
    const item = value;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    if (!isValidSkillId(id))
        return null;
    const description = typeof item.description === "string"
        ? truncateText(item.description.replace(/\s+/g, " ").trim(), exports.MAX_SKILL_DESCRIPTION_CHARS)
        : "";
    const content = typeof item.content === "string" ? truncateText(item.content.trim(), exports.MAX_STORED_SKILL_CONTENT_CHARS) : "";
    if (!description || !content)
        return null;
    const createdAt = typeof item.createdAt === "number" && Number.isFinite(item.createdAt) ? item.createdAt : 0;
    const updatedAt = typeof item.updatedAt === "number" && Number.isFinite(item.updatedAt) ? item.updatedAt : createdAt;
    const skill = {
        id,
        description,
        content,
        enabled: item.enabled !== false,
        createdAt,
        updatedAt,
        version: typeof item.version === "number" && Number.isFinite(item.version) ? Math.max(1, Math.trunc(item.version)) : 1,
        category: sanitizeCategory(item.category),
        tags: sanitizeTags(item.tags),
        triggers: sanitizeTriggers(item.triggers),
        platforms: sanitizePlatforms(item.platforms),
        requiresTools: sanitizeRequiresTools(item.requiresTools ?? item.requires_tools),
        files: normalizeFiles(item.files),
        usage: normalizeUsage(item.usage),
        archived: item.archived === true,
        history: normalizeHistory(item.history),
    };
    if (typeof item.sourceChatId === "string" && item.sourceChatId)
        skill.sourceChatId = item.sourceChatId;
    if (typeof item.sourceTitle === "string" && item.sourceTitle)
        skill.sourceTitle = sanitizeTitle(item.sourceTitle);
    return skill;
}
/** Validates stored JSON without trusting its shape; legacy v1 entries get v2 defaults. */
function normalizeLibrary(value) {
    const library = emptyLibrary();
    if (value === null || typeof value !== "object" || Array.isArray(value))
        return library;
    const input = value;
    const rawSkills = Array.isArray(input.skills) ? input.skills : [];
    for (const item of rawSkills) {
        const skill = normalizeSkill(item);
        if (!skill)
            continue;
        if (library.skills.some(existing => existing.id === skill.id))
            continue;
        library.skills.push(skill);
        if (library.skills.length >= exports.LIBRARY_MAX_SKILLS)
            break;
    }
    pruneHistoryBudget(library);
    return library;
}
function summarizeSkill(skill) {
    const summary = {
        id: skill.id,
        description: skill.description,
        enabled: skill.enabled,
        createdAt: skill.createdAt,
        updatedAt: skill.updatedAt,
        version: skill.version,
        category: skill.category,
        tags: skill.tags.slice(),
        triggers: Array.isArray(skill.triggers) ? skill.triggers.slice() : [],
        platforms: skill.platforms.slice(),
        requiresTools: skill.requiresTools.slice(),
        archived: skill.archived,
        reads: skill.usage.reads,
        lastReadAt: skill.usage.lastReadAt,
        outcomes: { ...skill.usage.outcomes },
        suspicious: isSuspiciousUsage(skill.usage),
        fileCount: skill.files.length,
        historyCount: skill.history.length,
    };
    if (skill.usage.lastOutcome)
        summary.lastOutcome = { ...skill.usage.lastOutcome };
    if (skill.sourceTitle)
        summary.sourceTitle = skill.sourceTitle;
    return summary;
}
function toolMatchesRequirement(required, tool) {
    const req = required.toLowerCase();
    const name = tool.toLowerCase();
    return name === req || name.startsWith(req + ":") || name.includes(req) || req.includes(name);
}
/**
 * True when the skill's platform / required-tool restrictions match the context
 * (ignores enabled/archived flags). Unknown context values never filter skills out.
 */
function skillAvailableFor(skill, ctx = {}) {
    const platform = typeof ctx.platform === "string" ? ctx.platform.trim().toLowerCase() : "";
    if (platform && skill.platforms.length > 0 && !skill.platforms.includes(platform))
        return false;
    const tools = Array.isArray(ctx.availableTools)
        ? ctx.availableTools.filter(tool => typeof tool === "string" && tool.trim().length > 0)
        : [];
    if (tools.length > 0 && skill.requiresTools.length > 0) {
        const ok = skill.requiresTools.every(required => tools.some(tool => toolMatchesRequirement(required, tool)));
        if (!ok)
            return false;
    }
    return true;
}
/** True when the skill is enabled, not archived, and available on this platform / tool set. */
function skillActiveFor(skill, ctx = {}) {
    if (!skill.enabled || skill.archived)
        return false;
    return skillAvailableFor(skill, ctx);
}
const KEYWORD_STOPWORDS = new Set([
    "the", "and", "for", "with", "this", "that", "you", "are", "can", "how", "what", "please", "use", "using",
    "from", "into", "have", "will", "need", "want", "make", "your", "our", "not", "but", "all", "any", "was",
    "were", "has", "had", "its", "it's", "let", "lets", "help", "me", "my", "to", "of", "in", "on", "is", "be",
    "a", "an", "i", "we", "do", "does", "did", "so", "if", "then", "than", "there", "here", "about", "after",
    "before", "should", "could", "would", "like", "just", "get", "got", "one", "some", "more", "also",
]);
const CJK_STOPWORDS = new Set([
    "我们", "你们", "他们", "这个", "那个", "这些", "那些", "一下", "怎么", "如何", "什么", "可以", "帮我",
    "需要", "时候", "进行", "如果", "但是", "然后", "因为", "所以", "以及", "还有", "一个", "是否", "请问",
    "谢谢", "现在", "已经", "没有", "就是", "还是", "或者", "关于", "使用", "不要", "能否", "麻烦", "问题",
    "方法", "步骤", "方式", "这样", "那样", "之后", "之前", "并且", "而且", "可能", "应该",
]);
/**
 * Extracts lightweight retrieval keywords from raw user input: Latin/digit
 * words plus CJK runs / bigrams, minus common stopwords. Pure & cheap.
 */
function extractQueryKeywords(text, limit = exports.MAX_KEYWORDS) {
    if (typeof text !== "string" || !text.trim())
        return [];
    const clean = text.toLowerCase();
    const keywords = [];
    const push = (token) => {
        if (!token || token.length < 2 || token.length > 24)
            return;
        if (KEYWORD_STOPWORDS.has(token) || CJK_STOPWORDS.has(token))
            return;
        if (keywords.includes(token))
            return;
        if (keywords.length < limit)
            keywords.push(token);
    };
    const latin = clean.match(/[a-z0-9][a-z0-9_.-]{1,}/g) ?? [];
    for (const token of latin) {
        if (/^[0-9]+$/.test(token))
            continue;
        push(token);
    }
    // CJK runs are split into bigrams (2-char runs are kept whole by the same slice).
    const cjkRuns = clean.match(/[\u3400-\u9fff\uf900-\ufaff]+/g) ?? [];
    for (const run of cjkRuns) {
        if (run.length === 2)
            push(run);
        for (let index = 0; index + 1 < run.length; index++)
            push(run.slice(index, index + 2));
    }
    return keywords.slice(0, limit);
}
/** Scores how well a skill matches query keywords and recent tool names. */
function skillKeywordScore(skill, keywords, recentTools = []) {
    const hasKeywords = Array.isArray(keywords) && keywords.length > 0;
    const hasRecentTools = Array.isArray(recentTools) && recentTools.length > 0;
    if (!hasKeywords && !hasRecentTools)
        return 0;
    const id = skill.id.toLowerCase();
    const category = (skill.category || "").toLowerCase();
    const description = skill.description.toLowerCase();
    const tags = skill.tags.map(tag => tag.toLowerCase()).join(" ");
    const triggers = (Array.isArray(skill.triggers) ? skill.triggers : []).map(item => item.toLowerCase()).join(" ");
    const filePaths = skill.files.map(file => file.path.toLowerCase()).join(" ");
    let score = 0;
    if (hasKeywords) {
        for (const keyword of keywords) {
            const kw = typeof keyword === "string" ? keyword.trim().toLowerCase() : "";
            if (!kw)
                continue;
            if (id.includes(kw))
                score += 3;
            if (triggers && triggers.includes(kw))
                score += 3;
            if (category && category.includes(kw))
                score += 2;
            if (tags.includes(kw))
                score += 2;
            if (description.includes(kw))
                score += 2;
            if (filePaths.includes(kw))
                score += 1;
        }
    }
    if (hasRecentTools) {
        for (const rawTool of recentTools) {
            const tool = typeof rawTool === "string" ? rawTool.trim().toLowerCase() : "";
            if (!tool || tool.length < 2)
                continue;
            if (skill.requiresTools.some(req => toolMatchesRequirement(req, tool)))
                score += 3;
            if (id.includes(tool) || tags.includes(tool) || triggers.includes(tool) || description.includes(tool))
                score += 1;
        }
    }
    return score;
}
const COLD_START_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const DECAY_HALF_LIFE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_COLD_START_SLOTS = 2;
function decayedSkillScore(skill, now) {
    const reads = skill.usage?.reads ?? 0;
    if (reads <= 0)
        return 0;
    const refTime = skill.usage.lastReadAt || skill.updatedAt || now;
    const ageMs = Math.max(0, now - refTime);
    return reads / (1 + ageMs / DECAY_HALF_LIFE_MS);
}
function rankCatalogSkills(eligible, now) {
    const healthy = [];
    const suspicious = [];
    for (const skill of eligible) {
        if (isSuspiciousUsage(skill.usage))
            suspicious.push(skill);
        else
            healthy.push(skill);
    }
    const compareHealthy = (left, right) => {
        const scoreDiff = decayedSkillScore(right, now) - decayedSkillScore(left, now);
        if (Math.abs(scoreDiff) > 1e-6)
            return scoreDiff;
        if (right.updatedAt !== left.updatedAt)
            return right.updatedAt - left.updatedAt;
        return left.id.localeCompare(right.id);
    };
    healthy.sort(compareHealthy);
    // Cold-start protection: promote up to 2 brand-new healthy skills (updated within 7 days,
    // reads === 0) into the visible window so fresh skills are not starved by older high-read ones.
    const coldCandidates = healthy
        .filter(skill => skill.usage.reads === 0 && skill.updatedAt > 0 && now - skill.updatedAt <= COLD_START_WINDOW_MS)
        .sort((left, right) => right.updatedAt - left.updatedAt || left.id.localeCompare(right.id))
        .slice(0, MAX_COLD_START_SLOTS);
    let orderedHealthy = healthy;
    if (coldCandidates.length > 0) {
        const coldIds = new Set(coldCandidates.map(skill => skill.id));
        const rest = healthy.filter(skill => !coldIds.has(skill.id));
        const topKeep = Math.max(0, Math.min(rest.length, exports.MAX_CATALOG_SKILLS - coldCandidates.length));
        orderedHealthy = [...rest.slice(0, topKeep), ...coldCandidates, ...rest.slice(topKeep)];
    }
    suspicious.sort((left, right) => right.updatedAt - left.updatedAt || left.id.localeCompare(right.id));
    return [...orderedHealthy, ...suspicious];
}
/**
 * Compact catalog injected into the system prompt (L0): enabled, non-archived
 * skills that match the current platform / available tools, ranked by
 * time-decayed reads with cold-start protection for fresh skills and demotion
 * for suspicious skills. Skills matching user input keywords or recent tools
 * are surfaced first as candidates.
 */
function buildSkillCatalog(library, ctx = {}) {
    const now = typeof ctx.now === "number" && Number.isFinite(ctx.now) ? ctx.now : Date.now();
    const eligible = rankCatalogSkills(library.skills.filter(skill => skillActiveFor(skill, ctx)), now);
    if (eligible.length === 0)
        return "";
    const header = [
        "## 经验沉淀技能库（插件内置）",
        "命中下方触发场景时，先调 distilled_skill_read 读全文再照做（按需用 path 读附件；一次读多个传 names:\"a,b\"）。",
        "维护原则：复杂任务（多轮工具/排障修复）完成后，仅当经验可复用、已验证且以后会再用时才写入；先通读目录，优先 distilled_skill_patch 补全/修正/合并已有技能，无重叠才新建（一次复杂任务含多个独立可复用经验时可分别沉淀多个技能，单技能只做一件事）。",
    ].join("\n");
    let text = header;
    const keywords = Array.isArray(ctx.queryKeywords) ? ctx.queryKeywords.slice(0, exports.MAX_KEYWORDS) : [];
    const recentTools = Array.isArray(ctx.recentTools) ? ctx.recentTools.slice(0, 8) : [];
    if (keywords.length > 0 || recentTools.length > 0) {
        const candidates = eligible
            .map(skill => ({
                skill,
                suspicious: isSuspiciousUsage(skill.usage),
                score: skillKeywordScore(skill, keywords, recentTools),
            }))
            .filter(item => item.score > 0)
            .sort((left, right) => Number(left.suspicious) - Number(right.suspicious)
            || right.score - left.score
            || right.skill.usage.reads - left.skill.usage.reads
            || right.skill.updatedAt - left.skill.updatedAt)
            .slice(0, exports.MAX_CATALOG_CANDIDATES)
            .map(item => item.skill.id);
        if (candidates.length > 0) {
            text += `\n- 候选技能（与本次提问/近期工具相关，可优先 distilled_skill_read 查看）：${candidates.join("、")}`;
        }
    }
    let shown = 0;
    for (const skill of eligible) {
        if (shown >= exports.MAX_CATALOG_SKILLS)
            break;
        const description = truncateText(skill.description.replace(/\s+/g, " "), exports.MAX_CATALOG_DESCRIPTION_CHARS);
        const tags = skill.tags.length > 0 ? ` [${skill.tags.slice(0, 3).join(",")}]` : "";
        const warnTag = isSuspiciousUsage(skill.usage) ? " [待复核]" : "";
        const line = `\n- ${skill.id}${tags}${warnTag} : ${description}`;
        // Reserve room for the overflow line so the catalog never silently truncates.
        if (text.length + line.length + 96 > exports.MAX_CATALOG_CHARS)
            break;
        text += line;
        shown += 1;
    }
    if (shown === 0)
        return "";
    const hidden = eligible.length - shown;
    if (hidden > 0) {
        text += `\n- …另有 ${hidden} 条已启用技能未列出：用 distilled_skill_search 查找，或 distilled_skill_list 查看全部。`;
    }
    return truncateText(text, exports.MAX_CATALOG_CHARS + 200);
}
/** Renders the compact evidence pack embedded into the review task (bounded). */
function buildEvidence(entries) {
    if (!entries || entries.length === 0)
        return "";
    const lines = [];
    let used = 0;
    for (let index = 0; index < entries.length; index++) {
        const entry = entries[index];
        const name = truncateText(String(entry.toolName || "tool").replace(/\s+/g, " "), 40) || "tool";
        const params = truncateText(String(entry.params || "").replace(/\s+/g, " ").trim(), 160);
        const result = entry.result ? truncateText(String(entry.result).replace(/\s+/g, " ").trim(), 200) : "";
        let line = `${index + 1}. ${name}(${params})`;
        if (entry.ok === false)
            line += " ✗";
        else if (entry.ok === true)
            line += " ✓";
        if (result)
            line += ` → ${result}`;
        if (used + line.length + 1 > exports.MAX_EVIDENCE_CHARS)
            break;
        lines.push(line);
        used += line.length + 1;
    }
    return lines.join("\n");
}
/** Stable buckets for the status skip statistics. */
function skipBucket(reason) {
    if (reason.startsWith("tool calls"))
        return "threshold (tool calls)";
    if (reason.startsWith("rounds"))
        return "threshold (rounds)";
    return reason;
}
/** User-facing reminder shown after a distillation run produced one or more skill outcomes. */
function buildCompletionNotice(input) {
    const outcomes = Array.isArray(input.skills) && input.skills.length > 0
        ? input.skills
        : (input.skill ? [input.skill] : []);
    if (outcomes.length === 1) {
        const skill = outcomes[0];
        const description = truncateText(skill.description.replace(/\s+/g, " "), 160);
        if (skill.action === "created") {
            return { title: "经验沉淀：已新建技能", message: `已新建技能「${skill.id}」\n${description}` };
        }
        if (skill.action === "updated") {
            return { title: "经验沉淀：已更新技能", message: `已更新技能「${skill.id}」（v${skill.version}）\n${description}` };
        }
        if (skill.action === "archived") {
            return { title: "经验沉淀：已归档技能", message: `已归档技能「${skill.id}」（v${skill.version}）` };
        }
        return { title: "经验沉淀：无需更新", message: `技能「${skill.id}」内容没有变化（仍是 v${skill.version}）` };
    }
    if (outcomes.length > 1) {
        const changed = outcomes.filter(item => item.action !== "unchanged");
        const list = changed.length > 0 ? changed : outcomes;
        const labels = { created: "新建", updated: "更新", archived: "归档", unchanged: "无变化" };
        const lines = list.map(item => {
            const tag = labels[item.action] ?? item.action;
            const ver = item.action === "created" ? "" : ` v${item.version}`;
            const desc = item.description ? `：${truncateText(item.description.replace(/\s+/g, " "), 60)}` : "";
            return `· ${tag}「${item.id}」${ver}${desc}`;
        });
        if (changed.length === 0) {
            return {
                title: "经验沉淀：无需更新",
                message: `本次复盘检查了 ${outcomes.length} 个技能，内容均无变化：\n${lines.join("\n")}`,
            };
        }
        return {
            title: `经验沉淀：已处理 ${changed.length} 个技能`,
            message: lines.join("\n"),
        };
    }
    const reply = typeof input.result === "string" ? input.result.trim() : "";
    if (!reply || exports.SILENT_REPLY_PATTERN.test(reply))
        return null;
    return { title: "经验沉淀完成", message: truncateText(reply.replace(/\s+/g, " "), 200) };
}
/** Subagent replies that mean "nothing worth saving" — never remind the user for these. */
exports.SILENT_REPLY_PATTERN = /无可沉淀|不值得沉淀|无需沉淀|不需要沉淀|没有可沉淀/;
/* ------------------------------------------------------------------------- */
/* Standard SKILL.md (agentskills.io / Operit2) export & import              */
/* ------------------------------------------------------------------------- */
function yamlScalar(value) {
    const clean = String(value ?? "").replace(/\r?\n/g, " ").trim();
    if (!clean)
        return '""';
    // Quote any string that YAML 1.2 Core Schema (or YAML 1.1) would interpret as a
    // number, boolean, or null (e.g. "2026", "001", "3.14", "0x1a", "0o77", "1e5",
    // ".inf", ".nan", "true", "null", "yes", "on", "-1") so exported skills round-trip.
    if (/^[A-Za-z0-9._-]+$/.test(clean)
        && !/^[-+.]/.test(clean)
        && !/^(?:true|false|null|yes|no|on|off|y|n|~)$/i.test(clean)
        && resolveYamlCoreScalar(clean) === clean
        && !/^0[0-7]+$/.test(clean)) {
        return clean;
    }
    return JSON.stringify(clean);
}
function yamlList(items) {
    return `[${items.map(yamlScalar).join(", ")}]`;
}
/** Renders one distilled skill into a portable YAML-frontmatter SKILL.md string. */
function renderSkillMarkdown(skill) {
    const frontmatter = [
        "---",
        `name: ${yamlScalar(skill.id)}`,
        `description: ${yamlScalar(skill.description)}`,
        `version: ${skill.version}`,
    ];
    if (skill.category)
        frontmatter.push(`category: ${yamlScalar(skill.category)}`);
    if (Array.isArray(skill.tags) && skill.tags.length > 0)
        frontmatter.push(`tags: ${yamlList(skill.tags)}`);
    if (Array.isArray(skill.triggers) && skill.triggers.length > 0)
        frontmatter.push(`triggers: ${yamlList(skill.triggers)}`);
    if (Array.isArray(skill.platforms) && skill.platforms.length > 0)
        frontmatter.push(`platforms: ${yamlList(skill.platforms)}`);
    if (Array.isArray(skill.requiresTools) && skill.requiresTools.length > 0)
        frontmatter.push(`requires_tools: ${yamlList(skill.requiresTools)}`);
    frontmatter.push("---");
    return `${frontmatter.join("\n")}\n\n${skill.content.trim()}\n`;
}
function stripYamlLineComment(raw) {
    let inQuote = "";
    for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        if (inQuote) {
            if (inQuote === '"' && ch === "\\" && i + 1 < raw.length) {
                i += 1;
                continue;
            }
            if (inQuote === "'" && ch === "'" && raw[i + 1] === "'") {
                i += 1;
                continue;
            }
            if (ch === inQuote)
                inQuote = "";
            continue;
        }
        if (ch === '"' || ch === "'") {
            inQuote = ch;
            continue;
        }
        if (ch === "#" && (i === 0 || raw[i - 1] === " " || raw[i - 1] === "\t")) {
            return raw.slice(0, i).replace(/[ \t]+$/, "");
        }
    }
    return raw.replace(/[ \t]+$/, "");
}
function checkYamlTrailingComment(rest) {
    const trimmed = rest.replace(/^[ \t]+/, "");
    if (!trimmed)
        return true;
    // In YAML 1.2 a trailing comment after a closing token MUST be separated by whitespace.
    return rest.length > trimmed.length && trimmed.startsWith("#");
}
function parseYamlDoubleQuoted(raw, fieldLabel) {
    // raw starts with '"' and may span multiple lines.
    let out = "";
    let i = 1;
    while (i < raw.length) {
        const ch = raw[i];
        if (ch === '"') {
            if (!checkYamlTrailingComment(raw.slice(i + 1)))
                return { error: `frontmatter 双引号标量末尾含非法内容（字段 ${fieldLabel}）` };
            return { value: out };
        }
        if (ch === "\\") {
            if (i + 1 >= raw.length)
                return { error: `frontmatter 双引号标量转义不完整（字段 ${fieldLabel}）` };
            const esc = raw[i + 1];
            if (esc === "\n") {
                // Escaped line break: swallow newline and leading whitespace on next line.
                i += 2;
                while (i < raw.length && (raw[i] === " " || raw[i] === "\t"))
                    i += 1;
                continue;
            }
            const simple = {
                "0": "\0", a: "\x07", b: "\b", t: "\t", "\t": "\t", n: "\n", v: "\v",
                f: "\f", r: "\r", e: "\x1b", " ": " ", '"': '"', "/": "/", "\\": "\\",
                N: "\u0085", _: "\u00a0", L: "\u2028", P: "\u2029",
            };
            if (Object.prototype.hasOwnProperty.call(simple, esc)) {
                out += simple[esc];
                i += 2;
                continue;
            }
            if (esc === "x" || esc === "u" || esc === "U") {
                const hexLen = esc === "x" ? 2 : (esc === "u" ? 4 : 8);
                const hex = raw.slice(i + 2, i + 2 + hexLen);
                if (hex.length !== hexLen || !/^[0-9a-fA-F]+$/.test(hex))
                    return { error: `frontmatter 双引号标量含非法转义 \\${esc}${hex}（字段 ${fieldLabel}）` };
                const cp = parseInt(hex, 16);
                if (cp > 0x10ffff)
                    return { error: `frontmatter 双引号标量含非法 Unicode 码点（字段 ${fieldLabel}）` };
                out += String.fromCodePoint(cp);
                i += 2 + hexLen;
                continue;
            }
            return { error: `frontmatter 双引号标量含非法转义 \\${esc}（字段 ${fieldLabel}）` };
        }
        if (ch === "\n") {
            // YAML 1.2 double-quoted line folding: trim trailing spaces before newline,
            // count blank lines, trim leading spaces on next line.
            out = out.replace(/[ \t]+$/, "");
            let nlCount = 0;
            while (i < raw.length && (raw[i] === "\n" || raw[i] === " " || raw[i] === "\t")) {
                if (raw[i] === "\n")
                    nlCount += 1;
                i += 1;
            }
            out += nlCount > 1 ? "\n".repeat(nlCount - 1) : " ";
            continue;
        }
        out += ch;
        i += 1;
    }
    return { error: `frontmatter 引号未闭合（字段 ${fieldLabel}）` };
}
function parseYamlSingleQuoted(raw, fieldLabel) {
    let out = "";
    let i = 1;
    while (i < raw.length) {
        const ch = raw[i];
        if (ch === "'") {
            if (raw[i + 1] === "'") {
                out += "'";
                i += 2;
                continue;
            }
            if (!checkYamlTrailingComment(raw.slice(i + 1)))
                return { error: `frontmatter 单引号标量末尾含非法内容（字段 ${fieldLabel}）` };
            return { value: out };
        }
        if (ch === "\n") {
            out = out.replace(/[ \t]+$/, "");
            let nlCount = 0;
            while (i < raw.length && (raw[i] === "\n" || raw[i] === " " || raw[i] === "\t")) {
                if (raw[i] === "\n")
                    nlCount += 1;
                i += 1;
            }
            out += nlCount > 1 ? "\n".repeat(nlCount - 1) : " ";
            continue;
        }
        out += ch;
        i += 1;
    }
    return { error: `frontmatter 引号未闭合（字段 ${fieldLabel}）` };
}
function findClosingQuotedIndex(text, quote) {
    let i = 1;
    while (i < text.length) {
        const ch = text[i];
        if (quote === '"') {
            if (ch === "\\") {
                i += 2;
                continue;
            }
            if (ch === '"')
                return i;
        }
        else {
            if (ch === "'") {
                if (text[i + 1] === "'") {
                    i += 2;
                    continue;
                }
                return i;
            }
        }
        i += 1;
    }
    return -1;
}
function resolveYamlCoreScalar(raw) {
    if (raw === "" || /^(?:null|Null|NULL|~)$/.test(raw))
        return null;
    if (/^(?:true|True|TRUE)$/.test(raw))
        return true;
    if (/^(?:false|False|FALSE)$/.test(raw))
        return false;
    if (/^[-+]?[0-9]+$/.test(raw))
        return Number(raw);
    if (/^0o[0-7]+$/.test(raw))
        return parseInt(raw.slice(2), 8);
    if (/^0x[0-9a-fA-F]+$/.test(raw))
        return parseInt(raw.slice(2), 16);
    if (/^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)(?:[eE][-+]?[0-9]+)?$/.test(raw))
        return Number(raw);
    if (/^[-+]?\.(?:inf|Inf|INF)$/.test(raw))
        return raw.startsWith("-") ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
    if (/^\.(?:nan|NaN|NAN)$/.test(raw))
        return Number.NaN;
    return raw;
}
function validatePlainScalar(value, fieldLabel) {
    if (!value)
        return null;
    const first = value[0];
    if (first === "@" || first === "`" || first === "%" || first === "," || first === "]" || first === "}" || first === "[" || first === "{" || first === "!" || first === "&" || first === "*") {
        return `frontmatter 标量以保留符号「${first}」开头，请用引号包裹（字段 ${fieldLabel}）`;
    }
    if (/^(?:[-?:])(?:[ \t]|$)/.test(value)) {
        return `frontmatter 标量格式非法（字段 ${fieldLabel}）`;
    }
    // In standard YAML 1.2, `: ` (or trailing `:`) inside an unquoted plain scalar is a mapping syntax error.
    if (/:(?:[ \t]|$)/.test(value)) {
        return `frontmatter 普通文本包含未加引号的冒号分隔符，请改用引号或块标量（字段 ${fieldLabel}）`;
    }
    return null;
}
function applyYamlCoreTag(tag, rawVal, wasQuoted, fieldLabel) {
    if (!tag)
        return { value: rawVal };
    switch (tag) {
        case "!!str":
        case "tag:yaml.org,2002:str":
            if (rawVal === null || rawVal === undefined)
                return { value: "" };
            if (typeof rawVal === "object")
                return { error: `frontmatter 标签 ${tag} 不能用于集合类型（字段 ${fieldLabel}）` };
            return { value: String(rawVal) };
        case "!!null":
        case "tag:yaml.org,2002:null":
            if (rawVal === null || rawVal === "" || (!wasQuoted && typeof rawVal === "string" && /^(?:null|Null|NULL|~)$/.test(rawVal)))
                return { value: null };
            return { error: `frontmatter 标签 ${tag} 的值非法（字段 ${fieldLabel}）` };
        case "!!bool":
        case "tag:yaml.org,2002:bool": {
            if (typeof rawVal === "boolean")
                return { value: rawVal };
            const s = String(rawVal ?? "").trim();
            if (/^(?:true|True|TRUE)$/.test(s))
                return { value: true };
            if (/^(?:false|False|FALSE)$/.test(s))
                return { value: false };
            return { error: `frontmatter 标签 ${tag} 的值不是合法布尔值（字段 ${fieldLabel}）` };
        }
        case "!!int":
        case "tag:yaml.org,2002:int": {
            if (typeof rawVal === "number" && Number.isInteger(rawVal))
                return { value: rawVal };
            const s = String(rawVal ?? "").trim();
            if (/^[-+]?[0-9]+$/.test(s))
                return { value: Number(s) };
            if (/^0o[0-7]+$/.test(s))
                return { value: parseInt(s.slice(2), 8) };
            if (/^0x[0-9a-fA-F]+$/.test(s))
                return { value: parseInt(s.slice(2), 16) };
            return { error: `frontmatter 标签 ${tag} 的值不是合法整数（字段 ${fieldLabel}）` };
        }
        case "!!float":
        case "tag:yaml.org,2002:float": {
            if (typeof rawVal === "number")
                return { value: rawVal };
            const resolved = resolveYamlCoreScalar(String(rawVal ?? "").trim());
            if (typeof resolved === "number")
                return { value: resolved };
            return { error: `frontmatter 标签 ${tag} 的值不是合法浮点数（字段 ${fieldLabel}）` };
        }
        case "!!seq":
        case "tag:yaml.org,2002:seq":
            if (Array.isArray(rawVal))
                return { value: rawVal };
            return { error: `frontmatter 标签 ${tag} 仅适用于列表（字段 ${fieldLabel}）` };
        case "!!map":
        case "tag:yaml.org,2002:map":
            if (rawVal && typeof rawVal === "object" && !Array.isArray(rawVal))
                return { value: rawVal };
            return { error: `frontmatter 标签 ${tag} 仅适用于映射（字段 ${fieldLabel}）` };
        default:
            return { error: `frontmatter 包含暂不支持的 YAML 标签 ${tag}（字段 ${fieldLabel}）` };
    }
}
function extractYamlNodeProperties(raw) {
    let rest = raw.trim();
    let anchor = "";
    let tag = "";
    for (let step = 0; step < 2; step++) {
        if (!anchor && rest.startsWith("&")) {
            const m = rest.match(/^&([^\s,\[\]\{\}]+)(?:[ \t]+([\s\S]*)|$)/);
            if (!m)
                return { error: "frontmatter YAML 锚点语法非法" };
            anchor = m[1];
            rest = (m[2] ?? "").trim();
            continue;
        }
        if (!tag && rest.startsWith("!")) {
            const m = rest.match(/^(![^\s,\[\]\{\}]*)(?:[ \t]+([\s\S]*)|$)/);
            if (!m)
                return { error: "frontmatter YAML 标签语法非法" };
            tag = m[1];
            if (tag.startsWith("!<") && tag.endsWith(">"))
                tag = tag.slice(2, -1);
            rest = (m[2] ?? "").trim();
            continue;
        }
        break;
    }
    return { anchor, tag, rest };
}
function parseYamlFlowValue(src, pos, fieldLabel, depth, anchors) {
    if (depth > 8)
        return { error: `frontmatter 嵌套层级过深（字段 ${fieldLabel}）` };
    const skipWs = () => {
        while (pos < src.length) {
            if (src[pos] === " " || src[pos] === "\t" || src[pos] === "\n" || src[pos] === "\r") {
                pos += 1;
                continue;
            }
            if (src[pos] === "#" && (pos === 0 || src[pos - 1] === " " || src[pos - 1] === "\t" || src[pos - 1] === "\n")) {
                while (pos < src.length && src[pos] !== "\n")
                    pos += 1;
                continue;
            }
            break;
        }
    };
    skipWs();
    if (pos >= src.length)
        return { error: `frontmatter 流式结构意外结束（字段 ${fieldLabel}）` };
    // Support YAML 1.2 anchors (`&name`), aliases (`*name`), and core tags (`!!str`, etc.) inside flow collections.
    let anchor = "";
    let tag = "";
    for (let step = 0; step < 2; step++) {
        skipWs();
        if (pos >= src.length)
            break;
        if (!anchor && src[pos] === "&") {
            let end = pos + 1;
            while (end < src.length && !/[\s,\[\]\{\}]/.test(src[end]))
                end += 1;
            anchor = src.slice(pos + 1, end);
            if (!anchor)
                return { error: `frontmatter 流式锚点语法非法（字段 ${fieldLabel}）` };
            pos = end;
            continue;
        }
        if (!tag && src[pos] === "!") {
            let end = pos + 1;
            while (end < src.length && !/[\s,\[\]\{\}]/.test(src[end]))
                end += 1;
            tag = src.slice(pos, end);
            if (tag.startsWith("!<") && tag.endsWith(">"))
                tag = tag.slice(2, -1);
            pos = end;
            continue;
        }
        break;
    }
    skipWs();
    if (pos >= src.length)
        return { error: `frontmatter 流式结构意外结束（字段 ${fieldLabel}）` };
    const finalize = (val, next, wasQuoted = false) => {
        const tagged = applyYamlCoreTag(tag, val, wasQuoted, fieldLabel);
        if (tagged.error)
            return tagged;
        if (anchor && anchors)
            anchors.set(anchor, tagged.value);
        return { value: tagged.value, next };
    };
    const ch = src[pos];
    if (ch === "*") {
        let end = pos + 1;
        while (end < src.length && !/[\s,\[\]\{\}]/.test(src[end]))
            end += 1;
        const aliasName = src.slice(pos + 1, end);
        if (!aliasName || !anchors || !anchors.has(aliasName))
            return { error: `frontmatter 引用了未定义的 YAML 别名 *${aliasName}（字段 ${fieldLabel}）` };
        return finalize(anchors.get(aliasName), end, false);
    }
    if (ch === "[") {
        pos += 1;
        const arr = [];
        skipWs();
        if (pos < src.length && src[pos] === "]")
            return finalize(arr, pos + 1);
        while (pos < src.length) {
            const item = parseYamlFlowValue(src, pos, fieldLabel, depth + 1, anchors);
            if (item.error)
                return item;
            pos = item.next;
            skipWs();
            // YAML 1.2 single-pair implicit mapping inside flow sequence: `[作者: 张三]` -> `[{ 作者: "张三" }]`.
            if (pos < src.length && src[pos] === ":") {
                const pairKey = item.value === null || item.value === undefined ? "" : String(item.value).trim();
                if (!pairKey)
                    return { error: `frontmatter 流式列表映射键非法（字段 ${fieldLabel}）` };
                pos += 1;
                skipWs();
                let pairVal = null;
                if (pos < src.length && src[pos] !== "," && src[pos] !== "]") {
                    const vr = parseYamlFlowValue(src, pos, fieldLabel, depth + 1, anchors);
                    if (vr.error)
                        return vr;
                    pairVal = vr.value;
                    pos = vr.next;
                    skipWs();
                }
                arr.push({ [pairKey]: pairVal });
            }
            else {
                arr.push(item.value);
            }
            if (pos < src.length && src[pos] === ",") {
                pos += 1;
                skipWs();
                if (pos < src.length && src[pos] === "]")
                    return finalize(arr, pos + 1);
                continue;
            }
            if (pos < src.length && src[pos] === "]")
                return finalize(arr, pos + 1);
            return { error: `frontmatter 列表缺少逗号或右括号（字段 ${fieldLabel}）` };
        }
        return { error: `frontmatter 列表未闭合（字段 ${fieldLabel}）` };
    }
    if (ch === "{") {
        pos += 1;
        const obj = {};
        skipWs();
        if (pos < src.length && src[pos] === "}")
            return finalize(obj, pos + 1);
        while (pos < src.length) {
            const keyRes = parseYamlFlowValue(src, pos, fieldLabel, depth + 1, anchors);
            if (keyRes.error)
                return keyRes;
            const keyStr = keyRes.value === null || keyRes.value === undefined ? "" : String(keyRes.value).trim();
            if (!keyStr)
                return { error: `frontmatter 流式映射键非法（字段 ${fieldLabel}）` };
            pos = keyRes.next;
            skipWs();
            if (pos >= src.length || src[pos] !== ":")
                return { error: `frontmatter 流式映射缺少冒号（字段 ${fieldLabel}）` };
            pos += 1;
            skipWs();
            let val;
            if (pos < src.length && (src[pos] === "," || src[pos] === "}")) {
                val = null;
            }
            else {
                const valRes = parseYamlFlowValue(src, pos, fieldLabel, depth + 1, anchors);
                if (valRes.error)
                    return valRes;
                val = valRes.value;
                pos = valRes.next;
                skipWs();
            }
            obj[keyStr] = val;
            if (pos < src.length && src[pos] === ",") {
                pos += 1;
                skipWs();
                if (pos < src.length && src[pos] === "}")
                    return finalize(obj, pos + 1);
                continue;
            }
            if (pos < src.length && src[pos] === "}")
                return finalize(obj, pos + 1);
            return { error: `frontmatter 流式映射缺少逗号或右大括号（字段 ${fieldLabel}）` };
        }
        return { error: `frontmatter 流式映射未闭合（字段 ${fieldLabel}）` };
    }
    if (ch === '"' || ch === "'") {
        const closeRel = findClosingQuotedIndex(src.slice(pos), ch);
        if (closeRel < 0)
            return { error: `frontmatter 引号未闭合（字段 ${fieldLabel}）` };
        const slice = src.slice(pos, pos + closeRel + 1);
        const parsed = ch === '"' ? parseYamlDoubleQuoted(slice, fieldLabel) : parseYamlSingleQuoted(slice, fieldLabel);
        if (parsed.error)
            return parsed;
        return finalize(parsed.value, pos + closeRel + 1, true);
    }
    // Plain flow scalar stops at `,`, `]`, `}`, `[`, `{`, ` #` comment, or `:` followed by whitespace/flow-indicator/EOF.
    // Newlines inside flow plain scalars fold per YAML 1.2 (single newline -> space, blank line -> `\n`).
    let end = pos;
    const rawParts = [];
    let segStart = pos;
    let sawBlankLine = false;
    while (end < src.length) {
        const c = src[end];
        if (c === "," || c === "]" || c === "}" || c === "[" || c === "{")
            break;
        if (c === "#" && end > pos && (src[end - 1] === " " || src[end - 1] === "\t" || src[end - 1] === "\n"))
            break;
        if (c === ":" && (end + 1 >= src.length || /[ \t\r\n,\]\}]/.test(src[end + 1])))
            break;
        if (c === "\n" || c === "\r") {
            const chunk = src.slice(segStart, end).trim();
            if (chunk) {
                if (rawParts.length > 0)
                    rawParts.push(sawBlankLine ? "\n" + chunk : " " + chunk);
                else
                    rawParts.push(chunk);
                sawBlankLine = false;
            }
            let nlCount = 0;
            while (end < src.length && (src[end] === "\n" || src[end] === "\r" || src[end] === " " || src[end] === "\t")) {
                if (src[end] === "\n")
                    nlCount += 1;
                end += 1;
            }
            if (nlCount > 1)
                sawBlankLine = true;
            segStart = end;
            continue;
        }
        end += 1;
    }
    const tailChunk = src.slice(segStart, end).trim();
    if (tailChunk) {
        if (rawParts.length > 0)
            rawParts.push(sawBlankLine ? "\n" + tailChunk : " " + tailChunk);
        else
            rawParts.push(tailChunk);
    }
    const text = rawParts.join("").trim();
    if (!text)
        return { error: `frontmatter 流式元素为空或语法错误（字段 ${fieldLabel}）` };
    const plainErr = validatePlainScalar(text, fieldLabel);
    if (plainErr)
        return { error: plainErr };
    const resolvedVal = (tag === "!!str" || tag === "tag:yaml.org,2002:str") ? text : resolveYamlCoreScalar(text);
    return finalize(resolvedVal, end, false);
}
function findFlowEnd(text) {
    let depth = 0;
    let inQuote = "";
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuote) {
            if (inQuote === '"' && ch === "\\") {
                i += 1;
                continue;
            }
            if (inQuote === "'" && ch === "'" && text[i + 1] === "'") {
                i += 1;
                continue;
            }
            if (ch === inQuote)
                inQuote = "";
            continue;
        }
        if (ch === "#" && (i === 0 || text[i - 1] === " " || text[i - 1] === "\t" || text[i - 1] === "\n")) {
            while (i < text.length && text[i] !== "\n")
                i += 1;
            continue;
        }
        if (ch === '"' || ch === "'") {
            inQuote = ch;
            continue;
        }
        if (ch === "[" || ch === "{")
            depth += 1;
        else if (ch === "]" || ch === "}") {
            depth -= 1;
            if (depth === 0)
                return i;
            if (depth < 0)
                return -2;
        }
    }
    return -1;
}
function foldYamlBlockLines(entries) {
    // entries: Array<{ text: string, moreIndented: boolean }>
    let out = "";
    for (let i = 0; i < entries.length; i++) {
        const cur = entries[i];
        if (i === 0) {
            out += cur.text;
            continue;
        }
        const prev = entries[i - 1];
        if (cur.text === "") {
            out += "\n";
        }
        else if (prev.text === "") {
            // One blank line separates paragraphs -> single \n; extra blank lines add more \n.
            out += cur.text;
        }
        else if (cur.moreIndented || prev.moreIndented) {
            out += "\n" + cur.text;
        }
        else {
            out += " " + cur.text;
        }
    }
    return out;
}
function parseYamlKeyLine(trimmed) {
    if (!trimmed)
        return null;
    if (trimmed[0] === '"' || trimmed[0] === "'") {
        const closeIdx = findClosingQuotedIndex(trimmed, trimmed[0]);
        if (closeIdx < 0)
            return null;
        const after = trimmed.slice(closeIdx + 1);
        // Per YAML 1.2 JSON compatibility, whitespace after `:` is optional when the key is quoted (`"作者":"张三"`).
        const colonMatch = after.match(/^[ \t]*:[ \t]*(.*)$/);
        if (!colonMatch)
            return null;
        const parsedKey = trimmed[0] === '"'
            ? parseYamlDoubleQuoted(trimmed.slice(0, closeIdx + 1), "key")
            : parseYamlSingleQuoted(trimmed.slice(0, closeIdx + 1), "key");
        if (parsedKey.error || !parsedKey.value.trim())
            return null;
        return { key: parsedKey.value.trim(), rest: colonMatch[1] ?? "" };
    }
    // YAML 1.2 plain block mapping key: supports Unicode/Chinese characters, digits,
    // punctuation (including internal `[`/`]`/`{`/`}`), and internal spaces up to the
    // first `:` followed by whitespace or end-of-line.
    const first = trimmed[0];
    const secondIsSep = trimmed.length === 1 || trimmed[1] === " " || trimmed[1] === "\t";
    if (first === "#" || ((first === "-" || first === "?" || first === ":") && secondIsSep)
        || first === "," || first === "[" || first === "]"
        || first === "{" || first === "}" || first === "@" || first === "`" || first === "%"
        || first === "!" || first === "&" || first === "*") {
        return null;
    }
    let colonAt = -1;
    for (let i = 0; i < trimmed.length; i++) {
        const ch = trimmed[i];
        if (ch === "#" && i > 0 && (trimmed[i - 1] === " " || trimmed[i - 1] === "\t"))
            break;
        if (ch === ":" && (i + 1 === trimmed.length || trimmed[i + 1] === " " || trimmed[i + 1] === "\t")) {
            colonAt = i;
            break;
        }
    }
    if (colonAt <= 0)
        return null;
    const key = trimmed.slice(0, colonAt).trim();
    if (!key)
        return null;
    const rest = trimmed.slice(colonAt + 1).replace(/^[ \t]+/, "");
    return { key, rest };
}
function parseYamlFrontmatter(headerText) {
    const rawLines = headerText.split("\n");
    const lineCount = rawLines.length;
    const anchors = new Map();
    const indentInfo = (idx) => {
        const line = rawLines[idx];
        let spaces = 0;
        while (spaces < line.length && line[spaces] === " ")
            spaces += 1;
        const hasTabIndent = spaces < line.length && line[spaces] === "\t";
        const content = line.slice(spaces).replace(/[ \t]+$/, "");
        const isBlankOrComment = !content || content.startsWith("#");
        return { spaces, hasTabIndent, content, isBlankOrComment, raw: line };
    };
    const nextMeaningful = (from) => {
        let idx = from;
        while (idx < lineCount) {
            const info = indentInfo(idx);
            if (!info.isBlankOrComment)
                return { idx, info };
            idx += 1;
        }
        return null;
    };
    const parseValueFromRest = (restRaw, startIdx, parentIndent, fieldLabel, depth) => {
        if (depth > 16)
            return { error: `frontmatter 嵌套层级过深（字段 ${fieldLabel}）` };
        const props = extractYamlNodeProperties(restRaw);
        if (props.error)
            return { error: `${props.error}（字段 ${fieldLabel}）` };
        const { anchor, tag } = props;
        const restTrim = props.rest;
        const wrapResult = (res, wasQuoted = false) => {
            if (res.error)
                return res;
            const tagged = applyYamlCoreTag(tag, res.value, wasQuoted, fieldLabel);
            if (tagged.error)
                return tagged;
            if (anchor)
                anchors.set(anchor, tagged.value);
            return { value: tagged.value, nextIdx: res.nextIdx };
        };
        // 0. Alias (`*name` + optional trailing `# comment`).
        if (restTrim.startsWith("*")) {
            const aliasClean = stripYamlLineComment(restTrim);
            const aliasMatch = aliasClean.match(/^\*([^\s,\[\]\{\}]+)$/);
            if (!aliasMatch)
                return { error: `frontmatter YAML 别名语法非法（字段 ${fieldLabel}）` };
            if (!anchors.has(aliasMatch[1]))
                return { error: `frontmatter 引用了未定义的 YAML 别名 *${aliasMatch[1]}（字段 ${fieldLabel}）` };
            return wrapResult({ value: anchors.get(aliasMatch[1]), nextIdx: startIdx }, false);
        }
        // 1. Block scalar (`|`, `>`, with optional chomp `[+-]` and indent `[1-9]` in either order, + optional ` # comment`).
        if (/^[|>]/.test(restTrim)) {
            const bh = restTrim.match(/^([|>])(?:([1-9])([+-])?|([+-])([1-9])?)?(?:[ \t]+#.*)?$/);
            if (!bh)
                return { error: `frontmatter 块标量头格式非法（字段 ${fieldLabel}：${restTrim}）` };
            const style = bh[1];
            const explicitIndent = Number(bh[2] || bh[5] || 0);
            const chomp = bh[3] || bh[4] || "";
            const blockIndent = explicitIndent > 0 ? parentIndent + explicitIndent : 0;
            let detectedIndent = blockIndent;
            let maxLeadingBlankSpaces = 0;
            const entries = [];
            let i = startIdx;
            while (i + 1 < lineCount) {
                const nextRaw = rawLines[i + 1];
                let sp = 0;
                while (sp < nextRaw.length && nextRaw[sp] === " ")
                    sp += 1;
                const restLine = nextRaw.slice(sp);
                if (!restLine.trim()) {
                    if (detectedIndent === 0)
                        maxLeadingBlankSpaces = Math.max(maxLeadingBlankSpaces, nextRaw.length);
                    entries.push({ text: "", moreIndented: false, rawSpaces: nextRaw.length });
                    i += 1;
                    continue;
                }
                if (restLine[0] === "\t") {
                    if (detectedIndent === 0 || sp < detectedIndent)
                        return { error: `frontmatter 第 ${i + 2} 行块文本使用了 Tab 缩进，请改用空格（字段 ${fieldLabel}）` };
                }
                if (detectedIndent === 0) {
                    if (sp <= parentIndent)
                        break;
                    if (maxLeadingBlankSpaces > sp)
                        return { error: `frontmatter 第 ${i + 2} 行块标量缩进少于前导空行空格数（字段 ${fieldLabel}）` };
                    detectedIndent = sp;
                }
                if (sp < detectedIndent) {
                    if (sp > parentIndent)
                        return { error: `frontmatter 第 ${i + 2} 行块标量缩进不一致（字段 ${fieldLabel}）` };
                    break;
                }
                const text = nextRaw.slice(detectedIndent);
                entries.push({ text, moreIndented: sp > detectedIndent, rawSpaces: sp });
                i += 1;
            }
            // Strip trailing blank entries according to YAML chomping rules.
            let trailingBlanks = 0;
            while (entries.length > 0 && entries[entries.length - 1].text === "") {
                entries.pop();
                trailingBlanks += 1;
            }
            let joined = style === ">"
                ? foldYamlBlockLines(entries)
                : entries.map(e => e.text).join("\n");
            if (chomp === "+")
                joined += "\n".repeat(trailingBlanks + (entries.length > 0 ? 1 : 0));
            else if (chomp === "" && entries.length > 0)
                joined += "\n";
            return wrapResult({ value: chomp === "+" ? joined : joined.trim(), nextIdx: i }, true);
        }
        // 2. Flow collection (`[...]` or `{...}`, single or multi-line, optional trailing `# comment`).
        if (restTrim.startsWith("[") || restTrim.startsWith("{")) {
            let combined = restTrim;
            let i = startIdx;
            let closeAt = findFlowEnd(combined);
            while (closeAt === -1 && i + 1 < lineCount) {
                const nextInfo = indentInfo(i + 1);
                if (nextInfo.hasTabIndent)
                    return { error: `frontmatter 第 ${i + 2} 行包含 Tab 缩进（字段 ${fieldLabel}）` };
                if (!nextInfo.isBlankOrComment && parentIndent > 0 && nextInfo.spaces < parentIndent)
                    break;
                combined += "\n" + rawLines[i + 1];
                i += 1;
                closeAt = findFlowEnd(combined);
            }
            if (closeAt < 0)
                return { error: `frontmatter 流式集合未闭合或括号不匹配（字段 ${fieldLabel}）` };
            if (!checkYamlTrailingComment(combined.slice(closeAt + 1)))
                return { error: `frontmatter 流式集合末尾含非法内容（字段 ${fieldLabel}）` };
            const parsed = parseYamlFlowValue(combined.slice(0, closeAt + 1), 0, fieldLabel, depth + 1, anchors);
            if (parsed.error)
                return parsed;
            return wrapResult({ value: parsed.value, nextIdx: i }, false);
        }
        // 3. Single- or multi-line quoted scalar (`"..."` or `'...'`), optional trailing `# comment`.
        if (restTrim.startsWith('"') || restTrim.startsWith("'")) {
            const q = restTrim[0];
            let combined = restTrim;
            let i = startIdx;
            let closeAt = findClosingQuotedIndex(combined, q);
            while (closeAt < 0 && i + 1 < lineCount) {
                const nextInfo = indentInfo(i + 1);
                if (nextInfo.hasTabIndent)
                    return { error: `frontmatter 第 ${i + 2} 行包含 Tab 缩进（字段 ${fieldLabel}）` };
                if (!nextInfo.isBlankOrComment && parentIndent > 0 && nextInfo.spaces < parentIndent)
                    break;
                combined += "\n" + (nextInfo.content ? rawLines[i + 1] : "");
                i += 1;
                closeAt = findClosingQuotedIndex(combined, q);
            }
            if (closeAt < 0)
                return { error: `frontmatter 引号未闭合（字段 ${fieldLabel}）` };
            const parsed = q === '"' ? parseYamlDoubleQuoted(combined, fieldLabel) : parseYamlSingleQuoted(combined, fieldLabel);
            if (parsed.error)
                return parsed;
            return wrapResult({ value: parsed.value, nextIdx: i }, true);
        }
        // 4. Empty value (or comment-only after colon): inspect nested block below.
        const withoutComment = stripYamlLineComment(restTrim);
        if (!withoutComment) {
            const look = nextMeaningful(startIdx + 1);
            if (!look)
                return wrapResult({ value: null, nextIdx: startIdx }, false);
            if (look.info.hasTabIndent)
                return { error: `frontmatter 第 ${look.idx + 1} 行使用了 Tab 缩进（字段 ${fieldLabel}）` };
            // YAML allows sequence `- item` at same indent as parent mapping key or indented deeper.
            const isSeq = /^-(?:[ \t]+.*|[ \t]*)$/.test(look.info.content);
            if (isSeq && look.info.spaces >= parentIndent) {
                const seq = parseBlockSequence(look.idx, look.info.spaces, fieldLabel, depth + 1);
                if (seq.error)
                    return seq;
                return wrapResult({ value: seq.value, nextIdx: seq.nextIdx }, false);
            }
            if (look.info.spaces <= parentIndent)
                return wrapResult({ value: null, nextIdx: startIdx }, false);
            // Indented block mapping (including explicit `? key`)?
            if (/^\?(?:[ \t]|$)/.test(look.info.content) || parseYamlKeyLine(look.info.content)) {
                const map = parseBlockMapping(look.idx, look.info.spaces, depth + 1);
                if (map.error)
                    return map;
                return wrapResult({ value: map.value, nextIdx: map.nextIdx }, false);
            }
            // Indented alias, anchor/tag, block scalar, quoted scalar, or flow collection on next line?
            if (look.info.content.startsWith("*")
                || look.info.content.startsWith("&")
                || look.info.content.startsWith("!")
                || look.info.content.startsWith("|")
                || look.info.content.startsWith(">")
                || look.info.content.startsWith('"')
                || look.info.content.startsWith("'")
                || look.info.content.startsWith("[")
                || look.info.content.startsWith("{")) {
                return wrapResult(parseValueFromRest(look.info.content, look.idx, parentIndent, fieldLabel, depth + 1), false);
            }
            // Indented multiline plain scalar under empty key line (e.g. `description: # comment\n  line 1\n  line 2`).
            const firstPlain = stripYamlLineComment(look.info.content);
            const firstErr = validatePlainScalar(firstPlain, fieldLabel);
            if (firstErr)
                return { error: firstErr };
            const parts = [firstPlain];
            let i = look.idx;
            let sawBlank = false;
            while (i + 1 < lineCount) {
                const nextInfo = indentInfo(i + 1);
                if (!nextInfo.content) {
                    sawBlank = true;
                    i += 1;
                    continue;
                }
                if (nextInfo.content.startsWith("#")) {
                    i += 1;
                    continue;
                }
                if (nextInfo.hasTabIndent)
                    return { error: `frontmatter 第 ${i + 2} 行使用了 Tab 缩进（字段 ${fieldLabel}）` };
                if (nextInfo.spaces <= parentIndent)
                    break;
                const clean = stripYamlLineComment(nextInfo.content);
                if (/^-(?:[ \t]|$)/.test(clean) || parseYamlKeyLine(clean))
                    return { error: `frontmatter 第 ${i + 2} 行包含意外的列表或子字段（字段 ${fieldLabel}）` };
                const lineErr = validatePlainScalar(clean, fieldLabel);
                if (lineErr)
                    return { error: lineErr };
                if (clean) {
                    parts.push(sawBlank ? "\n" + clean : " " + clean);
                    sawBlank = false;
                }
                i += 1;
            }
            const joinedText = parts.join("").trim();
            const scalarVal = (tag === "!!str" || tag === "tag:yaml.org,2002:str") ? joinedText : resolveYamlCoreScalar(joinedText);
            return wrapResult({ value: scalarVal, nextIdx: i }, false);
        }
        // 5. Plain scalar on key line, optionally followed by indented continuation lines (with trailing `# comment` support).
        const firstErr = validatePlainScalar(withoutComment, fieldLabel);
        if (firstErr)
            return { error: firstErr };
        const parts = [withoutComment];
        let i = startIdx;
        let sawBlank = false;
        while (i + 1 < lineCount) {
            const nextInfo = indentInfo(i + 1);
            if (!nextInfo.content) {
                sawBlank = true;
                i += 1;
                continue;
            }
            if (nextInfo.content.startsWith("#")) {
                i += 1;
                continue;
            }
            if (nextInfo.hasTabIndent)
                return { error: `frontmatter 第 ${i + 2} 行使用了 Tab 缩进（字段 ${fieldLabel}）` };
            if (nextInfo.spaces <= parentIndent)
                break;
            const clean = stripYamlLineComment(nextInfo.content);
            if (/^-(?:[ \t]|$)/.test(clean) || parseYamlKeyLine(clean))
                return { error: `frontmatter 第 ${i + 2} 行包含意外的列表或子字段（字段 ${fieldLabel}）` };
            const lineErr = validatePlainScalar(clean, fieldLabel);
            if (lineErr)
                return { error: lineErr };
            if (clean) {
                parts.push(sawBlank ? "\n" + clean : " " + clean);
                sawBlank = false;
            }
            i += 1;
        }
        const joinedText = parts.join("").trim();
        const scalarVal = (tag === "!!str" || tag === "tag:yaml.org,2002:str") ? joinedText : resolveYamlCoreScalar(joinedText);
        return wrapResult({ value: scalarVal, nextIdx: i }, false);
    };
    const parseBlockSequence = (startIdx, seqIndent, fieldLabel, depth) => {
        if (depth > 8)
            return { error: `frontmatter 嵌套层级过深（字段 ${fieldLabel}）` };
        const items = [];
        let i = startIdx;
        let lastIdx = startIdx;
        while (i < lineCount) {
            const info = indentInfo(i);
            if (info.isBlankOrComment) {
                i += 1;
                continue;
            }
            if (info.hasTabIndent)
                return { error: `frontmatter 第 ${i + 1} 行使用了 Tab 缩进（字段 ${fieldLabel}）` };
            if (info.spaces < seqIndent)
                break;
            if (info.spaces > seqIndent)
                return { error: `frontmatter 第 ${i + 1} 行列表缩进不一致（字段 ${fieldLabel}）` };
            const itemMatch = info.content.match(/^-(?:[ \t]+(.*)|[ \t]*)$/);
            if (!itemMatch)
                break;
            const itemRest = itemMatch[1] ?? "";
            const trimmedRest = itemRest.trim();
            // Nested inline block sequence (`- - item`).
            if (/^-(?:[ \t]|$)/.test(trimmedRest)) {
                const subItems = [];
                const innerRest = trimmedRest.replace(/^-[ \t]*/, "");
                const firstSub = parseValueFromRest(innerRest, i, seqIndent + 2, fieldLabel, depth + 1);
                if (firstSub.error)
                    return firstSub;
                subItems.push(firstSub.value);
                lastIdx = firstSub.nextIdx;
                const more = nextMeaningful(lastIdx + 1);
                if (more && !more.info.hasTabIndent && more.info.spaces > seqIndent && /^-(?:[ \t]|$)/.test(more.info.content)) {
                    const tailSeq = parseBlockSequence(more.idx, more.info.spaces, fieldLabel, depth + 1);
                    if (tailSeq.error)
                        return tailSeq;
                    subItems.push(...tailSeq.value);
                    lastIdx = tailSeq.nextIdx;
                }
                items.push(subItems);
                i = lastIdx + 1;
                continue;
            }
            const inlineKv = parseYamlKeyLine(trimmedRest);
            if (inlineKv) {
                // Sequence item is an inline-started block mapping (e.g. `- name: foo\n  val: bar`).
                const itemIndent = seqIndent + 2;
                const obj = {};
                const firstVal = parseValueFromRest(inlineKv.rest, i, itemIndent, `${fieldLabel}[].${inlineKv.key}`, depth + 1);
                if (firstVal.error)
                    return firstVal;
                obj[inlineKv.key] = firstVal.value;
                lastIdx = firstVal.nextIdx;
                const more = nextMeaningful(lastIdx + 1);
                if (more && !more.info.hasTabIndent && more.info.spaces > seqIndent && parseYamlKeyLine(more.info.content)) {
                    const tailMap = parseBlockMapping(more.idx, more.info.spaces, depth + 1);
                    if (tailMap.error)
                        return tailMap;
                    for (const [k, v] of Object.entries(tailMap.value)) {
                        if (Object.prototype.hasOwnProperty.call(obj, k))
                            return { error: `frontmatter 列表映射项包含重复字段：${k}` };
                        obj[k] = v;
                    }
                    lastIdx = tailMap.nextIdx;
                }
                items.push(obj);
                i = lastIdx + 1;
                continue;
            }
            const parsedItem = parseValueFromRest(itemRest, i, seqIndent, fieldLabel, depth + 1);
            if (parsedItem.error)
                return parsedItem;
            items.push(parsedItem.value);
            lastIdx = parsedItem.nextIdx;
            i = lastIdx + 1;
        }
        return { value: items, nextIdx: lastIdx };
    };
    const parseBlockMapping = (startIdx, mapIndent, depth) => {
        if (depth > 8)
            return { error: "frontmatter 嵌套层级过深" };
        const result = {};
        let i = startIdx;
        let lastIdx = startIdx;
        while (i < lineCount) {
            const info = indentInfo(i);
            if (info.isBlankOrComment) {
                i += 1;
                continue;
            }
            if (info.hasTabIndent)
                return { error: `frontmatter 格式无法解析：第 ${i + 1} 行使用了 Tab 缩进，请改用空格` };
            if (info.spaces < mapIndent)
                break;
            if (info.spaces > mapIndent)
                return { error: `frontmatter 格式无法解析：第 ${i + 1} 行存在意外缩进` };
            // YAML 1.2 explicit block mapping key (`? key\n: value`).
            if (/^\?(?:[ \t]|$)/.test(info.content)) {
                const keyRest = info.content.replace(/^\?[ \t]*/, "");
                const parsedKey = parseValueFromRest(keyRest, i, mapIndent, "explicit_key", depth + 1);
                if (parsedKey.error)
                    return parsedKey;
                const rawKeyStr = parsedKey.value === null || parsedKey.value === undefined ? "" : String(parsedKey.value).trim();
                if (!rawKeyStr)
                    return { error: `frontmatter 第 ${i + 1} 行显式键不能为空` };
                const key = depth === 0 ? rawKeyStr.toLowerCase() : rawKeyStr;
                if (Object.prototype.hasOwnProperty.call(result, key))
                    return { error: `frontmatter 包含重复字段：${key}` };
                lastIdx = parsedKey.nextIdx;
                const nextLine = nextMeaningful(lastIdx + 1);
                if (nextLine && !nextLine.info.hasTabIndent && nextLine.info.spaces === mapIndent && /^:(?:[ \t]|$)/.test(nextLine.info.content)) {
                    const valRest = nextLine.info.content.replace(/^:[ \t]*/, "");
                    const parsedVal = parseValueFromRest(valRest, nextLine.idx, mapIndent, key, depth);
                    if (parsedVal.error)
                        return parsedVal;
                    result[key] = parsedVal.value;
                    lastIdx = parsedVal.nextIdx;
                }
                else {
                    result[key] = null;
                }
                i = lastIdx + 1;
                continue;
            }
            const kv = parseYamlKeyLine(info.content);
            if (!kv)
                return { error: `frontmatter 格式无法解析：第 ${i + 1} 行不是有效的 key: value 字段` };
            const key = depth === 0 ? kv.key.toLowerCase() : kv.key;
            if (Object.prototype.hasOwnProperty.call(result, key))
                return { error: `frontmatter 包含重复字段：${key}` };
            const parsed = parseValueFromRest(kv.rest, i, mapIndent, key, depth);
            if (parsed.error)
                return parsed;
            result[key] = parsed.value;
            lastIdx = parsed.nextIdx;
            i = lastIdx + 1;
        }
        return { value: result, nextIdx: lastIdx };
    };
    const first = nextMeaningful(0);
    if (!first)
        return { error: "frontmatter 不能为空" };
    if (first.info.hasTabIndent || first.info.spaces > 0)
        return { error: `frontmatter 格式无法解析：第 ${first.idx + 1} 行存在意外缩进` };
    const root = parseBlockMapping(first.idx, 0, 0);
    if (root.error)
        return root;
    const leftover = nextMeaningful(root.nextIdx + 1);
    if (leftover)
        return { error: `frontmatter 格式无法解析：第 ${leftover.idx + 1} 行存在无法识别的内容` };
    return { value: root.value };
}
function validateListField(raw, fieldName) {
    if (raw === undefined || raw === null || raw === "")
        return { value: undefined };
    if (typeof raw === "string")
        return { value: raw };
    if (Array.isArray(raw)) {
        if (raw.some(item => typeof item !== "string"))
            return { error: `frontmatter 字段 ${fieldName} 的列表元素必须为字符串` };
        return { value: raw };
    }
    return { error: `frontmatter 字段 ${fieldName} 必须为字符串或字符串列表` };
}
/**
 * Parses a standard YAML-frontmatter SKILL.md document into librarySave input.
 * Supports standard YAML 1.2 Core Schema frontmatter (including Unicode/Chinese
 * metadata keys, nested metadata blocks, block scalars with chomping/indent in
 * either order, trailing `# comments`, multiline quoted and plain scalars, flow
 * collections) and strictly requires `name` and `description` to be non-empty strings.
 */
function parseSkillMarkdown(raw) {
    if (typeof raw !== "string" || !raw.trim())
        return { error: "markdown 不能为空" };
    if (raw.length > 50000)
        return { error: "markdown 体积过大（上限 50000 字符）" };
    const normalized = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
    const match = normalized.match(/^(?:(?:%YAML[ \t]+1\.2(?:[ \t]+#[^\n]*)?|[ \t]*#[^\n]*)\n)*---(?:[ \t]+#[^\n]*)?[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)(?:[ \t]+#[^\n]*)?[ \t]*(?:\n([\s\S]*))?$/);
    if (!match)
        return { error: "缺少标准 YAML frontmatter（需以 --- 包裹 name 与 description）" };
    const parsedHeader = parseYamlFrontmatter(match[1]);
    if (parsedHeader.error)
        return { error: parsedHeader.error };
    const fields = parsedHeader.value;
    const body = (match[2] ?? "").trim();
    if (fields.name === undefined || fields.name === null)
        return { error: "frontmatter 缺少 name" };
    if (typeof fields.name !== "string" || !fields.name.trim())
        return { error: "frontmatter 字段 name 必须为非空字符串" };
    if (fields.description === undefined || fields.description === null)
        return { error: "frontmatter 缺少 description" };
    if (typeof fields.description !== "string" || !fields.description.trim())
        return { error: "frontmatter 字段 description 必须为非空字符串" };
    if (fields.category !== undefined && fields.category !== null && typeof fields.category !== "string")
        return { error: "frontmatter 字段 category 必须为字符串" };
    const tags = validateListField(fields.tags, "tags");
    if (tags.error)
        return { error: tags.error };
    const triggers = validateListField(fields.triggers, "triggers");
    if (triggers.error)
        return { error: triggers.error };
    const platforms = validateListField(fields.platforms, "platforms");
    if (platforms.error)
        return { error: platforms.error };
    const requiresTools = validateListField(fields.requires_tools ?? fields.requirestools, "requires_tools");
    if (requiresTools.error)
        return { error: requiresTools.error };
    if (!body)
        return { error: "SKILL.md 正文不能为空" };
    return {
        name: fields.name.trim(),
        description: fields.description.trim(),
        content: body,
        category: typeof fields.category === "string" ? fields.category : undefined,
        tags: tags.value,
        triggers: triggers.value,
        platforms: platforms.value,
        requiresTools: requiresTools.value,
    };
}
/* ------------------------------------------------------------------------- */
/* Pure JS SHA-256 (zero external deps) for non-reversible tombstone hashes   */
/* ------------------------------------------------------------------------- */
const SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
function utf8Bytes(str) {
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
        let cp = str.charCodeAt(i);
        if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
            const lo = str.charCodeAt(i + 1);
            if (lo >= 0xdc00 && lo <= 0xdfff) {
                cp = ((cp - 0xd800) << 10) + (lo - 0xdc00) + 0x10000;
                i += 1;
            }
        }
        if (cp < 0x80) {
            bytes.push(cp);
        }
        else if (cp < 0x800) {
            bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
        }
        else if (cp < 0x10000) {
            bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
        }
        else {
            bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
        }
    }
    return bytes;
}
function sha256Hex(input) {
    const bytes = utf8Bytes(String(input ?? ""));
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56)
        bytes.push(0);
    const hiLen = Math.floor(bitLen / 0x100000000);
    const loLen = bitLen >>> 0;
    bytes.push((hiLen >>> 24) & 0xff, (hiLen >>> 16) & 0xff, (hiLen >>> 8) & 0xff, hiLen & 0xff);
    bytes.push((loLen >>> 24) & 0xff, (loLen >>> 16) & 0xff, (loLen >>> 8) & 0xff, loLen & 0xff);
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Array(64);
    for (let offset = 0; offset < bytes.length; offset += 64) {
        for (let i = 0; i < 16; i++) {
            w[i] = ((bytes[offset + i * 4] << 24) | (bytes[offset + i * 4 + 1] << 16) | (bytes[offset + i * 4 + 2] << 8) | bytes[offset + i * 4 + 3]) >>> 0;
        }
        for (let i = 16; i < 64; i++) {
            const s0 = (((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3)) >>> 0;
            const s1 = (((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10)) >>> 0;
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
        for (let i = 0; i < 64; i++) {
            const S1 = (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) >>> 0;
            const ch = ((e & f) ^ (~e & g)) >>> 0;
            const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
            const S0 = (((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) >>> 0;
            const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
            const t2 = (S0 + maj) >>> 0;
            h = g; g = f; f = e; e = (d + t1) >>> 0;
            d = c; c = b; b = a; a = (t1 + t2) >>> 0;
        }
        h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
        h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map(v => v.toString(16).padStart(8, "0")).join("");
}
const TOMBSTONE_HASH_PATTERN = /^sha256:[0-9a-f]{64}$/;
function tombstoneHashFor(id) {
    return `sha256:${sha256Hex(String(id ?? ""))}`;
}
function isTombstoneHash(value) {
    return typeof value === "string" && TOMBSTONE_HASH_PATTERN.test(value);
}
function tombstoneEntryKey(item) {
    if (!item || typeof item !== "object")
        return "";
    if (isTombstoneHash(item.idHash))
        return item.idHash;
    if (typeof item.id === "string" && isValidSkillId(item.id))
        return item.id;
    return "";
}
function normalizeTombstoneMapValue(raw) {
    if (typeof raw === "number") {
        return Number.isFinite(raw) && raw > 0 ? { allAt: raw, remoteAt: 0 } : { allAt: 0, remoteAt: 0 };
    }
    if (raw && typeof raw === "object") {
        if (typeof raw.allAt === "number" || typeof raw.remoteAt === "number") {
            return {
                allAt: typeof raw.allAt === "number" && Number.isFinite(raw.allAt) && raw.allAt > 0 ? raw.allAt : 0,
                remoteAt: typeof raw.remoteAt === "number" && Number.isFinite(raw.remoteAt) && raw.remoteAt > 0 ? raw.remoteAt : 0,
            };
        }
        if (typeof raw.at === "number" && Number.isFinite(raw.at) && raw.at > 0) {
            return raw.scope === "remote" ? { allAt: 0, remoteAt: raw.at } : { allAt: raw.at, remoteAt: 0 };
        }
    }
    return { allAt: 0, remoteAt: 0 };
}
function encodeTombstoneMapValue(allAt, remoteAt) {
    const cleanAll = Number.isFinite(allAt) && allAt > 0 ? allAt : 0;
    const cleanRemote = Number.isFinite(remoteAt) && remoteAt > 0 ? remoteAt : 0;
    if (cleanAll <= 0 && cleanRemote <= 0)
        return undefined;
    if (cleanAll >= cleanRemote)
        return cleanAll;
    if (cleanAll > 0)
        return { allAt: cleanAll, remoteAt: cleanRemote };
    return { at: cleanRemote, scope: "remote" };
}
function setTombstone(tombstones, key, at, scope = "all") {
    if (!tombstones || typeof key !== "string" || !Number.isFinite(at) || at <= 0)
        return;
    if (!isTombstoneHash(key) && !isValidSkillId(key))
        return;
    const cur = normalizeTombstoneMapValue(tombstones.get(key));
    const nextAll = scope === "remote" ? cur.allAt : Math.max(cur.allAt, at);
    const nextRemote = scope === "remote" ? Math.max(cur.remoteAt, at) : cur.remoteAt;
    const encoded = encodeTombstoneMapValue(nextAll, nextRemote);
    if (encoded === undefined)
        tombstones.delete(key);
    else
        tombstones.set(key, encoded);
}
function clearTombstone(tombstones, skillId, scope = "all") {
    if (!tombstones || typeof skillId !== "string" || !skillId)
        return;
    const keys = isTombstoneHash(skillId) ? [skillId] : [skillId, tombstoneHashFor(skillId)];
    for (const key of keys) {
        if (!tombstones.has(key))
            continue;
        if (scope === "all") {
            tombstones.delete(key);
            continue;
        }
        const cur = normalizeTombstoneMapValue(tombstones.get(key));
        const nextAll = scope === "local" ? 0 : cur.allAt;
        const nextRemote = scope === "remote" ? 0 : cur.remoteAt;
        const encoded = encodeTombstoneMapValue(nextAll, nextRemote);
        if (encoded === undefined)
            tombstones.delete(key);
        else
            tombstones.set(key, encoded);
    }
}
function lookupTombstone(tombstones, skillId, options = {}) {
    if (!tombstones || typeof skillId !== "string" || !skillId)
        return undefined;
    const direct = normalizeTombstoneMapValue(tombstones.get(skillId));
    const hashed = isTombstoneHash(skillId) ? { allAt: 0, remoteAt: 0 } : normalizeTombstoneMapValue(tombstones.get(tombstoneHashFor(skillId)));
    const maxAll = Math.max(direct.allAt, hashed.allAt);
    const maxRemote = Math.max(direct.remoteAt, hashed.remoteAt);
    if (options && options.scope === "local")
        return maxAll > 0 ? maxAll : undefined;
    const best = Math.max(maxAll, maxRemote);
    return best > 0 ? best : undefined;
}
/* ------------------------------------------------------------------------- */
/* Cross-device library sync via the shared Space plugin data dir             */
/* ------------------------------------------------------------------------- */
exports.LIBRARY_SPACE_VERSION = 1;
/** Tombstones older than this are dropped from the space document. */
exports.SPACE_TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
exports.MAX_SPACE_TOMBSTONES = 100;
function stripSkillUsage(skill) {
    const clone = JSON.parse(JSON.stringify(skill));
    delete clone.usage;
    return clone;
}
function sortTombstones(deleted) {
    return deleted.slice().sort((left, right) => right.at - left.at
        || tombstoneEntryKey(left).localeCompare(tombstoneEntryKey(right))
        || (left.scope === "remote" ? 1 : 0) - (right.scope === "remote" ? 1 : 0));
}
/** Serializes ONLY global tombstones (`allAt`) for `doc.deleted` and `state.pendingTombstones`. */
function serializeTombstoneEntries(tombstones, minAt = 0) {
    if (!tombstones)
        return [];
    const entries = [];
    for (const [key, raw] of tombstones.entries()) {
        if (!isTombstoneHash(key) && !isValidSkillId(key))
            continue;
        const { allAt } = normalizeTombstoneMapValue(raw);
        if (allAt >= minAt && allAt > 0) {
            entries.push(isTombstoneHash(key) ? { idHash: key, at: allAt } : { id: key, at: allAt });
        }
    }
    return sortTombstones(entries).slice(0, exports.MAX_SPACE_TOMBSTONES);
}
/**
 * Serializes ONLY shared-only removal records (`remoteAt > allAt`) into a dedicated
 * top-level `sharedPurged` array that older plugin versions ignore (preventing old
 * devices from mistakenly executing a shared-only removal as a local delete).
 */
function serializeSharedPurgeEntries(tombstones, minAt = 0) {
    if (!tombstones)
        return [];
    const entries = [];
    for (const [key, raw] of tombstones.entries()) {
        if (!isTombstoneHash(key) && !isValidSkillId(key))
            continue;
        const { allAt, remoteAt } = normalizeTombstoneMapValue(raw);
        if (remoteAt >= minAt && remoteAt > allAt) {
            entries.push(isTombstoneHash(key) ? { idHash: key, at: remoteAt } : { id: key, at: remoteAt });
        }
    }
    return sortTombstones(entries).slice(0, exports.MAX_SPACE_TOMBSTONES);
}
/** Builds the canonical space document for the current library + tombstones. */
function buildSpaceDocument(library, tombstones, deviceId, now) {
    const cutoff = now - exports.SPACE_TOMBSTONE_TTL_MS;
    const deleted = serializeTombstoneEntries(tombstones, cutoff);
    const sharedPurged = serializeSharedPurgeEntries(tombstones, cutoff);
    const skills = library.skills
        .filter(skill => {
            const remoteTomb = lookupTombstone(tombstones, skill.id, { scope: "remote" });
            return !(remoteTomb !== undefined && remoteTomb >= skill.updatedAt);
        })
        .sort((left, right) => left.id.localeCompare(right.id))
        .map(stripSkillUsage);
    const doc = {
        version: exports.LIBRARY_SPACE_VERSION,
        updatedAt: now,
        deviceId: sanitizeTitle(deviceId).replace(/\s+/g, "_") || "device",
        deleted,
        skills,
    };
    if (sharedPurged.length > 0)
        doc.sharedPurged = sharedPurged;
    return doc;
}
/** Content signature used to decide whether the space file needs rewriting. */
function spaceDocumentSignature(doc, minTombstoneAt = 0) {
    const deleted = sortTombstones(Array.isArray(doc.deleted) ? doc.deleted : [])
        .filter(item => item.at >= minTombstoneAt)
        .map(item => (isTombstoneHash(item.idHash) ? { idHash: item.idHash, at: item.at } : { id: item.id, at: item.at }));
    const sharedPurged = sortTombstones(Array.isArray(doc.sharedPurged) ? doc.sharedPurged : [])
        .filter(item => item.at >= minTombstoneAt)
        .map(item => (isTombstoneHash(item.idHash) ? { idHash: item.idHash, at: item.at } : { id: item.id, at: item.at }));
    const skills = doc.skills
        .slice()
        .sort((left, right) => left.id.localeCompare(right.id))
        .map(skill => ({
            ...skill,
            files: Array.isArray(skill.files) ? skill.files.slice().sort((a, b) => a.path.localeCompare(b.path)) : [],
        }));
    return sharedPurged.length > 0
        ? JSON.stringify({ deleted, sharedPurged, skills })
        : JSON.stringify({ deleted, skills });
}
/** Validates a space document read from disk; returns null when unreadable/corrupt. */
function normalizeSpaceDocument(value, options = {}) {
    if (value === null || typeof value !== "object" || Array.isArray(value))
        return null;
    const input = value;
    const rawSkills = Array.isArray(input.skills) ? input.skills : [];
    const preserveAll = options.preserveAll === true;
    const library = emptyLibrary();
    for (const item of rawSkills) {
        const skill = normalizeSkill(item);
        if (!skill)
            continue;
        if (library.skills.some(existing => existing.id === skill.id))
            continue;
        library.skills.push(skill);
        if (!preserveAll && library.skills.length >= exports.LIBRARY_MAX_SKILLS)
            break;
    }
    pruneHistoryBudget(library);
    const deleted = [];
    const sharedPurged = [];
    const rawDeleted = Array.isArray(input.deleted) ? input.deleted : [];
    for (const item of rawDeleted) {
        if (item === null || typeof item !== "object")
            continue;
        const record = item;
        if (typeof record.at !== "number" || !Number.isFinite(record.at))
            continue;
        const at = Math.max(0, record.at);
        const entry = isTombstoneHash(record.idHash)
            ? { idHash: record.idHash, at }
            : (isValidSkillId(record.id) ? { id: record.id, at } : null);
        if (!entry)
            continue;
        // Migrate any legacy v1.1.6 `scope: "remote"` record out of `deleted` into `sharedPurged`
        // so older devices never mistake it for a global tombstone.
        if (record.scope === "remote")
            sharedPurged.push(entry);
        else
            deleted.push(entry);
    }
    const rawSharedPurged = Array.isArray(input.sharedPurged) ? input.sharedPurged : [];
    for (const item of rawSharedPurged) {
        if (item === null || typeof item !== "object")
            continue;
        const record = item;
        if (typeof record.at !== "number" || !Number.isFinite(record.at))
            continue;
        const at = Math.max(0, record.at);
        if (isTombstoneHash(record.idHash))
            sharedPurged.push({ idHash: record.idHash, at });
        else if (isValidSkillId(record.id))
            sharedPurged.push({ id: record.id, at });
    }
    const skills = library.skills.map(stripSkillUsage);
    const out = {
        version: exports.LIBRARY_SPACE_VERSION,
        updatedAt: typeof input.updatedAt === "number" && Number.isFinite(input.updatedAt) ? input.updatedAt : 0,
        deviceId: typeof input.deviceId === "string" ? input.deviceId : "",
        deleted: sortTombstones(deleted).slice(0, exports.MAX_SPACE_TOMBSTONES),
        skills,
    };
    const sortedShared = sortTombstones(sharedPurged).slice(0, exports.MAX_SPACE_TOMBSTONES);
    if (sortedShared.length > 0)
        out.sharedPurged = sortedShared;
    return out;
}
/** Deterministic last-writer-wins ordering for two copies of one skill. */
function compareSpaceSkill(left, right) {
    if (left.updatedAt !== right.updatedAt)
        return left.updatedAt - right.updatedAt;
    if (left.version !== right.version)
        return left.version - right.version;
    const leftHist = Array.isArray(left.history) ? left.history.length : 0;
    const rightHist = Array.isArray(right.history) ? right.history.length : 0;
    if (leftHist !== rightHist)
        return leftHist - rightHist;
    const leftJson = JSON.stringify(left);
    const rightJson = JSON.stringify(right);
    if (leftJson === rightJson)
        return 0;
    return leftJson > rightJson ? 1 : -1;
}
/**
 * Ids known to exist in the shared space document that a push would remove
 * without a local tombstone (plain or hashed) — an accidental delete that must be blocked.
 */
function findUnexpectedDeletes(knownIds, nextIds, tombstones) {
    const next = new Set(nextIds);
    const result = [];
    for (const id of knownIds) {
        if (!next.has(id) && lookupTombstone(tombstones, id) === undefined)
            result.push(id);
    }
    return result.sort();
}
/**
 * Merges the device-local library with the shared space document:
 * - per skill, the copy with the newer updatedAt/version wins (tie: larger JSON);
 * - global tombstones (plain or hashed) newer than or equal to a skill's updatedAt delete it;
 * - shared-only removal records (`scope: "remote"`) apply strictly to shared copies and
 *   NEVER delete unconfirmed local copies during merge;
 * - usage stats always stay from the local copy (never synced).
 */
function mergeSpaceLibrary(local, remote, deviceId, now, pendingTombstones, options = {}) {
    const localJson = JSON.stringify(local);
    const localUnsafeIds = options && options.localUnsafeIds instanceof Set ? options.localUnsafeIds : null;
    const tombstones = new Map();
    if (remote) {
        for (const item of remote.deleted) {
            const key = tombstoneEntryKey(item);
            if (key)
                setTombstone(tombstones, key, item.at, item.scope === "remote" ? "remote" : "all");
        }
        if (Array.isArray(remote.sharedPurged)) {
            for (const item of remote.sharedPurged) {
                const key = tombstoneEntryKey(item);
                if (key)
                    setTombstone(tombstones, key, item.at, "remote");
            }
        }
    }
    // Local tombstones not yet accepted by the shared file (offline delete / failed push)
    // must survive the merge, otherwise the remote copy would resurrect the deleted skill.
    if (pendingTombstones) {
        for (const [key, raw] of pendingTombstones) {
            if (!isTombstoneHash(key) && !isValidSkillId(key))
                continue;
            const { allAt, remoteAt } = normalizeTombstoneMapValue(raw);
            if (allAt > 0)
                setTombstone(tombstones, key, allAt, "all");
            if (remoteAt > 0)
                setTombstone(tombstones, key, remoteAt, "remote");
        }
    }
    const localSkills = new Map(local.skills.map(skill => [skill.id, skill]));
    const remoteSkills = new Map();
    if (remote)
        for (const skill of remote.skills)
            remoteSkills.set(skill.id, skill);
    const ids = Array.from(new Set([...localSkills.keys(), ...remoteSkills.keys()])).sort();
    const pulled = [];
    const removed = [];
    const next = [];
    for (const id of ids) {
        const localSkill = localSkills.get(id);
        const remoteSkill = remoteSkills.get(id);
        const localTomb = lookupTombstone(tombstones, id, { scope: "local" });
        const remoteTomb = lookupTombstone(tombstones, id, { scope: "remote" });
        const effectiveRemote = remoteSkill && !(remoteTomb !== undefined && remoteTomb >= remoteSkill.updatedAt)
            ? remoteSkill
            : null;
        // Shared-only removal records (`scope: "remote"`) are checked ONLY against shared copies;
        // unconfirmed local copies are preserved unless covered by a global tombstone.
        const effectiveLocal = localSkill && !(localTomb !== undefined && localTomb >= localSkill.updatedAt)
            ? localSkill
            : null;
        if (!effectiveLocal && !effectiveRemote) {
            if (localSkill)
                removed.push(id);
            continue;
        }
        const localSpace = effectiveLocal ? stripSkillUsage(effectiveLocal) : null;
        let chosen;
        if (localSpace && effectiveRemote) {
            chosen = compareSpaceSkill(localSpace, effectiveRemote) > 0 ? localSpace : effectiveRemote;
        }
        else if (localSpace) {
            chosen = localSpace;
        }
        else {
            chosen = effectiveRemote;
        }
        const isLocalUnsafe = Boolean(localUnsafeIds && localUnsafeIds.has(id) && !effectiveRemote);
        if (!isLocalUnsafe) {
            if (localTomb !== undefined && chosen.updatedAt > localTomb)
                clearTombstone(tombstones, id, "local");
            if (remoteTomb !== undefined && chosen.updatedAt > remoteTomb)
                clearTombstone(tombstones, id, "remote");
        }
        if (!localSkill)
            pulled.push(id);
        // Build the merged skill with the same key order as normalizeSkill so JSON
        // comparisons (localChanged / space signatures) stay stable across devices.
        const merged = {
            id: chosen.id,
            description: chosen.description,
            content: chosen.content,
            enabled: chosen.enabled,
            createdAt: chosen.createdAt,
            updatedAt: chosen.updatedAt,
            version: chosen.version,
            category: chosen.category,
            tags: chosen.tags.slice(),
            triggers: Array.isArray(chosen.triggers) ? chosen.triggers.slice() : [],
            platforms: chosen.platforms.slice(),
            requiresTools: chosen.requiresTools.slice(),
            files: chosen.files.map(file => ({ ...file })),
            usage: localSkill ? normalizeUsage(localSkill.usage) : emptyUsage(),
            archived: chosen.archived,
            history: chosen.history.map(item => ({ ...item })),
        };
        if (chosen.sourceChatId)
            merged.sourceChatId = chosen.sourceChatId;
        if (chosen.sourceTitle)
            merged.sourceTitle = chosen.sourceTitle;
        next.push(merged);
    }
    // Prune expired tombstones so in-memory/local sets never re-inject aged entries.
    const cutoff = now - exports.SPACE_TOMBSTONE_TTL_MS;
    for (const [id, raw] of Array.from(tombstones.entries())) {
        const { allAt, remoteAt } = normalizeTombstoneMapValue(raw);
        const keptAll = allAt >= cutoff ? allAt : 0;
        const keptRemote = remoteAt >= cutoff ? remoteAt : 0;
        const encoded = encodeTombstoneMapValue(keptAll, keptRemote);
        if (encoded === undefined)
            tombstones.delete(id);
        else
            tombstones.set(id, encoded);
    }
    // Over-limit safety: NEVER silently drop older skills when multi-device union exceeds 40.
    // Keep the exact set of existing local skill IDs (zero skills dropped, zero remote-only
    // skills added, Space overwrite paused), while still merging newer remote edits for
    // same-id skills already on this device so local disable/archive/patch never clobbers
    // another device's newer edits once sync resumes.
    if (next.length > exports.LIBRARY_MAX_SKILLS) {
        const mergedById = new Map(next.map(skill => [skill.id, skill]));
        const preservedSkills = local.skills.map(localSkill => {
            const candidate = mergedById.get(localSkill.id);
            if (!candidate)
                return localSkill;
            const localSpace = stripSkillUsage(localSkill);
            const candidateSpace = stripSkillUsage(candidate);
            return compareSpaceSkill(localSpace, candidateSpace) < 0 ? candidate : localSkill;
        });
        const preservedLibrary = { version: exports.LIBRARY_VERSION, skills: preservedSkills };
        pruneHistoryBudget(preservedLibrary);
        return {
            library: preservedLibrary,
            tombstones,
            localChanged: JSON.stringify(preservedLibrary) !== localJson,
            spaceOutdated: false,
            pulled: [],
            removed: [],
            dropped: [],
            overflow: true,
            overflowTotal: next.length,
            overflowLimit: exports.LIBRARY_MAX_SKILLS,
        };
    }
    const capped = next.slice().sort((left, right) => left.id.localeCompare(right.id));
    const mergedLibrary = { version: exports.LIBRARY_VERSION, skills: capped };
    pruneHistoryBudget(mergedLibrary);
    const spaceCandidateLibrary = localUnsafeIds
        ? { version: exports.LIBRARY_VERSION, skills: capped.filter(skill => !localUnsafeIds.has(skill.id)) }
        : mergedLibrary;
    const nextDoc = buildSpaceDocument(spaceCandidateLibrary, tombstones, deviceId, now);
    const emptyRemote = !remote && spaceCandidateLibrary.skills.length === 0 && nextDoc.deleted.length === 0 && !(nextDoc.sharedPurged && nextDoc.sharedPurged.length > 0);
    // Ignore expired remote tombstones when checking spaceOutdated so clock skew near the
    // 30-day TTL boundary can never trigger a ping-pong rewrite loop between devices.
    const spaceOutdated = !emptyRemote && (!remote || spaceDocumentSignature(nextDoc, cutoff) !== spaceDocumentSignature(remote, cutoff));
    return {
        library: mergedLibrary,
        tombstones,
        localChanged: JSON.stringify(mergedLibrary) !== localJson,
        spaceOutdated,
        pulled,
        removed,
        dropped: [],
        overflow: false,
        overflowTotal: capped.length,
        overflowLimit: exports.LIBRARY_MAX_SKILLS,
    };
}
/** Tombstones of skills missing from the local library but present in the remote document. */
function collectRemoteTombstones(remote) {
    const tombstones = new Map();
    for (const item of remote.deleted)
        tombstones.set(item.id, Math.max(item.at, tombstones.get(item.id) ?? 0));
    return tombstones;
}
