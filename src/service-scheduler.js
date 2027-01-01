"use strict";
/**
 * Task-end observer, signal-driven queue admission, delayed subagent dispatch,
 * subagent reconciliation, completion notifications, and subagent chat paging.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.onRuntimeEvent = onRuntimeEvent;
exports.tick = tick;
exports.chatPage = chatPage;
exports.chatPageForHost = chatPageForHost;
exports.captureChatCutoff = captureChatCutoff;
exports.notifyJobCompletion = notifyJobCompletion;
const model_js_1 = require("./model.js");
const prompt_js_1 = require("./prompt.js");
const subagent_js_1 = require("./subagent.js");
const trigger_js_1 = require("./trigger.js");
const context_js_1 = require("./context.js");
const lint_js_1 = require("./lint.js");
const logger_js_1 = require("./logger.js");
const runtime_js_1 = require("./service-runtime.js");
const traces_js_1 = require("./service-traces.js");
const store_js_1 = require("./service-store.js");
const library_js_1 = require("./service-library.js");
function settleUnreachable(job, message) {
    const now = Date.now();
    const trackedMin = Math.round((now - job.updatedAt) / 60000);
    if (now - job.updatedAt > model_js_1.STALE_SPAWN_MS) {
        job.status = "done";
        (0, store_js_1.setJobError)(job, `${message}; tracking expired`, now);
        job.updatedAt = now;
        (0, logger_js_1.logWarn)("subagent", "tracking-expired", { chat: job.chatId, agent: job.agentId, trackedMin });
        return;
    }
    const nextError = (0, model_js_1.truncateText)((0, lint_js_1.redactSecrets)(message), model_js_1.MAX_ERROR_CHARS);
    const first = job.error !== nextError;
    (0, store_js_1.setJobError)(job, message, now);
    if (first)
        (0, logger_js_1.logWarn)("subagent", "unreachable", { chat: job.chatId, agent: job.agentId, error: (0, lint_js_1.redactSecrets)(message) });
}
function sanitizeOutcomeForNotice(outcome) {
    if (!outcome || typeof outcome !== "object")
        return outcome;
    const clean = (0, lint_js_1.redactDeep)(outcome);
    if (typeof clean.id === "string")
        clean.id = (0, lint_js_1.safeSkillLabel)(clean.id);
    return clean;
}
async function notifyJobCompletion(job, response) {
    const noticeRaw = (0, model_js_1.buildCompletionNotice)({
        skill: job.skill ? sanitizeOutcomeForNotice(job.skill) : undefined,
        skills: Array.isArray(job.skills) ? job.skills.map(sanitizeOutcomeForNotice) : undefined,
        result: (0, lint_js_1.redactSecrets)(response),
    });
    const notice = noticeRaw ? { title: (0, lint_js_1.redactSecrets)(noticeRaw.title), message: (0, lint_js_1.redactSecrets)(noticeRaw.message) } : noticeRaw;
    if (!notice) {
        (0, logger_js_1.logDebug)("notify", "skipped", {
            chat: job.chatId,
            hasSkill: Boolean(job.skill || (Array.isArray(job.skills) && job.skills.length > 0)),
            replyChars: response.length,
        });
        return;
    }
    const fields = {
        chat: job.chatId,
        title: notice.title,
        id: job.skill?.id ? (0, lint_js_1.safeSkillLabel)(job.skill.id) : undefined,
        action: job.skill?.action,
        version: job.skill?.version,
        skillsCount: Array.isArray(job.skills) && job.skills.length > 1 ? job.skills.length : undefined,
    };
    try {
        await Tools.System.sendNotification((0, model_js_1.truncateText)(notice.message, model_js_1.MAX_NOTICE_CHARS), (0, model_js_1.truncateText)(notice.title, 60));
        (0, logger_js_1.logInfo)("notify", "sent", fields);
    }
    catch (error) {
        (0, logger_js_1.logWarn)("notify", "notification-failed", { chat: job.chatId, title: notice.title, error: (0, model_js_1.errorText)(error) });
        try {
            await Tools.System.toast(`${notice.title}：${(0, model_js_1.truncateText)(notice.message.replace(/\n/g, " "), 120)}`);
            (0, logger_js_1.logInfo)("notify", "toast-fallback", { chat: job.chatId, title: notice.title });
        }
        catch (toastError) {
            (0, logger_js_1.logError)("notify", "toast-failed", { chat: job.chatId, error: (0, model_js_1.errorText)(toastError) });
        }
    }
}
function onRuntimeEvent(payload) {
    return (0, runtime_js_1.serial)(async () => {
        const chatId = typeof payload.chatId === "string" ? payload.chatId.trim() : "";
        if (!chatId)
            return;
        const isActive = payload.isActive === true;
        const previousEntry = runtime_js_1.ctx.activity.get(chatId);
        const previouslyActive = previousEntry?.active === true;
        (0, logger_js_1.logDebug)("trigger", "event", {
            chat: chatId,
            state: typeof payload.state === "string" ? payload.state : "-",
            active: isActive,
            round: (0, trigger_js_1.roundCount)(payload),
            hostTurn: (0, trigger_js_1.turnToolCount)(payload),
            session: payload.currentSessionToolCount,
            titleChars: typeof payload.taskTitle === "string" ? payload.taskTitle.length : undefined,
        });
        if (isActive && previousEntry && !previouslyActive) {
            runtime_js_1.ctx.toolCounts.delete(chatId);
            (0, traces_js_1.clearTrace)(chatId);
        }
        runtime_js_1.ctx.activity.delete(chatId);
        runtime_js_1.ctx.activity.set(chatId, { active: isActive, at: Date.now() });
        if (runtime_js_1.ctx.activity.size > 256) {
            const oldest = runtime_js_1.ctx.activity.keys().next().value;
            if (typeof oldest === "string" && oldest !== chatId)
                runtime_js_1.ctx.activity.delete(oldest);
        }
        if (previouslyActive !== isActive) {
            (0, logger_js_1.logInfo)("trigger", "activity", {
                chat: chatId,
                active: isActive,
                state: typeof payload.state === "string" ? payload.state : "-",
                round: (0, trigger_js_1.roundCount)(payload),
            });
        }
        if (!(0, trigger_js_1.detectTaskEnd)(payload, previouslyActive).ended)
            return;
        const current = await (0, store_js_1.open)();
        if (current.ignoreChatIds.includes(chatId)) {
            runtime_js_1.ctx.toolCounts.delete(chatId);
            (0, traces_js_1.clearTrace)(chatId);
            runtime_js_1.ctx.chatReadSkills.delete(chatId);
            (0, runtime_js_1.noteSkip)("ignored chat");
            (0, logger_js_1.logInfo)("trigger", "skip", { chat: chatId, reason: "ignored chat (distiller subagent)" });
            return;
        }
        // Snapshot skills read during this task before outcome settlement clears them (Refine-on-Use).
        const usedSkills = (0, library_js_1.peekChatReadSkills)(chatId);
        const now = Date.now();
        await (0, library_js_1.recordUsageOutcome)(chatId, typeof payload.state === "string" && payload.state === "error" ? "failure" : "success", now);
        const config = await (0, runtime_js_1.readConfig)();
        const counted = runtime_js_1.ctx.toolCounts.get(chatId) ?? 0;
        const traceEntries = (0, traces_js_1.getTrace)(chatId);
        const traceSignal = (0, trigger_js_1.analyzeToolTrace)(traceEntries);
        // Track hashed repeat-pattern count strictly for enabled, non-error, unqueued turns (same-chat keywords only).
        const isErrorEnd = typeof payload.state === "string" && payload.state.toLowerCase() === "error";
        const alreadyQueued = Boolean((0, model_js_1.findActiveJob)(current, chatId));
        const resolvedForPattern = (0, trigger_js_1.resolveToolCount)({
            hostTurn: (0, trigger_js_1.turnToolCount)(payload),
            counted,
            round: (0, trigger_js_1.roundCount)(payload),
        });
        const patternHash = config.enabled && !isErrorEnd && !alreadyQueued && resolvedForPattern.effective >= 2 && !traceSignal.allReadOnly
            ? (0, traces_js_1.computePatternHash)(traceSignal.toolNames, (0, traces_js_1.getChatKeywordsOnly)(chatId))
            : "";
        const repeatHits = patternHash ? (0, traces_js_1.recordRepeatPattern)(patternHash, chatId, now) : 0;
        const decision = (0, trigger_js_1.decideQueue)({
            payload,
            previouslyActive,
            config,
            state: current,
            now,
            countedToolCalls: counted,
            traceSignal,
            usedSkills,
            repeatHits,
        });
        runtime_js_1.ctx.toolCounts.delete(chatId);
        const gateFields = {
            chat: chatId,
            reason: decision.reason,
            signal: decision.signal !== "none" ? decision.signal : undefined,
            tools: decision.toolCount,
            source: decision.toolSource,
            host: (0, trigger_js_1.turnToolCount)(payload),
            counted,
            round: (0, trigger_js_1.roundCount)(payload),
            minTools: config.minToolCalls,
            minRounds: config.minRounds,
            usedSkills: usedSkills.length > 0 ? usedSkills.length : undefined,
            errors: traceSignal.errorCount > 0 ? traceSignal.errorCount : undefined,
        };
        if (!decision.queue) {
            (0, traces_js_1.clearTrace)(chatId);
            (0, runtime_js_1.noteSkip)(decision.reason);
            (0, logger_js_1.logInfo)("trigger", "skip", gateFields);
            return;
        }
        if (patternHash)
            (0, traces_js_1.clearRepeatPattern)(patternHash);
        const evidence = (0, model_js_1.buildEvidence)(traceEntries);
        (0, traces_js_1.clearTrace)(chatId);
        const cutoff = await captureChatCutoff(chatId, now);
        const job = (0, model_js_1.createJob)({
            chatId,
            title: (0, model_js_1.sanitizeTitle)((0, lint_js_1.redactSecrets)(payload.taskTitle)),
            toolCount: decision.toolCount,
            createdAt: now,
            dueAt: now + config.delayMinutes * 60000,
            signal: decision.signal,
            usedSkills,
            cutoff,
        });
        if (evidence)
            job.evidence = evidence;
        current.jobs.push(job);
        (0, model_js_1.pruneJobs)(current);
        await (0, store_js_1.persistIfChanged)();
        (0, logger_js_1.logInfo)("trigger", "queued", {
            ...gateFields,
            evidenceChars: evidence.length,
            job: job.id,
            delayMin: config.delayMinutes,
            due: (0, logger_js_1.formatLogTime)(job.dueAt),
        });
    });
}
function tick() {
    return (0, runtime_js_1.serial)(async () => {
        const config = await (0, runtime_js_1.readConfig)();
        const current = await (0, store_js_1.open)();
        (0, logger_js_1.logDebug)("tick", "begin", {
            pending: current.jobs.filter(job => job.status === "pending").length,
            spawning: current.jobs.filter(job => job.status === "spawning").length,
            spawned: current.jobs.filter(job => job.status === "spawned").length,
            activeChats: runtime_js_1.ctx.activity.size,
        });
        await reconcileSpawned(current);
        await dispatchDue(current, config);
        for (const chatId of Array.from(runtime_js_1.ctx.busyNotified)) {
            if (!current.jobs.some(job => job.chatId === chatId && job.status === "pending"))
                runtime_js_1.ctx.busyNotified.delete(chatId);
        }
        (0, model_js_1.pruneJobs)(current);
        await (0, store_js_1.persistIfChanged)();
    });
}
async function reconcileSpawned(current) {
    const spawned = current.jobs.filter(job => job.status === "spawned" && typeof job.agentId === "string");
    const parents = Array.from(new Set(spawned.map(job => job.chatId)));
    for (const parentChatId of parents) {
        let agents;
        try {
            const snapshot = await (0, subagent_js_1.listAgents)(parentChatId);
            agents = Array.isArray(snapshot?.agents) ? snapshot.agents : [];
        }
        catch (error) {
            const message = `list subagents failed: ${(0, model_js_1.errorText)(error)}`;
            (0, logger_js_1.logWarn)("subagent", "list-failed", { chat: parentChatId, error: (0, model_js_1.errorText)(error) });
            for (const job of spawned.filter(item => item.chatId === parentChatId))
                settleUnreachable(job, message);
            continue;
        }
        (0, logger_js_1.logDebug)("subagent", "polled", { chat: parentChatId, agents: agents.length });
        for (const job of spawned.filter(item => item.chatId === parentChatId)) {
            const agent = agents.find(item => item.id === job.agentId);
            const now = Date.now();
            if (!agent) {
                job.status = "done";
                (0, store_js_1.setJobError)(job, "subagent record no longer listed", now);
                job.updatedAt = now;
                (0, logger_js_1.logWarn)("subagent", "missing", { chat: parentChatId, agent: job.agentId });
                continue;
            }
            const response = agent.result && typeof agent.result.response === "string" ? agent.result.response : "";
            if (agent.status === "closed") {
                job.result = (0, model_js_1.truncateText)((0, lint_js_1.redactSecrets)(response), model_js_1.MAX_RESULT_CHARS);
                job.status = "done";
                job.error = "";
                job.updatedAt = now;
                (0, logger_js_1.logInfo)("subagent", "already-closed", { chat: parentChatId, agent: agent.id, replyChars: response.length });
                await notifyJobCompletion(job, response);
                continue;
            }
            if (agent.status !== "completed" && agent.status !== "failed" && agent.status !== "cancelled" && agent.status !== "interrupted") {
                (0, logger_js_1.logDebug)("subagent", "status", { chat: parentChatId, agent: agent.id, status: agent.status });
                continue;
            }
            job.result = (0, model_js_1.truncateText)((0, lint_js_1.redactSecrets)(response), model_js_1.MAX_RESULT_CHARS);
            const agentErrorText = agent.error ? String(agent.error).trim() : "";
            try {
                if (agent.status === "completed")
                    await (0, subagent_js_1.closeIfCompleted)(parentChatId, agent.id);
                else
                    await (0, subagent_js_1.closeAgent)(parentChatId, agent.id);
            }
            catch (error) {
                const closeErr = `close failed: ${(0, model_js_1.errorText)(error)}`;
                if (now - job.updatedAt > model_js_1.STALE_SPAWN_MS) {
                    const failed = agent.status !== "completed";
                    job.status = failed ? "failed" : "done";
                    (0, store_js_1.setJobError)(job, `${closeErr}; tracking expired`, now);
                    job.updatedAt = now;
                    (0, logger_js_1.logWarn)("subagent", "close-expired", { chat: parentChatId, agent: agent.id, status: agent.status });
                    if (!failed)
                        await notifyJobCompletion(job, response);
                    continue;
                }
                (0, store_js_1.setJobError)(job, closeErr, now);
                (0, logger_js_1.logWarn)("subagent", "close-failed", { chat: parentChatId, agent: agent.id, status: agent.status, error: (0, model_js_1.errorText)(error) });
                continue;
            }
            const failed = agent.status !== "completed";
            job.status = failed ? "failed" : "done";
            job.error = "";
            if (failed) {
                const reason = agentErrorText ? `subagent ${agent.status}: ${agentErrorText}` : `subagent ${agent.status}`;
                (0, store_js_1.setJobError)(job, reason, now);
            }
            job.updatedAt = now;
            (0, logger_js_1.logInfo)("subagent", "closed", {
                chat: parentChatId,
                agent: agent.id,
                status: agent.status,
                replyChars: response.length,
                skill: job.skill?.id,
                skillAction: job.skill?.action,
                skillsCount: Array.isArray(job.skills) && job.skills.length > 1 ? job.skills.length : undefined,
            });
            if (!failed)
                await notifyJobCompletion(job, response);
        }
    }
}
async function dispatchDue(current, config) {
    const now = Date.now();
    const due = current.jobs
        .filter(job => job.status === "pending" && job.dueAt <= now)
        .sort((left, right) => left.dueAt - right.dueAt);
    let dispatched = 0;
    for (const job of due) {
        if (!config.enabled && !job.manual) {
            job.status = "expired";
            (0, store_js_1.setJobError)(job, "disabled before dispatch", now);
            job.updatedAt = now;
            (0, runtime_js_1.noteSkip)("expired (disabled)");
            (0, logger_js_1.logInfo)("tick", "expired", { chat: job.chatId, job: job.id, reason: "disabled" });
            continue;
        }
        if (job.attempts === 0 && now - job.dueAt > model_js_1.JOB_GRACE_MS) {
            job.status = "expired";
            (0, store_js_1.setJobError)(job, "missed due time beyond grace window", now);
            job.updatedAt = now;
            (0, runtime_js_1.noteSkip)("expired (missed due)");
            (0, logger_js_1.logWarn)("tick", "expired", {
                chat: job.chatId,
                job: job.id,
                reason: "missed-due",
                behindMin: Math.round((now - job.dueAt) / 60000),
            });
            continue;
        }
        if (runtime_js_1.ctx.activity.get(job.chatId)?.active === true) {
            job.dueAt = now + 60000;
            job.updatedAt = now;
            if (!runtime_js_1.ctx.busyNotified.has(job.chatId)) {
                runtime_js_1.ctx.busyNotified.add(job.chatId);
                (0, logger_js_1.logInfo)("tick", "postponed", { chat: job.chatId, job: job.id, reason: "chat active again", next: (0, logger_js_1.formatLogTime)(job.dueAt) });
            }
            continue;
        }
        runtime_js_1.ctx.busyNotified.delete(job.chatId);
        if (dispatched >= model_js_1.MAX_DISPATCH_PER_TICK)
            break;
        dispatched += 1;
        await dispatch(job, config, current);
    }
}
async function readChatTitle(chatId) {
    try {
        const list = await Tools.Chat.listAll();
        const chat = Array.isArray(list?.chats) ? list.chats.find(item => item.id === chatId) : undefined;
        return chat && typeof chat.title === "string" ? chat.title : "";
    }
    catch (error) {
        (0, logger_js_1.logWarn)("spawn", "title-read-failed", { chat: chatId, error: (0, model_js_1.errorText)(error) });
        return "";
    }
}
function messageIdOf(message) {
    if (!message || typeof message !== "object")
        return "";
    if (typeof message.id === "string" && message.id.trim())
        return message.id.trim();
    if (typeof message.id === "number" && Number.isFinite(message.id))
        return String(message.id);
    return "";
}
function messageTimestampOf(message) {
    if (!message || typeof message !== "object")
        return 0;
    return typeof message.timestamp === "number" && Number.isFinite(message.timestamp) && message.timestamp > 0
        ? Math.trunc(message.timestamp)
        : 0;
}
function messageFingerprintOf(message) {
    const sender = message && typeof message.sender === "string" ? message.sender : "";
    const ts = messageTimestampOf(message);
    const content = message && typeof message.content === "string" ? message.content : "";
    return (0, model_js_1.sha256Hex)(`${sender}\0${ts}\0${content}`).slice(0, 16);
}
function toChronologicalMessages(rawMessages, requestedOrder) {
    if (!Array.isArray(rawMessages) || rawMessages.length <= 1)
        return Array.isArray(rawMessages) ? rawMessages.slice() : [];
    const timestamps = rawMessages.map(messageTimestampOf).filter(ts => ts > 0);
    if (timestamps.length >= 2) {
        if (timestamps[0] > timestamps[timestamps.length - 1])
            return rawMessages.slice().reverse();
        if (timestamps[0] < timestamps[timestamps.length - 1])
            return rawMessages.slice();
    }
    return requestedOrder === "desc" ? rawMessages.slice().reverse() : rawMessages.slice();
}
/**
 * Captures the conversation's end-of-turn message bookmark at queue time so neither
 * delayed transcript generation nor later subagent paging ever reads messages sent
 * in subsequent turns. Stores only IDs, timestamps, and non-reversible SHA-256 hashes.
 */
