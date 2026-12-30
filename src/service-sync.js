"use strict";
/**
 * Cross-device library synchronization via `<ToolPkg.getSpaceDataDir()>/skill-library.json`.
 * Merges last-writer-wins per skill, propagates deletes via 30-day tombstones,
 * keeps usage stats local, guards against unexpected deletes, and falls back to
 * local-only writes when the shared file cannot be read or parsed.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.spaceFilePath = spaceFilePath;
exports.getSpaceSyncStatus = getSpaceSyncStatus;
exports.pushSpaceIfChanged = pushSpaceIfChanged;
exports.runSpaceSync = runSpaceSync;
exports.refreshSpaceIfStale = refreshSpaceIfStale;
const model_js_1 = require("./model.js");
const lint_js_1 = require("./lint.js");
const logger_js_1 = require("./logger.js");
const runtime_js_1 = require("./service-runtime.js");
const SPACE_SYNC_TTL_MS = 15000;
const SPACE_FILE_NAME = "skill-library.json";
const AUTO_PUSH_WINDOW_MS = 10000;
const AUTO_PUSH_BURST_LIMIT = 5;
const AUTO_PUSH_COOLDOWN_MS = 60000;
function syncPendingTombstonesToState(now) {
    if (!runtime_js_1.ctx.state)
        return;
    const cutoff = now - model_js_1.SPACE_TOMBSTONE_TTL_MS;
    const list = Array.from(runtime_js_1.ctx.spaceTombstones.entries())
        .filter(([, at]) => Number.isFinite(at) && at >= cutoff)
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
        .slice(0, model_js_1.MAX_SPACE_TOMBSTONES)
        .map(([id, at]) => ({ id, at }));
    if (list.length > 0)
        runtime_js_1.ctx.state.pendingTombstones = list;
    else
        delete runtime_js_1.ctx.state.pendingTombstones;
}
async function persistStateTombstones(now) {
    if (!runtime_js_1.ctx.store || !runtime_js_1.ctx.state)
        return;
    syncPendingTombstonesToState(now);
    const json = JSON.stringify(runtime_js_1.ctx.state);
    if (json === runtime_js_1.ctx.lastSavedJson)
        return;
    await runtime_js_1.ctx.store.edit(preferences => {
        preferences.set("state", runtime_js_1.ctx.state);
    });
    runtime_js_1.ctx.lastSavedJson = json;
}
/** Current Space sync state for UI banners and skill_distill_status. */
function getSpaceSyncStatus() {
    if (runtime_js_1.ctx.spaceOverflowPaused && runtime_js_1.ctx.spaceOverflowInfo) {
        return {
            paused: true,
            reason: "overflow",
            ...runtime_js_1.ctx.spaceOverflowInfo,
        };
    }
    return { paused: false };
}
async function notifySpaceOverflow(info) {
    if (runtime_js_1.ctx.spaceOverflowNotified)
        return;
    runtime_js_1.ctx.spaceOverflowNotified = true;
    const title = "技能库多设备同步已暂停";
    const msg = info.message;
    try {
        if (typeof Tools.System?.sendNotification === "function") {
            await Tools.System.sendNotification(msg, title);
            return;
        }
    }
    catch {
        /* fallback to toast below */
    }
    try {
        if (typeof Tools.System?.toast === "function")
            await Tools.System.toast(`${title}：${msg}`);
    }
    catch {
        /* notification is best-effort */
    }
}
/** Shared Space file holding the synced skill library (no usage stats). */
function spaceFilePath() {
    try {
        if (typeof ToolPkg.getSpaceDataDir !== "function")
            return null;
        const dir = ToolPkg.getSpaceDataDir();
        if (typeof dir !== "string" || !dir.trim())
            return null;
        return `${dir.replace(/[\\/]+$/, "")}/${SPACE_FILE_NAME}`;
    }
    catch (error) {
        (0, logger_js_1.logDebug)("sync", "space-dir-unavailable", { error: (0, model_js_1.errorText)(error) });
        return null;
    }
}
/** Writes the space document when its content signature differs from what the space already holds. */
async function pushSpaceIfChanged(options = {}) {
    const path = spaceFilePath();
    if (!path || !runtime_js_1.ctx.library || !runtime_js_1.ctx.state)
        return;
    if (typeof Tools.Files?.write !== "function")
        return;
    const now = Date.now();
    if (runtime_js_1.ctx.spaceReadFailed) {
        (0, logger_js_1.logDebug)("sync", "push-skipped-local-only", { reason: "space-read-failed" });
        await persistStateTombstones(now);
        return;
    }
    if (runtime_js_1.ctx.spaceOverflowPaused) {
        (0, logger_js_1.logDebug)("sync", "push-skipped-local-only", { reason: "overflow-paused" });
        await persistStateTombstones(now);
        return;
    }
    if (options.auto === true) {
        if (now < runtime_js_1.ctx.spaceAutoPushPausedUntil) {
            (0, logger_js_1.logDebug)("sync", "push-throttled", { reason: "auto-push-cooldown" });
            return;
        }
        runtime_js_1.ctx.recentAutoSpacePushes = runtime_js_1.ctx.recentAutoSpacePushes.filter(ts => now - ts < AUTO_PUSH_WINDOW_MS);
        if (runtime_js_1.ctx.recentAutoSpacePushes.length >= AUTO_PUSH_BURST_LIMIT) {
            runtime_js_1.ctx.spaceAutoPushPausedUntil = now + AUTO_PUSH_COOLDOWN_MS;
            (0, logger_js_1.logWarn)("sync", "push-throttled", {
                reason: "auto-push burst limit reached; pausing 60s to prevent sync loop",
                pushes: runtime_js_1.ctx.recentAutoSpacePushes.length,
            });
            return;
        }
    }
    const cutoff = now - model_js_1.SPACE_TOMBSTONE_TTL_MS;
    const doc = (0, model_js_1.buildSpaceDocument)(runtime_js_1.ctx.library, runtime_js_1.ctx.spaceTombstones, runtime_js_1.ctx.state.deviceId || "device", now);
    const signature = (0, model_js_1.spaceDocumentSignature)(doc, cutoff);
    if (signature === runtime_js_1.ctx.lastSpacePushedSig)
        return;
    const docIds = new Set(doc.skills.map(skill => skill.id));
    if (runtime_js_1.ctx.lastKnownSpaceSkillIds) {
        const unexpected = (0, model_js_1.findUnexpectedDeletes)(runtime_js_1.ctx.lastKnownSpaceSkillIds, docIds, runtime_js_1.ctx.spaceTombstones);
        if (unexpected.length > 0) {
            (0, logger_js_1.logWarn)("sync", "push-blocked", {
                reason: "unexpected delete without tombstone",
                missing: unexpected.slice(0, 8).join(","),
                count: unexpected.length,
            });
            return;
        }
    }
    try {
        await Tools.Files.write(path, JSON.stringify(doc));
        runtime_js_1.ctx.lastSpacePushedSig = signature;
        runtime_js_1.ctx.lastKnownSpaceSkillIds = docIds;
        runtime_js_1.ctx.spaceOverflowDropped = [];
        if (options.auto === true)
            runtime_js_1.ctx.recentAutoSpacePushes.push(now);
        await persistStateTombstones(now);
        (0, logger_js_1.logInfo)("sync", "pushed", { skills: doc.skills.length, deleted: doc.deleted.length, bytes: signature.length });
    }
    catch (error) {
        await persistStateTombstones(now);
        if (!runtime_js_1.ctx.spaceSyncWarned) {
            runtime_js_1.ctx.spaceSyncWarned = true;
            (0, logger_js_1.logWarn)("sync", "space-write-failed", { error: (0, model_js_1.errorText)(error) });
        }
    }
}
/** Merges the local library with the shared Space document and persists changes. */
async function runSpaceSync() {
    const path = spaceFilePath();
    if (!path || !runtime_js_1.ctx.library || !runtime_js_1.ctx.state)
        return;
    if (typeof Tools.Files?.read !== "function")
        return;
    const now = Date.now();
    const cutoff = now - model_js_1.SPACE_TOMBSTONE_TTL_MS;
    let remote = null;
    let rawRemoteIds = null;
    let remoteScrubbed = false;
    try {
        let raw = null;
        let fileExists = false;
        const exists = typeof Tools.Files.exists === "function" ? await Tools.Files.exists(path) : { exists: true };
        if (exists && exists.exists) {
            fileExists = true;
            const file = await Tools.Files.read(path);
            raw = file && typeof file.content === "string" ? file.content : "";
        }
        if (fileExists && (!raw || !raw.trim())) {
            // An existing 0-byte or whitespace-only Space file is likely mid-sync/truncated;
            // never treat it as a fresh empty Space or overwrite it.
            runtime_js_1.ctx.spaceReadFailed = true;
            runtime_js_1.ctx.lastSpaceSyncAt = now;
            if (!runtime_js_1.ctx.spaceSyncWarned) {
                runtime_js_1.ctx.spaceSyncWarned = true;
                (0, logger_js_1.logWarn)("sync", "space-empty-existing", { path });
            }
            return;
        }
        if (raw !== null && raw.trim()) {
            let parsed = null;
            try {
                parsed = JSON.parse(raw);
            }
            catch {
                parsed = null;
            }
            if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
                const rawSkills = parsed.skills;
                if (Array.isArray(rawSkills)) {
                    rawRemoteIds = Array.from(new Set(rawSkills
                        .map(item => (item !== null && typeof item === "object" ? item.id : undefined))
                        .filter(id => typeof id === "string" && (0, model_js_1.isValidSkillId)(id))));
                }
            }
            if (Array.isArray(rawRemoteIds) && rawRemoteIds.length > model_js_1.LIBRARY_MAX_SKILLS) {
                const unionIds = new Set([...runtime_js_1.ctx.library.skills.map(s => s.id), ...rawRemoteIds]);
                const total = unionIds.size;
                const excess = total - model_js_1.LIBRARY_MAX_SKILLS;
                const message = `共享空间已有 ${rawRemoteIds.length} 条技能（合并后共 ${total} 条），超过上限 ${model_js_1.LIBRARY_MAX_SKILLS} 条（超出 ${excess} 条）。已保留本机原有技能并暂停覆盖共享空间，请先整理至 ${model_js_1.LIBRARY_MAX_SKILLS} 条以内后再同步。`;
                runtime_js_1.ctx.spaceReadFailed = false;
                runtime_js_1.ctx.lastKnownSpaceSkillIds = new Set(rawRemoteIds);
                runtime_js_1.ctx.spaceOverflowPaused = true;
                runtime_js_1.ctx.spaceOverflowInfo = {
                    total,
                    limit: model_js_1.LIBRARY_MAX_SKILLS,
                    excess,
                    localCount: runtime_js_1.ctx.library.skills.length,
                    remoteCount: rawRemoteIds.length,
                    message,
                };
                (0, logger_js_1.logWarn)("sync", "overflow-paused", {
                    total,
                    limit: model_js_1.LIBRARY_MAX_SKILLS,
                    excess,
                    local: runtime_js_1.ctx.library.skills.length,
                    remote: rawRemoteIds.length,
                });
                await persistStateTombstones(now);
                await notifySpaceOverflow(runtime_js_1.ctx.spaceOverflowInfo);
                runtime_js_1.ctx.lastSpaceSyncAt = now;
                return;
            }
            remote = (0, model_js_1.normalizeSpaceDocument)(parsed);
            if (!remote) {
                runtime_js_1.ctx.spaceReadFailed = true;
                runtime_js_1.ctx.lastSpaceSyncAt = now;
                if (!runtime_js_1.ctx.spaceSyncWarned) {
                    runtime_js_1.ctx.spaceSyncWarned = true;
                    (0, logger_js_1.logWarn)("sync", "space-corrupt", { path });
                }
                return;
            }
            // Scrub any legacy credential in remote sourceTitle BEFORE merge so tie-breaking
            // converges in one write instead of ping-ponging across devices.
            for (const skill of remote.skills) {
                if (typeof skill.sourceTitle === "string" && skill.sourceTitle) {
                    const cleanSourceTitle = (0, model_js_1.sanitizeTitle)((0, lint_js_1.redactSecrets)(skill.sourceTitle));
                    if (cleanSourceTitle !== skill.sourceTitle) {
                        skill.sourceTitle = cleanSourceTitle;
                        remoteScrubbed = true;
                    }
                }
            }
        }
    }
    catch (error) {
        runtime_js_1.ctx.lastSpaceSyncAt = now;
        runtime_js_1.ctx.spaceReadFailed = true;
        if (!runtime_js_1.ctx.spaceSyncWarned) {
            runtime_js_1.ctx.spaceSyncWarned = true;
            (0, logger_js_1.logWarn)("sync", "space-read-failed", { error: (0, model_js_1.errorText)(error) });
        }
        return;
    }
    runtime_js_1.ctx.spaceReadFailed = false;
    const merged = (0, model_js_1.mergeSpaceLibrary)(runtime_js_1.ctx.library, remote, runtime_js_1.ctx.state.deviceId || "device", now, runtime_js_1.ctx.spaceTombstones);
    runtime_js_1.ctx.spaceTombstones = merged.tombstones;
    runtime_js_1.ctx.lastKnownSpaceSkillIds = remote ? new Set(rawRemoteIds ?? remote.skills.map(skill => skill.id)) : null;
    runtime_js_1.ctx.spaceOverflowDropped = [];
    if (merged.overflow) {
        const excess = merged.overflowTotal - merged.overflowLimit;
        const message = `多设备合并后共 ${merged.overflowTotal} 条技能，超过上限 ${merged.overflowLimit} 条（超出 ${excess} 条）。已保留本机原有技能并暂停覆盖共享空间，请在「经验沉淀技能库」删除或合并至少 ${excess} 条后再同步。`;
        runtime_js_1.ctx.spaceOverflowPaused = true;
        runtime_js_1.ctx.spaceOverflowInfo = {
            total: merged.overflowTotal,
            limit: merged.overflowLimit,
            excess,
            localCount: runtime_js_1.ctx.library.skills.length,
            remoteCount: remote ? remote.skills.length : 0,
            message,
        };
        (0, logger_js_1.logWarn)("sync", "overflow-paused", {
            total: merged.overflowTotal,
            limit: merged.overflowLimit,
            excess,
            local: runtime_js_1.ctx.library.skills.length,
            remote: remote ? remote.skills.length : 0,
        });
        await persistStateTombstones(now);
        await notifySpaceOverflow(runtime_js_1.ctx.spaceOverflowInfo);
        runtime_js_1.ctx.lastSpaceSyncAt = now;
        return;
    }
    runtime_js_1.ctx.spaceOverflowPaused = false;
    runtime_js_1.ctx.spaceOverflowInfo = null;
    runtime_js_1.ctx.spaceOverflowNotified = false;
    runtime_js_1.ctx.lastSpacePushedSig = remote && !remoteScrubbed ? (0, model_js_1.spaceDocumentSignature)(remote, cutoff) : null;
    if (merged.localChanged) {
        runtime_js_1.ctx.library = merged.library;
        const json = JSON.stringify(runtime_js_1.ctx.library);
        await runtime_js_1.ctx.store.edit(preferences => {
            preferences.set("library", runtime_js_1.ctx.library);
        });
        runtime_js_1.ctx.lastSavedLibraryJson = json;
        runtime_js_1.ctx.catalogLogged = false;
        (0, logger_js_1.logInfo)("sync", "pulled", { pulled: merged.pulled.length, removed: merged.removed.length, skills: runtime_js_1.ctx.library.skills.length });
    }
    await persistStateTombstones(now);
    if (merged.spaceOutdated || remoteScrubbed)
        await pushSpaceIfChanged({ auto: true });
    runtime_js_1.ctx.lastSpaceSyncAt = now;
}
/** Throttled refresh so changes made on other devices show up during a long-lived session. */
async function refreshSpaceIfStale() {
    if (!runtime_js_1.ctx.library || !runtime_js_1.ctx.state)
        return;
    if (Date.now() - runtime_js_1.ctx.lastSpaceSyncAt < SPACE_SYNC_TTL_MS)
        return;
    await runSpaceSync();
}
