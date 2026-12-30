"use strict";
/**
 * Pure task-end detection, trace signal analysis, and queue decision rules.
 * Supports both count-based complexity gates and Hermes-style high-value
 * signals:
 * - error-recovery fast-track (`✗ -> ✓` inside a turn lowers thresholds);
 * - skill-refine fast-track (main AI read skills this turn and hit tool errors);
 * - repeat-pattern elevation (similar short tasks repeated across turns/chats);
 * - read-only noise suppression (borderline pure-read turns without errors).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.detectTaskEnd = detectTaskEnd;
exports.turnToolCount = turnToolCount;
exports.roundCount = roundCount;
exports.resolveToolCount = resolveToolCount;
exports.isReadOnlyToolName = isReadOnlyToolName;
exports.analyzeToolTrace = analyzeToolTrace;
exports.decideQueue = decideQueue;
const model_js_1 = require("./model.js");
const READ_ONLY_TOOL_PATTERN = /(?:^|[_:.-])(?:list|get|read|search|status|show|info|find|query|view|check|stat|inspect|count|ls|cat|head|tail|grep|pwd|whoami)(?:$|[_:.-])/i;
const MUTATING_TOOL_PATTERN = /(?:^|[_:.-])(?:write|edit|patch|save|create|delete|remove|rm|mv|cp|run|exec|shell|bash|cmd|terminal|install|build|deploy|send|post|put|update|set|archive|restore|import|export|modify|apply|commit|push)(?:$|[_:.-])/i;
/**
 * Detects the end of a task from one runtime event. A terminal `completed`
 * state counts as an end even when the plugin did not observe the active
 * phase; otherwise only an active -> inactive transition counts.
 */
function detectTaskEnd(payload, previouslyActive) {
    const state = typeof payload.state === "string" ? payload.state : "";
    const isActive = payload.isActive === true;
    if (!isActive && state === "completed")
        return { ended: true, reason: "completed" };
    if (previouslyActive && !isActive)
        return { ended: true, reason: "active->inactive" };
    return { ended: false, reason: "not ended" };
}
/** Returns the tool invocation count of the ended turn, or 0 when unavailable. */
function turnToolCount(payload) {
    const raw = payload.currentTurnToolInvocationCount;
    if (typeof raw !== "number" || !Number.isFinite(raw))
        return 0;
    return Math.max(0, Math.trunc(raw));
}
/** Returns the model round counter of the ended turn, or 0 when unavailable. */
function roundCount(payload) {
    const raw = payload.currentRound;
    if (typeof raw !== "number" || !Number.isFinite(raw))
        return 0;
    return Math.max(0, Math.trunc(raw));
}
/**
 * Resolves how many tool invocations the ended task really had. Host builds
 * differ: some leave `currentTurnToolInvocationCount` at 0 forever and only
 * advance `currentRound`. Preference order:
 *   1. host turn counter (when non-zero),
 *   2. tool executions counted here through the tool lifecycle hook,
 *   3. `currentRound` as a lower-bound proxy when both counters are unusable.
 */