async function captureChatCutoff(chatId, queuedAt = Date.now()) {
    const fallback = { queuedAt: Math.trunc(queuedAt) };
    if (typeof Tools === "undefined" || typeof Tools.Chat?.getMessages !== "function")
        return { ...fallback, captureFailed: true };
    try {
        const result = await Tools.Chat.getMessages(chatId, { order: "desc", limit: 5 });
        if (!Array.isArray(result?.messages))
            return { ...fallback, captureFailed: true };
        const msgs = toChronologicalMessages(result.messages, "desc");
        const cutoff = {
            hadMessages: msgs.length > 0,
            queuedAt: Math.trunc(queuedAt),
        };
        const total = typeof result.total === "number" && Number.isFinite(result.total) && result.total >= 0
            ? Math.trunc(result.total)
            : (typeof result.totalCount === "number" && Number.isFinite(result.totalCount) && result.totalCount >= 0
                ? Math.trunc(result.totalCount)
                : -1);
        if (total >= 0)
            cutoff.totalCount = total;
        if (msgs.length > 0) {
            const last = msgs[msgs.length - 1];
            const lastId = messageIdOf(last);
            if (lastId)
                cutoff.lastMessageId = lastId;
            let maxTs = 0;
            for (const item of msgs) {
                const ts = messageTimestampOf(item);
                if (ts > maxTs)
                    maxTs = ts;
            }
            if (maxTs > 0)
                cutoff.lastTimestamp = maxTs;
            const tail = msgs.slice(-3).map(messageFingerprintOf);
            if (tail.length > 0)
                cutoff.tailFingerprints = tail;
        }
        return cutoff;
    }
    catch (error) {
        (0, logger_js_1.logWarn)("trigger", "cutoff-capture-failed", { chat: chatId, error: (0, model_js_1.errorText)(error) });
        return { ...fallback, captureFailed: true };
    }
}
function sliceMessagesUpToCutoff(messages, cutoff, createdAtFallback) {
    if (!Array.isArray(messages) || messages.length === 0)
        return { messages: [], anchorFound: Boolean(cutoff && cutoff.hadMessages === false) };
    if (!cutoff) {
        // Legacy queued jobs created before v1.1.7: apply real epoch-ms `createdAt` guard when both sides use real timestamps.
        if (typeof createdAtFallback === "number" && createdAtFallback > 1000000000000) {
            const hasRealTs = messages.some(msg => messageTimestampOf(msg) > 1000000000000);
            if (hasRealTs) {
                return {
                    messages: messages.filter(msg => {
                        const ts = messageTimestampOf(msg);
                        return ts === 0 || ts <= createdAtFallback;
                    }),
                    anchorFound: true,
                };
            }
        }
        return { messages: messages.slice(), anchorFound: true };
    }
    if (cutoff.hadMessages === false)
        return { messages: [], anchorFound: true };
    // 1. Exact message ID anchor (strictest, immune to identical timestamps).
    if (typeof cutoff.lastMessageId === "string" && cutoff.lastMessageId) {
        for (let i = messages.length - 1; i >= 0; i--) {
            if (messageIdOf(messages[i]) === cutoff.lastMessageId) {
                return { messages: messages.slice(0, i + 1), anchorFound: true };
            }
        }
    }
    // 2. Non-reversible SHA-256 tail fingerprint sequence match (handles messages without IDs).
    if (Array.isArray(cutoff.tailFingerprints) && cutoff.tailFingerprints.length > 0) {
        const fps = cutoff.tailFingerprints;
        const msgFps = messages.map(messageFingerprintOf);
        if (fps.length > 1) {
            for (let i = messages.length - 1; i >= fps.length - 1; i--) {
                let matched = true;
                for (let k = 0; k < fps.length; k++) {
                    if (msgFps[i - (fps.length - 1) + k] !== fps[k]) {
                        matched = false;
                        break;
                    }
                }
                if (matched)
                    return { messages: messages.slice(0, i + 1), anchorFound: true };
            }
        }
        const lastFp = fps[fps.length - 1];
        for (let i = messages.length - 1; i >= 0; i--) {
            if (msgFps[i] === lastFp) {
                const ts = messageTimestampOf(messages[i]);
                if (!cutoff.lastTimestamp || ts === 0 || ts <= cutoff.lastTimestamp)
                    return { messages: messages.slice(0, i + 1), anchorFound: true };
            }
        }
    }
    // 3. Timestamp boundary fallback (`<= lastTimestamp` or `<= queuedAt`).
    const maxTs = typeof cutoff.lastTimestamp === "number" && cutoff.lastTimestamp > 0
        ? cutoff.lastTimestamp
        : (typeof cutoff.queuedAt === "number" && cutoff.queuedAt > 0 ? cutoff.queuedAt : 0);
    if (maxTs > 0) {
        const anyTs = messages.some(msg => messageTimestampOf(msg) > 0);
        if (anyTs) {
            const kept = messages.filter(msg => {
                const ts = messageTimestampOf(msg);
                return ts > 0 && ts <= maxTs;
            });
            return { messages: kept, anchorFound: kept.length > 0 };
        }
    }
    // 4. Fail closed: if a cutoff bookmark was recorded and no message matched or satisfied
    //    the boundary, never hand newer unverified messages to the subagent.
    return { messages: [], anchorFound: false };
}
async function fetchMessagesUpToCutoff(chatId, cutoff, neededCount, createdAtFallback) {
    const MAX_FETCH_LIMIT = 400;
    let fetchLimit = Math.min(MAX_FETCH_LIMIT, Math.max(neededCount + 20, 60));
    let lastRawLen = -1;
    let sliced = [];
    for (let round = 0; round < 4; round++) {
        const result = await Tools.Chat.getMessages(chatId, { order: "desc", limit: fetchLimit });
        if (!Array.isArray(result?.messages))
            throw new Error("chat messages response has no messages array");
        const raw = result.messages;
        const chronological = toChronologicalMessages(raw, "desc");
        const cut = sliceMessagesUpToCutoff(chronological, cutoff, createdAtFallback);
        sliced = cut.messages;
        // Stop expanding if we already have enough pre-cutoff messages, hit the end of chat history,
        // or the host ignored `limit` and returned the exact same array size.
        if ((cut.anchorFound && sliced.length >= neededCount) || raw.length < fetchLimit || raw.length === lastRawLen || fetchLimit >= MAX_FETCH_LIMIT) {
            break;
        }
        lastRawLen = raw.length;
        fetchLimit = Math.min(MAX_FETCH_LIMIT, fetchLimit * 2);
    }
    return sliced;
}
async function readTranscript(job) {
    let messages;
    try {
        messages = await fetchMessagesUpToCutoff(job.chatId, job.cutoff, 30, job.createdAt);
    }
    catch (error) {
        (0, logger_js_1.logWarn)("spawn", "transcript-read-failed", { chat: job.chatId, error: (0, model_js_1.errorText)(error) });
        throw new Error(`read chat messages failed: ${(0, model_js_1.errorText)(error)}`);
    }
    const windowMessages = messages.slice(-30);
    const text = (0, context_js_1.buildTranscript)(windowMessages, model_js_1.MAX_TRANSCRIPT_CHARS);
    let lastSender = "";
    let anyAssistantReply = false;
    for (let index = windowMessages.length - 1; index >= 0; index--) {
        const message = windowMessages[index];
        if (message === null || typeof message !== "object")
            continue;
        const sender = typeof message.sender === "string" ? message.sender : "";
        if (sender === "think" || sender === "system")
            continue;
        if (typeof message.content !== "string" || !message.content.trim())
            continue;
        if (!lastSender)
            lastSender = sender;
        if (sender === "assistant" || sender === "ai") {
            anyAssistantReply = true;
            break;
        }
    }
    const hasFinalReply = lastSender === "assistant" || lastSender === "ai" || (job.manual === true && anyAssistantReply);
    return { text, messageCount: windowMessages.length, hasFinalReply };
}
async function dispatch(job, config, current) {
    job.status = "spawning";
    job.updatedAt = Date.now();
    await (0, store_js_1.persistIfChanged)();
    (0, logger_js_1.logInfo)("spawn", "attempt", {
        chat: job.chatId,
        job: job.id,
        attempt: `${job.attempts + 1}/${model_js_1.MAX_RETRIES}`,
        manual: job.manual === true,
        signal: job.signal,
        toolCount: job.toolCount,
    });
    let transcriptChars = 0;
    let taskChars = 0;
    let evidenceChars = 0;
    try {
        const title = job.title || await readChatTitle(job.chatId);
        job.title = (0, model_js_1.sanitizeTitle)((0, lint_js_1.redactSecrets)(title));
        const snapshot = await readTranscript(job);
        transcriptChars = snapshot.text.length;
        if (!snapshot.hasFinalReply) {
            job.status = "skipped";
            delete job.evidence;
            (0, store_js_1.setJobError)(job, "no final assistant reply", Date.now());
            job.updatedAt = Date.now();
            (0, runtime_js_1.noteSkip)("no final reply");
            (0, logger_js_1.logInfo)("tick", "skipped", { chat: job.chatId, job: job.id, reason: "no final reply", messages: snapshot.messageCount });
            await (0, store_js_1.persistIfChanged)();
            return;
        }
        const task = (0, prompt_js_1.buildDistillTask)({
            chatId: job.chatId,
            title: job.title,
            endedAt: job.createdAt,
            toolCount: job.toolCount,
            transcript: snapshot.text,
            evidence: job.evidence ?? "",
            usedSkills: job.usedSkills ?? [],
            signal: job.manual ? "manual" : (job.signal ?? "normal"),
            skillName: config.skillName,
            limits: { maxContentChars: config.maxContentChars, maxFilesChars: config.maxFilesChars },
        });
        taskChars = task.length;
        evidenceChars = (job.evidence ?? "").length;
        (0, logger_js_1.logDebug)("spawn", "prepared", { chat: job.chatId, job: job.id, titleChars: job.title.length, transcriptChars, taskChars, evidenceChars });
        const agent = await (0, subagent_js_1.spawnDistillAgent)({
            parentChatId: job.chatId,
            name: (0, prompt_js_1.buildAgentName)(job.title),
            task,
        });
        const agentId = typeof agent?.id === "string" && agent.id ? agent.id : "";
        if (!agentId)
            throw new Error("subagents spawn returned no agent id");
        job.agentId = agentId;
        job.agentChatId = typeof agent.chatId === "string" && agent.chatId ? agent.chatId : agentId;
        job.status = "spawned";
        job.error = "";
        job.updatedAt = Date.now();
        delete job.evidence;
        (0, model_js_1.rememberIgnoredChat)(current, agentId);
        if (typeof agent.chatId === "string" && agent.chatId && agent.chatId !== agentId) {
            (0, model_js_1.rememberIgnoredChat)(current, agent.chatId);
        }
        (0, logger_js_1.logInfo)("spawn", "spawned", {
            chat: job.chatId,
            job: job.id,
            agent: agentId,
            agentChat: job.agentChatId,
            transcriptChars,
            evidenceChars,
            taskChars,
        });
    }
    catch (error) {
        job.attempts += 1;
        job.error = (0, model_js_1.truncateText)((0, lint_js_1.redactSecrets)((0, model_js_1.errorText)(error)), model_js_1.MAX_ERROR_CHARS);
        job.updatedAt = Date.now();
        if (job.attempts >= model_js_1.MAX_RETRIES) {
            job.status = "failed";
            (0, logger_js_1.logError)("spawn", "failed", { chat: job.chatId, job: job.id, attempts: job.attempts, error: job.error });
        }
        else {
            job.status = "pending";
            const retryInMs = model_js_1.RETRY_BASE_MS * job.attempts;
            job.dueAt = Date.now() + retryInMs;
            (0, logger_js_1.logWarn)("spawn", "retry", {
                chat: job.chatId,
                job: job.id,
                attempt: `${job.attempts}/${model_js_1.MAX_RETRIES}`,
                retryInMs,
                next: (0, logger_js_1.formatLogTime)(job.dueAt),
                error: job.error,
            });
        }
    }
    await (0, store_js_1.persistIfChanged)();
}
/**
 * Captures the host-provided caller chat identity synchronously before any await
 * and verifies that the caller owns an actively running (`spawned`) review task.
 */
