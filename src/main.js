"use strict";
/**
 * ToolPkg main entry (dist/main.js): registers the chat runtime observer, the
 * one-minute host clock, app lifecycle catch-up hooks, the skill-library UI
 * (toolbox entry), the system prompt catalog hook and the IPC endpoint used
 * by the subpackage tools and UI screen.
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.onChatRuntime = onChatRuntime;
exports.onToolLifecycle = onToolLifecycle;
exports.onClock = onClock;
exports.onAppCreate = onAppCreate;
exports.onAppForeground = onAppForeground;
exports.onPromptInput = onPromptInput;
exports.onSystemPrompt = onSystemPrompt;
exports.registerToolPkg = registerToolPkg;
exports.test_connection = test_connection;
const library_ui_js_1 = __importDefault(require("./ui/library.ui.js"));
const model_js_1 = require("./model.js");
const service_js_1 = require("./service.js");
const logger_js_1 = require("./logger.js");
const LIBRARY_ROUTE = "toolpkg:com.operit2.skill_distiller:ui:skill_library";
// Sandbox tools and the UI screen call this channel with an explicit main-runtime target.
// Host-injected `meta` (e.g. `callerContextKey`) is forwarded for strict UI/caller verification.
ToolPkg.ipc.on("skill_distiller.request", async (payload, meta) => {
    try {
        return await (0, service_js_1.handleToolRequest)(payload, meta);
    }
    catch (error) {
        (0, logger_js_1.logError)("ipc", "handler-failed", { error: error instanceof Error ? error.message : String(error) });
        throw error;
    }
});
/** Observes chat runtime state changes; qualifying task ends are queued here. */
async function onChatRuntime(event) {
    const payload = event && event.eventPayload ? event.eventPayload : undefined;
    if (!payload)
        return;
    try {
        await (0, service_js_1.onRuntimeEvent)(payload);
    }
    catch (error) {
        (0, logger_js_1.logError)("boot", "runtime-hook-failed", { error: error instanceof Error ? error.message : String(error) });
    }
}
/**
 * Counts each executed tool per conversation. `currentTurnToolInvocationCount`
 * is 0 on some host builds, so this lifecycle hook is the reliable gate input
 * (with `currentRound` as the last-resort fallback in `resolveToolCount`).
 */
function onToolLifecycle(event) {
    try {
        const stage = event ? String(event.eventName || event.event || "") : "";
        (0, service_js_1.recordToolLifecycle)(stage, event ? event.eventPayload : undefined);
    }
    catch (error) {
        (0, logger_js_1.logError)("boot", "tool-lifecycle-hook-failed", { error: error instanceof Error ? error.message : String(error) });
    }
}
async function guardedTick(label) {
    try {
        await (0, service_js_1.tick)();
    }
    catch (error) {
        (0, logger_js_1.logError)("boot", label, { error: error instanceof Error ? error.message : String(error) });
    }
}
/** Host clock (once a minute): reconciles subagent results, dispatches due jobs. */
async function onClock() {
    await guardedTick("clock-tick-failed");
}
/** Catch-up when the runtime initializes or the plugin is enabled. */
async function onAppCreate() {
    await guardedTick("create-tick-failed");
}
/** Catch-up when the app returns to the foreground: refresh the shared skill library, then catch up clocks. */
async function onAppForeground() {
    try {
        await (0, service_js_1.syncLibraryFromSpace)();
    }
    catch (error) {
        (0, logger_js_1.logError)("boot", "foreground-sync-failed", { error: error instanceof Error ? error.message : String(error) });
    }
    await guardedTick("foreground-tick-failed");
}
/**
 * Captures the raw user input before prompt processing so the later
 * after_compose_system_prompt stage (which no longer sees the input) can list
 * matching skills as catalog candidates. Never modifies the input.
 */
