"use strict";
/**
 * Tool-call evidence capture, prompt keyword extraction, recent-tool context
 * for catalog routing, and hashed cross-session repeat-pattern detection.
 * Never persists raw user input; repeat-pattern fingerprints are FNV-1a hashed.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.summarizeParams = summarizeParams;
exports.summarizeResult = summarizeResult;
exports.recordToolLifecycle = recordToolLifecycle;
exports.getTrace = getTrace;
exports.clearTrace = clearTrace;
exports.getRecentToolNames = getRecentToolNames;
exports.toolNamesFrom = toolNamesFrom;
exports.recordAvailableTools = recordAvailableTools;
exports.recordPromptInput = recordPromptInput;
exports.resolveQueryKeywords = resolveQueryKeywords;
exports.getChatKeywordsOnly = getChatKeywordsOnly;
exports.computePatternHash = computePatternHash;
exports.recordRepeatPattern = recordRepeatPattern;
exports.clearRepeatPattern = clearRepeatPattern;
const model_js_1 = require("./model.js");
const lint_js_1 = require("./lint.js");
const logger_js_1 = require("./logger.js");
const runtime_js_1 = require("./service-runtime.js");
const MAX_TRACE_CHATS = 64;
const MAX_TRACE_ENTRIES = 30;
const MAX_PROMPT_KEYWORDS_CHATS = 32;
const KEYWORD_TTL_MS = 30 * 60 * 1000;
const MAX_REPEAT_PATTERNS = 40;
const REPEAT_PATTERN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REPEAT_MIN_GAP_MS = 2 * 60 * 1000;
const MAX_RAW_PARAM_SCAN_CHARS = 4000;
function safeParamText(value) {
    if (typeof value === "string")
        return value.length > MAX_RAW_PARAM_SCAN_CHARS ? value.slice(0, MAX_RAW_PARAM_SCAN_CHARS) : value;
    try {
        const serialized = JSON.stringify(value) ?? String(value);
        return serialized.length > MAX_RAW_PARAM_SCAN_CHARS ? serialized.slice(0, MAX_RAW_PARAM_SCAN_CHARS) : serialized;
    }
    catch {
        const fallback = String(value);
        return fallback.length > MAX_RAW_PARAM_SCAN_CHARS ? fallback.slice(0, MAX_RAW_PARAM_SCAN_CHARS) : fallback;
    }
}
/** Compact `k=v k=v` rendering of tool parameters (redacted as full pairs before truncation). */
function summarizeParams(raw) {
    if (raw === null || raw === undefined)
        return "";
    if (typeof raw !== "object" || Array.isArray(raw))
        return (0, model_js_1.truncateText)((0, lint_js_1.redactSecrets)(safeParamText(raw)).replace(/\s+/g, " ").trim(), 160);
    const record = raw;
    const parts = [];
    for (const key of Object.keys(record).sort()) {
        const value = record[key];
        if (value === undefined || value === null)
            continue;
        const text = safeParamText(value);
        const pair = (0, lint_js_1.redactSecrets)(`${key}=${text}`).replace(/\s+/g, " ").trim();
        const eqAt = pair.indexOf("=");
        const rendered = eqAt >= 0
            ? `${pair.slice(0, eqAt + 1)}${(0, model_js_1.truncateText)(pair.slice(eqAt + 1), 60)}`
            : (0, model_js_1.truncateText)(pair, 60);
        parts.push(rendered);
    }
    return (0, model_js_1.truncateText)((0, lint_js_1.redactSecrets)(parts.join(" ")), 160);
}
/** Collapses a tool result/error text to one redacted, bounded line. */
function summarizeResult(raw) {
    if (typeof raw !== "string")
        return "";
    const bounded = raw.length > MAX_RAW_PARAM_SCAN_CHARS ? raw.slice(0, MAX_RAW_PARAM_SCAN_CHARS) : raw;
    return (0, model_js_1.truncateText)((0, lint_js_1.redactSecrets)(bounded).replace(/\s+/g, " ").trim(), 200);
}
function touchTrace(chatId) {
    const entries = runtime_js_1.ctx.toolTraces.get(chatId) ?? [];
    runtime_js_1.ctx.toolTraces.delete(chatId);
    runtime_js_1.ctx.toolTraces.set(chatId, entries);
    if (runtime_js_1.ctx.toolTraces.size > MAX_TRACE_CHATS) {
        const oldest = runtime_js_1.ctx.toolTraces.keys().next().value;
        if (typeof oldest === "string" && oldest !== chatId)
            runtime_js_1.ctx.toolTraces.delete(oldest);
    }
    return entries;
}
function pushTrace(chatId, entry) {
    const entries = touchTrace(chatId);
    entries.push(entry);
    if (entries.length > MAX_TRACE_ENTRIES)
        entries.splice(0, entries.length - MAX_TRACE_ENTRIES);
}
function attachTraceResult(chatId, toolName, ok, result) {
    const entries = touchTrace(chatId);
    for (let index = entries.length - 1; index >= 0; index--) {
        const entry = entries[index];
        if (entry.closed)
            continue;
        if (!toolName || entry.toolName === toolName) {
            entry.ok = ok;
            entry.result = result;
            entry.closed = true;
            return;
        }
    }
    entries.push({ toolName: toolName || "tool", params: "", ok, result, closed: true });
    if (entries.length > MAX_TRACE_ENTRIES)
        entries.splice(0, entries.length - MAX_TRACE_ENTRIES);
}
function getTrace(chatId) {
    return runtime_js_1.ctx.toolTraces.get(chatId) ?? [];
}
function clearTrace(chatId) {
    runtime_js_1.ctx.toolTraces.delete(chatId);
}
function recordRecentTool(chatId, toolName) {
    const clean = typeof toolName === "string" ? toolName.trim() : "";
    if (!chatId || !clean || clean === "tool")
        return;
    const prev = runtime_js_1.ctx.recentTools.get(chatId) ?? [];
    const next = [clean, ...prev.filter(item => item !== clean)].slice(0, 8);
    runtime_js_1.ctx.recentTools.delete(chatId);
    runtime_js_1.ctx.recentTools.set(chatId, next);
    if (runtime_js_1.ctx.recentTools.size > MAX_TRACE_CHATS) {
        const oldest = runtime_js_1.ctx.recentTools.keys().next().value;
        if (typeof oldest === "string" && oldest !== chatId)
            runtime_js_1.ctx.recentTools.delete(oldest);
    }
}
/** Returns distinct tool names recently invoked in this chat (persists across turns for catalog routing). */
function getRecentToolNames(chatId) {
    if (typeof chatId !== "string" || !chatId.trim())
        return [];
    const key = chatId.trim();
    const names = [];
    const entries = runtime_js_1.ctx.toolTraces.get(key) ?? [];
    for (let i = entries.length - 1; i >= 0; i--) {
        const name = typeof entries[i]?.toolName === "string" ? entries[i].toolName.trim() : "";
        if (!name || name === "tool" || names.includes(name))
            continue;
        names.push(name);
        if (names.length >= 8)
            return names;
    }
    const remembered = runtime_js_1.ctx.recentTools.get(key) ?? [];
    for (const name of remembered) {
        if (!names.includes(name))
            names.push(name);
        if (names.length >= 8)
            break;
    }
    return names;
}
function readToolChatId(payload) {
    if (payload === null || typeof payload !== "object")
        return null;
    const record = payload;
    const runtimeContext = record.runtimeContext;
    if (runtimeContext === null || typeof runtimeContext !== "object")
        return null;
    const rawChatId = runtimeContext.chatId;
    const chatId = typeof rawChatId === "string" ? rawChatId.trim() : "";
    if (!chatId || chatId.length > model_js_1.MAX_CHAT_ID_CHARS)
        return null;
    return { chatId, payload: record };
}
/** Handles tool lifecycle hooks: counts executions and collects sanitized evidence. */
function recordToolLifecycle(stageInput, payload) {
    const stage = typeof stageInput === "string" ? stageInput : "";
    const parsed = readToolChatId(payload);
    if (!parsed)
        return;
    const { chatId } = parsed;
    const toolName = typeof parsed.payload.toolName === "string" ? parsed.payload.toolName : "";
    if (stage === "tool_execution_started") {
        const next = (runtime_js_1.ctx.toolCounts.get(chatId) ?? 0) + 1;
        runtime_js_1.ctx.toolCounts.delete(chatId);
        runtime_js_1.ctx.toolCounts.set(chatId, next);
        if (runtime_js_1.ctx.toolCounts.size > 256) {
            const oldest = runtime_js_1.ctx.toolCounts.keys().next().value;
            if (typeof oldest === "string" && oldest !== chatId)
                runtime_js_1.ctx.toolCounts.delete(oldest);
        }
        (0, logger_js_1.logDebug)("trigger", "tool-count", { chat: chatId, count: next, tool: toolName || undefined });
        recordRecentTool(chatId, toolName);
        pushTrace(chatId, { toolName: toolName || "tool", params: summarizeParams(parsed.payload.parameters), closed: false });
        return;
    }
    if (stage === "tool_execution_result") {
        const ok = parsed.payload.success !== false;
        const text = ok
            ? summarizeResult(parsed.payload.resultText)
            : summarizeResult(parsed.payload.errorMessage ?? parsed.payload.resultText);
        attachTraceResult(chatId, toolName, ok, text);
        (0, logger_js_1.logDebug)("trigger", "tool-result", { chat: chatId, tool: toolName || undefined, ok });
        return;
    }
    if (stage === "tool_execution_error") {
        attachTraceResult(chatId, toolName, false, summarizeResult(parsed.payload.errorMessage));
        (0, logger_js_1.logDebug)("trigger", "tool-result", { chat: chatId, tool: toolName || undefined, ok: false });
    }
}
function toolNamesFrom(raw) {
    if (!Array.isArray(raw))
        return [];
    const names = [];
    for (const item of raw) {
        let name = "";
        if (typeof item === "string")
            name = item;
        else if (item !== null && typeof item === "object") {
            const record = item;
            if (typeof record.name === "string")
                name = record.name;
            else if (typeof record.toolName === "string")
                name = record.toolName;
        }
        const trimmed = name.trim();
        if (trimmed && !names.includes(trimmed) && names.length < 120)
            names.push(trimmed);
    }
    return names;
}
function recordAvailableTools(raw) {
    const names = toolNamesFrom(raw);
    if (names.length > 0)
        runtime_js_1.ctx.lastAvailableTools = names;
}
function recordPromptInput(chatIdInput, textInput) {
    const text = typeof textInput === "string" ? textInput.trim() : "";
    if (!text)
        return;
    const keywords = (0, model_js_1.extractQueryKeywords)(text);
    if (keywords.length === 0)
        return;
    const now = Date.now();
    const chatId = typeof chatIdInput === "string" ? chatIdInput.trim() : "";
    const entry = { keywords, at: now };
    runtime_js_1.ctx.lastPromptKeywords = entry;
    if (chatId) {
        runtime_js_1.ctx.promptKeywords.delete(chatId);
        runtime_js_1.ctx.promptKeywords.set(chatId, entry);
        if (runtime_js_1.ctx.promptKeywords.size > MAX_PROMPT_KEYWORDS_CHATS) {
            const oldest = runtime_js_1.ctx.promptKeywords.keys().next().value;
            if (typeof oldest === "string" && oldest !== chatId)
                runtime_js_1.ctx.promptKeywords.delete(oldest);
        }
    }
    (0, logger_js_1.logDebug)("prompt", "input-keywords", { chat: chatId || undefined, count: keywords.length });
}
function resolveQueryKeywords(chatId) {
    const now = Date.now();
    const id = typeof chatId === "string" ? chatId.trim() : "";
    if (id) {
        const chat = runtime_js_1.ctx.promptKeywords.get(id);
        return chat && now - chat.at <= KEYWORD_TTL_MS ? chat.keywords : [];
    }
    if (runtime_js_1.ctx.lastPromptKeywords && now - runtime_js_1.ctx.lastPromptKeywords.at <= KEYWORD_TTL_MS)
        return runtime_js_1.ctx.lastPromptKeywords.keywords;
    return [];
}
/** Returns keywords strictly belonging to this chat (no cross-chat fallback). */
function getChatKeywordsOnly(chatId) {
    const now = Date.now();
    const chat = typeof chatId === "string" && chatId ? runtime_js_1.ctx.promptKeywords.get(chatId) : undefined;
    if (chat && now - chat.at <= KEYWORD_TTL_MS)
        return chat.keywords;
    return [];
}
/** Non-reversible FNV-1a 32-bit hash so repeat-pattern keys never store raw user text. */
function fnv1aHex(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
}
/** Computes a hashed task fingerprint from normalized tool names + top keywords. */
function computePatternHash(toolNames, keywords) {
    const tools = Array.isArray(toolNames)
        ? Array.from(new Set(toolNames.map(t => String(t).trim().toLowerCase()).filter(Boolean))).sort().slice(0, 4)
        : [];
    const kws = Array.isArray(keywords)
        ? Array.from(new Set(keywords.map(k => (0, lint_js_1.redactSecrets)(String(k)).trim().toLowerCase()).filter(k => k && !k.includes("[redacted]")))).sort().slice(0, 4)
        : [];
    if (tools.length === 0 && kws.length < 2)
        return "";
    return fnv1aHex(`t:${tools.join(",")}|k:${kws.join(",")}`);
}
/**
 * Records one short completed turn against its hashed pattern bucket and returns
 * the cumulative hit count across distinct chats (or spaced turns).
 */
