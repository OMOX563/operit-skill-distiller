"use strict";
/**
 * Thin wrappers over the bundled subagents plugin's published API
 * (`com.operit.subagents`, method `agents.request`, version ≥ 0.1.7).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.spawnDistillAgent = spawnDistillAgent;
exports.listAgents = listAgents;
exports.closeIfCompleted = closeIfCompleted;
exports.closeAgent = closeAgent;
const subagents_api_js_1 = require("./dependencies/subagents-api.js");
/** Starts one self-contained subagent task under an existing conversation. */
async function spawnDistillAgent(input) {
    return (0, subagents_api_js_1.request)({
        action: "spawn",
        parentChatId: input.parentChatId,
        name: input.name,
        task: input.task,
        participantId: null,
    });
}
/** Lists every child subagent that belongs to one exact parent conversation. */
async function listAgents(parentChatId) {
    return (0, subagents_api_js_1.request)({ action: "list", parentChatId });
}
/** Closes a completed subagent and releases its execution resources. */
async function closeIfCompleted(parentChatId, agentId) {
    return (0, subagents_api_js_1.request)({ action: "close_if_completed", parentChatId, agentId });
}
/** Cancels/closes a failed or cancelled subagent while keeping its conversation. */
async function closeAgent(parentChatId, agentId) {
    return (0, subagents_api_js_1.request)({ action: "close", parentChatId, agentId });
}
