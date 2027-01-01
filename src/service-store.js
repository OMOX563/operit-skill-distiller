"use strict";
/**
 * Device-local preference storage (`skill-distiller.preferences.json`):
 * opens state & library, pre-scrubs legacy records before truncation so no
 * old plaintext or partially-masked auth header survives, and persists changes
 * idempotently.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.open = open;
exports.requireLibrary = requireLibrary;
exports.persistIfChanged = persistIfChanged;
exports.persistLibraryLocalOnly = persistLibraryLocalOnly;
exports.persistLibraryIfChanged = persistLibraryIfChanged;
exports.setJobError = setJobError;
exports.syncLibraryFromSpace = syncLibraryFromSpace;
const model_js_1 = require("./model.js");
const lint_js_1 = require("./lint.js");
const logger_js_1 = require("./logger.js");
const runtime_js_1 = require("./service-runtime.js");
const sync_js_1 = require("./service-sync.js");
const REDACTED_SKILL_ID = "redacted_skill";
function scrubRawSavedState(saved) {
    if (saved === null || typeof saved !== "object" || Array.isArray(saved))
        return { value: saved, dirty: false };
    let dirty = false;
    let nextSaved = saved;
    const rawJobs = Array.isArray(saved.jobs) ? saved.jobs : null;
    if (rawJobs) {
        const jobs = rawJobs.map(item => {
            if (item === null || typeof item !== "object" || Array.isArray(item))
                return item;
            const next = { ...item };
            for (const field of ["title", "error", "result", "evidence"]) {
                if (typeof next[field] === "string") {
                    const clean = (0, lint_js_1.redactSecrets)(next[field]);
                    if (clean !== next[field]) {
                        next[field] = clean;
                        dirty = true;
                    }
                }
            }
            if (Array.isArray(next.usedSkills)) {
                let usedDirty = false;
                const scrubbedUsed = next.usedSkills.map(id => {
                    if (typeof id === "string" && (0, lint_js_1.isSensitiveSkillId)(id)) {
                        usedDirty = true;
                        return REDACTED_SKILL_ID;
                    }
                    return id;
                });
                if (usedDirty) {
                    next.usedSkills = scrubbedUsed;
                    dirty = true;
                }
            }
            if (next.skill !== null && typeof next.skill === "object" && !Array.isArray(next.skill)) {
                let skillObj = next.skill;
                let skillDirty = false;
                if (typeof skillObj.id === "string" && (0, lint_js_1.isSensitiveSkillId)(skillObj.id)) {
                    skillObj = { ...skillObj, id: REDACTED_SKILL_ID };
                    skillDirty = true;
                }
                if (typeof skillObj.description === "string") {
                    const cleanDesc = (0, lint_js_1.redactSecrets)(skillObj.description);
                    if (cleanDesc !== skillObj.description) {
                        skillObj = { ...skillObj, description: cleanDesc };
                        skillDirty = true;
                    }
                }
                if (skillDirty) {
                    next.skill = skillObj;
                    dirty = true;
                }
            }
            if (Array.isArray(next.skills)) {
                let skillsDirty = false;
                const scrubbedSkills = next.skills.map(entry => {
                    if (entry !== null && typeof entry === "object" && !Array.isArray(entry)) {
                        let outEntry = entry;
                        let entryDirty = false;
                        if (typeof outEntry.id === "string" && (0, lint_js_1.isSensitiveSkillId)(outEntry.id)) {
                            outEntry = { ...outEntry, id: REDACTED_SKILL_ID };
                            entryDirty = true;
                        }
                        if (typeof outEntry.description === "string") {
                            const cleanDesc = (0, lint_js_1.redactSecrets)(outEntry.description);
                            if (cleanDesc !== outEntry.description) {
                                outEntry = { ...outEntry, description: cleanDesc };
                                entryDirty = true;
                            }
                        }
                        if (entryDirty) {
                            skillsDirty = true;
                            return outEntry;
                        }
                    }
                    return entry;
                });
                if (skillsDirty) {
                    next.skills = scrubbedSkills;
                    dirty = true;
                }
            }
            return next;
        });
        if (dirty)
            nextSaved = { ...nextSaved, jobs };
    }
    for (const field of ["pendingTombstones", "pendingSharedPurges"]) {
        if (Array.isArray(nextSaved[field])) {
            let tombDirty = false;
            const migrated = nextSaved[field].map(entry => {
                if (entry && typeof entry === "object" && !Array.isArray(entry) && typeof entry.id === "string" && (0, lint_js_1.isSensitiveSkillId)(entry.id)) {
                    tombDirty = true;
                    return entry.scope === "remote"
                        ? { idHash: (0, model_js_1.tombstoneHashFor)(entry.id), at: entry.at, scope: "remote" }
                        : { idHash: (0, model_js_1.tombstoneHashFor)(entry.id), at: entry.at };
                }
                return entry;
            });
            if (tombDirty) {
                nextSaved = { ...nextSaved, [field]: migrated };
                dirty = true;
            }
        }
    }
    return { value: nextSaved, dirty };
}
function scrubRawSavedLibrary(saved) {
    if (saved === null || typeof saved !== "object" || Array.isArray(saved))
        return { value: saved, dirty: false };
    const rawSkills = Array.isArray(saved.skills) ? saved.skills : null;
    if (!rawSkills)
        return { value: saved, dirty: false };
    let dirty = false;
    const skills = rawSkills.map(item => {
        if (item === null || typeof item !== "object" || Array.isArray(item))
            return item;
        if (typeof item.sourceTitle === "string" && item.sourceTitle) {
            const clean = (0, lint_js_1.redactSecrets)(item.sourceTitle);
            if (clean !== item.sourceTitle) {
                dirty = true;
                return { ...item, sourceTitle: clean };
            }
        }
        return item;
    });
    return { value: dirty ? { ...saved, skills } : saved, dirty };
}
async function open(options = {}) {
    if (runtime_js_1.ctx.state)
        return runtime_js_1.ctx.state;
    runtime_js_1.ctx.store = await Tools.Storage.dataStore.open({
        path: `${ToolPkg.getLocalDataDir()}/skill-distiller.preferences.json`,
    });
    const snapshot = await runtime_js_1.ctx.store.data();
    const saved = snapshot.get("state");
    const preScrub = scrubRawSavedState(saved);
    const loadedState = saved === undefined ? (0, model_js_1.emptyState)() : (0, model_js_1.normalizeState)(preScrub.value);
    const baselineStateJson = saved === undefined
        ? null
        : (preScrub.dirty ? JSON.stringify((0, model_js_1.normalizeState)(saved)) : JSON.stringify(loadedState));
    const rawSavedStateJson = preScrub.dirty && saved !== undefined ? JSON.stringify(saved) : null;
    runtime_js_1.ctx.state = loadedState;
    const savedLibrary = snapshot.get("library");
    const preScrubLib = scrubRawSavedLibrary(savedLibrary);
    runtime_js_1.ctx.library = savedLibrary === undefined ? (0, model_js_1.emptyLibrary)() : (0, model_js_1.normalizeLibrary)(preScrubLib.value);
    const baselineLibraryJson = savedLibrary === undefined
        ? null
        : (preScrubLib.dirty ? JSON.stringify((0, model_js_1.normalizeLibrary)(savedLibrary)) : JSON.stringify(runtime_js_1.ctx.library));
    const rawSavedLibraryJson = preScrubLib.dirty && savedLibrary !== undefined ? JSON.stringify(savedLibrary) : null;
    runtime_js_1.ctx.lastSpacePushedSig = null;
    runtime_js_1.ctx.lastKnownSpaceSkillIds = null;
    runtime_js_1.ctx.spaceOverflowDropped = [];
    runtime_js_1.ctx.spaceTombstones = new Map();
    let postScrubDirty = false;
    const loadPendingList = (items, forceScope) => {
        if (!Array.isArray(items))
            return;
        const cutoff = Date.now() - model_js_1.SPACE_TOMBSTONE_TTL_MS;
        for (const item of items) {
            if (!item || typeof item.at !== "number" || item.at < cutoff)
                continue;
            const scope = forceScope || (item.scope === "remote" ? "remote" : "all");
            if ((0, model_js_1.isTombstoneHash)(item.idHash)) {
                (0, model_js_1.setTombstone)(runtime_js_1.ctx.spaceTombstones, item.idHash, item.at, scope);
            }
            else if (typeof item.id === "string" && (0, model_js_1.isValidSkillId)(item.id)) {
                if ((0, lint_js_1.isSensitiveSkillId)(item.id)) {
                    const hashed = (0, model_js_1.tombstoneHashFor)(item.id);
                    (0, model_js_1.setTombstone)(runtime_js_1.ctx.spaceTombstones, hashed, item.at, scope);
                    postScrubDirty = true;
                }
                else {
                    (0, model_js_1.setTombstone)(runtime_js_1.ctx.spaceTombstones, item.id, item.at, scope);
                }
            }
        }
    };
    loadPendingList(loadedState.pendingTombstones, "");
    loadPendingList(loadedState.pendingSharedPurges, "remote");
    runtime_js_1.ctx.catalogLogged = false;
    await (0, runtime_js_1.ensureDeviceContext)();
    for (const job of loadedState.jobs) {
        if (typeof job.title === "string") {
            const cleanTitle = (0, model_js_1.sanitizeTitle)((0, lint_js_1.redactSecrets)(job.title));
            if (cleanTitle !== job.title) {
                job.title = cleanTitle;
                postScrubDirty = true;
            }
        }
        const boundedFields = [
            ["error", model_js_1.MAX_ERROR_CHARS],
            ["result", model_js_1.MAX_RESULT_CHARS],
            ["evidence", model_js_1.MAX_EVIDENCE_CHARS],
        ];
        for (const [field, limit] of boundedFields) {
            const raw = job[field];
            if (typeof raw === "string") {
                const clean = (0, model_js_1.truncateText)((0, lint_js_1.redactSecrets)(raw), limit);
                if (clean !== raw) {
                    job[field] = clean;
                    postScrubDirty = true;
                }
            }
        }
        if (Array.isArray(job.usedSkills)) {
            for (let index = 0; index < job.usedSkills.length; index++) {
                if ((0, lint_js_1.isSensitiveSkillId)(job.usedSkills[index])) {
                    job.usedSkills[index] = REDACTED_SKILL_ID;
                    postScrubDirty = true;
                }
            }
        }
        if (job.skill) {
            if (typeof job.skill.id === "string" && (0, lint_js_1.isSensitiveSkillId)(job.skill.id)) {
                job.skill = { ...job.skill, id: REDACTED_SKILL_ID };
                postScrubDirty = true;
            }
            if (typeof job.skill.description === "string") {
                const cleanDesc = (0, lint_js_1.redactSecrets)(job.skill.description);
                if (cleanDesc !== job.skill.description) {
                    job.skill = { ...job.skill, description: cleanDesc };
                    postScrubDirty = true;
                }
            }
        }
        if (Array.isArray(job.skills)) {
            for (let index = 0; index < job.skills.length; index++) {
                const entry = job.skills[index];
                if (!entry)
                    continue;
                let nextEntry = entry;
                let entryDirty = false;
                if (typeof nextEntry.id === "string" && (0, lint_js_1.isSensitiveSkillId)(nextEntry.id)) {
                    nextEntry = { ...nextEntry, id: REDACTED_SKILL_ID };
                    entryDirty = true;
                }
                if (typeof nextEntry.description === "string") {
                    const cleanDesc = (0, lint_js_1.redactSecrets)(nextEntry.description);
                    if (cleanDesc !== nextEntry.description) {
                        nextEntry = { ...nextEntry, description: cleanDesc };
                        entryDirty = true;
                    }
                }
                if (entryDirty) {
                    job.skills[index] = nextEntry;
                    postScrubDirty = true;
                }
            }
        }
    }
    let postScrubLibDirty = false;
    for (const skill of runtime_js_1.ctx.library.skills) {
        if (typeof skill.sourceTitle === "string" && skill.sourceTitle) {
            const cleanSourceTitle = (0, model_js_1.sanitizeTitle)((0, lint_js_1.redactSecrets)(skill.sourceTitle));
            if (cleanSourceTitle !== skill.sourceTitle) {
                skill.sourceTitle = cleanSourceTitle;
                postScrubLibDirty = true;
            }
        }
    }
    if (!loadedState.deviceId) {
        loadedState.deviceId = (0, model_js_1.truncateText)(runtime_js_1.ctx.probedDeviceId || `device-${Math.random().toString(36).slice(2, 10)}`, 64);
        postScrubDirty = true;
    }
    const finalStateJson = JSON.stringify(loadedState);
    const stateDirty = postScrubDirty
        || (baselineStateJson !== null && finalStateJson !== baselineStateJson)
        || (preScrub.dirty && rawSavedStateJson !== null && rawSavedStateJson !== finalStateJson);
    runtime_js_1.ctx.lastSavedJson = stateDirty ? null : finalStateJson;
    const finalLibraryJson = JSON.stringify(runtime_js_1.ctx.library);
    const libraryDirty = postScrubLibDirty
        || (baselineLibraryJson !== null && finalLibraryJson !== baselineLibraryJson)
        || (preScrubLib.dirty && rawSavedLibraryJson !== null && rawSavedLibraryJson !== finalLibraryJson);
    runtime_js_1.ctx.lastSavedLibraryJson = libraryDirty ? null : finalLibraryJson;
    (0, logger_js_1.logInfo)("store", "opened", {
        jobs: loadedState.jobs.length,
        ignoredChats: loadedState.ignoreChatIds.length,
        librarySkills: runtime_js_1.ctx.library.skills.length,
        platform: (0, runtime_js_1.getCurrentPlatform)(),
    });
    if (stateDirty)
        await persistIfChanged();
    if (libraryDirty) {
        // Persist cleaned library locally first; never push to Space before runSpaceSync()
        // reads the remote file and initializes the unexpected-delete guard.
        const libJson = JSON.stringify(runtime_js_1.ctx.library);
        await runtime_js_1.ctx.store.edit(preferences => {
            preferences.set("library", runtime_js_1.ctx.library);
        });
        runtime_js_1.ctx.lastSavedLibraryJson = libJson;
        runtime_js_1.ctx.catalogLogged = false;
        (0, logger_js_1.logInfo)("store", "wrote", { key: "library", skills: runtime_js_1.ctx.library.skills.length, bytes: libJson.length });
    }
    if (!options.skipSpaceSync)
        await (0, sync_js_1.runSpaceSync)(options.skipSpacePush ? { skipPush: true } : undefined);
    return loadedState;
}
function requireLibrary() {
    if (!runtime_js_1.ctx.library)
        throw new Error("skill distiller library is not open");
    return runtime_js_1.ctx.library;
}
/** Writes state only when its serialized JSON changed. */
async function persistIfChanged() {
    if (!runtime_js_1.ctx.store || !runtime_js_1.ctx.state)
        throw new Error("skill distiller state is not open");
    const json = JSON.stringify(runtime_js_1.ctx.state);
    if (json === runtime_js_1.ctx.lastSavedJson)
        return;
    await runtime_js_1.ctx.store.edit(preferences => {
        preferences.set("state", runtime_js_1.ctx.state);
    });
    runtime_js_1.ctx.lastSavedJson = json;
    (0, logger_js_1.logInfo)("store", "wrote", { key: "state", jobs: runtime_js_1.ctx.state.jobs.length, bytes: json.length });
}
/** Persists the library to device-local DataStore only (never touches Space; used for local usage stats). */
async function persistLibraryLocalOnly() {
    if (!runtime_js_1.ctx.store || !runtime_js_1.ctx.library)
        throw new Error("skill distiller library is not open");
    const json = JSON.stringify(runtime_js_1.ctx.library);
    if (json === runtime_js_1.ctx.lastSavedLibraryJson)
        return;
    await runtime_js_1.ctx.store.edit(preferences => {
        preferences.set("library", runtime_js_1.ctx.library);
    });
    runtime_js_1.ctx.lastSavedLibraryJson = json;
    runtime_js_1.ctx.catalogLogged = false;
    (0, logger_js_1.logInfo)("store", "wrote", { key: "library", skills: runtime_js_1.ctx.library.skills.length, bytes: json.length });
}
/** Persists the library locally (when changed) and mirrors content changes to the Space file. */
async function persistLibraryIfChanged() {
    await persistLibraryLocalOnly();
    await (0, sync_js_1.pushSpaceIfChanged)();
}
/** Records a redacted failure reason only when its text changed. */
function setJobError(job, message, now) {
    const next = (0, model_js_1.truncateText)((0, lint_js_1.redactSecrets)(message), model_js_1.MAX_ERROR_CHARS);
    if (job.error === next)
        return;
    job.error = next;
    job.updatedAt = now;
}
const FOREGROUND_SYNC_MIN_GAP_MS = 3000;
/** Manual/foreground sync trigger (also called by the app lifecycle hook). */
function syncLibraryFromSpace() {
    return (0, runtime_js_1.serial)(async () => {
        const wasOpen = runtime_js_1.ctx.state !== null;
        await open();
        // open() already runs runSpaceSync() on cold start; avoid back-to-back double sync
        // and ignore rapid foreground bursts (< 3s) to keep Space I/O quiet.
        if (wasOpen && Date.now() - runtime_js_1.ctx.lastSpaceSyncAt >= FOREGROUND_SYNC_MIN_GAP_MS)
            await (0, sync_js_1.runSpaceSync)();
        const syncState = (0, sync_js_1.getSpaceSyncStatus)();
        if (syncState.paused) {
            return { ok: false, paused: true, warning: syncState.message, sync: syncState, skills: requireLibrary().skills.length };
        }
        if (Array.isArray(syncState.unsafeSkills) && syncState.unsafeSkills.length > 0) {
            return { ok: true, warning: syncState.unsafeMessage, unsafeSkills: syncState.unsafeSkills, sync: syncState, skills: requireLibrary().skills.length };
        }
        return { ok: true, skills: requireLibrary().skills.length };
    });
}