function recordRepeatPattern(hash, chatId, now) {
    if (!hash)
        return 0;
    // Prune expired buckets first.
    for (const [key, item] of runtime_js_1.ctx.repeatPatterns) {
        if (now - item.lastAt > REPEAT_PATTERN_TTL_MS)
            runtime_js_1.ctx.repeatPatterns.delete(key);
    }
    const existing = runtime_js_1.ctx.repeatPatterns.get(hash);
    if (!existing) {
        runtime_js_1.ctx.repeatPatterns.set(hash, { count: 1, lastAt: now, lastChatId: chatId });
        if (runtime_js_1.ctx.repeatPatterns.size > MAX_REPEAT_PATTERNS) {
            const oldest = runtime_js_1.ctx.repeatPatterns.keys().next().value;
            if (typeof oldest === "string" && oldest !== hash)
                runtime_js_1.ctx.repeatPatterns.delete(oldest);
        }
        return 1;
    }
    // Count another occurrence if it came from a different chat or after a meaningful gap.
    const distinctOccurrence = existing.lastChatId !== chatId || now - existing.lastAt >= REPEAT_MIN_GAP_MS;
    if (distinctOccurrence)
        existing.count += 1;
    existing.lastAt = now;
    existing.lastChatId = chatId;
    runtime_js_1.ctx.repeatPatterns.delete(hash);
    runtime_js_1.ctx.repeatPatterns.set(hash, existing);
    return existing.count;
}
function clearRepeatPattern(hash) {
    if (hash)
        runtime_js_1.ctx.repeatPatterns.delete(hash);
}
