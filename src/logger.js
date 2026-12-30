"use strict";
/**
 * Structured single-line logger for the skill distiller plugin. Every plugin
 * log line shares one aligned format so `operit_editor ["log","package"]`
 * stays readable and complete:
 *
 *   [skill_distiller] 2026-12-28 17:05:12 INFO  trigger  skip | chat=chat-1 reason="tool calls 3 < 5" source=host tools=3
 *
 * - columns: prefix · local time · level (padded to 5) · category (padded to 8) · message · `| k=v` fields (sorted by key)
 * - DEBUG lines are only emitted while SKILL_DISTILLER_DEBUG is true
 * - formatting helpers are pure so they can be unit tested; logging never throws
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.getRecentLogs = getRecentLogs;
exports.clearRecentLogs = clearRecentLogs;
exports.setDebugLogging = setDebugLogging;
exports.isDebugLogging = isDebugLogging;
exports.formatLogTime = formatLogTime;
exports.formatLogValue = formatLogValue;
exports.formatLogFields = formatLogFields;
exports.formatLogLine = formatLogLine;
exports.logInfo = logInfo;
exports.logWarn = logWarn;
exports.logError = logError;
exports.logDebug = logDebug;
const model_js_1 = require("./model.js");
const lint_js_1 = require("./lint.js");
const PREFIX = "[skill_distiller]";
const LEVEL_WIDTH = 5;
const CATEGORY_WIDTH = 8;
const MAX_FIELD_CHARS = 140;
const MAX_LINE_CHARS = 700;
const PLAIN_TOKEN = /^[A-Za-z0-9_.:\/@+,\-]+$/;
const RECENT_MAX = 200;
let debugEnabled = false;
/** Ring buffer of the most recent formatted lines (both INFO+ and DEBUG) for status(). */
const recentLines = [];
/** Returns up to `limit` newest log lines kept in memory since plugin start. */
function getRecentLogs(limit = 50) {
    const count = Math.min(RECENT_MAX, Math.max(0, Math.trunc(Number.isFinite(limit) ? limit : 50)));
    if (count === 0)
        return [];
    return recentLines.slice(Math.max(0, recentLines.length - count));
}
function clearRecentLogs() {
    recentLines.length = 0;
}
/** Toggles DEBUG output; driven by the SKILL_DISTILLER_DEBUG environment value. */
function setDebugLogging(enabled) {
    debugEnabled = enabled === true;
}
function isDebugLogging() {
    return debugEnabled;
}
/** Local `YYYY-MM-DD HH:mm:ss` used as the time column. */
function formatLogTime(timestamp) {
    const date = new Date(timestamp);
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
        `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
/** Formats one `k=v` value: plain token without quotes, anything else as a bounded JSON string. */
function formatLogValue(value) {
    if (value === null || value === undefined)
        return "-";
    if (typeof value === "number")
        return Number.isFinite(value) ? String(value) : "-";
    if (typeof value === "boolean")
        return value ? "true" : "false";
    if (typeof value === "string") {
        // Redact before collapsing newlines so unquoted header values stop at their original line end.
        const clean = (0, lint_js_1.redactSecrets)(value).replace(/\s+/g, " ").trim();
        if (!clean)
            return '""';
        const bounded = (0, model_js_1.truncateText)(clean, MAX_FIELD_CHARS);
        return PLAIN_TOKEN.test(bounded) ? bounded : JSON.stringify(bounded);
    }
    if (Array.isArray(value)) {
        return `[${value.map(item => formatLogValue(item)).join(",")}]`;
    }
    try {
        return (0, model_js_1.truncateText)((0, lint_js_1.redactSecrets)(JSON.stringify(value) ?? String(value)), MAX_FIELD_CHARS);
    }
    catch {
        return (0, model_js_1.truncateText)((0, lint_js_1.redactSecrets)(String(value)), MAX_FIELD_CHARS);
    }
}
/** Renders fields sorted by key with `undefined` skipped, so lines diff cleanly. */
function formatLogFields(fields) {
    if (!fields)
        return "";
    const keys = Object.keys(fields).filter(key => fields[key] !== undefined).sort();
    if (keys.length === 0)
        return "";
    return keys.map(key => `${key}=${formatLogValue(fields[key])}`).join(" ");
}
/** Builds one complete log line; pure and deterministic for a given timestamp. */
function formatLogLine(level, category, message, fields, now = Date.now()) {
    const head = [
        PREFIX,
        formatLogTime(now),
        level.padEnd(LEVEL_WIDTH),
        category.padEnd(CATEGORY_WIDTH),
        (0, lint_js_1.redactSecrets)(message).replace(/\s+/g, " ").trim(),
    ].join(" ");
    const fieldText = formatLogFields(fields);
    return (0, model_js_1.truncateText)(fieldText ? `${head} | ${fieldText}` : head, MAX_LINE_CHARS);
}
function emit(level, category, message, fields) {
    try {
        const line = formatLogLine(level, category, message, fields);
        recentLines.push(line);
        if (recentLines.length > RECENT_MAX)
            recentLines.splice(0, recentLines.length - RECENT_MAX);
        console.log(line);
    }
    catch {
        /* logging must never fail the plugin */
    }
}
function logInfo(category, message, fields) {
    emit("INFO", category, message, fields);
}
function logWarn(category, message, fields) {
    emit("WARN", category, message, fields);
}
function logError(category, message, fields) {
    emit("ERROR", category, message, fields);
}
/** Debug lines only appear while SKILL_DISTILLER_DEBUG is true (diagnostics without patching). */
function logDebug(category, message, fields) {
    if (!debugEnabled)
        return;
    emit("DEBUG", category, message, fields);
}
