"use strict";
/**
 * Self-contained client copied from the bundled `com.operit.subagents` plugin's
 * declared `public_api` (`src/api.ts`, version 0.1.7). A consumer must declare
 * `requires: [{ "id": "com.operit.subagents", "min_version": "0.1.7" }]`.
 * Keep this file aligned with the provider when adopting a newer API.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.request = request;
/** Calls the provider's explicitly published `agents.request` method. */
function request(payload) {
    return ToolPkg.callDependency("com.operit.subagents", "agents.request", payload);
}