function resolveToolCount(input) {
    const host = Number.isFinite(input.hostTurn) && input.hostTurn > 0 ? Math.trunc(input.hostTurn) : 0;
    const counted = Number.isFinite(input.counted) && input.counted > 0 ? Math.trunc(input.counted) : 0;
    const round = Number.isFinite(input.round) && input.round > 0 ? Math.trunc(input.round) : 0;
    if (host > 0 && host >= counted)
        return { effective: host, source: "host" };
    if (counted > 0)
        return { effective: counted, source: "counted" };
    if (host > 0)
        return { effective: host, source: "host" };
    if (round > 0)
        return { effective: round, source: "round" };
    return { effective: 0, source: "none" };
}
/** True when a tool name strongly looks like a pure read/lookup helper. */
function isReadOnlyToolName(name) {
    if (typeof name !== "string")
        return false;
    const trimmed = name.trim();
    if (!trimmed)
        return false;
    if (MUTATING_TOOL_PATTERN.test(trimmed))
        return false;
    return READ_ONLY_TOOL_PATTERN.test(trimmed);
}
/** Summarizes error-recovery and read-only characteristics from a chat's tool trace. */
function analyzeToolTrace(entries) {
    if (!Array.isArray(entries) || entries.length === 0) {
        return {
            total: 0,
            errorCount: 0,
            successCount: 0,
            hasErrorRecovery: false,
            allReadOnly: false,
            toolNames: [],
        };
    }
    let errorCount = 0;
    let successCount = 0;
    let seenError = false;
    let hasErrorRecovery = false;
    let allReadOnly = true;
    const toolNames = [];
    for (const entry of entries) {
        if (!entry || typeof entry !== "object")
            continue;
        const name = typeof entry.toolName === "string" ? entry.toolName.trim() : "";
        if (name && !toolNames.includes(name) && toolNames.length < 8)
            toolNames.push(name);
        if (!isReadOnlyToolName(name))
            allReadOnly = false;
        if (entry.ok === false) {
            errorCount += 1;
            seenError = true;
        }
        else if (entry.ok === true) {
            successCount += 1;
            if (seenError)
                hasErrorRecovery = true;
        }
    }
    return {
        total: entries.length,
        errorCount,
        successCount,
        hasErrorRecovery,
        allReadOnly: entries.length > 0 && allReadOnly,
        toolNames,
    };
}
/** Applies every gate (count + Hermes high-value signals) to decide whether to review. */
function decideQueue(input) {
    const { payload, previouslyActive, config, state } = input;
    const chatId = typeof payload.chatId === "string" ? payload.chatId.trim() : "";
    const resolved = resolveToolCount({
        hostTurn: turnToolCount(payload),
        counted: typeof input.countedToolCalls === "number" ? input.countedToolCalls : 0,
        round: roundCount(payload),
    });
    const toolCount = resolved.effective;
    const toolSource = resolved.source;
    const traceSignal = input.traceSignal ?? analyzeToolTrace([]);
    const usedSkills = Array.isArray(input.usedSkills) ? input.usedSkills.filter(Boolean) : [];
    const repeatHits = typeof input.repeatHits === "number" && Number.isFinite(input.repeatHits) ? Math.max(0, Math.trunc(input.repeatHits)) : 0;
    if (!chatId || chatId.length > model_js_1.MAX_CHAT_ID_CHARS)
        return { queue: false, reason: "invalid chatId", signal: "none", toolCount, toolSource };
    const end = detectTaskEnd(payload, previouslyActive);
    if (!end.ended)
        return { queue: false, reason: end.reason, signal: "none", toolCount, toolSource };
    if (!config.enabled)
        return { queue: false, reason: "disabled", signal: "none", toolCount, toolSource };
    if (state.ignoreChatIds.includes(chatId))
        return { queue: false, reason: "ignored chat", signal: "none", toolCount, toolSource };
    // A run that ended in the host's error state is not a verified completed task.
    if (typeof payload.state === "string" && payload.state.toLowerCase() === "error") {
        return { queue: false, reason: "run error", signal: "none", toolCount, toolSource };
    }
    if ((0, model_js_1.findActiveJob)(state, chatId))
        return { queue: false, reason: "already queued", signal: "none", toolCount, toolSource };
    if ((0, model_js_1.activeJobCount)(state) >= model_js_1.MAX_ACTIVE_JOBS)
        return { queue: false, reason: "queue full", signal: "none", toolCount, toolSource };
    const rounds = roundCount(payload);
    // 1. Refine-on-Use fast-track: main AI read existing skill(s) this turn and hit tool errors
    // before completing — high-value signal to patch outdated/missing steps in those skills.
    if (usedSkills.length > 0 && traceSignal.errorCount > 0 && toolCount >= Math.min(config.minToolCalls, 2)) {
        return {
            queue: true,
            reason: `skill refine (${usedSkills.length} used, ${traceSignal.errorCount} tool errors)`,
            signal: "skill-refine",
            toolCount,
            toolSource,
        };
    }
    // 2. Error-recovery fast-track: `✗ -> ✓` troubleshooting trajectory lowers thresholds.
    if (traceSignal.hasErrorRecovery && config.minToolCalls > 0) {
        const fastTools = Math.min(config.minToolCalls, 3);
        const fastRounds = config.minRounds > 0 ? Math.min(config.minRounds, 2) : 0;
        if (toolCount >= fastTools && (fastRounds === 0 || rounds === 0 || rounds >= fastRounds)) {
            return {
                queue: true,
                reason: `error recovery (${traceSignal.errorCount} errors recovered)`,
                signal: "error-recovery",
                toolCount,
                toolSource,
            };
        }
    }
    // 3. Cross-session repeat-pattern elevation: similar short workflow seen >= 3 times.
    if (repeatHits >= 3 && toolCount >= Math.min(config.minToolCalls, 2) && !traceSignal.allReadOnly) {
        return {
            queue: true,
            reason: `repeat pattern (${repeatHits}x)`,
            signal: "repeat-pattern",
            toolCount,
            toolSource,
        };
    }
    // 4. Standard complexity gates.
    if (toolCount < config.minToolCalls) {
        return { queue: false, reason: `tool calls ${toolCount} < ${config.minToolCalls}`, signal: "none", toolCount, toolSource };
    }
    if (config.minRounds > 0 && rounds > 0 && rounds < config.minRounds) {
        return { queue: false, reason: `rounds ${rounds} < ${config.minRounds}`, signal: "none", toolCount, toolSource };
    }
    // 5. Read-only noise suppression: borderline pure-read turns with zero errors rarely yield reusable procedures.
    if (config.minToolCalls > 0
        && traceSignal.total >= 2
        && traceSignal.allReadOnly
        && traceSignal.errorCount === 0
        && toolCount < config.minToolCalls + 3) {
        return { queue: false, reason: "read-only noise", signal: "none", toolCount, toolSource };
    }
    return { queue: true, reason: end.reason, signal: "normal", toolCount, toolSource };
}
