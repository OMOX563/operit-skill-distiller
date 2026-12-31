"use strict";
/**
 * Turns chat messages into a bounded, chronological transcript that is embedded
 * in the self-contained subagent task (subagents do not inherit chat history).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildTranscript = buildTranscript;
const lint_js_1 = require("./lint.js");
const SENDER_LABELS = {
    user: "用户",
    ai: "助手",
    assistant: "助手",
    tool: "工具",
    system: "系统",
    summary: "摘要",
};
const SKIPPED_SENDERS = new Set(["think"]);
const MAX_MESSAGE_CHARS = 1500;
function normalizeContent(content) {
    return content
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}
/**
 * Builds the transcript. Every message is redacted for secrets/credentials BEFORE
 * whitespace normalization or truncation so neither auto/manual review tasks nor
 * subagent chat pages ever hand raw credentials to a subagent. Newest messages are
 * kept first within the character budget, then returned oldest → newest.
 */
function buildTranscript(messages, maxChars) {
    const entries = [];
    messages.forEach((message, index) => {
        if (message === null || typeof message !== "object")
            return;
        const sender = typeof message.sender === "string" ? message.sender : "";
        if (SKIPPED_SENDERS.has(sender))
            return;
        const raw = typeof message.content === "string" ? message.content : "";
        if (!raw.trim())
            return;
        // Redact before normalizing/truncating so unquoted headers and multi-line values stay bounded accurately.
        const content = normalizeContent((0, lint_js_1.redactSecrets)(raw));
        if (!content)
            return;
        const label = SENDER_LABELS[sender] ?? (sender || "消息");
        const trimmed = content.length > MAX_MESSAGE_CHARS ? content.slice(0, MAX_MESSAGE_CHARS) + "…（截断）" : content;
        const timestamp = typeof message.timestamp === "number" && Number.isFinite(message.timestamp) ? message.timestamp : 0;
        entries.push({ index, timestamp, text: `【${label}】${trimmed}` });
    });
    if (!entries.length)
        return "";
    // Only trust timestamps when every entry carries one; otherwise keep caller order.
    if (entries.every(entry => entry.timestamp > 0)) {
        entries.sort((left, right) => left.timestamp - right.timestamp || left.index - right.index);
    }
    const kept = [];
    let used = 0;
    for (let i = entries.length - 1; i >= 0; i--) {
        const text = entries[i].text;
        const cost = text.length + (kept.length ? 2 : 0);
        if (used + cost > maxChars) {
            if (!kept.length && maxChars > 1) {
                // Keep the tail of the final message: conclusions usually sit at the end.
                kept.push("…" + text.slice(-(maxChars - 1)));
            }
            break;
        }
        kept.push(text);
        used += cost;
    }
    return kept.reverse().join("\n\n");
}
