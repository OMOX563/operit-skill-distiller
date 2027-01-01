"use strict";
/**
 * Compose DSL management screen for the plugin-internal distilled skill
 * library (toolbox → 经验沉淀技能库). Mirrors the World Book manager pattern:
 * a lazy list of cards, a detail view with content / attachments / history /
 * usage, enable & archive switches, rollback and delete with confirmation.
 * All state lives in the main runtime; this screen only calls it over IPC.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = Screen;
function callMain(payload) {
    return ToolPkg.ipc.call("skill_distiller.request", payload, { targetRuntime: "main" });
}
function messageOf(error) {
    return error instanceof Error ? error.message : String(error);
}
function formatTime(timestamp) {
    if (!timestamp)
        return "未知";
    const date = new Date(timestamp);
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function Screen(ctx) {
    const UI = ctx.UI;
    const Modifier = ctx.Modifier;
    const colors = ctx.MaterialTheme.colorScheme;
    const [skills, setSkills] = ctx.useState("sd.library.skills", []);
    const [loading, setLoading] = ctx.useState("sd.library.loading", false);
    const [loaded, setLoaded] = ctx.useState("sd.library.loaded", false);
    const [view, setView] = ctx.useState("sd.library.view", "list");
    const [detail, setDetail] = ctx.useState("sd.library.detail", null);
    const [confirmDeleteId, setConfirmDeleteId] = ctx.useState("sd.library.confirmDelete", "");
    const [confirmPurgeHash, setConfirmPurgeHash] = ctx.useState("sd.library.confirmPurgeHash", "");
    const [busyId, setBusyId] = ctx.useState("sd.library.busy", "");
    const [syncWarning, setSyncWarning] = ctx.useState("sd.library.syncWarning", "");
    const [unsafeWarning, setUnsafeWarning] = ctx.useState("sd.library.unsafeWarning", "");
    const [unsafeIds, setUnsafeIds] = ctx.useState("sd.library.unsafeIds", []);
    const [remoteUnsafeItems, setRemoteUnsafeItems] = ctx.useState("sd.library.remoteUnsafeItems", []);
    async function reload(force = false, refreshDetail = true) {
        if (loading || (loaded && !force))
            return;
        setLoading(true);
        try {
            const list = await callMain({ action: "library_list" });
            setSkills(Array.isArray(list) ? list : []);
            try {
                const syncState = await callMain({ action: "sync_status" });
                setSyncWarning(syncState && syncState.paused && typeof syncState.message === "string" ? syncState.message : "");
                setUnsafeWarning(syncState && typeof syncState.unsafeMessage === "string" ? syncState.unsafeMessage : "");
                const allUnsafe = syncState && Array.isArray(syncState.unsafeSkills) ? syncState.unsafeSkills : [];
                setUnsafeIds(allUnsafe.filter(item => !item.remoteBlocked).map(item => item.id));
                setRemoteUnsafeItems(allUnsafe.filter(item => item.remoteBlocked === true && typeof item.idHash === "string" && item.idHash));
            }
            catch {
                setSyncWarning("");
                setUnsafeWarning("");
                setUnsafeIds([]);
                setRemoteUnsafeItems([]);
            }
            if (refreshDetail && detail) {
                const fresh = await callMain({ action: "library_get", id: detail.id });
                setDetail(fresh && typeof fresh === "object" && fresh.id ? fresh : null);
                if (!fresh)
                    setView("list");
            }
        }
        catch (error) {
            await ctx.showToast(`读取技能库失败：${messageOf(error)}`);
        }
        finally {
            setLoading(false);
            setLoaded(true);
        }
    }
    async function openDetail(id) {
        if (busyId)
            return;
        setBusyId(id);
        try {
            const skill = await callMain({ action: "library_get", id });
            if (skill && skill.id) {
                setDetail(skill);
                setConfirmDeleteId("");
                setView("detail");
            }
            else {
                await ctx.showToast("技能不存在或已被删除");
                await reload(true);
            }
        }
        catch (error) {
            await ctx.showToast(`读取失败：${messageOf(error)}`);
        }
        finally {
            setBusyId("");
        }
    }
    async function toggleEnabled(id, enabled) {
        if (busyId)
            return;
        setBusyId(id);
        try {
            const result = await callMain({ action: "library_set_enabled", id, enabled });
            if (!result || !result.ok)
                await ctx.showToast(result?.error || "操作失败");
            else if (detail && detail.id === id)
                setDetail({ ...detail, enabled: result.enabled === true });
        }
        catch (error) {
            await ctx.showToast(`操作失败：${messageOf(error)}`);
        }
        finally {
            setBusyId("");
            setLoaded(false);
            setConfirmDeleteId("");
            await reload(true);
        }
    }
    async function toggleArchive(id, archived, displayId) {
        if (busyId)
            return;
        setBusyId(id);
        try {
            const result = await callMain({ action: "library_archive", id, archived });
            if (!result || !result.ok) {
                await ctx.showToast(result?.error || "操作失败");
            }
            else {
                const label = result.displayId || displayId || "目标技能";
                await ctx.showToast(result.archived ? `已归档技能 ${label}` : `已恢复技能 ${label}`);
                if (detail && detail.id === id)
                    setDetail({ ...detail, archived: result.archived === true });
            }
        }
        catch (error) {
            await ctx.showToast(`操作失败：${messageOf(error)}`);
        }
        finally {
            setBusyId("");
            setLoaded(false);
            await reload(true);
        }
    }
    async function restoreVersion(id, version) {
        if (busyId)
            return;
        setBusyId(id);
        try {
            const result = await callMain({
                action: "library_restore",
                id,
                version,
            });
            if (!result || !result.saved)
                await ctx.showToast(result?.error || "恢复失败");
            else
                await ctx.showToast(`已从 v${result.restoredFrom} 恢复到 v${result.version}`);
        }
        catch (error) {
            await ctx.showToast(`恢复失败：${messageOf(error)}`);
        }
        finally {
            setBusyId("");
            setLoaded(false);
            await reload(true);
        }
    }
    async function removeSkill(id, displayId) {
        if (busyId)
            return;
        setBusyId(id);
        try {
            const result = await callMain({ action: "library_delete", id, confirmed: true });
            if (!result || !result.ok) {
                await ctx.showToast(result?.error || "删除失败");
            }
            else {
                const label = result.displayId || displayId || "目标技能";
                await ctx.showToast(result.localOnlyDelete
                    ? `读取共享空间失败，仅已删除本机副本「${label}」（如存在同名共享副本，恢复同步后需另行确认）`
                    : (result.preservedRemoteUnsafe
                        ? `已删除本机副本「${label}」（同名共享隔离副本已保留，如需移除请在上方单独确认）`
                        : `已删除技能 ${label}`));
                if (detail && detail.id === id) {
                    setDetail(null);
                    setView("list");
                }
            }
        }
        catch (error) {
            await ctx.showToast(`删除失败：${messageOf(error)}`);
        }
        finally {
            setConfirmDeleteId("");
            setBusyId("");
            setLoaded(false);
            await reload(true, false);
        }
    }
    async function purgeRemoteUnsafe(idHash, displayLabel) {
        if (busyId)
            return;
        setBusyId(idHash);
        try {
            const result = await callMain({ action: "library_purge_remote_unsafe", idHash, confirmed: true });
            if (!result || !result.ok) {
                await ctx.showToast(result?.error || "移除共享副本失败");
            }
            else {
                const label = result.displayId || displayLabel || "隔离技能";
                const spaceText = result.alreadyRemoved
                    ? `共享副本「${label}」已被其他设备移除`
                    : (result.replacedWithLocal
                        ? `共享空间已用本机安全版本替换「${label}」`
                        : `共享空间已移除「${label}」`);
                const localText = result.localSaved === false
                    ? `；但本机状态保存失败（${result.localError || "请刷新重试"}）`
                    : "，本机状态已保存";
                await ctx.showToast(`${spaceText}${localText}`);
            }
        }
        catch (error) {
            await ctx.showToast(`移除共享副本失败：${messageOf(error)}`);
        }
        finally {
            setConfirmPurgeHash("");
            setBusyId("");
            setLoaded(false);
            await reload(true, false);
        }
    }
    function backToList() {
        setView("list");
        setDetail(null);
        setConfirmDeleteId("");
        void reload(true, false);
    }
    function renderSkillCard(skill) {
        const busy = busyId === skill.id;
        const tags = Array.isArray(skill.tags) ? skill.tags : [];
        const metaParts = [`v${skill.version}`, `更新于 ${formatTime(skill.updatedAt)}`, `读取 ${skill.reads ?? 0} 次`];
        if (skill.archived)
            metaParts.push("已归档");
        else if (!skill.enabled)
            metaParts.push("已停用（不再自动注入）");
        if (skill.suspicious)
            metaParts.push("可疑：失败次数≥成功");
        if (skill.unsafe || (Array.isArray(unsafeIds) && unsafeIds.includes(skill.displayId || skill.id)))
            metaParts.push("本机副本·含凭据已隔离");
        if (Array.isArray(remoteUnsafeItems) && remoteUnsafeItems.some(item => item.id === (skill.displayId || skill.id)))
            metaParts.push("另有同名共享隔离副本");
        return UI.Card({
            key: `sd-skill-${skill.id}`,
            containerColor: colors.surface,
            elevation: 1,
            modifier: Modifier.fillMaxWidth().clickable(() => {
                if (!busy)
                    void openDetail(skill.id);
                return undefined;
            }),
        }, [
            UI.Column({ padding: 12, fillMaxWidth: true, spacing: 6 }, [
                UI.Row({ fillMaxWidth: true, verticalAlignment: "center", spacing: 8 }, [
                    UI.Text({
                        text: skill.displayId || skill.id,
                        style: "bodyMedium",
                        fontWeight: "bold",
                        color: colors.onSurface,
                        maxLines: 1,
                        overflow: "ellipsis",
                        weight: 1,
                        weightFill: false,
                    }),
                    UI.Switch({
                        checked: skill.enabled && !skill.archived && !skill.unsafe,
                        onCheckedChange: (value) => {
                            if (busy)
                                return;
                            if (skill.unsafe) {
                                void ctx.showToast("含敏感凭据已隔离：请先进入详情页清理或删除");
                                return;
                            }
                            if (skill.archived) {
                                void ctx.showToast("已归档：请进入详情页点「恢复归档」后再启用");
                                return;
                            }
                            void toggleEnabled(skill.id, value === true);
                        },
                    }),
                ]),
                UI.Text({ text: skill.description, style: "bodySmall", color: colors.onSurfaceVariant, maxLines: 2, overflow: "ellipsis" }),
                UI.Text({ text: metaParts.join(" · "), style: "labelSmall", color: colors.onSurfaceVariant }),
                ...(tags.length > 0 || skill.category
                    ? [UI.Text({
                            text: `${skill.category ? `#${skill.category} ` : ""}${tags.map(tag => `#${tag}`).join(" ")}`.trim(),
                            style: "labelSmall",
                            color: colors.onSurfaceVariant,
                            maxLines: 1,
                            overflow: "ellipsis",
                        })]
                    : []),
                ...((skill.platforms && skill.platforms.length > 0) || (skill.requiresTools && skill.requiresTools.length > 0)
                    ? [UI.Text({
                            text: [
                                skill.platforms && skill.platforms.length > 0 ? `仅限平台：${skill.platforms.join(", ")}` : "",
                                skill.requiresTools && skill.requiresTools.length > 0 ? `需要工具：${skill.requiresTools.join(", ")}` : "",
                            ].filter(Boolean).join(" · "),
                            style: "labelSmall",
                            color: colors.onSurfaceVariant,
                            maxLines: 1,
                            overflow: "ellipsis",
                        })]
                    : []),
            ]),
        ]);
    }
    function renderList() {
        const items = [];
        const activeCount = skills.filter(skill => skill.enabled && !skill.archived).length;
        const archivedCount = skills.filter(skill => skill.archived === true).length;
        items.push(UI.Row({ key: "sd-header", fillMaxWidth: true, verticalAlignment: "center", spacing: 10 }, [
            UI.Box({
                width: 34,
                height: 34,
                contentAlignment: "center",
                modifier: Modifier.clip({ cornerRadius: 8 }).background(colors.primaryContainer),
            }, [UI.Icon({ name: "autoAwesome", tint: colors.onPrimaryContainer, size: 18 })]),
            UI.Column({ weight: 1, spacing: 2 }, [
                UI.Text({ text: "经验沉淀技能库", style: "titleMedium", fontWeight: "bold", color: colors.onSurface }),
                UI.Text({
                    text: `共 ${skills.length} 个 · 启用 ${activeCount} 个${archivedCount > 0 ? ` · 已归档 ${archivedCount} 个` : ""}（插件自动沉淀，不进入正式技能列表）`,
                    style: "bodySmall",
                    color: colors.onSurfaceVariant,
                }),
            ]),
            UI.IconButton({ onClick: () => { void reload(true); }, icon: "refresh" }),
        ]));
        if (syncWarning) {
            items.push(UI.Card({ key: "sd-sync-warning", containerColor: colors.errorContainer, elevation: 0, fillMaxWidth: true }, [
                UI.Column({ padding: 12, fillMaxWidth: true, spacing: 4 }, [
                    UI.Text({ text: "多设备同步已暂停（超出 40 条上限）", style: "labelLarge", fontWeight: "bold", color: colors.onErrorContainer }),
                    UI.Text({ text: syncWarning, style: "bodySmall", color: colors.onErrorContainer }),
                ]),
            ]));
        }
        if (unsafeWarning) {
            const warningChildren = [
                UI.Text({ text: "发现含凭据旧技能（已隔离）", style: "labelLarge", fontWeight: "bold", color: colors.onErrorContainer }),
                UI.Text({ text: unsafeWarning, style: "bodySmall", color: colors.onErrorContainer }),
            ];
            if (Array.isArray(remoteUnsafeItems) && remoteUnsafeItems.length > 0) {
                for (const item of remoteUnsafeItems) {
                    const hash = item.idHash;
                    const label = item.id || "[敏感技能名已遮盖]";
                    const areaText = Array.isArray(item.areas) && item.areas.length > 0 ? `（${item.areas.join("/")}）` : "";
                    const splitHint = item.hasLocalCopy ? " · 与本机同名副本独立" : "";
                    const confirmingPurge = confirmPurgeHash === hash;
                    const itemBusy = busyId === hash;
                    warningChildren.push(UI.Row({ key: `sd-remote-unsafe-${hash}`, fillMaxWidth: true, verticalAlignment: "center", spacing: 8 }, [
                        UI.Text({
                            text: `共享副本：${label}${areaText}${splitHint}`,
                            style: "labelSmall",
                            color: colors.onErrorContainer,
                            maxLines: 2,
                            overflow: "ellipsis",
                            weight: 1,
                            weightFill: false,
                        }),
                        UI.OutlinedButton({
                            onClick: () => {
                                if (itemBusy)
                                    return;
                                if (!confirmingPurge) {
                                    setConfirmPurgeHash(hash);
                                    void ctx.showToast(`再点一次确认从共享空间移除「${label}」`);
                                    return;
                                }
                                void purgeRemoteUnsafe(hash, label);
                            },
                            enabled: !itemBusy,
                            height: 30,
                            contentPadding: { horizontal: 10 },
                        }, [UI.Text({ text: confirmingPurge ? "确认移除共享副本" : "移除共享副本", style: "labelSmall", fontSize: 11 })]),
                    ]));
                }
            }
            items.push(UI.Card({ key: "sd-unsafe-warning", containerColor: colors.errorContainer, elevation: 0, fillMaxWidth: true }, [
                UI.Column({ padding: 12, fillMaxWidth: true, spacing: 6 }, warningChildren),
            ]));
        }
        if (loading && !loaded) {
            items.push(UI.Card({ key: "sd-loading", containerColor: colors.surfaceVariant, elevation: 0, fillMaxWidth: true }, [
                UI.Column({ padding: 24, fillMaxWidth: true, horizontalAlignment: "center", spacing: 8 }, [
                    UI.CircularProgressIndicator({}),
                    UI.Text({ text: "正在读取技能库…", color: colors.onSurfaceVariant }),
                ]),
            ]));
        }
        else if (skills.length === 0) {
            items.push(UI.Card({ key: "sd-empty", containerColor: colors.surfaceVariant, elevation: 0, fillMaxWidth: true }, [
                UI.Column({ padding: 20, fillMaxWidth: true, spacing: 6 }, [
                    UI.Text({ text: "还没有沉淀的技能", style: "titleSmall", fontWeight: "bold", color: colors.onSurface }),
                    UI.Text({
                        text: "完成一个需要多次工具调用的任务后，等 N 分钟（默认 3 分钟），子代理会把可复用的做法沉淀到这里；也可以在对话里说“把刚才的做法总结成技能”立即沉淀。",
                        style: "bodySmall",
                        color: colors.onSurfaceVariant,
                    }),
                ]),
            ]));
        }
        else {
            for (const skill of skills)
                items.push(renderSkillCard(skill));
        }
        return items;
    }
    function renderDetail(skill) {
        const items = [];
        const busy = busyId === skill.id;
        const confirming = confirmDeleteId === skill.id;
        const files = Array.isArray(skill.files) ? skill.files : [];
        const history = Array.isArray(skill.history) ? skill.history : [];
        const tags = Array.isArray(skill.tags) ? skill.tags : [];
        const safeLabel = skill.displayId || skill.id;
        items.push(UI.Row({ key: "sd-detail-header", fillMaxWidth: true, verticalAlignment: "center", spacing: 8 }, [
            UI.IconButton({ onClick: () => backToList(), icon: "arrowBack" }),
            UI.Column({ weight: 1, spacing: 2 }, [
                UI.Text({ text: safeLabel, style: "titleMedium", fontWeight: "bold", color: colors.onSurface, maxLines: 1, overflow: "ellipsis" }),
                UI.Text({
                    text: `v${skill.version} · 更新于 ${formatTime(skill.updatedAt)} · 读取 ${skill.usage?.reads ?? skill.reads ?? 0} 次${(skill.usage?.lastReadAt ?? skill.lastReadAt) ? `（最近 ${formatTime(skill.usage?.lastReadAt ?? skill.lastReadAt)}）` : ""}${skill.sourceTitle ? ` · 来自「${skill.sourceTitle}」` : ""}`,
                    style: "labelSmall",
                    color: colors.onSurfaceVariant,
                }),
            ]),
        ]));
        if (skill.unsafe) {
            const areaText = Array.isArray(skill.unsafeAreas) && skill.unsafeAreas.length > 0 ? `（命中：${skill.unsafeAreas.join("/")}）` : "";
            items.push(UI.Card({ key: "sd-detail-unsafe", containerColor: colors.errorContainer, elevation: 0, fillMaxWidth: true }, [
                UI.Column({ padding: 12, fillMaxWidth: true, spacing: 4 }, [
                    UI.Text({ text: `含敏感凭据，已隔离${areaText}`, style: "labelLarge", fontWeight: "bold", color: colors.onErrorContainer }),
                    UI.Text({ text: "该技能已从系统提示目录、模型工具与跨设备同步中隔离，仅限本机查看；请清理凭据或点击下方删除。", style: "bodySmall", color: colors.onErrorContainer }),
                ]),
            ]));
        }
        if (skill.archived) {
            items.push(UI.Text({ text: "已归档：不注入系统提示、不在搜索默认结果中，可随时恢复。", style: "labelSmall", color: colors.onSurfaceVariant }));
        }
        if (skill.category || tags.length > 0) {
            items.push(UI.Text({
                text: `${skill.category ? `类别：${skill.category}` : ""}${skill.category && tags.length ? " · " : ""}${tags.length ? `标签：${tags.map(tag => `#${tag}`).join(" ")}` : ""}`,
                style: "labelSmall",
                color: colors.onSurfaceVariant,
            }));
        }
        const triggers = Array.isArray(skill.triggers) ? skill.triggers : [];
        if (triggers.length > 0) {
            items.push(UI.Text({
                text: `触发短语：${triggers.join(" / ")}`,
                style: "labelSmall",
                color: colors.onSurfaceVariant,
            }));
        }
        const platforms = Array.isArray(skill.platforms) ? skill.platforms : [];
        const requiresTools = Array.isArray(skill.requiresTools) ? skill.requiresTools : [];
        if (platforms.length > 0 || requiresTools.length > 0) {
            items.push(UI.Text({
                text: [
                    platforms.length > 0 ? `仅在平台生效：${platforms.join(", ")}` : "",
                    requiresTools.length > 0 ? `需要工具可用：${requiresTools.join(", ")}` : "",
                ].filter(Boolean).join(" · ") + "（条件不满足时不注入系统提示、搜索默认也不返回）",
                style: "labelSmall",
                color: colors.onSurfaceVariant,
            }));
        }
        const outcomes = skill.usage?.outcomes ?? skill.outcomes ?? { success: 0, failure: 0, unknown: 0 };
        const lastOutcome = skill.usage?.lastOutcome ?? skill.lastOutcome;
        const suspicious = typeof skill.suspicious === "boolean"
            ? skill.suspicious
            : (outcomes.failure > 0 && outcomes.failure >= outcomes.success);
        const outcomeText = `任务反馈：成功 ${outcomes.success} · 失败 ${outcomes.failure} · 未判定 ${outcomes.unknown}`
            + (lastOutcome ? `（最近：${lastOutcome.status === "success" ? "成功" : lastOutcome.status === "failure" ? "失败" : "未判定"} @ ${formatTime(lastOutcome.at)}）` : "");
        items.push(UI.Card({ key: "sd-detail-outcome", containerColor: suspicious ? colors.errorContainer : colors.surfaceVariant, elevation: 0, fillMaxWidth: true }, [
            UI.Column({ padding: 12, fillMaxWidth: true, spacing: 4 }, [
                UI.Text({ text: "使用反馈（模型读取该技能后所属任务的结果；子代理复盘读取不计）", style: "labelLarge", fontWeight: "bold", color: colors.onSurface }),
                UI.Text({ text: outcomeText, style: "labelSmall", color: colors.onSurfaceVariant }),
                ...(suspicious
                    ? [UI.Text({ text: "可疑：失败次数已达到或超过成功次数，建议复查正文或归档", style: "labelSmall", color: colors.onSurface })]
                    : []),
            ]),
        ]));
        items.push(UI.Card({ key: "sd-detail-desc", containerColor: colors.surfaceVariant, elevation: 0, fillMaxWidth: true }, [
            UI.Column({ padding: 12, fillMaxWidth: true, spacing: 6 }, [
                UI.Text({ text: "触发描述（description）", style: "labelLarge", fontWeight: "bold", color: colors.onSurface }),
                UI.Text({ text: skill.description, style: "bodySmall", color: colors.onSurface }),
            ]),
        ]));
        items.push(UI.Card({ key: "sd-detail-content", containerColor: colors.surface, elevation: 1, fillMaxWidth: true }, [
            UI.Column({ padding: 12, fillMaxWidth: true, spacing: 6 }, [
                UI.Text({ text: `技能正文（content，${skill.content.length} 字）`, style: "labelLarge", fontWeight: "bold", color: colors.onSurface }),
                UI.Text({ text: skill.content, style: "bodySmall", color: colors.onSurface, fontSize: 13 }),
            ]),
        ]));
        if (files.length > 0) {
            items.push(UI.Card({ key: "sd-detail-files", containerColor: colors.surfaceVariant, elevation: 0, fillMaxWidth: true }, [
                UI.Column({ padding: 12, fillMaxWidth: true, spacing: 6 }, [
                    UI.Text({ text: `附件（${files.length} 个，按需读取）`, style: "labelLarge", fontWeight: "bold", color: colors.onSurface }),
                    ...files.map(file => UI.Text({
                        key: `sd-file-${file.path}`,
                        text: `${file.path} · ${file.content.length} 字`,
                        style: "labelSmall",
                        color: colors.onSurfaceVariant,
                    })),
                ]),
            ]));
        }
        if (history.length > 0) {
            const historyNodes = [
                UI.Text({ text: `历史版本（可回滚，${history.length} 个）`, style: "labelLarge", fontWeight: "bold", color: colors.onSurface }),
            ];
            for (const snapshot of history) {
                historyNodes.push(UI.Row({ key: `sd-history-${snapshot.version}`, fillMaxWidth: true, verticalAlignment: "center", spacing: 8 }, [
                    UI.Text({
                        text: `v${snapshot.version} · ${formatTime(snapshot.at)} · ${snapshot.content.length} 字`,
                        style: "labelSmall",
                        color: colors.onSurfaceVariant,
                        weight: 1,
                        weightFill: false,
                    }),
                    UI.OutlinedButton({
                        onClick: () => {
                            if (!busy)
                                void restoreVersion(skill.id, snapshot.version);
                        },
                        height: 30,
                        contentPadding: { horizontal: 10 },
                    }, [UI.Text({ text: "恢复此版", style: "labelSmall", fontSize: 11 })]),
                ]));
            }
            items.push(UI.Card({ key: "sd-detail-history", containerColor: colors.surfaceVariant, elevation: 0, fillMaxWidth: true }, [
                UI.Column({ padding: 12, fillMaxWidth: true, spacing: 6 }, historyNodes),
            ]));
        }
        items.push(UI.Row({ key: "sd-detail-enabled", fillMaxWidth: true, verticalAlignment: "center", spacing: 10 }, [
            UI.Column({ weight: 1, spacing: 2 }, [
                UI.Text({ text: "注入系统提示", style: "bodyMedium", color: colors.onSurface }),
                UI.Text({
                    text: skill.archived
                        ? "已归档：不会注入系统提示（恢复归档后才生效）"
                        : skill.enabled
                            ? "已启用：模型能看到这条技能的 id 与触发描述，并用 distilled_skill_read 读取全文"
                            : "已停用：不再自动注入系统提示；模型仍可主动用 distilled_skill_search / distilled_skill_read 搜索并读取这条技能",
                    style: "labelSmall",
                    color: colors.onSurfaceVariant,
                }),
            ]),
            UI.Switch({
                checked: skill.enabled && !skill.archived && !skill.unsafe,
                onCheckedChange: (value) => {
                    if (busy)
                        return;
                    if (skill.unsafe) {
                        void ctx.showToast("含敏感凭据已隔离：请先清理凭据或删除");
                        return;
                    }
                    if (skill.archived) {
                        void ctx.showToast("已归档：请先点「恢复归档」");
                        return;
                    }
                    void toggleEnabled(skill.id, value === true);
                },
            }),
        ]));
        items.push(UI.Row({ key: "sd-detail-actions", fillMaxWidth: true, spacing: 10 }, [
            UI.OutlinedButton({ onClick: () => backToList(), weight: 1, height: 36, contentPadding: { horizontal: 12 } }, [UI.Text({ text: "返回列表", style: "labelMedium", fontSize: 12 })]),
            UI.OutlinedButton({
                onClick: () => {
                    if (!busy)
                        void toggleArchive(skill.id, skill.archived !== true, safeLabel);
                },
                weight: 1,
                height: 36,
                contentPadding: { horizontal: 12 },
            }, [UI.Text({ text: skill.archived ? "恢复归档" : "归档技能", style: "labelMedium", fontSize: 12 })]),
        ]));
        items.push(UI.Button({
            key: "sd-detail-delete",
            onClick: () => {
                if (busy)
                    return;
                if (!confirming) {
                    setConfirmDeleteId(skill.id);
                    void ctx.showToast(`再点一次删除「${safeLabel}」`);
                    return;
                }
                void removeSkill(skill.id, safeLabel);
            },
            enabled: !busy,
            fillMaxWidth: true,
            height: 36,
            contentPadding: { horizontal: 12 },
        }, [UI.Text({ text: confirming ? "再次点击确认删除（不可恢复）" : "删除技能", style: "labelMedium", fontSize: 12 })]));
        return items;
    }
    const items = view === "detail" && detail ? renderDetail(detail) : renderList();
    return UI.LazyColumn({
        key: "sd-library-root",
        fillMaxSize: true,
        spacing: 10,
        padding: { horizontal: 12, vertical: 8 },
        onLoad: async () => {
            // Non-forced: repeated compositions must not re-trigger a load loop.
            await reload(false);
        },
    }, items);
}
