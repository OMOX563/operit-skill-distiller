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
    if (Array.isArray(input.pendingTombstones)) {
        const list = [];
        const seen = new Set();
        for (const item of input.pendingTombstones) {
            if (item === null || typeof item !== "object" || Array.isArray(item))
                continue;
            const at = typeof item.at === "number" && Number.isFinite(item.at) ? Math.max(0, item.at) : 0;
            if (at <= 0)
                continue;
            const idHash = typeof item.idHash === "string" ? item.idHash.trim() : "";
            const id = typeof item.id === "string" ? item.id.trim() : "";
            if (isTombstoneHash(idHash)) {
                if (seen.has(idHash))
                    continue;
                seen.add(idHash);
                list.push({ idHash, at });
            }
            else if (isValidSkillId(id)) {
                if (seen.has(id))
                    continue;
                seen.add(id);
                list.push({ id, at });
            }
            if (list.length >= exports.MAX_SPACE_TOMBSTONES)
                break;
        }
        if (list.length > 0)
            state.pendingTombstones = list;
    }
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
    if (/^[A-Za-z0-9._-]+$/.test(clean) && !/^(?:true|false|null|yes|no|on|off|~)$/i.test(clean))
        return clean;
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
function unquoteYaml(raw) {
    const trimmed = raw.trim();
    if (trimmed.length >= 2 && trimmed[0] === '"' && trimmed[trimmed.length - 1] === '"') {
        try {
            return JSON.parse(trimmed);
        }
        catch {
            return trimmed.slice(1, -1);
        }
    }
    if (trimmed.length >= 2 && trimmed[0] === "'" && trimmed[trimmed.length - 1] === "'") {
        return trimmed.slice(1, -1).replace(/''/g, "'");
    }
    return trimmed;
}
function parseYamlInlineList(raw) {
    const inner = raw.trim().slice(1, -1).trim();
    if (!inner)
        return [];
    const items = [];
    let current = "";
    let quote = "";
    for (let i = 0; i < inner.length; i++) {
        const ch = inner[i];
        if (quote) {
            if (ch === "\\" && quote === '"' && i + 1 < inner.length) {
                current += ch + inner[i + 1];
                i += 1;
                continue;
            }
            if (ch === quote)
                quote = "";
            current += ch;
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            current += ch;
            continue;
        }
        if (ch === ",") {
            const val = unquoteYaml(current);
            if (val)
                items.push(val);
            current = "";
            continue;
        }
        current += ch;
    }
    const tail = unquoteYaml(current);
    if (tail)
        items.push(tail);
    return items;
}
function foldYamlLines(lines) {
    const out = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (i === 0) {
            out.push(line);
            continue;
        }
        const prev = lines[i - 1];
        if (line === "") {
            out.push("\n");
        }
        else if (prev === "") {
            out.push(line);
        }
        else {
            out.push(" " + line);
        }
    }
    return out.join("").replace(/\n{2,}/g, "\n").trim();
}
function isClosedQuotedScalar(raw) {
    if (raw.length < 2)
        return false;
    const q = raw[0];
    if (q === '"') {
        if (raw[raw.length - 1] !== '"')
            return false;
        let bs = 0;
        for (let i = raw.length - 2; i >= 1 && raw[i] === "\\"; i--)
            bs += 1;
        return bs % 2 === 0;
    }
    if (q === "'") {
        if (raw[raw.length - 1] !== "'")
            return false;
        let sq = 0;
        for (let i = raw.length - 2; i >= 1 && raw[i] === "'"; i--)
            sq += 1;
        return sq % 2 === 0;
    }
    return false;
}
/**
 * Parses a standard YAML-frontmatter SKILL.md document into librarySave input.
 * Supports standard YAML multiline scalars (block `|`/`>` with chomping, indented
 * continuation lines, and multiline quoted scalars) and fails closed with a clear
 * error when encountering unparseable or unsupported YAML syntax.
 */
