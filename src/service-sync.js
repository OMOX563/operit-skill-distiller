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
exports.purgeRemoteUnsafeSkill = purgeRemoteUnsafeSkill;
const model_js_1 = require("./model.js");
const lint_js_1 = require("./lint.js");
const logger_js_1 = require("./logger.js");
const runtime_js_1 = require("./service-runtime.js");
const SPACE_SYNC_TTL_MS = 15000;
const SPACE_FILE_NAME = "skill-library.json";
const AUTO_PUSH_WINDOW_MS = 10000;
const AUTO_PUSH_BURST_LIMIT = 5;
const AUTO_PUSH_COOLDOWN_MS = 60000;
/** Converts any legacy plaintext tombstone whose skill ID is sensitive into a non-reversible SHA-256 hash. */
function migrateSensitiveTombstones(tombstones) {
    let migrated = false;
    if (!tombstones)
        return false;
    for (const [key, at] of Array.from(tombstones.entries())) {
        if ((0, model_js_1.isTombstoneHash)(key))
            continue;
        if ((0, lint_js_1.isSensitiveSkillId)(key)) {
            const hashed = (0, model_js_1.tombstoneHashFor)(key);
            tombstones.delete(key);
            tombstones.set(hashed, Math.max(at, tombstones.get(hashed) ?? 0));
            migrated = true;
        }
    }
    return migrated;
}
function syncPendingTombstonesToState(now) {
    if (!runtime_js_1.ctx.state)
        return;
    migrateSensitiveTombstones(runtime_js_1.ctx.spaceTombstones);
    const cutoff = now - model_js_1.SPACE_TOMBSTONE_TTL_MS;
    const list = Array.from(runtime_js_1.ctx.spaceTombstones.entries())
        .filter(([key, at]) => Number.isFinite(at) && at >= cutoff && ((0, model_js_1.isTombstoneHash)(key) || (0, model_js_1.isValidSkillId)(key)))
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
        .slice(0, model_js_1.MAX_SPACE_TOMBSTONES)
        .map(([key, at]) => ((0, model_js_1.isTombstoneHash)(key) ? { idHash: key, at } : { id: key, at }));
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
    const unsafeSkills = Array.isArray(runtime_js_1.ctx.spaceUnsafeSkills) ? runtime_js_1.ctx.spaceUnsafeSkills : [];
    const paused = runtime_js_1.ctx.spaceOverflowPaused === true && Boolean(runtime_js_1.ctx.spaceOverflowInfo);
    const localUnsafeCount = unsafeSkills.filter(item => !item.remoteBlocked).length;
    const remoteUnsafeCount = unsafeSkills.filter(item => item.remoteBlocked === true).length;
    let unsafeMessage = "";
    if (unsafeSkills.length > 0) {
        const preview = unsafeSkills.slice(0, 5).map(item => `${(0, lint_js_1.safeSkillLabel)(item.id)}（${item.areas.join("/")}${item.remoteBlocked ? "·共享副本" : ""}）`).join("、");
        const suffix = unsafeSkills.length > 5 ? " 等" : "";
        if (remoteUnsafeCount > 0 && localUnsafeCount === 0) {
            unsafeMessage = `共享空间有 ${remoteUnsafeCount} 个旧技能含敏感凭据，已阻止拉取到本机：${preview}${suffix}。已保留共享副本待你确认，请在「经验沉淀技能库」确认移除或由原设备清理。`;
        }
        else if (remoteUnsafeCount > 0 && localUnsafeCount > 0) {
            unsafeMessage = `发现 ${localUnsafeCount} 个本机含凭据技能（已隔离）及 ${remoteUnsafeCount} 个共享空间含凭据副本（已阻止拉取）：${preview}${suffix}。请在「经验沉淀技能库」清理或确认移除。`;
        }
        else {
            unsafeMessage = `以下 ${unsafeSkills.length} 个旧技能含敏感凭据，已隔离且不跨设备同步：${preview}${suffix}。请在本地「经验沉淀技能库」清理凭据或删除后自动恢复同步。`;
        }
    }
    if (!paused && unsafeSkills.length === 0)
        return { paused: false };
    const status = { paused };
    if (paused && runtime_js_1.ctx.spaceOverflowInfo) {
        status.reason = "overflow";
        Object.assign(status, runtime_js_1.ctx.spaceOverflowInfo);
    }
    if (unsafeSkills.length > 0) {
        status.unsafeSkills = unsafeSkills.map(item => ({
            id: (0, lint_js_1.safeSkillLabel)(item.id),
            idHash: (0, model_js_1.tombstoneHashFor)(item.id),
            areas: item.areas.slice(),
            blockers: item.blockers.slice(),
            ...(item.remoteBlocked ? { remoteBlocked: true } : {}),
        }));
        status.unsafeMessage = unsafeMessage;
        if (!status.message)
            status.message = unsafeMessage;
    }
    return status;
}
function evaluateLibrarySyncSafety(library) {
    const safeSkills = [];
    const unsafeEntries = [];
    for (const skill of library.skills) {
        const check = (0, lint_js_1.inspectSkillSafety)(skill);
        if (check.unsafe) {
            unsafeEntries.push({
                id: skill.id,
                areas: check.areas,
                blockers: check.blockers,
            });
        }
        else {
            safeSkills.push(skill);
        }
    }
    return { safeSkills, unsafeEntries };
}
async function notifySpaceUnsafe(unsafeEntries) {
    if (!Array.isArray(unsafeEntries) || unsafeEntries.length === 0) {
        runtime_js_1.ctx.spaceUnsafeNotifiedKey = "";
        return;
    }
    const key = unsafeEntries.map(item => `${(0, model_js_1.tombstoneHashFor)(item.id)}:${item.areas.join(",")}`).sort().join("|");
    if (key === runtime_js_1.ctx.spaceUnsafeNotifiedKey)
        return;
    runtime_js_1.ctx.spaceUnsafeNotifiedKey = key;
    const title = "发现含凭据旧技能，已隔离并暂留本机";
    const summary = unsafeEntries.slice(0, 5).map(item => `${(0, lint_js_1.safeSkillLabel)(item.id)}（${item.areas.join("/")}）`).join("、");
    const msg = `以下旧技能含认证凭据，已阻止跨设备同步并从模型访问中隔离：${summary}${unsafeEntries.length > 5 ? " 等" : ""}。请在本地「经验沉淀技能库」清理凭据或删除。`;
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
/**
 * Writes the space document when its content signature differs from what the space already holds.
 * Returns `{ ok, wrote, reason?, error? }` so callers (e.g. confirmed purge) can verify write success.
 */
async function pushSpaceIfChanged(options = {}) {
    const path = spaceFilePath();
    if (!path || !runtime_js_1.ctx.library || !runtime_js_1.ctx.state)
        return { ok: false, wrote: false, reason: "unavailable", error: "共享空间目录不可用" };
    if (typeof Tools.Files?.write !== "function")
        return { ok: false, wrote: false, reason: "unavailable", error: "共享空间写入接口不可用" };
    const now = Date.now();
    if (runtime_js_1.ctx.spaceReadFailed) {
        (0, logger_js_1.logDebug)("sync", "push-skipped-local-only", { reason: "space-read-failed" });
        await persistStateTombstones(now);
        return { ok: false, wrote: false, reason: "space-read-failed", error: "读取共享空间失败，已暂停写入" };
    }
    if (runtime_js_1.ctx.spaceOverflowPaused) {
        (0, logger_js_1.logDebug)("sync", "push-skipped-local-only", { reason: "overflow-paused" });
        await persistStateTombstones(now);
        return { ok: false, wrote: false, reason: "overflow-paused", error: "多设备同步因超出 40 条已暂停" };
    }
    if (options.auto === true) {
        if (now < runtime_js_1.ctx.spaceAutoPushPausedUntil) {
            (0, logger_js_1.logDebug)("sync", "push-throttled", { reason: "auto-push-cooldown" });
            return { ok: false, wrote: false, reason: "auto-push-cooldown", error: "自动同步冷却中" };
        }
        runtime_js_1.ctx.recentAutoSpacePushes = runtime_js_1.ctx.recentAutoSpacePushes.filter(ts => now - ts < AUTO_PUSH_WINDOW_MS);
        if (runtime_js_1.ctx.recentAutoSpacePushes.length >= AUTO_PUSH_BURST_LIMIT) {
            runtime_js_1.ctx.spaceAutoPushPausedUntil = now + AUTO_PUSH_COOLDOWN_MS;
            (0, logger_js_1.logWarn)("sync", "push-throttled", {
                reason: "auto-push burst limit reached; pausing 60s to prevent sync loop",
                pushes: runtime_js_1.ctx.recentAutoSpacePushes.length,
            });
            return { ok: false, wrote: false, reason: "auto-push-throttled", error: "自动同步频率受限" };
        }
    }
    const cutoff = now - model_js_1.SPACE_TOMBSTONE_TTL_MS;
    // Always convert legacy plaintext sensitive tombstones to SHA-256 hashes before any Space writeback.
    migrateSensitiveTombstones(runtime_js_1.ctx.spaceTombstones);
    // Pre-sync safety gate: inspect every skill's body, attachments, metadata, and history.
    // Unsafe legacy skills stay strictly on this device and are never uploaded to Space.
    const { safeSkills, unsafeEntries } = evaluateLibrarySyncSafety(runtime_js_1.ctx.library);
    const heldUnsafeIds = new Set(unsafeEntries.map(item => item.id));
    // Collect active unconfirmed remote quarantined copies FIRST:
    // A same-name local copy (including an older local clean version) must NEVER silently
    // overwrite a shared quarantined copy until the user explicitly confirms cleanup.
    const preservedRemoteUnsafeMap = new Map();
    const preservedRemoteUnsafeEntries = [];
    for (const [id, entry] of Array.from(runtime_js_1.ctx.remoteUnsafeSkills.entries())) {
        const tomb = (0, model_js_1.lookupTombstone)(runtime_js_1.ctx.spaceTombstones, id);
        if (tomb !== undefined && tomb >= entry.skill.updatedAt) {
            runtime_js_1.ctx.remoteUnsafeSkills.delete(id);
            continue;
        }
        preservedRemoteUnsafeMap.set(id, entry.skill);
        preservedRemoteUnsafeEntries.push({
            id,
            areas: entry.areas,
            blockers: entry.blockers,
            remoteBlocked: true,
        });
    }
    // Build the skills written to Space:
    // 1. All unconfirmed remote quarantined copies (preserved even if local has a same-name skill);
    // 2. Clean local skills that do not collide with an unconfirmed remote quarantined copy;
    // 3. If another device previously synced a clean copy of a skill whose local copy is unsafe, preserve it.
    const spaceSkills = [];
    const spaceSkillIds = new Set();
    for (const [id, remoteSkill] of preservedRemoteUnsafeMap.entries()) {
        spaceSkills.push(remoteSkill);
        spaceSkillIds.add(id);
    }
    for (const skill of safeSkills) {
        if (spaceSkillIds.has(skill.id))
            continue;
        spaceSkills.push(skill);
        spaceSkillIds.add(skill.id);
    }
    const preservedRemoteCleanIds = new Set();
    for (const id of heldUnsafeIds) {
        const cleanRemote = runtime_js_1.ctx.remoteCleanSkills.get(id);
        if (cleanRemote && !spaceSkillIds.has(id)) {
            spaceSkills.push(cleanRemote);
            spaceSkillIds.add(id);
            preservedRemoteCleanIds.add(id);
        }
    }
    const combinedUnsafe = [];
    const seenUnsafe = new Set();
    for (const item of unsafeEntries) {
        seenUnsafe.add(item.id);
        combinedUnsafe.push(item);
    }
    for (const item of preservedRemoteUnsafeEntries) {
        if (!seenUnsafe.has(item.id)) {
            seenUnsafe.add(item.id);
            combinedUnsafe.push(item);
        }
    }
    runtime_js_1.ctx.spaceUnsafeSkills = combinedUnsafe;
    if (combinedUnsafe.length > 0) {
        (0, logger_js_1.logWarn)("sync", "unsafe-held-local", {
            count: combinedUnsafe.length,
            ids: combinedUnsafe.slice(0, 8).map(item => `${(0, lint_js_1.safeSkillLabel)(item.id)}(${item.areas.join("/")})`).join(","),
        });
        await notifySpaceUnsafe(combinedUnsafe);
    }
    else {
        runtime_js_1.ctx.spaceUnsafeNotifiedKey = "";
    }
    const doc = (0, model_js_1.buildSpaceDocument)({ version: runtime_js_1.ctx.library.version, skills: spaceSkills }, runtime_js_1.ctx.spaceTombstones, runtime_js_1.ctx.state.deviceId || "device", now);
    if (!runtime_js_1.ctx.lastKnownSpaceSkillIds && doc.skills.length === 0 && doc.deleted.length === 0)
        return { ok: true, wrote: false, reason: "empty" };
    const signature = (0, model_js_1.spaceDocumentSignature)(doc, cutoff);
    if (signature === runtime_js_1.ctx.lastSpacePushedSig)
        return { ok: true, wrote: false, reason: "unchanged" };
    const docIds = new Set(doc.skills.map(skill => skill.id));
    if (runtime_js_1.ctx.lastKnownSpaceSkillIds) {
        const unexpected = (0, model_js_1.findUnexpectedDeletes)(runtime_js_1.ctx.lastKnownSpaceSkillIds, docIds, runtime_js_1.ctx.spaceTombstones)
            .filter(id => !heldUnsafeIds.has(id));
        if (unexpected.length > 0) {
            (0, logger_js_1.logWarn)("sync", "push-blocked", {
                reason: "unexpected delete without tombstone",
                missing: unexpected.slice(0, 8).map(lint_js_1.safeSkillLabel).join(","),
                count: unexpected.length,
            });
            return { ok: false, wrote: false, reason: "unexpected-delete", error: "检测到未确认的意外删除，已阻止写入共享空间" };
        }
    }
    try {
        await Tools.Files.write(path, JSON.stringify(doc));
        runtime_js_1.ctx.lastSpacePushedSig = signature;
        runtime_js_1.ctx.lastKnownSpaceSkillIds = docIds;
        runtime_js_1.ctx.spaceOverflowDropped = [];
        const nextRemoteClean = new Map();
        for (const skill of doc.skills) {
            if (!runtime_js_1.ctx.remoteUnsafeSkills.has(skill.id))
                nextRemoteClean.set(skill.id, skill);
        }
        runtime_js_1.ctx.remoteCleanSkills = nextRemoteClean;
        if (options.auto === true)
            runtime_js_1.ctx.recentAutoSpacePushes.push(now);
        await persistStateTombstones(now);
        (0, logger_js_1.logInfo)("sync", "pushed", {
            skills: doc.skills.length,
            deleted: doc.deleted.length,
            heldUnsafe: heldUnsafeIds.size > 0 ? heldUnsafeIds.size : undefined,
            preservedRemoteClean: preservedRemoteCleanIds.size > 0 ? preservedRemoteCleanIds.size : undefined,
            preservedRemoteUnsafe: preservedRemoteUnsafeEntries.length > 0 ? preservedRemoteUnsafeEntries.length : undefined,
            bytes: signature.length,
        });
        return { ok: true, wrote: true };
    }
    catch (error) {
        const errMsg = (0, model_js_1.errorText)(error);
        await persistStateTombstones(now);
        if (!runtime_js_1.ctx.spaceSyncWarned) {
            runtime_js_1.ctx.spaceSyncWarned = true;
            (0, logger_js_1.logWarn)("sync", "space-write-failed", { error: errMsg });
        }
        return { ok: false, wrote: false, reason: "write-failed", error: `写入共享空间失败：${errMsg}` };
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
            // Parse all remote skills without truncating at 40 so overflow detection and
            // same-id remote-to-local merging work even if the shared file itself exceeds 40.
            remote = (0, model_js_1.normalizeSpaceDocument)(parsed, { preserveAll: true });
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
    // Detect legacy plaintext sensitive tombstones in the remote document so they are migrated to SHA-256 hashes before writeback.
    let remoteHadSensitiveTombstone = false;
    const prelimTombstones = new Map(runtime_js_1.ctx.spaceTombstones);
    if (remote) {
        for (const item of remote.deleted) {
            if (typeof item.id === "string" && (0, lint_js_1.isSensitiveSkillId)(item.id)) {
                remoteHadSensitiveTombstone = true;
                const hashed = (0, model_js_1.tombstoneHashFor)(item.id);
                prelimTombstones.set(hashed, Math.max(item.at, prelimTombstones.get(hashed) ?? 0));
            }
            else if ((0, model_js_1.isTombstoneHash)(item.idHash)) {
                prelimTombstones.set(item.idHash, Math.max(item.at, prelimTombstones.get(item.idHash) ?? 0));
            }
            else if (typeof item.id === "string" && (0, model_js_1.isValidSkillId)(item.id)) {
                prelimTombstones.set(item.id, Math.max(item.at, prelimTombstones.get(item.id) ?? 0));
            }
        }
    }
    // Quarantine unsafe remote skills BEFORE merge so a new or clean device NEVER pulls
    // credential-bearing skills from Space into its local library, while preserving the
    // remote shared copy until the user explicitly confirms removal.
    const nextRemoteClean = new Map();
    const nextRemoteUnsafe = new Map();
    const safeRemoteSkills = [];
    const remoteUnsafeEntries = [];
    let remoteUnsafeTombstoned = false;
    if (remote) {
        for (const skill of remote.skills) {
            const check = (0, lint_js_1.inspectSkillSafety)(skill);
            if (check.unsafe) {
                const tomb = (0, model_js_1.lookupTombstone)(prelimTombstones, skill.id);
                if (tomb !== undefined && tomb >= skill.updatedAt) {
                    // User already confirmed deleting this skill on a device; let the tombstone remove it.
                    remoteUnsafeTombstoned = true;
                    continue;
                }
                nextRemoteUnsafe.set(skill.id, {
                    skill,
                    idHash: (0, model_js_1.tombstoneHashFor)(skill.id),
                    areas: check.areas,
                    blockers: check.blockers,
                });
                remoteUnsafeEntries.push({
                    id: skill.id,
                    areas: check.areas,
                    blockers: check.blockers,
                    remoteBlocked: true,
                });
            }
            else {
                nextRemoteClean.set(skill.id, skill);
                safeRemoteSkills.push(skill);
            }
        }
    }
    const remoteHasUnsafe = remoteUnsafeEntries.length > 0;
    runtime_js_1.ctx.remoteCleanSkills = nextRemoteClean;
    runtime_js_1.ctx.remoteUnsafeSkills = nextRemoteUnsafe;
    if (remoteHasUnsafe) {
        (0, logger_js_1.logWarn)("sync", "remote-unsafe-quarantined", {
            count: remoteUnsafeEntries.length,
            ids: remoteUnsafeEntries.slice(0, 8).map(item => `${(0, lint_js_1.safeSkillLabel)(item.id)}(${item.areas.join("/")})`).join(","),
        });
    }
    const safeRemote = remote ? { ...remote, skills: safeRemoteSkills } : null;
    const merged = (0, model_js_1.mergeSpaceLibrary)(runtime_js_1.ctx.library, safeRemote, runtime_js_1.ctx.state.deviceId || "device", now, runtime_js_1.ctx.spaceTombstones);
    const tombstonesMigrated = migrateSensitiveTombstones(merged.tombstones);
    runtime_js_1.ctx.spaceTombstones = merged.tombstones;
    runtime_js_1.ctx.lastKnownSpaceSkillIds = remote ? new Set(rawRemoteIds ?? remote.skills.map(skill => skill.id)) : null;
    runtime_js_1.ctx.spaceOverflowDropped = [];
    const combineUnsafe = (localUnsafe) => {
        const byId = new Map();
        for (const item of localUnsafe)
            byId.set(item.id, item);
        for (const item of remoteUnsafeEntries) {
            if (!byId.has(item.id))
                byId.set(item.id, item);
        }
        return Array.from(byId.values());
    };
    if (merged.overflow) {
        if (merged.localChanged) {
            runtime_js_1.ctx.library = merged.library;
            const json = JSON.stringify(runtime_js_1.ctx.library);
            await runtime_js_1.ctx.store.edit(preferences => {
                preferences.set("library", runtime_js_1.ctx.library);
            });
            runtime_js_1.ctx.lastSavedLibraryJson = json;
            runtime_js_1.ctx.catalogLogged = false;
            (0, logger_js_1.logInfo)("sync", "overflow-merged-existing", { skills: runtime_js_1.ctx.library.skills.length });
        }
        const { unsafeEntries } = evaluateLibrarySyncSafety(runtime_js_1.ctx.library);
        const allUnsafe = combineUnsafe(unsafeEntries);
        runtime_js_1.ctx.spaceUnsafeSkills = allUnsafe;
        if (allUnsafe.length > 0)
            await notifySpaceUnsafe(allUnsafe);
        else
            runtime_js_1.ctx.spaceUnsafeNotifiedKey = "";
        const excess = merged.overflowTotal - merged.overflowLimit;
        const message = `多设备合并后共 ${merged.overflowTotal} 条技能，超过上限 ${merged.overflowLimit} 条（超出 ${excess} 条）。已保留本机原有技能（并同步同名技能最新内容），暂停覆盖共享空间，请在「经验沉淀技能库」删除或合并至少 ${excess} 条后再同步。`;
        runtime_js_1.ctx.spaceOverflowPaused = true;
        runtime_js_1.ctx.spaceOverflowInfo = {
            total: merged.overflowTotal,
            limit: merged.overflowLimit,
            excess,
            localCount: runtime_js_1.ctx.library.skills.length,
            remoteCount: safeRemote ? safeRemote.skills.length : 0,
            message,
        };
        (0, logger_js_1.logWarn)("sync", "overflow-paused", {
            total: merged.overflowTotal,
            limit: merged.overflowLimit,
            excess,
            local: runtime_js_1.ctx.library.skills.length,
            remote: safeRemote ? safeRemote.skills.length : 0,
        });
        await persistStateTombstones(now);
        await notifySpaceOverflow(runtime_js_1.ctx.spaceOverflowInfo);
        runtime_js_1.ctx.lastSpaceSyncAt = now;
        return;
    }
    runtime_js_1.ctx.spaceOverflowPaused = false;
    runtime_js_1.ctx.spaceOverflowInfo = null;
    runtime_js_1.ctx.spaceOverflowNotified = false;
    const needRewriteRemote = remoteScrubbed || remoteHadSensitiveTombstone || tombstonesMigrated || remoteUnsafeTombstoned;
    runtime_js_1.ctx.lastSpacePushedSig = remote && !needRewriteRemote ? (0, model_js_1.spaceDocumentSignature)(remote, cutoff) : null;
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
    const { unsafeEntries } = evaluateLibrarySyncSafety(runtime_js_1.ctx.library);
    const allUnsafe = combineUnsafe(unsafeEntries);
    runtime_js_1.ctx.spaceUnsafeSkills = allUnsafe;
    if (allUnsafe.length > 0)
        await notifySpaceUnsafe(allUnsafe);
    else
        runtime_js_1.ctx.spaceUnsafeNotifiedKey = "";
    await persistStateTombstones(now);
    if (merged.spaceOutdated || needRewriteRemote)
        await pushSpaceIfChanged({ auto: true });
    runtime_js_1.ctx.lastSpaceSyncAt = now;
}
/**
 * Removes (or replaces with a verified clean local copy) a remote quarantined skill
 * from the shared Space document after explicit user confirmation in the verified UI.
 * Re-reads and merges the latest Space document first so concurrent edits from other
 * devices are preserved, and only reports success after `Tools.Files.write` succeeds.
 */
async function purgeRemoteUnsafeSkill(idHashInput) {
    const idHash = typeof idHashInput === "string" ? idHashInput.trim() : "";
    if (!(0, model_js_1.isTombstoneHash)(idHash))
        return { ok: false, error: "缺少有效的隔离项标识" };
    // Re-read & merge the latest shared Space file before modifying so other devices' additions/edits are preserved.
    await runSpaceSync();
    if (runtime_js_1.ctx.spaceReadFailed)
        return { ok: false, error: "读取共享空间失败，未移除共享副本，请稍后重试" };
    if (runtime_js_1.ctx.spaceOverflowPaused)
        return { ok: false, error: "当前多设备同步因超出 40 条已暂停，请先整理本机技能恢复同步后再移除共享副本" };
    let targetEntry = null;
    for (const entry of runtime_js_1.ctx.remoteUnsafeSkills.values()) {
        if (entry.idHash === idHash) {
            targetEntry = entry;
            break;
        }
    }
    if (!targetEntry)
        return { ok: false, error: "未找到待清理的共享空间隔离项（可能已被其他设备清理）" };
    const now = Date.now();
    const minNextTs = Math.max(now, (typeof targetEntry.skill.updatedAt === "number" ? targetEntry.skill.updatedAt : 0) + 1);
    const localMatch = runtime_js_1.ctx.library?.skills?.find(item => item.id === targetEntry.skill.id) ?? null;
    const localCleanReplacement = localMatch && !(0, lint_js_1.inspectSkillSafety)(localMatch).unsafe ? localMatch : null;
    // Snapshot in-memory state so a failed Space write rolls back cleanly.
    const prevTombstones = new Map(runtime_js_1.ctx.spaceTombstones);
    const prevRemoteUnsafe = new Map(runtime_js_1.ctx.remoteUnsafeSkills);
    const prevUnsafeSkills = runtime_js_1.ctx.spaceUnsafeSkills.slice();
    const prevLastSig = runtime_js_1.ctx.lastSpacePushedSig;
    const prevLocalUpdatedAt = localCleanReplacement ? localCleanReplacement.updatedAt : 0;
    runtime_js_1.ctx.remoteUnsafeSkills.delete(targetEntry.skill.id);
    if (localCleanReplacement) {
        // User confirmed replacing the quarantined shared copy with the clean local version.
        localCleanReplacement.updatedAt = Math.max(minNextTs, localCleanReplacement.updatedAt + 1);
        runtime_js_1.ctx.spaceTombstones.delete(targetEntry.skill.id);
        runtime_js_1.ctx.spaceTombstones.delete(targetEntry.idHash);
    }
    else {
        runtime_js_1.ctx.spaceTombstones.delete(targetEntry.skill.id);
        runtime_js_1.ctx.spaceTombstones.set(targetEntry.idHash, minNextTs);
    }
    runtime_js_1.ctx.lastSpacePushedSig = null;
    const pushRes = await pushSpaceIfChanged();
    if (!pushRes || pushRes.ok !== true || pushRes.wrote !== true) {
        // Roll back in-memory mutations so the pending item stays visible and honest.
        runtime_js_1.ctx.spaceTombstones = prevTombstones;
        runtime_js_1.ctx.remoteUnsafeSkills = prevRemoteUnsafe;
        runtime_js_1.ctx.spaceUnsafeSkills = prevUnsafeSkills;
        runtime_js_1.ctx.lastSpacePushedSig = prevLastSig;
        if (localCleanReplacement)
            localCleanReplacement.updatedAt = prevLocalUpdatedAt;
        await persistStateTombstones(now);
        return { ok: false, error: pushRes?.error || "写入共享空间失败，未移除共享副本" };
    }
    if (localCleanReplacement && runtime_js_1.ctx.store && runtime_js_1.ctx.library) {
        const libJson = JSON.stringify(runtime_js_1.ctx.library);
        await runtime_js_1.ctx.store.edit(preferences => {
            preferences.set("library", runtime_js_1.ctx.library);
        });
        runtime_js_1.ctx.lastSavedLibraryJson = libJson;
    }
    const displayId = (0, lint_js_1.safeSkillLabel)(targetEntry.skill.id);
    (0, logger_js_1.logInfo)("sync", "remote-unsafe-purged", {
        id: displayId,
        idHash: targetEntry.idHash,
        replacedWithLocal: Boolean(localCleanReplacement) || undefined,
    });
    return { ok: true, idHash: targetEntry.idHash, displayId, replacedWithLocal: Boolean(localCleanReplacement) };
}
/** Throttled refresh so changes made on other devices show up during a long-lived session. */
async function refreshSpaceIfStale() {
    if (!runtime_js_1.ctx.library || !runtime_js_1.ctx.state)
        return;
    if (Date.now() - runtime_js_1.ctx.lastSpaceSyncAt < SPACE_SYNC_TTL_MS)
        return;
    await runSpaceSync();
}
