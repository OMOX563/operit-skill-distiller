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
const SPACE_OBJECTS_DB_NAME = "skill-library.objects.db";
const SPACE_OBJECTS_COLLECTION = "skill_library";
const SPACE_OBJECTS_KEY = "document";
const AUTO_PUSH_WINDOW_MS = 10000;
const AUTO_PUSH_BURST_LIMIT = 5;
const AUTO_PUSH_COOLDOWN_MS = 60000;
function cloneTombstoneMap(source) {
    const out = new Map();
    if (!source)
        return out;
    for (const [key, val] of source.entries()) {
        out.set(key, val && typeof val === "object" ? { ...val } : val);
    }
    return out;
}
/** Converts any legacy plaintext tombstone whose skill ID is sensitive into a non-reversible SHA-256 hash. */
function migrateSensitiveTombstones(tombstones) {
    let migrated = false;
    if (!tombstones)
        return false;
    for (const [key, raw] of Array.from(tombstones.entries())) {
        if ((0, model_js_1.isTombstoneHash)(key))
            continue;
        if ((0, lint_js_1.isSensitiveSkillId)(key)) {
            const hashed = (0, model_js_1.tombstoneHashFor)(key);
            const { allAt, remoteAt } = (0, model_js_1.normalizeTombstoneMapValue)(raw);
            tombstones.delete(key);
            if (allAt > 0)
                (0, model_js_1.setTombstone)(tombstones, hashed, allAt, "all");
            if (remoteAt > 0)
                (0, model_js_1.setTombstone)(tombstones, hashed, remoteAt, "remote");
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
    const list = (0, model_js_1.serializeTombstoneEntries)(runtime_js_1.ctx.spaceTombstones, cutoff);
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
            unsafeMessage = `共享空间有 ${remoteUnsafeCount} 个旧技能含敏感凭据，已阻止拉取到本机：${preview}${suffix}。本机与共享副本独立管理，删除本机技能不会自动移除共享副本，请在下方单独确认移除。`;
        }
        else if (remoteUnsafeCount > 0 && localUnsafeCount > 0) {
            unsafeMessage = `发现 ${localUnsafeCount} 个本机含凭据副本（已隔离）及 ${remoteUnsafeCount} 个共享空间含凭据副本（已阻止拉取）：${preview}${suffix}。本机与共享副本分别显示并需单独确认处理。`;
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
        const localIds = new Set((runtime_js_1.ctx.library?.skills ?? []).map(skill => skill.id));
        status.unsafeSkills = unsafeSkills.map(item => ({
            id: (0, lint_js_1.safeSkillLabel)(item.id),
            idHash: (0, model_js_1.tombstoneHashFor)(item.id),
            scope: item.remoteBlocked ? "remote" : "local",
            areas: item.areas.slice(),
            blockers: item.blockers.slice(),
            ...(item.remoteBlocked ? { remoteBlocked: true, hasLocalCopy: localIds.has(item.id) } : {}),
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
/** Shared Space base directory (trimmed, no trailing slash). */
function spaceDirPath() {
    try {
        if (typeof ToolPkg.getSpaceDataDir !== "function")
            return null;
        const dir = ToolPkg.getSpaceDataDir();
        if (typeof dir !== "string" || !dir.trim())
            return null;
        return dir.replace(/[\\/]+$/, "");
    }
    catch (error) {
        (0, logger_js_1.logDebug)("sync", "space-dir-unavailable", { error: (0, model_js_1.errorText)(error) });
        return null;
    }
}
/** Shared Space file holding the synced skill library (no usage stats). */
function spaceFilePath() {
    const dir = spaceDirPath();
    return dir ? `${dir}/${SPACE_FILE_NAME}` : null;
}
function hasObjectStoreBackend() {
    return typeof Tools !== "undefined" && typeof Tools.Storage?.objects?.open === "function";
}
async function openSpaceObjectCollection(dir) {
    const dbPath = `${dir}/${SPACE_OBJECTS_DB_NAME}`;
    if (!runtime_js_1.ctx.spaceObjectDb || runtime_js_1.ctx.spaceObjectDbPath !== dbPath) {
        runtime_js_1.ctx.spaceObjectDb = await Tools.Storage.objects.open({ path: dbPath });
        runtime_js_1.ctx.spaceObjectDbPath = dbPath;
    }
    return runtime_js_1.ctx.spaceObjectDb.collection(SPACE_OBJECTS_COLLECTION);
}
function isConflictErrorText(message) {
    return /\b(?:conflict|version|precondition|mismatch|stale|concurrent|already exists|does not match|old(?:_?content)? not found|target(?: text)? not found|match not found|content changed|modified concurrently|expected)\b|冲突|版本|不匹配|已存在|原文未找到|内容已变更/i.test(String(message || ""));
}
function isConflictError(error) {
    if (error && typeof error === "object") {
        if (error.conflict === true)
            return true;
        const code = typeof error.code === "string" ? error.code.toUpperCase() : "";
        if (code === "CONFLICT" || code === "VERSION_CONFLICT" || code === "PRECONDITION_FAILED" || code === "ALREADY_EXISTS" || code === "NOT_FOUND")
            return true;
    }
    return isConflictErrorText((0, model_js_1.errorText)(error));
}
async function writeSpaceDocument(dir, doc, serialized, options = {}) {
    if (hasObjectStoreBackend()) {
        const expectedVersion = options.expectedVersion !== undefined ? options.expectedVersion : runtime_js_1.ctx.lastSpaceVersion;
        if (options.requireAtomic === true && expectedVersion === undefined) {
            return { ok: false, conflict: true, reason: "missing-version", error: "缺少共享空间版本基线，需要重新读取并合并" };
        }
        try {
            const col = await openSpaceObjectCollection(dir);
            // Parse the serialized JSON so Operit2's strict `__operitStorageValidate` never sees `undefined`.
            const plainDoc = JSON.parse(serialized);
            const receipt = await col.put(SPACE_OBJECTS_KEY, plainDoc, { expectedVersion: expectedVersion ?? null });
            const nextVersion = receipt && typeof receipt.version === "string" ? receipt.version : null;
            return { ok: true, backend: "objects", version: nextVersion };
        }
        catch (error) {
            const errMsg = (0, model_js_1.errorText)(error);
            if (isConflictError(error)) {
                return { ok: false, conflict: true, reason: "conflict", error: "共享空间刚被其他设备更新，需要重新合并" };
            }
            return { ok: false, conflict: false, reason: "write-failed", error: errMsg };
        }
    }
    const path = `${dir}/${SPACE_FILE_NAME}`;
    if (options.requireAtomic === true) {
        const expected = options.expectedSnapshot ?? runtime_js_1.ctx.lastSpaceRawSnapshot;
        if (!expected) {
            return { ok: false, conflict: true, reason: "missing-snapshot", error: "缺少共享空间版本快照，需要重新读取并合并" };
        }
        if (expected.exists) {
            const hasEdit = typeof Tools.Files?.edit === "function";
            const hasApply = typeof Tools.Files?.apply === "function";
            if (!hasEdit && !hasApply) {
                return { ok: false, conflict: false, reason: "atomic-write-unavailable", error: "共享空间缺少原子版本校验写入接口，未移除共享副本" };
            }
            try {
                const res = hasEdit
                    ? await Tools.Files.edit(path, expected.raw, serialized)
                    : await Tools.Files.apply(path, "replace", expected.raw, serialized);
                const opFailed = Boolean((res && res.operation && res.operation.successful === false) || (res && res.successful === false));
                if (opFailed) {
                    const details = String((res.operation && res.operation.details) || res.details || res.message || "");
                    if (isConflictErrorText(details)) {
                        return { ok: false, conflict: true, reason: "conflict", error: "共享空间刚被其他设备更新，需要重新合并" };
                    }
                    return { ok: false, conflict: false, reason: "write-failed", error: details || "原子写入共享空间失败" };
                }
                return { ok: true, backend: "files", version: null };
            }
            catch (error) {
                const errMsg = (0, model_js_1.errorText)(error);
                if (isConflictError(error)) {
                    return { ok: false, conflict: true, reason: "conflict", error: "共享空间刚被其他设备更新，需要重新合并" };
                }
                return { ok: false, conflict: false, reason: "write-failed", error: errMsg };
            }
        }
        const hasCreate = typeof Tools.Files?.create === "function";
        const hasApply = typeof Tools.Files?.apply === "function";
        if (!hasCreate && !hasApply) {
            return { ok: false, conflict: false, reason: "atomic-write-unavailable", error: "共享空间缺少原子创建写入接口，未移除共享副本" };
        }
        try {
            const res = hasCreate
                ? await Tools.Files.create(path, serialized)
                : await Tools.Files.apply(path, "create", undefined, serialized);
            const opFailed = Boolean((res && res.operation && res.operation.successful === false) || (res && res.successful === false));
            if (opFailed) {
                const details = String((res.operation && res.operation.details) || res.details || res.message || "");
                if (isConflictErrorText(details)) {
                    return { ok: false, conflict: true, reason: "conflict", error: "共享空间刚被其他设备更新，需要重新合并" };
                }
                return { ok: false, conflict: false, reason: "write-failed", error: details || "原子创建共享空间失败" };
            }
            return { ok: true, backend: "files", version: null };
        }
        catch (error) {
            const errMsg = (0, model_js_1.errorText)(error);
            if (isConflictError(error)) {
                return { ok: false, conflict: true, reason: "conflict", error: "共享空间刚被其他设备更新，需要重新合并" };
            }
            return { ok: false, conflict: false, reason: "write-failed", error: errMsg };
        }
    }
    if (typeof Tools.Files?.write !== "function") {
        return { ok: false, conflict: false, reason: "unavailable", error: "共享空间写入接口不可用" };
    }
    try {
        await Tools.Files.write(path, serialized);
        return { ok: true, backend: "files", version: null };
    }
    catch (error) {
        return { ok: false, conflict: false, reason: "write-failed", error: (0, model_js_1.errorText)(error) };
    }
}
/**
 * Writes the space document when its content signature differs from what the space already holds.
 * Returns `{ ok, wrote, spaceSaved?, localSaved?, conflict?, reason?, error? }` so callers (e.g.
 * confirmed purge) can verify shared-side atomic write success BEFORE persisting local records.
 */
async function pushSpaceIfChanged(options = {}) {
    const dir = spaceDirPath();
    if (!dir || !runtime_js_1.ctx.library || !runtime_js_1.ctx.state)
        return { ok: false, wrote: false, spaceSaved: false, localSaved: false, reason: "unavailable", error: "共享空间目录不可用" };
    if (!hasObjectStoreBackend() && typeof Tools.Files?.write !== "function" && typeof Tools.Files?.edit !== "function" && typeof Tools.Files?.apply !== "function")
        return { ok: false, wrote: false, spaceSaved: false, localSaved: false, reason: "unavailable", error: "共享空间写入接口不可用" };
    const persistPendingOnFailure = options.persistPendingOnFailure !== false && options.requireAtomic !== true;
    const now = Date.now();
    if (runtime_js_1.ctx.spaceReadFailed) {
        (0, logger_js_1.logDebug)("sync", "push-skipped-local-only", { reason: "space-read-failed" });
        if (persistPendingOnFailure)
            await persistStateTombstones(now);
        return { ok: false, wrote: false, spaceSaved: false, localSaved: false, reason: "space-read-failed", error: "读取共享空间失败，已暂停写入" };
    }
    if (runtime_js_1.ctx.spaceOverflowPaused) {
        (0, logger_js_1.logDebug)("sync", "push-skipped-local-only", { reason: "overflow-paused" });
        if (persistPendingOnFailure)
            await persistStateTombstones(now);
        return { ok: false, wrote: false, spaceSaved: false, localSaved: false, reason: "overflow-paused", error: "多设备同步因超出 40 条已暂停" };
    }
    if (options.auto === true) {
        if (now < runtime_js_1.ctx.spaceAutoPushPausedUntil) {
            (0, logger_js_1.logDebug)("sync", "push-throttled", { reason: "auto-push-cooldown" });
            return { ok: false, wrote: false, spaceSaved: false, localSaved: false, reason: "auto-push-cooldown", error: "自动同步冷却中" };
        }
        runtime_js_1.ctx.recentAutoSpacePushes = runtime_js_1.ctx.recentAutoSpacePushes.filter(ts => now - ts < AUTO_PUSH_WINDOW_MS);
        if (runtime_js_1.ctx.recentAutoSpacePushes.length >= AUTO_PUSH_BURST_LIMIT) {
            runtime_js_1.ctx.spaceAutoPushPausedUntil = now + AUTO_PUSH_COOLDOWN_MS;
            (0, logger_js_1.logWarn)("sync", "push-throttled", {
                reason: "auto-push burst limit reached; pausing 60s to prevent sync loop",
                pushes: runtime_js_1.ctx.recentAutoSpacePushes.length,
            });
            return { ok: false, wrote: false, spaceSaved: false, localSaved: false, reason: "auto-push-throttled", error: "自动同步频率受限" };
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
        const tomb = (0, model_js_1.lookupTombstone)(runtime_js_1.ctx.spaceTombstones, id, { scope: "remote" });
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
    // 2. Clean local skills that do not collide with an unconfirmed remote quarantined copy
    //    and are not suppressed by a newer shared-only removal record;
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
        const remoteTomb = (0, model_js_1.lookupTombstone)(runtime_js_1.ctx.spaceTombstones, skill.id, { scope: "remote" });
        if (remoteTomb !== undefined && remoteTomb >= skill.updatedAt)
            continue;
        spaceSkills.push(skill);
        spaceSkillIds.add(skill.id);
    }
    const preservedRemoteCleanIds = new Set();
    for (const id of heldUnsafeIds) {
        const cleanRemote = runtime_js_1.ctx.remoteCleanSkills.get(id);
        if (cleanRemote && !spaceSkillIds.has(id)) {
            const remoteTomb = (0, model_js_1.lookupTombstone)(runtime_js_1.ctx.spaceTombstones, id, { scope: "remote" });
            if (remoteTomb !== undefined && remoteTomb >= cleanRemote.updatedAt)
                continue;
            spaceSkills.push(cleanRemote);
            spaceSkillIds.add(id);
            preservedRemoteCleanIds.add(id);
        }
    }
    // Keep local unsafe entries and remote quarantined entries SEPARATE so same-name
    // local and shared copies are both surfaced and require independent user confirmation.
    const combinedUnsafe = [...unsafeEntries, ...preservedRemoteUnsafeEntries];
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
            return { ok: false, wrote: false, spaceSaved: false, localSaved: false, reason: "unexpected-delete", error: "检测到未确认的意外删除，已阻止写入共享空间" };
        }
    }
    const serialized = JSON.stringify(doc);
    const writeRes = await writeSpaceDocument(dir, doc, serialized, {
        requireAtomic: options.requireAtomic === true,
        expectedVersion: options.expectedVersion,
        expectedSnapshot: options.expectedSnapshot,
    });
    if (!writeRes.ok) {
        if (writeRes.conflict) {
            (0, logger_js_1.logWarn)("sync", "push-conflict-detected", { reason: writeRes.reason });
            return {
                ok: false,
                wrote: false,
                conflict: true,
                spaceSaved: false,
                localSaved: false,
                reason: writeRes.reason || "conflict",
                error: writeRes.error || "共享空间刚被其他设备更新，需要重新合并",
            };
        }
        const errMsg = writeRes.error || "写入共享空间失败";
        let localSaved = false;
        let localError;
        if (persistPendingOnFailure) {
            try {
                await persistStateTombstones(now);
                localSaved = true;
            }
            catch (localErr) {
                localError = (0, model_js_1.errorText)(localErr);
            }
        }
        if (!runtime_js_1.ctx.spaceSyncWarned) {
            runtime_js_1.ctx.spaceSyncWarned = true;
            (0, logger_js_1.logWarn)("sync", "space-write-failed", { error: errMsg });
        }
        return {
            ok: false,
            wrote: false,
            spaceSaved: false,
            spaceError: errMsg,
            localSaved,
            localError,
            reason: writeRes.reason || "write-failed",
            error: `写入共享空间失败：${errMsg}`,
        };
    }
    // Shared Space write succeeded: commit Space tracking immediately, THEN persist local removal records.
    runtime_js_1.ctx.lastSpacePushedSig = signature;
    runtime_js_1.ctx.lastSpaceRawSnapshot = { exists: true, raw: serialized };
    if (writeRes.backend === "objects")
        runtime_js_1.ctx.lastSpaceVersion = writeRes.version;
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
    let localSaved = true;
    let localError;
    try {
        await persistStateTombstones(now);
    }
    catch (error) {
        localSaved = false;
        localError = (0, model_js_1.errorText)(error);
        (0, logger_js_1.logWarn)("sync", "local-tombstone-save-failed", { error: localError });
    }
    (0, logger_js_1.logInfo)("sync", "pushed", {
        skills: doc.skills.length,
        deleted: doc.deleted.length,
        heldUnsafe: heldUnsafeIds.size > 0 ? heldUnsafeIds.size : undefined,
        preservedRemoteClean: preservedRemoteCleanIds.size > 0 ? preservedRemoteCleanIds.size : undefined,
        preservedRemoteUnsafe: preservedRemoteUnsafeEntries.length > 0 ? preservedRemoteUnsafeEntries.length : undefined,
        localSaved: localSaved ? undefined : false,
        bytes: signature.length,
    });
    return { ok: true, wrote: true, spaceSaved: true, localSaved, localError };
}
/** Merges the local library with the shared Space document and persists changes. */
async function runSpaceSync() {
    const dir = spaceDirPath();
    if (!dir || !runtime_js_1.ctx.library || !runtime_js_1.ctx.state)
        return;
    const useObjects = hasObjectStoreBackend();
    if (!useObjects && typeof Tools.Files?.read !== "function") {
        runtime_js_1.ctx.spaceReadFailed = true;
        runtime_js_1.ctx.lastSpaceSyncAt = Date.now();
        return;
    }
    const path = `${dir}/${SPACE_FILE_NAME}`;
    const now = Date.now();
    const cutoff = now - model_js_1.SPACE_TOMBSTONE_TTL_MS;
    let remote = null;
    let rawRemoteIds = null;
    let remoteScrubbed = false;
    let legacySeed = false;
    let observedSpaceExists = false;
    let observedSpaceRaw = null;
    let observedSpaceVersion = null;
    try {
        let parsed = null;
        let raw = null;
        let fileExists = false;
        if (useObjects) {
            const col = await openSpaceObjectCollection(dir);
            const entry = await col.get(SPACE_OBJECTS_KEY);
            if (entry !== null && entry !== undefined) {
                fileExists = true;
                observedSpaceVersion = typeof entry.version === "string" ? entry.version : null;
                if (typeof entry.value === "string") {
                    raw = entry.value;
                    try {
                        parsed = JSON.parse(raw);
                    }
                    catch {
                        parsed = null;
                    }
                }
                else if (entry.value !== null && typeof entry.value === "object") {
                    parsed = entry.value;
                    raw = JSON.stringify(entry.value);
                }
                else {
                    parsed = null;
                    raw = "";
                }
            }
            else {
                observedSpaceVersion = null;
                // One-time migration seed from legacy skill-library.json if present.
                if (typeof Tools.Files?.read === "function") {
                    const exists = typeof Tools.Files.exists === "function" ? await Tools.Files.exists(path) : { exists: false };
                    if (exists && exists.exists) {
                        fileExists = true;
                        legacySeed = true;
                        const file = await Tools.Files.read(path);
                        raw = file && typeof file.content === "string" ? file.content : "";
                    }
                }
            }
        }
        else {
            const exists = typeof Tools.Files.exists === "function" ? await Tools.Files.exists(path) : { exists: true };
            if (exists && exists.exists) {
                fileExists = true;
                const file = await Tools.Files.read(path);
                raw = file && typeof file.content === "string" ? file.content : "";
            }
        }
        observedSpaceExists = fileExists;
        observedSpaceRaw = fileExists ? raw : null;
        if (fileExists && parsed === null && (!raw || !raw.trim())) {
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
        if (fileExists) {
            if (parsed === null && raw !== null && raw.trim()) {
                try {
                    parsed = JSON.parse(raw);
                }
                catch {
                    parsed = null;
                }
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
    runtime_js_1.ctx.lastSpaceVersion = observedSpaceVersion;
    runtime_js_1.ctx.lastSpaceRawSnapshot = { exists: observedSpaceExists, raw: observedSpaceRaw };
    // Detect legacy plaintext sensitive tombstones in the remote document so they are migrated to SHA-256 hashes before writeback.
    let remoteHadSensitiveTombstone = false;
    const prelimTombstones = cloneTombstoneMap(runtime_js_1.ctx.spaceTombstones);
    if (remote) {
        for (const item of remote.deleted) {
            const scope = item.scope === "remote" ? "remote" : "all";
            if (typeof item.id === "string" && (0, lint_js_1.isSensitiveSkillId)(item.id)) {
                remoteHadSensitiveTombstone = true;
                const hashed = (0, model_js_1.tombstoneHashFor)(item.id);
                (0, model_js_1.setTombstone)(prelimTombstones, hashed, item.at, scope);
            }
            else if ((0, model_js_1.isTombstoneHash)(item.idHash)) {
                (0, model_js_1.setTombstone)(prelimTombstones, item.idHash, item.at, scope);
            }
            else if (typeof item.id === "string" && (0, model_js_1.isValidSkillId)(item.id)) {
                (0, model_js_1.setTombstone)(prelimTombstones, item.id, item.at, scope);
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
                const tomb = (0, model_js_1.lookupTombstone)(prelimTombstones, skill.id, { scope: "remote" });
                if (tomb !== undefined && tomb >= skill.updatedAt) {
                    // User already confirmed removing this shared copy; let the tombstone remove it.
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
    const preMergeLocalUnsafeIds = new Set(evaluateLibrarySyncSafety(runtime_js_1.ctx.library).unsafeEntries.map(item => item.id));
    const merged = (0, model_js_1.mergeSpaceLibrary)(runtime_js_1.ctx.library, safeRemote, runtime_js_1.ctx.state.deviceId || "device", now, runtime_js_1.ctx.spaceTombstones, { localUnsafeIds: preMergeLocalUnsafeIds });
    const tombstonesMigrated = migrateSensitiveTombstones(merged.tombstones);
    runtime_js_1.ctx.spaceTombstones = merged.tombstones;
    runtime_js_1.ctx.lastKnownSpaceSkillIds = remote ? new Set(rawRemoteIds ?? remote.skills.map(skill => skill.id)) : null;
    runtime_js_1.ctx.spaceOverflowDropped = [];
    const combineUnsafe = (localUnsafe) => [...localUnsafe, ...remoteUnsafeEntries];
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
    const needRewriteRemote = remoteScrubbed || remoteHadSensitiveTombstone || tombstonesMigrated || remoteUnsafeTombstoned || legacySeed;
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
 * - Uses a shared-only removal record (`scope: "remote"`) so unconfirmed local copies
 *   on this or other devices are NEVER deleted by subsequent syncs.
 * - Performs an atomic version-checked write on the shared backend (`Tools.Storage.objects`
 *   `expectedVersion` CAS, or single-call `Tools.Files.edit`/`apply`/`create` CAS) and
 *   re-reads + re-merges on version conflict (up to 5 attempts).
 * - Never persists the removal record locally until the shared write is confirmed succeeded.
 */
async function purgeRemoteUnsafeSkill(idHashInput) {
    const idHash = typeof idHashInput === "string" ? idHashInput.trim() : "";
    if (!(0, model_js_1.isTombstoneHash)(idHash))
        return { ok: false, spaceSaved: false, localSaved: false, error: "缺少有效的隔离项标识" };
    const MAX_PURGE_ATTEMPTS = 5;
    let lastDisplayId = "";
    for (let attempt = 0; attempt < MAX_PURGE_ATTEMPTS; attempt++) {
        // Re-read & merge the latest shared Space state before modifying so other devices' additions/edits are preserved.
        await runSpaceSync();
        if (runtime_js_1.ctx.spaceReadFailed)
            return { ok: false, spaceSaved: false, localSaved: false, error: "读取共享空间失败，未移除共享副本，请稍后重试" };
        if (runtime_js_1.ctx.spaceOverflowPaused)
            return { ok: false, spaceSaved: false, localSaved: false, error: "当前多设备同步因超出 40 条已暂停，请先整理本机技能恢复同步后再移除共享副本" };
        let targetEntry = null;
        for (const entry of runtime_js_1.ctx.remoteUnsafeSkills.values()) {
            if (entry.idHash === idHash) {
                targetEntry = entry;
                break;
            }
        }
        if (!targetEntry) {
            if (attempt > 0) {
                return {
                    ok: true,
                    alreadyRemoved: true,
                    idHash,
                    displayId: lastDisplayId || "[共享隔离项]",
                    replacedWithLocal: false,
                    retries: attempt,
                    spaceSaved: true,
                    localSaved: true,
                };
            }
            return { ok: false, spaceSaved: false, localSaved: false, error: "未找到待清理的共享空间隔离项（可能已被其他设备清理）" };
        }
        const displayId = (0, lint_js_1.safeSkillLabel)(targetEntry.skill.id);
        lastDisplayId = displayId;
        const now = Date.now();
        const minNextTs = Math.max(now, (typeof targetEntry.skill.updatedAt === "number" ? targetEntry.skill.updatedAt : 0) + 1);
        const localMatch = runtime_js_1.ctx.library?.skills?.find(item => item.id === targetEntry.skill.id) ?? null;
        const localCleanReplacement = localMatch && !(0, lint_js_1.inspectSkillSafety)(localMatch).unsafe ? localMatch : null;
        const expectedVersion = runtime_js_1.ctx.lastSpaceVersion;
        const expectedSnapshot = runtime_js_1.ctx.lastSpaceRawSnapshot
            ? { exists: runtime_js_1.ctx.lastSpaceRawSnapshot.exists, raw: runtime_js_1.ctx.lastSpaceRawSnapshot.raw }
            : null;
        // Snapshot in-memory state ONLY (never write to local storage before the shared write succeeds).
        const prevTombstones = cloneTombstoneMap(runtime_js_1.ctx.spaceTombstones);
        const prevRemoteUnsafe = new Map(runtime_js_1.ctx.remoteUnsafeSkills);
        const prevUnsafeSkills = runtime_js_1.ctx.spaceUnsafeSkills.slice();
        const prevLastSig = runtime_js_1.ctx.lastSpacePushedSig;
        const prevLocalUpdatedAt = localCleanReplacement ? localCleanReplacement.updatedAt : 0;
        runtime_js_1.ctx.remoteUnsafeSkills.delete(targetEntry.skill.id);
        if (localCleanReplacement) {
            // User confirmed replacing the quarantined shared copy with the clean local version.
            localCleanReplacement.updatedAt = Math.max(minNextTs, localCleanReplacement.updatedAt + 1);
            (0, model_js_1.clearTombstone)(runtime_js_1.ctx.spaceTombstones, targetEntry.skill.id, "all");
        }
        else {
            // Scope this removal record strictly to the SHARED copy (`scope: "remote"`) so
            // unconfirmed local copies on this or other devices remain untouched on sync.
            (0, model_js_1.setTombstone)(runtime_js_1.ctx.spaceTombstones, targetEntry.idHash, minNextTs, "remote");
        }
        runtime_js_1.ctx.lastSpacePushedSig = null;
        const pushRes = await pushSpaceIfChanged({
            requireAtomic: true,
            persistPendingOnFailure: false,
            expectedVersion,
            expectedSnapshot,
        });
        if (pushRes && pushRes.conflict === true) {
            // Roll back in-memory mutations (nothing was written to local disk) and re-merge latest Space version.
            runtime_js_1.ctx.spaceTombstones = prevTombstones;
            runtime_js_1.ctx.remoteUnsafeSkills = prevRemoteUnsafe;
            runtime_js_1.ctx.spaceUnsafeSkills = prevUnsafeSkills;
            runtime_js_1.ctx.lastSpacePushedSig = prevLastSig;
            if (localCleanReplacement)
                localCleanReplacement.updatedAt = prevLocalUpdatedAt;
            (0, logger_js_1.logWarn)("sync", "purge-conflict-retry", { id: displayId, attempt: attempt + 1 });
            continue;
        }
        if (!pushRes || pushRes.spaceSaved !== true) {
            // Roll back in-memory mutations ONLY: because `persistPendingOnFailure: false` never
            // wrote the removal record to local storage, a restart cannot replay a failed purge.
            runtime_js_1.ctx.spaceTombstones = prevTombstones;
            runtime_js_1.ctx.remoteUnsafeSkills = prevRemoteUnsafe;
            runtime_js_1.ctx.spaceUnsafeSkills = prevUnsafeSkills;
            runtime_js_1.ctx.lastSpacePushedSig = prevLastSig;
            if (localCleanReplacement)
                localCleanReplacement.updatedAt = prevLocalUpdatedAt;
            return {
                ok: false,
                spaceSaved: false,
                spaceError: pushRes?.spaceError || pushRes?.error || "写入共享空间失败",
                localSaved: false,
                error: pushRes?.error || "写入共享空间失败，未移除共享副本",
            };
        }
        // Shared Space atomic write succeeded! `pushSpaceIfChanged` already persisted the
        // removal record locally after confirming shared write success; persist local library
        // update (if replacing with clean local copy) independently.
        let localSaved = pushRes.localSaved !== false;
        let localError = pushRes.localError;
        if (localCleanReplacement && runtime_js_1.ctx.store && runtime_js_1.ctx.library) {
            try {
                const libJson = JSON.stringify(runtime_js_1.ctx.library);
                await runtime_js_1.ctx.store.edit(preferences => {
                    preferences.set("library", runtime_js_1.ctx.library);
                });
                runtime_js_1.ctx.lastSavedLibraryJson = libJson;
            }
            catch (err) {
                localSaved = false;
                const errMsg = (0, model_js_1.errorText)(err);
                localError = localError ? `${localError}; ${errMsg}` : errMsg;
                (0, logger_js_1.logWarn)("sync", "purge-local-save-failed", { id: displayId, error: errMsg });
            }
        }
        (0, logger_js_1.logInfo)("sync", "remote-unsafe-purged", {
            id: displayId,
            idHash: targetEntry.idHash,
            replacedWithLocal: Boolean(localCleanReplacement) || undefined,
            retries: attempt > 0 ? attempt : undefined,
            spaceSaved: true,
            localSaved,
        });
        return {
            ok: true,
            idHash: targetEntry.idHash,
            displayId,
            replacedWithLocal: Boolean(localCleanReplacement),
            retries: attempt,
            spaceSaved: true,
            localSaved,
            ...(localError ? { localError } : {}),
        };
    }
    return {
        ok: false,
        conflict: true,
        spaceSaved: false,
        localSaved: false,
        error: "共享空间持续被其他设备更新（冲突重试多次未成功），未移除共享副本，请稍后重试",
    };
}
/** Throttled refresh so changes made on other devices show up during a long-lived session. */
async function refreshSpaceIfStale() {
    if (!runtime_js_1.ctx.library || !runtime_js_1.ctx.state)
        return;
    if (Date.now() - runtime_js_1.ctx.lastSpaceSyncAt < SPACE_SYNC_TTL_MS)
        return;
    await runSpaceSync();
}
