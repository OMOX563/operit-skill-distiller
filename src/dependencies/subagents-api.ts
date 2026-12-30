/**
 * Self-contained client copied from the bundled `com.operit.subagents` plugin's
 * declared `public_api` (`src/api.ts`, version 0.1.7). A consumer must declare
 * `requires: [{ "id": "com.operit.subagents", "min_version": "0.1.7" }]`.
 * Keep this file aligned with the provider when adopting a newer API.
 */

/** Public summary of one subagent task owned by a parent conversation. */
export interface AgentSummary {
  id: string;
  parentChatId: string;
  chatId: string;
  name: string;
  status: string;
  diagnostics?: Array<"terminal_capacity_exhausted">;
  error: string | null;
  result: { response: string | null; outcome: unknown } | null;
}

/** One validated operation on the shared subagents manager. */
export type Request =
  | { action: "spawn"; parentChatId: string; name: string; task: string; participantId: string | null }
  | { action: "list"; parentChatId: string }
  | { action: "wait"; parentChatId: string; agentIds: string[]; timeoutMs: number }
  | { action: "send"; parentChatId: string; agentId: string; message: string; interrupt: boolean }
  | {
      action: "close" | "close_if_completed" | "release_idle_terminals";
      parentChatId: string;
      agentId: string;
    };

/** Snapshot of all children that belong to one exact parent conversation. */
export interface ParentSnapshot {
  agents: AgentSummary[];
}

/** Calls the provider's explicitly published `agents.request` method. */
export function request<T>(payload: Request): Promise<T> {
  return ToolPkg.callDependency<Request, T>("com.operit.subagents", "agents.request", payload);
}