function onPromptInput(event) {
    try {
        const stage = event ? String(event.eventName || event.event || "") : "";
        if (stage !== "before_process")
            return null;
        const payload = event && event.eventPayload ? event.eventPayload : undefined;
        if (!payload)
            return null;
        const text = typeof payload.processedInput === "string" && payload.processedInput.trim()
            ? payload.processedInput
            : (typeof payload.rawInput === "string" ? payload.rawInput : "");
        (0, service_js_1.recordPromptInput)(payload.chatId, text);
    }
    catch (error) {
        (0, logger_js_1.logError)("boot", "prompt-input-hook-failed", { error: error instanceof Error ? error.message : String(error) });
    }
    return null;
}
/**
 * Appends the compact plugin-internal skill catalog to the composed system
 * prompt so the model knows which distilled skills exist and can load one
 * with `distilled_skill_read`. Returns null (no change) when nothing is enabled.
 */
async function onSystemPrompt(event) {
    const stage = event.eventName || event.event;
    if (stage !== "after_compose_system_prompt")
        return null;
    const payload = event.eventPayload;
    const chatId = payload && typeof payload.chatId === "string" ? payload.chatId : undefined;
    let catalog = "";
    try {
        // Tool names available in this request filter skills with requires_tools.
        const availableTools = payload ? payload.availableTools : undefined;
        (0, service_js_1.recordAvailableTools)(availableTools);
        catalog = await (0, service_js_1.getLibraryCatalog)({ chatId, availableTools });
    }
    catch (error) {
        (0, logger_js_1.logError)("prompt", "catalog-failed", { error: String(error) });
        return null;
    }
    if (!catalog)
        return null;
    (0, logger_js_1.logDebug)("prompt", "injected", { chars: catalog.length, stage, chat: chatId || undefined });
    const current = payload && typeof payload.systemPrompt === "string" ? payload.systemPrompt : "";
    return { systemPrompt: current ? `${current}\n\n${catalog}` : catalog };
}
/** Registers every hook, UI entry and capability used by this package. */
function registerToolPkg() {
    ToolPkg.registerChatRuntimeHook({ id: "skill_distiller_runtime", function: onChatRuntime });
    ToolPkg.registerToolLifecycleHook({ id: "skill_distiller_tool_counter", function: onToolLifecycle });
    ToolPkg.registerHostEventHook({
        id: "skill_distiller_clock",
        source: "interval",
        trigger: { kind: "interval", intervalMs: model_js_1.CLOCK_INTERVAL_MS },
        function: onClock,
    });
    ToolPkg.registerAppLifecycleHook({ id: "skill_distiller_create", event: "application_on_create", function: onAppCreate });
    ToolPkg.registerAppLifecycleHook({ id: "skill_distiller_foreground", event: "application_on_foreground", function: onAppForeground });
    ToolPkg.registerPromptInputHook({ id: "skill_distiller_input", function: onPromptInput });
    ToolPkg.registerSystemPromptComposeHook({ id: "skill_distiller_catalog", function: onSystemPrompt });
    // UI registration is best-effort: headless nodes (e.g. a Linux CLI node syncing
    // the Space-scoped package) may not expose Compose DSL routes, and a throw here
    // must not abort hook registration or the whole plugin enable.
    let uiRegistered = false;
    try {
        ToolPkg.registerUiRoute({
            id: "skill_library",
            route: LIBRARY_ROUTE,
            runtime: "compose_dsl",
            screen: library_ui_js_1.default,
            params: {},
            title: { zh: "经验沉淀技能库", en: "Distilled Skills" },
        });
        uiRegistered = true;
    }
    catch (error) {
        (0, logger_js_1.logWarn)("boot", "ui-route-register-failed", { error: error instanceof Error ? error.message : String(error) });
    }
    try {
        ToolPkg.registerNavigationEntry({
            id: "skill_library_toolbox",
            route: LIBRARY_ROUTE,
            surface: "toolbox",
            title: { zh: "经验沉淀技能库", en: "Distilled Skills" },
            icon: Icons.AutoAwesome,
            order: 211,
        });
    }
    catch (error) {
        (0, logger_js_1.logWarn)("boot", "ui-nav-register-failed", { error: error instanceof Error ? error.message : String(error) });
    }
    (0, logger_js_1.logInfo)("boot", "registered", {
        hooks: "runtime,tool-lifecycle,clock,lifecycle,prompt,prompt-input",
        ui: uiRegistered ? "toolbox@211" : "unavailable",
        route: "skill_library",
    });
    return true;
}
/** Read-only self check used by local packaging and the package manager. */
function test_connection() {
    return { passed: true, message: "skill_distiller registered; awaiting chat runtime events" };
}