function parseSkillMarkdown(raw) {
    if (typeof raw !== "string" || !raw.trim())
        return { error: "markdown 不能为空" };
    if (raw.length > 50000)
        return { error: "markdown 体积过大（上限 50000 字符）" };
    const normalized = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
    const match = normalized.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n([\s\S]*))?$/);
    if (!match)
        return { error: "缺少标准 YAML frontmatter（需以 --- 包裹 name 与 description）" };
    const headerLines = match[1].split("\n");
    const body = (match[2] ?? "").trim();
    const fields = {};
    const LIST_KEYS = new Set(["tags", "triggers", "platforms", "requires_tools", "requirestools"]);
    for (let i = 0; i < headerLines.length; i++) {
        const rawLine = headerLines[i].replace(/\s+$/, "");
        if (!rawLine.trim() || rawLine.trim().startsWith("#"))
            continue;
        if (/^\s/.test(rawLine)) {
            return { error: `frontmatter 格式无法解析：第 ${i + 1} 行存在意外缩进` };
        }
        const kv = rawLine.match(/^([A-Za-z0-9_-]+)[ \t]*:[ \t]*(.*)$/);
        if (!kv) {
            return { error: `frontmatter 格式无法解析：第 ${i + 1} 行不是有效的 key: value 字段` };
        }
        const key = kv[1].trim().toLowerCase();
        const valRaw = kv[2].trim();
        // Reject unsupported YAML tags, anchors, aliases, or inline mappings.
        if (/^(?:![A-Za-z0-9_!-]*|&[A-Za-z0-9_-]+|\*[A-Za-z0-9_-]+)(?:\s|$)/.test(valRaw)) {
            return { error: `frontmatter 包含暂不支持的 YAML 语法（字段 ${key}）` };
        }
        if (valRaw.startsWith("{")) {
            return { error: `frontmatter 包含暂不支持的 YAML 映射格式（字段 ${key}），请改用字符串或列表` };
        }
        // 1. Standard YAML block scalar (`|`, `|-`, `|+`, `>`, `>-`, `>+`, optional indent digit).
        const blockHeader = valRaw.match(/^([|>])([1-9])?([+-])?(?:[ \t]+#.*)?$/);
        if (blockHeader) {
            const style = blockHeader[1];
            const chomp = blockHeader[3] || "";
            const explicitIndent = blockHeader[2] ? Number(blockHeader[2]) : 0;
            const rawBlock = [];
            let detectedIndent = explicitIndent;
            while (i + 1 < headerLines.length) {
                const nextRaw = headerLines[i + 1].replace(/\s+$/, "");
                if (!nextRaw.trim()) {
                    rawBlock.push("");
                    i += 1;
                    continue;
                }
                const indentMatch = nextRaw.match(/^([ \t]+)/);
                if (!indentMatch)
                    break;
                if (indentMatch[1].includes("\t")) {
                    return { error: `frontmatter 格式无法解析：第 ${i + 2} 行块文本使用了 Tab 缩进，请改用空格` };
                }
                const indentLen = indentMatch[1].length;
                if (detectedIndent === 0)
                    detectedIndent = indentLen;
                if (indentLen < detectedIndent)
                    break;
                rawBlock.push(nextRaw.slice(detectedIndent));
                i += 1;
            }
            while (rawBlock.length > 0 && rawBlock[rawBlock.length - 1] === "" && chomp !== "+")
                rawBlock.pop();
            const joined = style === ">" ? foldYamlLines(rawBlock) : rawBlock.join("\n").trim();
            fields[key] = joined;
            continue;
        }
        // Malformed block indicator (e.g. `|invalid` or `>>`).
        if (/^[|>]/.test(valRaw)) {
            return { error: `frontmatter 块标量格式无法解析（字段 ${key}：${valRaw}）` };
        }
        // 2. Inline list (`[a, b]`) — must be properly closed.
        if (valRaw.startsWith("[")) {
            let combined = valRaw;
            while (!combined.endsWith("]") && i + 1 < headerLines.length) {
                const nextRaw = headerLines[i + 1].replace(/\s+$/, "");
                if (!nextRaw.trim()) {
                    i += 1;
                    continue;
                }
                if (!/^\s+/.test(nextRaw))
                    break;
                combined += " " + nextRaw.trim();
                i += 1;
            }
            if (!combined.endsWith("]")) {
                return { error: `frontmatter 列表未闭合（字段 ${key}）` };
            }
            fields[key] = parseYamlInlineList(combined);
            continue;
        }
        // 3. Single- or multi-line quoted scalar (`"..."` or `'...'`).
        if (valRaw.startsWith('"') || valRaw.startsWith("'")) {
            let combined = valRaw;
            while (!isClosedQuotedScalar(combined) && i + 1 < headerLines.length) {
                const nextRaw = headerLines[i + 1].replace(/\s+$/, "");
                if (!nextRaw.trim()) {
                    combined += "\n";
                    i += 1;
                    continue;
                }
                if (!/^\s+/.test(nextRaw))
                    break;
                combined += " " + nextRaw.trim();
                i += 1;
            }
            if (!isClosedQuotedScalar(combined)) {
                return { error: `frontmatter 引号未闭合（字段 ${key}）` };
            }
            fields[key] = unquoteYaml(combined);
            continue;
        }
        // 4. Empty value on key line -> indented YAML list (`- item`) OR indented multiline plain scalar.
        if (!valRaw) {
            const indentedLines = [];
            let hasListItems = false;
            let hasPlainLines = false;
            while (i + 1 < headerLines.length) {
                const nextRaw = headerLines[i + 1].replace(/\s+$/, "");
                if (!nextRaw.trim() || nextRaw.trim().startsWith("#")) {
                    i += 1;
                    continue;
                }
                if (!/^[ \t]+/.test(nextRaw))
                    break;
                const listItem = nextRaw.match(/^[ \t]+-[ \t]+(.*)$/);
                if (listItem) {
                    hasListItems = true;
                    indentedLines.push(unquoteYaml(listItem[1]));
                }
                else {
                    // Nested `subkey: val` mapping inside a scalar/list field is unsupported: fail closed!
                    if (/^[ \t]+[A-Za-z0-9_-]+[ \t]*:/.test(nextRaw) && !LIST_KEYS.has(key)) {
                        return { error: `frontmatter 不支持嵌套映射格式（字段 ${key} 第 ${i + 2} 行）` };
                    }
                    hasPlainLines = true;
                    indentedLines.push(nextRaw.trim());
                }
                i += 1;
            }
            if (hasListItems && hasPlainLines) {
                return { error: `frontmatter 列表与普通文本混排无法解析（字段 ${key}）` };
            }
            if (hasListItems) {
                fields[key] = indentedLines.filter(Boolean);
            }
            else if (hasPlainLines) {
                if (LIST_KEYS.has(key)) {
                    return { error: `frontmatter 列表字段 ${key} 格式无法解析（请使用 - item 或 [a, b]）` };
                }
                fields[key] = indentedLines.join(" ").trim();
            }
            else {
                fields[key] = LIST_KEYS.has(key) ? [] : "";
            }
            continue;
        }
        // 5. Plain scalar on key line, optionally followed by indented continuation lines.
        const plainLines = [valRaw];
        while (i + 1 < headerLines.length) {
            const nextRaw = headerLines[i + 1].replace(/\s+$/, "");
            if (!nextRaw.trim()) {
                i += 1;
                continue;
            }
            if (!/^[ \t]+/.test(nextRaw))
                break;
            if (/^[ \t]+-[ \t]+/.test(nextRaw) || /^[ \t]+[A-Za-z0-9_-]+[ \t]*:/.test(nextRaw)) {
                return { error: `frontmatter 格式无法解析（字段 ${key} 第 ${i + 2} 行包含意外的列表或子字段）` };
            }
            plainLines.push(nextRaw.trim());
            i += 1;
        }
        fields[key] = plainLines.join(" ").trim();
    }
    const name = typeof fields.name === "string" ? fields.name.trim() : "";
    const description = typeof fields.description === "string" ? fields.description.trim() : "";
    if (!name)
        return { error: "frontmatter 缺少 name" };
    if (!description)
        return { error: "frontmatter 缺少 description" };
    if (!body)
        return { error: "SKILL.md 正文不能为空" };
    return {
        name,
        description,
        content: body,
        category: typeof fields.category === "string" ? fields.category : undefined,
        tags: fields.tags,
        triggers: fields.triggers,
        platforms: fields.platforms,
        requiresTools: fields.requires_tools ?? fields.requirestools,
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
function lookupTombstone(tombstones, skillId) {
    if (!tombstones || typeof skillId !== "string" || !skillId)
        return undefined;
    const direct = tombstones.get(skillId);
    const hashed = tombstones.get(tombstoneHashFor(skillId));
    if (direct === undefined)
        return hashed;
    if (hashed === undefined)
        return direct;
    return Math.max(direct, hashed);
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
    return deleted.slice().sort((left, right) => right.at - left.at || tombstoneEntryKey(left).localeCompare(tombstoneEntryKey(right)));
}
/** Builds the canonical space document for the current library + tombstones. */
function buildSpaceDocument(library, tombstones, deviceId, now) {
    const cutoff = now - exports.SPACE_TOMBSTONE_TTL_MS;
    const deleted = sortTombstones(Array.from(tombstones.entries())
        .filter(([key, at]) => Number.isFinite(at) && at >= cutoff && (isTombstoneHash(key) || isValidSkillId(key)))
        .map(([key, at]) => (isTombstoneHash(key) ? { idHash: key, at } : { id: key, at }))).slice(0, exports.MAX_SPACE_TOMBSTONES);
    const skills = library.skills.slice().sort((left, right) => left.id.localeCompare(right.id)).map(stripSkillUsage);
    return { version: exports.LIBRARY_SPACE_VERSION, updatedAt: now, deviceId: sanitizeTitle(deviceId).replace(/\s+/g, "_") || "device", deleted, skills };
}
/** Content signature used to decide whether the space file needs rewriting. */
function spaceDocumentSignature(doc, minTombstoneAt = 0) {
    const deleted = sortTombstones(doc.deleted)
        .filter(item => item.at >= minTombstoneAt)
        .map(item => (isTombstoneHash(item.idHash) ? { idHash: item.idHash, at: item.at } : { id: item.id, at: item.at }));
    const skills = doc.skills
        .slice()
        .sort((left, right) => left.id.localeCompare(right.id))
        .map(skill => ({
            ...skill,
            files: Array.isArray(skill.files) ? skill.files.slice().sort((a, b) => a.path.localeCompare(b.path)) : [],
        }));
    return JSON.stringify({ deleted, skills });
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
    const rawDeleted = Array.isArray(input.deleted) ? input.deleted : [];
    for (const item of rawDeleted) {
        if (item === null || typeof item !== "object")
            continue;
        const record = item;
        if (typeof record.at !== "number" || !Number.isFinite(record.at))
            continue;
        const at = Math.max(0, record.at);
        if (isTombstoneHash(record.idHash)) {
            deleted.push({ idHash: record.idHash, at });
        }
        else if (isValidSkillId(record.id)) {
            deleted.push({ id: record.id, at });
        }
    }
    const skills = library.skills.map(stripSkillUsage);
    return {
        version: exports.LIBRARY_SPACE_VERSION,
        updatedAt: typeof input.updatedAt === "number" && Number.isFinite(input.updatedAt) ? input.updatedAt : 0,
        deviceId: typeof input.deviceId === "string" ? input.deviceId : "",
        deleted: sortTombstones(deleted).slice(0, exports.MAX_SPACE_TOMBSTONES),
        skills,
    };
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
 * - tombstones (plain or hashed) newer than or equal to a skill's updatedAt delete it;
 * - usage stats always stay from the local copy (never synced).
 */
function mergeSpaceLibrary(local, remote, deviceId, now, pendingTombstones) {
    const localJson = JSON.stringify(local);
    const tombstones = new Map();
    if (remote) {
        for (const item of remote.deleted) {
            const key = tombstoneEntryKey(item);
            if (key)
                tombstones.set(key, Math.max(item.at, tombstones.get(key) ?? 0));
        }
    }
    // Local tombstones not yet accepted by the shared file (offline delete / failed push)
    // must survive the merge, otherwise the remote copy would resurrect the deleted skill.
    if (pendingTombstones) {
        for (const [key, at] of pendingTombstones) {
            if (!Number.isFinite(at) || (!isTombstoneHash(key) && !isValidSkillId(key)))
                continue;
            tombstones.set(key, Math.max(at, tombstones.get(key) ?? 0));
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
        const localSpace = localSkill ? stripSkillUsage(localSkill) : null;
        let chosen;
        if (localSpace && remoteSkill) {
            chosen = compareSpaceSkill(localSpace, remoteSkill) > 0 ? localSpace : remoteSkill;
        }
        else if (localSpace) {
            chosen = localSpace;
        }
        else {
            chosen = remoteSkill;
        }
        const tombstone = lookupTombstone(tombstones, id);
        if (tombstone !== undefined && tombstone >= chosen.updatedAt) {
            if (localSkill)
                removed.push(id);
            continue;
        }
        if (tombstone !== undefined && chosen.updatedAt > tombstone) {
            tombstones.delete(id);
            tombstones.delete(tombstoneHashFor(id));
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
    for (const [id, at] of Array.from(tombstones.entries())) {
        if (!Number.isFinite(at) || at < cutoff)
            tombstones.delete(id);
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
    const nextDoc = buildSpaceDocument(mergedLibrary, tombstones, deviceId, now);
    const emptyRemote = !remote && capped.length === 0 && nextDoc.deleted.length === 0;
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