function chatPageForHost(pageInput, limitInput, meta) {
    const verifiedChatId = (0, runtime_js_1.resolveHostChatId)(meta);
    if (!verifiedChatId) {
        (0, logger_js_1.logWarn)("ipc", "chat-page-rejected", { chat: "-", reason: "unverified host chat identity" });
        return Promise.resolve({ ok: false, error: "无法验证调用方会话身份，拒绝读取复盘对话摘录" });
    }
    return chatPage(verifiedChatId, pageInput, limitInput);
}
function chatPage(originChatIdInput, pageInput, limitInput) {
    const origin = typeof originChatIdInput === "string" ? originChatIdInput.trim() : "";
    const page = Math.min(3, Math.max(0, Math.trunc(Number.isFinite(pageInput) ? pageInput : 0)));
    const limit = Math.min(30, Math.max(5, Math.trunc(typeof limitInput === "number" && Number.isFinite(limitInput) ? limitInput : 15)));
    return (0, runtime_js_1.serial)(async () => {
        if (!origin) {
            (0, logger_js_1.logWarn)("ipc", "chat-page-rejected", { chat: "-", reason: "missing chatId" });
            return { ok: false, error: "当前子代理会话没有关联的沉淀任务" };
        }
        const current = await (0, store_js_1.open)();
        // Least privilege: only an actively running (`spawned`) review subagent may page its parent chat.
        const job = current.jobs
            .filter(item => item.status === "spawned" && (item.agentChatId === origin || item.agentId === origin))
            .sort((left, right) => right.updatedAt - left.updatedAt)[0];
        if (!job) {
            (0, logger_js_1.logWarn)("ipc", "chat-page-rejected", { chat: origin || "-", reason: "no task bound" });
            return { ok: false, error: "当前子代理会话没有关联的沉淀任务" };
        }
        let messages = [];
        try {
            messages = await fetchMessagesUpToCutoff(job.chatId, job.cutoff, (page + 1) * limit, job.createdAt);
        }
        catch (error) {
            (0, logger_js_1.logWarn)("ipc", "chat-page-failed", { chat: job.chatId, error: (0, model_js_1.errorText)(error) });
            return { ok: false, error: `读取对话失败：${(0, model_js_1.errorText)(error)}` };
        }
        const total = messages.length;
        const endIndex = total - page * limit;
        if (endIndex <= 0) {
            return { ok: true, chatId: job.chatId, page, limit, messages: 0, hasOlder: false, text: "" };
        }
        const startIndex = Math.max(0, endIndex - limit);
        const slice = messages.slice(startIndex, endIndex);
        const text = (0, context_js_1.buildTranscript)(slice, 6000);
        (0, logger_js_1.logDebug)("ipc", "chat-page", { chat: job.chatId, page, limit, messages: slice.length, hasOlder: startIndex > 0, chars: text.length });
        return { ok: true, chatId: job.chatId, page, limit, messages: slice.length, hasOlder: startIndex > 0, text };
    });
}
