import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);

const model = require(path.join(root, "src/model.js"));
const trigger = require(path.join(root, "src/trigger.js"));
const lint = require(path.join(root, "src/lint.js"));
const promptMod = require(path.join(root, "src/prompt.js"));
const service = require(path.join(root, "src/service.js"));

function createMockHost(initialState, initialLibrary) {
    const persisted = new Map();
    if (initialState)
        persisted.set("state", JSON.parse(JSON.stringify(initialState)));
    if (initialLibrary)
        persisted.set("library", JSON.parse(JSON.stringify(initialLibrary)));
    const notifications = [];
    const spawnedTasks = [];
    globalThis.ToolPkg = {
        getLocalDataDir: () => "/local",
        getSpaceDataDir: () => "",
        callDependency: async (_pkg, _fn, req) => {
            if (req.action === "spawn") {
                spawnedTasks.push(req);
                return { id: `agent-${spawnedTasks.length}`, chatId: `agent-chat-${spawnedTasks.length}` };
            }
            if (req.action === "list") {
                return {
                    agents: spawnedTasks.map((_, i) => ({
                        id: `agent-${i + 1}`,
                        status: "completed",
                        result: { response: "已完成复盘" },
                    })),
                };
            }
            if (req.action === "close_if_completed" || req.action === "close")
                return { ok: true };
            return {};
        },
    };
    globalThis.Tools = {
        Storage: {
            dataStore: {
                open: async () => ({
                    data: async () => ({
                        get: k => (persisted.has(k) ? JSON.parse(JSON.stringify(persisted.get(k))) : undefined),
                    }),
                    edit: async fn => fn({ set: (k, v) => persisted.set(k, JSON.parse(JSON.stringify(v))) }),
                }),
            },
        },
        SoftwareSettings: { readEnvironmentVariable: async () => ({ exists: false }) },
        System: {
            getDeviceInfo: async () => ({ androidVersion: "14", deviceId: "dev-hermes" }),
            sendNotification: async (msg, title) => notifications.push({ title, msg }),
            toast: async () => {},
        },
        Chat: {
            listAll: async () => ({ chats: [] }),
            getMessages: async () => ({
                messages: [
                    { sender: "user", content: "请帮我修复构建报错", timestamp: 1000 },
                    { sender: "assistant", content: "已定位原因并修复验证通过", timestamp: 2000 },
                ],
            }),
        },
    };
    service.resetForTests();
    return { persisted, notifications, spawnedTasks };
}

export const hermesTests = [
    ["HERMES-01: Error-recovery fast-track lowers thresholds while normal short turns stay skipped", () => {
        const cfg = model.DEFAULT_CONFIG;
        const st = model.emptyState();
        const recoveryTrace = trigger.analyzeToolTrace([
            { toolName: "shell_exec", ok: false },
            { toolName: "file_edit", ok: true },
            { toolName: "shell_exec", ok: true },
        ]);
        assert.equal(recoveryTrace.hasErrorRecovery, true);
        assert.equal(recoveryTrace.allReadOnly, false);

        const d1 = trigger.decideQueue({
            payload: { chatId: "c1", isActive: false, state: "completed", currentRound: 2, currentTurnToolInvocationCount: 3 },
            previouslyActive: true,
            config: cfg,
            state: st,
            now: Date.now(),
            countedToolCalls: 3,
            traceSignal: recoveryTrace,
        });
        assert.equal(d1.queue, true);
        assert.equal(d1.signal, "error-recovery");

        // Same 2 rounds / 3 tools WITHOUT errors must still be skipped
        const cleanTrace = trigger.analyzeToolTrace([
            { toolName: "shell_exec", ok: true },
            { toolName: "file_edit", ok: true },
            { toolName: "shell_exec", ok: true },
        ]);
        const d2 = trigger.decideQueue({
            payload: { chatId: "c2", isActive: false, state: "completed", currentRound: 2, currentTurnToolInvocationCount: 3 },
            previouslyActive: true,
            config: cfg,
            state: st,
            now: Date.now(),
            countedToolCalls: 3,
            traceSignal: cleanTrace,
        });
        assert.equal(d2.queue, false);
    }],

    ["HERMES-02: Read-only noise suppression skips borderline pure-read turns without errors", () => {
        const cfg = model.DEFAULT_CONFIG;
        const st = model.emptyState();
        const readTrace = trigger.analyzeToolTrace([
            { toolName: "file_list", ok: true },
            { toolName: "file_read", ok: true },
            { toolName: "skill_search", ok: true },
            { toolName: "skill_get", ok: true },
            { toolName: "chat_status", ok: true },
        ]);
        assert.equal(readTrace.allReadOnly, true);
        const d = trigger.decideQueue({
            payload: { chatId: "c-ro", isActive: false, state: "completed", currentRound: 3, currentTurnToolInvocationCount: 5 },
            previouslyActive: true,
            config: cfg,
            state: st,
            now: Date.now(),
            countedToolCalls: 5,
            traceSignal: readTrace,
        });
        assert.equal(d.queue, false);
        assert.equal(d.reason, "read-only noise");
    }],

    ["HERMES-03: Refine-on-Use passes usedSkills into job and subagent prompt", async () => {
        const { spawnedTasks } = createMockHost(null, {
            version: 3,
            skills: [
                {
                    id: "android_build",
                    description: "构建 Android 包。当编译 APK 时使用。",
                    content: "## 何时使用\n编译 APK\n## 步骤\n1. ./gradlew assemble\n## 验证\n产物存在",
                    enabled: true,
                    createdAt: 1000,
                    updatedAt: 1000,
                    version: 1,
                },
            ],
        });

        // Main model reads existing skill in chat-refine
        const readSkill = await service.libraryReadForModel("android_build", "chat-refine");
        assert.equal(readSkill.id, "android_build");

        // Hits a tool error, then recovers (only 2 tools / 2 rounds -> Refine-on-Use fast-track!)
        service.recordToolLifecycle("tool_execution_started", { runtimeContext: { chatId: "chat-refine" }, toolName: "shell_exec", parameters: { cmd: "./gradlew assemble" } });
        service.recordToolLifecycle("tool_execution_result", { runtimeContext: { chatId: "chat-refine" }, toolName: "shell_exec", success: false, errorMessage: "JAVA_HOME missing" });
        service.recordToolLifecycle("tool_execution_started", { runtimeContext: { chatId: "chat-refine" }, toolName: "shell_exec", parameters: { cmd: "JAVA_HOME=/jdk ./gradlew assemble" } });
        service.recordToolLifecycle("tool_execution_result", { runtimeContext: { chatId: "chat-refine" }, toolName: "shell_exec", success: true, resultText: "BUILD SUCCESSFUL" });

        await service.onRuntimeEvent({
            chatId: "chat-refine",
            isActive: false,
            state: "completed",
            currentRound: 2,
            currentTurnToolInvocationCount: 2,
            taskTitle: "修复 Android 构建",
        });

        const st = await service.status();
        assert.equal(st.active.length, 1);
        assert.equal(st.active[0].signal, "skill-refine");
        assert.deepEqual(st.active[0].usedSkills, ["android_build"]);

        // Make job due and dispatch -> verify subagent prompt explicitly highlights usedSkills
        const taskPrompt = promptMod.buildDistillTask({
            chatId: "chat-refine",
            title: "修复 Android 构建",
            endedAt: Date.now(),
            toolCount: 2,
            transcript: "【用户】构建报错\n【助手】已补 JAVA_HOME 并通过",
            evidence: "1. shell_exec ✗\n2. shell_exec ✓",
            usedSkills: st.active[0].usedSkills,
            signal: st.active[0].signal,
            skillName: "skill_creator",
        });
        assert.ok(taskPrompt.includes("Refine-on-Use"));
        assert.ok(taskPrompt.includes("android_build"));
        assert.ok(spawnedTasks.length === 0);
    }],

    ["HERMES-04: Cross-session repeat-pattern elevates on 3rd occurrence", async () => {
        createMockHost(null, null);
        // 3 separate chats perform the same short 2-tool workflow
        for (const chatId of ["rep-1", "rep-2", "rep-3"]) {
            service.recordPromptInput(chatId, "导出季度财务报表 pdf_export");
            service.recordToolLifecycle("tool_execution_started", { runtimeContext: { chatId }, toolName: "excel_convert", parameters: {} });
            service.recordToolLifecycle("tool_execution_result", { runtimeContext: { chatId }, toolName: "excel_convert", success: true, resultText: "ok" });
            service.recordToolLifecycle("tool_execution_started", { runtimeContext: { chatId }, toolName: "pdf_write", parameters: {} });
            service.recordToolLifecycle("tool_execution_result", { runtimeContext: { chatId }, toolName: "pdf_write", success: true, resultText: "ok" });
            await service.onRuntimeEvent({
                chatId,
                isActive: false,
                state: "completed",
                currentRound: 2,
                currentTurnToolInvocationCount: 2,
                taskTitle: "导出报表",
            });
        }
        const st = await service.status();
        assert.equal(st.active.length, 1, `Expected 3rd repetition to queue, got ${st.active.length}`);
        assert.equal(st.active[0].chatId, "rep-3");
        assert.equal(st.active[0].signal, "repeat-pattern");
    }],

    ["HERMES-05: Smart catalog routing (recentTools, triggers, cold-start protection, suspicious demotion)", () => {
        const now = 1_800_000_000_000;
        const oldTime = now - 60 * 24 * 60 * 60 * 1000;
        const skills = [];
        // 13 older high-read skills
        for (let i = 1; i <= 13; i++) {
            skills.push({
                id: `old_skill_${String(i).padStart(2, "0")}`,
                description: `旧技能 ${i}`,
                content: "## 何时使用\nx\n## 步骤\n1. x\n## 验证\nx",
                enabled: true,
                archived: false,
                createdAt: oldTime,
                updatedAt: oldTime,
                version: 1,
                category: "misc",
                tags: [],
                triggers: [],
                platforms: [],
                requiresTools: [],
                files: [],
                usage: { reads: 20 - i, lastReadAt: oldTime, outcomes: { success: 5, failure: 0, unknown: 0 } },
                history: [],
            });
        }
        // 1 brand-new cold-start skill (reads=0, updated 1 day ago) with triggers & requiresTools
        skills.push({
            id: "fresh_pdf_skill",
            description: "处理 PDF 表单",
            content: "## 何时使用\nPDF\n## 步骤\n1. 处理\n## 验证\n通过",
            enabled: true,
            archived: false,
            createdAt: now - 86400000,
            updatedAt: now - 86400000,
            version: 1,
            category: "pdf",
            tags: ["pdf"],
            triggers: ["合并合同", "签章导出"],
            platforms: [],
            requiresTools: ["pdf_toolbox"],
            files: [],
            usage: { reads: 0, lastReadAt: 0, outcomes: { success: 0, failure: 0, unknown: 0 } },
            history: [],
        });
        // 1 suspicious high-read skill (failure >= success)
        skills.push({
            id: "broken_high_read",
            description: "高失败率的旧技能",
            content: "## 何时使用\nx\n## 步骤\n1. x\n## 验证\nx",
            enabled: true,
            archived: false,
            createdAt: now - 3600000,
            updatedAt: now - 3600000,
            version: 1,
            category: "misc",
            tags: [],
            triggers: [],
            platforms: [],
            requiresTools: [],
            files: [],
            usage: { reads: 99, lastReadAt: now, outcomes: { success: 1, failure: 3, unknown: 0 } },
            history: [],
        });

        const catalog = model.buildSkillCatalog(
            { version: 3, skills },
            { now, queryKeywords: ["合并合同"], recentTools: ["pdf_toolbox"] }
        );
        assert.ok(catalog.includes("候选技能") && catalog.includes("fresh_pdf_skill"), `Cold-start/trigger/tool skill should be candidate:\n${catalog}`);
        assert.ok(catalog.includes("- fresh_pdf_skill"), `Cold-start skill must be promoted into visible catalog:\n${catalog}`);
        assert.ok(!catalog.includes("- broken_high_read"), `Suspicious skill should be demoted out of top 12:\n${catalog}`);

        // When library is small, suspicious skill is shown last with [待复核]
        const smallCatalog = model.buildSkillCatalog({ version: 3, skills: [skills[14], skills[13]] }, { now });
        assert.ok(smallCatalog.includes("broken_high_read [待复核]"));
        assert.ok(smallCatalog.indexOf("fresh_pdf_skill") < smallCatalog.indexOf("broken_high_read"));
    }],

    ["HERMES-06: Fact-vs-Skill soft warning + Standard SKILL.md export & import roundtrip", async () => {
        const lintRes = lint.lintSkill({
            id: "user_pref",
            description: "记录用户设备",
            content: "用户平时使用小米手机，代码目录在桌面。",
            library: model.emptyLibrary(),
        });
        assert.ok(lintRes.warnings.some(w => w.includes("疑似静态事实")), `Expected fact-vs-skill warning, got: ${lintRes.warnings}`);

        createMockHost(null, null);
        const saved = await service.librarySave({
            name: "docker_clean",
            description: "清理 Docker 磁盘。当磁盘空间不足时使用。",
            content: "## 何时使用\n磁盘满\n## 步骤\n1. `docker system prune -f`\n## 验证\n`df -h` 空间释放",
            category: "devops",
            tags: "docker,cleanup",
            triggers: "磁盘满了,清理镜像",
            platforms: "linux",
            requiresTools: "shell_exec",
        });
        assert.equal(saved.saved, true);

        const exported = await service.libraryExportSkillMd("docker_clean");
        assert.equal(exported.ok, true);
        assert.equal(exported.filename, "SKILL.md");
        assert.ok(exported.markdown.includes("name: docker_clean"));
        assert.ok(exported.markdown.includes("triggers: [\"磁盘满了\", \"清理镜像\"]"));

        // Import under a new id (with UTF-8 BOM + trailing spaces on ---) and verify roundtrip fidelity
        const bomMarkdown = "\uFEFF" + exported.markdown.replace("---\n", "---   \n");
        const imported = await service.libraryImportSkillMd({ markdown: bomMarkdown, name: "docker_clean_copy" });
        assert.equal(imported.saved, true);
        const copy = await service.libraryGet("docker_clean_copy");
        assert.equal(copy.category, "devops");
        assert.deepEqual(copy.tags, ["docker", "cleanup"]);
        assert.deepEqual(copy.triggers, ["磁盘满了", "清理镜像"]);
        assert.deepEqual(copy.platforms, ["linux"]);
        assert.deepEqual(copy.requiresTools, ["shell_exec"]);

        // Passing empty strings to patch must clear platforms & requiresTools
        const cleared = await service.libraryPatch({
            name: "docker_clean_copy",
            old: "1. `docker system prune -f`",
            new: "1. `docker system prune -af`",
            platforms: "",
            requiresTools: "",
        });
        assert.equal(cleared.saved, true);
        const afterClear = await service.libraryGet("docker_clean_copy");
        assert.deepEqual(afterClear.platforms, []);
        assert.deepEqual(afterClear.requiresTools, []);
    }],

    ["HERMES-07: Single review distills multiple skills (create + patch + archive) with aggregated notice", async () => {
        const { notifications } = createMockHost(
            {
                version: 1,
                deviceId: "dev-m",
                ignoreChatIds: ["agent-1"],
                jobs: [
                    {
                        id: "chat-multi:1:x",
                        chatId: "chat-multi",
                        title: "多技能复盘",
                        toolCount: 8,
                        createdAt: 1,
                        dueAt: 1,
                        status: "spawned",
                        agentId: "agent-1",
                        agentChatId: "agent-1",
                        attempts: 0,
                        updatedAt: Date.now(),
                    },
                ],
            },
            {
                version: 3,
                skills: [
                    {
                        id: "skill_keep",
                        description: "已有技能",
                        content: "## 何时使用\n测试\n## 步骤\n1. 旧步\n## 验证\n通过",
                        enabled: true,
                        createdAt: 1,
                        updatedAt: 1,
                        version: 1,
                    },
                    {
                        id: "skill_old",
                        description: "旧技能待归档",
                        content: "## 何时使用\n旧\n## 步骤\n1. 旧\n## 验证\n旧",
                        enabled: true,
                        createdAt: 1,
                        updatedAt: 1,
                        version: 1,
                    },
                ],
            }
        );

        // Simulate subagent creating 1 skill (+ attachment), patching 1, archiving 1
        assert.equal((await service.librarySave({
            name: "skill_new",
            description: "新建技能。当需要新流程时使用。",
            content: "## 何时使用\n新\n## 步骤\n1. 新\n## 验证\n通过",
            originChatId: "agent-1",
        })).saved, true);
        assert.equal((await service.libraryFileWrite({
            name: "skill_new",
            path: "scripts/helper.sh",
            content: "#!/bin/sh\necho hi",
            originChatId: "agent-1",
        })).saved, true);
        assert.equal((await service.libraryPatch({
            name: "skill_keep",
            old: "1. 旧步",
            new: "1. 新验证步骤",
            originChatId: "agent-1",
        })).saved, true);
        assert.equal((await service.libraryArchive("skill_old", true, "agent-1")).ok, true);

        // Reconcile spawned job
        globalThis.ToolPkg.callDependency = async (_pkg, _fn, req) => {
            if (req.action === "list")
                return { agents: [{ id: "agent-1", status: "completed", result: { response: "已处理 3 个技能" } }] };
            if (req.action === "close_if_completed")
                return { ok: true };
            return {};
        };
        await service.tick();

        const st = await service.status();
        const done = st.recent.find(j => j.id === "chat-multi:1:x");
        assert.equal(done.skills.length, 3);
        const summary = done.skills.map(s => `${s.id}:${s.action}`);
        assert.deepEqual(summary, ["skill_new:created", "skill_keep:updated", "skill_old:archived"]);
        assert.equal(notifications.length, 1);
        assert.equal(notifications[0].title, "经验沉淀：已处理 3 个技能");
    }],

    ["HERMES-08: tools.js coerces stringified ints & array args (tags/triggers/page/version)", async () => {
        const tools = require(path.join(root, "src/tools.js"));
        const calls = [];
        globalThis.getChatId = () => "chat-tools";
        globalThis.ToolPkg = {
            ipc: {
                call: async (_ch, payload) => {
                    calls.push(payload);
                    if (payload.action === "distilled_save")
                        return { saved: true, id: payload.name, version: 1 };
                    return { ok: true };
                },
            },
        };
        await tools.skill_distill_now({ delay_minutes: "2" });
        await tools.skill_distill_status({ include_logs: "true", log_limit: "15" });
        await tools.distilled_skill_restore({ name: "demo", version: "1" });
        await tools.distilled_skill_save({
            name: "arr_skill",
            description: "测试数组参数",
            content: "## 何时使用\n测试\n## 步骤\n1. 测试\n## 验证\n通过",
            tags: ["alpha", "beta"],
            triggers: ["触发一", "触发二"],
            platforms: ["android"],
            requires_tools: ["shell_exec"],
        });

        assert.equal(calls[0].delayMinutes, 2);
        assert.equal(calls[1].includeLogs, true);
        assert.equal(calls[1].logLimit, 15);
        assert.equal(calls[2].version, 1);
        assert.equal(calls[2].chatId, "chat-tools");
        assert.deepEqual(calls[3].tags, ["alpha", "beta"]);
        assert.deepEqual(calls[3].triggers, ["触发一", "触发二"]);
        assert.deepEqual(calls[3].platforms, ["android"]);
        assert.deepEqual(calls[3].requiresTools, ["shell_exec"]);

        // distilled_chat_page verifies host chat identity directly (does not pass untrusted chatId via IPC)
        createMockHost({
            version: 1,
            deviceId: "dev-h8",
            ignoreChatIds: ["chat-tools"],
            jobs: [{ id: "parent:1:h8", chatId: "parent", title: "测试", toolCount: 5, createdAt: 1, dueAt: 1, status: "spawned", agentId: "chat-tools", agentChatId: "chat-tools", attempts: 0, updatedAt: Date.now() }],
        }, null);
        globalThis.getChatId = () => "chat-tools";
        const pageRes = await tools.distilled_chat_page({ page: "0", limit: "15" });
        assert.equal(pageRes.ok, true);
        assert.equal(pageRes.page, 0);
        assert.equal(pageRes.limit, 15);
        delete globalThis.getChatId;
    }],

    ["HERMES-09: Category length guard, queueManual evidence, restore outcome & Space sync safety on legacy scrub", async () => {
        // 1. Category length check must fire before sanitization truncates it
        const { persisted: manPersisted } = createMockHost(null, null);
        const badCat = await service.librarySave({
            name: "cat_too_long",
            description: "测试分类超长",
            content: "## 何时使用\n测试\n## 步骤\n1. 测试\n## 验证\n通过",
            category: "a".repeat(40),
        });
        assert.equal(badCat.saved, false);
        assert.ok(String(badCat.error || "").includes("category"));

        // 2. queueManual attaches existing toolTraces evidence & toolCount
        service.recordToolLifecycle("tool_execution_started", { runtimeContext: { chatId: "chat-man" }, toolName: "shell_exec", parameters: { cmd: "npm test" } });
        service.recordToolLifecycle("tool_execution_result", { runtimeContext: { chatId: "chat-man" }, toolName: "shell_exec", success: true, resultText: "ok" });
        const queued = await service.queueManual("chat-man", 5);
        assert.equal(queued.queued, true);
        const savedManJob = manPersisted.get("state").jobs.find(j => j.chatId === "chat-man");
        assert.equal(savedManJob.toolCount, 1);
        assert.ok(typeof savedManJob.evidence === "string" && savedManJob.evidence.includes("shell_exec"));

        // 3. libraryRestore with originChatId records updated outcome in job.skills
        const { persisted } = createMockHost(
            {
                version: 1,
                deviceId: "dev-res",
                ignoreChatIds: ["agent-r"],
                jobs: [{ id: "c:1:r", chatId: "c", title: "回滚测试", toolCount: 5, createdAt: 1, dueAt: 1, status: "spawned", agentId: "agent-r", agentChatId: "agent-r", attempts: 0, updatedAt: Date.now() }],
            },
            {
                version: 3,
                skills: [{
                    id: "rev_skill",
                    description: "新描述",
                    content: "## 何时使用\n新\n## 步骤\n1. 新\n## 验证\n通过",
                    enabled: true,
                    createdAt: 1,
                    updatedAt: 2,
                    version: 2,
                    history: [{ version: 1, description: "旧描述", content: "## 何时使用\n旧\n## 步骤\n1. 旧\n## 验证\n通过", at: 1 }],
                }],
            }
        );
        const restored = await service.libraryRestore({ name: "rev_skill", version: 1, originChatId: "agent-r" });
        assert.equal(restored.saved, true);
        const stAfterRestore = persisted.get("state");
        assert.ok(Array.isArray(stAfterRestore.jobs[0].skills));
        assert.equal(stAfterRestore.jobs[0].skills[0].id, "rev_skill");
        assert.equal(stAfterRestore.jobs[0].skills[0].action, "updated");

        // 4. open() with dirty legacy local library MUST pull remote Space file before pushing (never clobber remote-only skill)
        let spaceFileContent = JSON.stringify({
            version: 3,
            skills: [{
                id: "remote_only_skill",
                description: "远端独有技能",
                content: "## 何时使用\n远端\n## 步骤\n1. 远端\n## 验证\n通过",
                enabled: true,
                createdAt: 100,
                updatedAt: 5000,
                version: 1,
            }],
        });
        const spaceOps = [];
        createMockHost(null, {
            version: 3,
            skills: [{
                id: "local_dirty_skill",
                description: "本地脏技能",
                content: "## 何时使用\n本地\n## 步骤\n1. 本地\n## 验证\n通过",
                enabled: true,
                createdAt: 100,
                updatedAt: 4000,
                version: 1,
                sourceTitle: '来自 Authorization: Bearer "legacy_dirty_tok"',
            }],
        });
        globalThis.ToolPkg.getSpaceDataDir = () => "/space";
        globalThis.Tools.Files = {
            exists: async p => ({ exists: p.endsWith("library.json") }),
            read: async () => {
                spaceOps.push("read");
                return { content: spaceFileContent };
            },
            write: async (_p, content) => {
                spaceOps.push("write");
                spaceFileContent = content;
                return { ok: true };
            },
        };
        service.resetForTests();
        const listAfterSync = await service.libraryList();
        const ids = listAfterSync.map(s => s.id).sort();
        assert.deepEqual(ids, ["local_dirty_skill", "remote_only_skill"]);
        assert.equal(spaceOps[0], "read", `Space must be read BEFORE writing on legacy scrub; ops=${spaceOps}`);
        assert.ok(!spaceFileContent.includes("legacy_dirty_tok"));
    }],

    ["SYNC-01: Space sync writes zero temp files, ignores local usage reads, and protects mid-sync empty files", async () => {
        const writtenPaths = [];
        let spaceContent = JSON.stringify({
            version: 1,
            updatedAt: 5000,
            deviceId: "dev-other",
            deleted: [],
            skills: [{
                id: "synced_skill",
                description: "已同步技能",
                content: "## 何时使用\n测试\n## 步骤\n1. 测试\n## 验证\n通过",
                enabled: true,
                createdAt: 1000,
                updatedAt: 5000,
                version: 1,
                category: "",
                tags: [],
                triggers: [],
                platforms: [],
                requiresTools: [],
                files: [],
                archived: false,
                history: [],
            }],
        });
        createMockHost(null, null);
        globalThis.ToolPkg.getSpaceDataDir = () => "/space_dir";
        globalThis.Tools.Files = {
            exists: async () => ({ exists: true }),
            read: async () => ({ content: spaceContent }),
            write: async (p, content) => {
                writtenPaths.push(p);
                spaceContent = content;
                return { ok: true };
            },
        };
        service.resetForTests();

        // Reading a skill & completing a turn updates local usage ONLY -> MUST trigger 0 Space writes
        const s = await service.libraryReadForModel("synced_skill", "chat-u");
        assert.equal(s.id, "synced_skill");
        await service.onRuntimeEvent({
            chatId: "chat-u",
            isActive: false,
            state: "completed",
            currentRound: 1,
            currentTurnToolInvocationCount: 1,
        });
        assert.equal(writtenPaths.length, 0, `Usage reads/outcomes must NEVER write Space; wrote: ${writtenPaths}`);

        // Mid-sync empty existing Space file (0 bytes) must be treated as read failure & NEVER overwritten
        spaceContent = "";
        service.resetForTests();
        const listOnEmpty = await service.libraryList();
        assert.ok(Array.isArray(listOnEmpty));
        assert.equal(writtenPaths.length, 0, `Mid-sync empty Space file must NEVER be overwritten; wrote: ${writtenPaths}`);
    }],

    ["SYNC-02: Zero infinite sync loops (tombstone TTL skew, dirty remote sourceTitle, offline delete restart, no cold double-sync, no unrelated history trim)", async () => {
        const now = Date.now();
        // 1. Expired remote tombstone (>30d) must NOT set spaceOutdated (prevents clock-skew ping-pong)
        const remoteWithExpiredTombstone = {
            version: 1,
            updatedAt: now - 1000,
            deviceId: "dev-a",
            deleted: [{ id: "very_old_deleted", at: now - model.SPACE_TOMBSTONE_TTL_MS - 60000 }],
            skills: [{
                id: "keep_me",
                description: "保留技能",
                content: "## 何时使用\n测试\n## 步骤\n1. 测试\n## 验证\n通过",
                enabled: true,
                createdAt: 1000,
                updatedAt: 2000,
                version: 1,
                category: "",
                tags: [],
                triggers: [],
                platforms: [],
                requiresTools: [],
                files: [],
                archived: false,
                history: [],
            }],
        };
        const localCopy = { version: 3, skills: [{ ...remoteWithExpiredTombstone.skills[0], usage: model.emptyUsage() }] };
        const mergeRes = model.mergeSpaceLibrary(localCopy, remoteWithExpiredTombstone, "dev-b", now, new Map());
        assert.equal(mergeRes.spaceOutdated, false, "Expired tombstone alone must NOT trigger Space rewrite");
        assert.equal(mergeRes.tombstones.has("very_old_deleted"), false, "Expired tombstone must be pruned from memory");

        // 2. Dirty remote sourceTitle converges in exactly 1 Space write (second sync = 0 writes)
        let spaceReads = 0;
        let spaceWrites = 0;
        let spaceFile = JSON.stringify({
            version: 1,
            updatedAt: 5000,
            deviceId: "dev-legacy",
            deleted: [],
            skills: [{
                id: "remote_dirty",
                description: "测试脱敏收敛",
                content: "## 何时使用\n测试\n## 步骤\n1. 测试\n## 验证\n通过",
                enabled: true,
                createdAt: 1000,
                updatedAt: 5000,
                version: 1,
                sourceTitle: '来自 Authorization: Bearer "remote_secret_abc"',
                history: [
                    { version: 1, description: "v1", content: "c1", at: 100 },
                    { version: 2, description: "v2", content: "c2", at: 200 },
                    { version: 3, description: "v3", content: "c3", at: 300 },
                ],
            }],
        });
        const { persisted } = createMockHost(null, null);
        globalThis.ToolPkg.getSpaceDataDir = () => "/space_dir";
        globalThis.Tools.Files = {
            exists: async () => ({ exists: true }),
            read: async () => {
                spaceReads += 1;
                return { content: spaceFile };
            },
            write: async (p, content) => {
                assert.equal(p, "/space_dir/skill-library.json");
                spaceWrites += 1;
                spaceFile = content;
                return { ok: true };
            },
        };
        service.resetForTests();

        // Cold foreground sync: must read Space ONCE (not twice!) and write ONCE to clean dirty sourceTitle
        await service.syncLibraryFromSpace();
        assert.equal(spaceReads, 1, `Cold syncLibraryFromSpace must not double-read Space; reads=${spaceReads}`);
        assert.equal(spaceWrites, 1, `Dirty remote sourceTitle must converge in 1 write; writes=${spaceWrites}`);
        assert.ok(!spaceFile.includes("remote_secret_abc"));

        // Rapid second foreground call (<3s) must be throttled (0 extra reads/writes)
        await service.syncLibraryFromSpace();
        assert.equal(spaceReads, 1);
        assert.equal(spaceWrites, 1);

        // Fresh restart against cleaned Space must do 0 writes (idempotent convergence!)
        service.resetForTests();
        await service.syncLibraryFromSpace();
        assert.equal(spaceWrites, 1, `Re-syncing clean Space must perform 0 writes; writes=${spaceWrites}`);

        // Saving an UNRELATED skill must NOT trim remote_dirty's 3 history snapshots (prevents MAX_HISTORY ping-pong)
        const saveOther = await service.librarySave({
            name: "other_skill",
            description: "另一个技能",
            content: "## 何时使用\n测试\n## 步骤\n1. 测试\n## 验证\n通过",
        });
        assert.equal(saveOther.saved, true);
        const untouched = await service.libraryGet("remote_dirty");
        assert.equal(untouched.history.length, 3, "Saving another skill must not trim unrelated skill history");

        // 3. Offline delete persists pendingTombstones in local state -> survives restart without resurrecting from Space
        let failWrites = true;
        const staleSpaceBeforeDelete = spaceFile;
        globalThis.Tools.Files.write = async (p, content) => {
            if (failWrites)
                throw new Error("offline");
            spaceWrites += 1;
            spaceFile = content;
            return { ok: true };
        };
        const delRes = await service.libraryDelete("other_skill");
        assert.equal(delRes.ok, true);
        assert.ok(persisted.get("state").pendingTombstones.some(t => t.id === "other_skill"));

        // Simulate restart while Space still holds the old copy containing other_skill; now Space recovers
        spaceFile = staleSpaceBeforeDelete;
        failWrites = false;
        service.resetForTests();
        const afterRestart = await service.libraryList();
        assert.ok(!afterRestart.some(s => s.id === "other_skill"), "Offline-deleted skill must NOT resurrect after restart");
        assert.ok(!JSON.parse(spaceFile).skills.some(s => s.id === "other_skill"), "Pending tombstone must propagate to Space on recovery");
    }],

    ["BUG-01: Preserve subagent error, patch category/tags validation, file_delete outcome & cross-turn recentTools", async () => {
        const traces = require(path.join(root, "src/service-traces.js"));
        const { persisted } = createMockHost(
            {
                version: 1,
                deviceId: "dev-bug",
                ignoreChatIds: ["agent-b"],
                jobs: [{
                    id: "c-bug:1:b",
                    chatId: "c-bug",
                    title: "子代理排错",
                    toolCount: 5,
                    createdAt: 1,
                    dueAt: 1,
                    status: "spawned",
                    agentId: "agent-b",
                    agentChatId: "agent-b",
                    attempts: 0,
                    updatedAt: Date.now(),
                }],
            },
            {
                version: 3,
                skills: [{
                    id: "bug_skill",
                    description: "测试技能",
                    content: "## 何时使用\n测试\n## 步骤\n1. 旧步骤\n## 验证\n通过",
                    enabled: true,
                    createdAt: 1,
                    updatedAt: 1,
                    version: 1,
                    files: [{ path: "scripts/old.sh", content: "echo old" }],
                }],
            }
        );

        // 1. libraryPatch validates category length (>32) & tags count (>8)
        const badPatchCat = await service.libraryPatch({
            name: "bug_skill",
            old: "1. 旧步骤",
            new: "1. 新步骤",
            category: "x".repeat(40),
        });
        assert.equal(badPatchCat.saved, false);
        assert.ok(badPatchCat.error.includes("category"));

        const badPatchTags = await service.libraryPatch({
            name: "bug_skill",
            old: "1. 旧步骤",
            new: "1. 新步骤",
            tags: ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9"],
        });
        assert.equal(badPatchTags.saved, false);
        assert.ok(badPatchTags.error.includes("tags"));

        // 2. libraryFileDelete records outcome in job.skills
        const delFile = await service.libraryFileDelete({ name: "bug_skill", path: "scripts/old.sh", originChatId: "agent-b" });
        assert.equal(delFile.saved, true);
        assert.equal(persisted.get("state").jobs[0].skills[0].id, "bug_skill");
        assert.equal(persisted.get("state").jobs[0].skills[0].action, "updated");

        // 3. Reconcile failed subagent preserves agent.error detail instead of wiping it
        globalThis.ToolPkg.callDependency = async (_pkg, _fn, req) => {
            if (req.action === "list")
                return { agents: [{ id: "agent-b", status: "failed", error: "upstream 429 rate limit", result: { response: "" } }] };
            if (req.action === "close")
                return { ok: true };
            return {};
        };
        await service.tick();
        const failedJob = persisted.get("state").jobs[0];
        assert.equal(failedJob.status, "failed");
        assert.ok(failedJob.error.includes("upstream 429 rate limit"), `Expected agent.error preserved, got: ${failedJob.error}`);

        // 4. Recent tool names survive clearTrace() so Turn 2 catalog still routes by recentTools
        traces.recordToolLifecycle("tool_execution_started", { runtimeContext: { chatId: "chat-rt" }, toolName: "pdf_toolbox", parameters: {} });
        traces.clearTrace("chat-rt");
        assert.deepEqual(traces.getRecentToolNames("chat-rt"), ["pdf_toolbox"]);
    }],

    ["SYNC-03: Multi-device sync >40 skills pauses overwrite without dropping old skills, notifies user, and auto-resumes after cleanup", async () => {
        const makeSkill = (id, updatedAt) => ({
            id,
            description: `技能 ${id}`,
            content: `## 何时使用\n${id}\n## 步骤\n1. 执行 ${id}\n## 验证\n通过`,
            enabled: true,
            createdAt: 1000,
            updatedAt,
            version: 1,
            category: "",
            tags: [],
            triggers: [],
            platforms: [],
            requiresTools: [],
            files: [],
            archived: false,
            history: [],
        });

        // Local has 25 skills, remote Space has 20 distinct skills -> union = 45 > 40
        const localSkills = Array.from({ length: 25 }, (_, i) => makeSkill(`local_${String(i + 1).padStart(2, "0")}`, 2000 + i));
        const remoteSkills = Array.from({ length: 20 }, (_, i) => makeSkill(`remote_${String(i + 1).padStart(2, "0")}`, 5000 + i));
        let spaceFile = JSON.stringify({
            version: 1,
            updatedAt: 9000,
            deviceId: "dev-remote",
            deleted: [],
            skills: remoteSkills,
        });
        let spaceWrites = 0;

        const { notifications } = createMockHost(null, { version: 3, skills: localSkills });
        globalThis.ToolPkg.getSpaceDataDir = () => "/space_overflow";
        globalThis.Tools.Files = {
            exists: async () => ({ exists: true }),
            read: async () => ({ content: spaceFile }),
            write: async (_p, content) => {
                spaceWrites += 1;
                spaceFile = content;
                return { ok: true };
            },
        };
        service.resetForTests();

        // Sync detects 45 > 40: MUST keep all 25 local skills, NOT overwrite Space, and notify user once
        const syncRes = await service.syncLibraryFromSpace();
        assert.equal(syncRes.ok, false);
        assert.equal(syncRes.paused, true);
        assert.ok(String(syncRes.warning).includes("45") && String(syncRes.warning).includes("40"));
        assert.equal(spaceWrites, 0, "Overflow sync MUST NOT overwrite shared Space file");
        assert.equal(notifications.length, 1, "User must be notified when sync pauses due to >40 skills");

        const listDuringPause = await service.libraryList();
        assert.equal(listDuringPause.length, 25, "All 25 existing local skills must be preserved");
        assert.ok(listDuringPause.some(s => s.id === "local_01"), "Oldest local skill must NOT be dropped");

        const st = await service.status();
        assert.equal(st.spaceSync?.paused, true);
        assert.equal(st.spaceSync?.total, 45);

        // Local edits while paused must NOT overwrite Space; creating a brand-new skill while paused is blocked
        await service.librarySetEnabled("local_01", false);
        assert.equal(spaceWrites, 0, "Local edit while overflow-paused must NOT overwrite Space");
        const blockedNew = await service.librarySave({
            name: "brand_new_while_paused",
            description: "超限时新建应被阻止",
            content: "## 何时使用\n测试\n## 步骤\n1. 测试\n## 验证\n通过",
        });
        assert.equal(blockedNew.saved, false);
        assert.ok(String(blockedNew.error).includes("40"));

        // User deletes 5 local skills -> union drops from 45 to 40 -> 5th delete auto-resumes sync cleanly!
        for (let i = 1; i <= 4; i++) {
            await service.libraryDelete(`local_${String(i).padStart(2, "0")}`);
            assert.equal(spaceWrites, 0, `Still >40 after ${i} deletes; Space must stay paused`);
        }
        await service.libraryDelete("local_05");
        assert.equal(spaceWrites, 1, "Once union drops to 40, sync must automatically resume and push");

        const listAfterResume = await service.libraryList();
        assert.equal(listAfterResume.length, 40);
        assert.ok(listAfterResume.some(s => s.id === "local_06"));
        assert.ok(listAfterResume.some(s => s.id === "remote_01"));
        const stAfter = await service.status();
        assert.equal(stAfter.spaceSync, undefined);

        // Remote Space file itself already having 42 skills (>40) must ALSO pause without truncating or overwriting
        const hugeRemote = Array.from({ length: 42 }, (_, i) => makeSkill(`rem42_${String(i + 1).padStart(2, "0")}`, 6000 + i));
        spaceFile = JSON.stringify({ version: 1, updatedAt: 9999, deviceId: "dev-huge", deleted: [], skills: hugeRemote });
        const writesBeforeHuge = spaceWrites;
        service.resetForTests();
        const hugeRes = await service.syncLibraryFromSpace();
        assert.equal(hugeRes.paused, true);
        assert.equal(spaceWrites, writesBeforeHuge, "Remote >40 Space file must NEVER be truncated/overwritten");
    }],

    ["SYNC-04: Overflow pause merges newer same-id remote edits BEFORE local disable/archive/file-edit so resuming sync never clobbers other devices", async () => {
        const makeSkill = (id, updatedAt, content, extra = {}) => ({
            id,
            description: `技能 ${id}`,
            content,
            enabled: true,
            createdAt: 1000,
            updatedAt,
            version: 1,
            category: "",
            tags: [],
            triggers: [],
            platforms: [],
            requiresTools: [],
            files: [],
            archived: false,
            history: [],
            ...extra,
        });

        // Device A has 25 skills including stale `shared_skill` (updatedAt=2000, content="old A")
        // Device B has 20 skills including newer `shared_skill` (updatedAt=future+60s, content="NEW B") + 19 remote-only -> union = 44 > 40
        const futureTs = Date.now() + 60000;
        const localSkills = [
            makeSkill("shared_skill", 2000, "## 何时使用\n旧版 A\n## 步骤\n1. old A\n## 验证\n通过"),
            ...Array.from({ length: 24 }, (_, i) => makeSkill(`loc_${String(i + 1).padStart(2, "0")}`, 2000 + i, "## 何时使用\nx\n## 步骤\n1. x\n## 验证\nx")),
        ];
        const remoteSkills = [
            makeSkill("shared_skill", futureTs, "## 何时使用\n新版 B\n## 步骤\n1. NEW B from Device B\n## 验证\n通过", { version: 3 }),
            ...Array.from({ length: 19 }, (_, i) => makeSkill(`rem_${String(i + 1).padStart(2, "0")}`, 5000 + i, "## 何时使用\ny\n## 步骤\n1. y\n## 验证\ny")),
        ];
        let spaceFile = JSON.stringify({
            version: 1,
            updatedAt: futureTs,
            deviceId: "dev-B",
            deleted: [],
            skills: remoteSkills,
        });
        let spaceWrites = 0;

        createMockHost(null, { version: 3, skills: localSkills });
        globalThis.ToolPkg.getSpaceDataDir = () => "/space_ovf_merge";
        globalThis.Tools.Files = {
            exists: async () => ({ exists: true }),
            read: async () => ({ content: spaceFile }),
            write: async (_p, content) => {
                spaceWrites += 1;
                spaceFile = content;
                return { ok: true };
            },
        };
        service.resetForTests();

        // While overflow-paused (44 > 40), disable & archive & attach file on `shared_skill`
        assert.equal((await service.librarySetEnabled("shared_skill", false)).ok, true);
        assert.equal((await service.libraryArchive("shared_skill", true)).ok, true);
        assert.equal((await service.libraryFileWrite({
            name: "shared_skill",
            path: "references/note.md",
            content: "Device A note",
        })).saved, true);

        // Overflow protection MUST still hold: 0 Space writes, still 25 local skills (none dropped, none added)
        assert.equal(spaceWrites, 0, "Space must remain untouched during overflow pause");
        const localDuringPause = await service.libraryList();
        assert.equal(localDuringPause.length, 25);

        // Local `shared_skill` must already hold Device B's NEW B content + Device A's disable/archive/file edits!
        const sharedLocal = await service.libraryGet("shared_skill");
        assert.ok(sharedLocal.content.includes("NEW B from Device B"), "Same-id newer remote content must be merged before local mutation");
        assert.equal(sharedLocal.enabled, false);
        assert.equal(sharedLocal.archived, true);
        assert.equal(sharedLocal.files.length, 1);
        assert.ok(sharedLocal.updatedAt > futureTs, "Monotonic updatedAt must stay strictly newer than remote clock-skew timestamp");

        // Delete 4 local skills -> union drops 44 -> 40 -> sync auto-resumes!
        for (let i = 1; i <= 4; i++)
            await service.libraryDelete(`loc_${String(i).padStart(2, "0")}`);
        assert.equal(spaceWrites, 1, "Sync must resume automatically once union drops to 40");

        const finalSpace = JSON.parse(spaceFile);
        assert.equal(finalSpace.skills.length, 40);
        const syncedShared = finalSpace.skills.find(s => s.id === "shared_skill");
        assert.ok(syncedShared.content.includes("NEW B from Device B"), "Resumed sync must preserve Device B's newer content");
        assert.equal(syncedShared.enabled, false, "Resumed sync must preserve Device A's disable state");
        assert.equal(syncedShared.archived, true, "Resumed sync must preserve Device A's archive state");
        assert.equal(syncedShared.files.length, 1, "Resumed sync must preserve Device A's attachment");
    }],

    ["HERMES-10: Standard YAML multiline description import (|, >-, indented, multiline quotes) & fail-closed on unparseable YAML", async () => {
        createMockHost(null, null);

        // 1. Literal block scalar `|`
        const mdLiteral = [
            "---",
            "name: yaml_literal",
            "description: |",
            "  处理多行描述的技能。",
            "  当用户导入标准 SKILL.md 时使用。",
            "tags:",
            "  - yaml",
            "  - import",
            "---",
            "## 何时使用",
            "导入多行描述",
            "## 步骤",
            "1. 解析 frontmatter",
            "## 验证",
            "描述完整保留",
        ].join("\n");
        const r1 = await service.libraryImportSkillMd({ markdown: mdLiteral });
        assert.equal(r1.saved, true);
        const s1 = await service.libraryGet("yaml_literal");
        assert.ok(s1.description.includes("处理多行描述的技能。") && s1.description.includes("当用户导入标准 SKILL.md 时使用。"));
        assert.deepEqual(s1.tags, ["yaml", "import"]);

        // 2. Folded block scalar `>-`
        const mdFolded = [
            "---",
            "name: yaml_folded",
            "description: >-",
            "  折叠多行描述第一句，",
            "  第二句继续说明触发场景。",
            "---",
            "## 何时使用",
            "折叠测试",
            "## 步骤",
            "1. 执行",
            "## 验证",
            "通过",
        ].join("\n");
        const r2 = await service.libraryImportSkillMd({ markdown: mdFolded });
        assert.equal(r2.saved, true);
        const s2 = await service.libraryGet("yaml_folded");
        assert.ok(s2.description.includes("折叠多行描述第一句，") && s2.description.includes("第二句继续说明触发场景。"));

        // 3. Indented continuation & multiline quoted scalar
        const mdIndented = "---\nname: yaml_indented\ndescription:\n  缩进第一行\n  缩进第二行\n---\n## 何时使用\nx\n## 步骤\n1. x\n## 验证\nx";
        const r3 = await service.libraryImportSkillMd({ markdown: mdIndented });
        assert.equal(r3.saved, true);
        assert.ok((await service.libraryGet("yaml_indented")).description.includes("缩进第二行"));

        const mdQuoted = '---\nname: yaml_quoted\ndescription: "引号第一行\n  引号第二行"\n---\n## 何时使用\nx\n## 步骤\n1. x\n## 验证\nx';
        const r4 = await service.libraryImportSkillMd({ markdown: mdQuoted });
        assert.equal(r4.saved, true);
        assert.ok((await service.libraryGet("yaml_quoted")).description.includes("引号第二行"));

        // 4. Unparseable / unsupported YAML MUST fail closed (saved=false with error)
        const badCases = [
            '---\nname: bad_unclosed_q\ndescription: "未闭合引号\n---\n## 步骤\n1. x',
            "---\nname: bad_unclosed_list\ndescription: ok\ntags: [a, b\n---\n## 步骤\n1. x",
            "---\nname: bad_mapping\ndescription: { zh: 'x' }\n---\n## 步骤\n1. x",
            "---\nname: bad_nested\ndescription:\n  zh: 嵌套映射\n---\n## 步骤\n1. x",
            "---\nname: bad_tag\ndescription: !custom_tag test\n---\n## 步骤\n1. x",
            "---\nname: bad_line\nnot a valid yaml line\ndescription: ok\n---\n## 步骤\n1. x",
        ];
        for (const md of badCases) {
            const res = await service.libraryImportSkillMd({ markdown: md });
            assert.equal(res.saved, false, `Unparseable YAML must NOT save:\n${md}`);
            assert.ok(typeof res.error === "string" && res.error.length > 0);
        }
    }],

    ["HERMES-11: Standard YAML metadata blocks, trailing comments on multiline descriptions & strict rejection of malformed descriptions", async () => {
        createMockHost(null, null);

        // 1. Standard agentskills.io metadata (nested block mapping, license, compatibility, allowed-tools, flow mapping)
        //    + chomp-then-indent `|-2 # comment` + inline list trailing comment
        const mdStandardMeta = [
            "---",
            "name: std_meta_skill",
            "description: |-2 # block scalar with chomp-then-indent and trailing comment",
            "  支持标准元数据的技能。",
            "  当导入 agentskills.io 规范文件时使用。",
            "license: MIT",
            "compatibility: Requires git and node >= 20",
            "allowed-tools: Bash(git:*) Read",
            "metadata:",
            "  author: alice",
            "  version: \"2.0\"",
            "  source: https://example.com/skill",
            "  nested:",
            "    tier: official",
            "tags: [yaml, metadata] # trailing comment on flow list",
            "---",
            "## 何时使用",
            "导入标准技能",
            "## 步骤",
            "1. 解析标准头部",
            "## 验证",
            "导入成功",
        ].join("\n");
        const rMeta = await service.libraryImportSkillMd({ markdown: mdStandardMeta });
        assert.equal(rMeta.saved, true, `Expected standard metadata SKILL.md to import, got: ${rMeta.error}`);
        const sMeta = await service.libraryGet("std_meta_skill");
        assert.ok(sMeta.description.includes("支持标准元数据的技能。") && sMeta.description.includes("agentskills.io"));
        assert.ok(!sMeta.description.includes("block scalar"), "Trailing comment must NOT leak into description");
        assert.deepEqual(sMeta.tags, ["yaml", "metadata"]);

        // 2. Multiline quoted description with trailing `# comment`
        const mdQuotedComment = [
            "---",
            "name: quoted_comment_skill",
            'description: "多行引号描述第一行',
            '  多行引号描述第二行" # trailing comment after quote',
            "metadata: { author: bob, lang: zh } # flow mapping metadata",
            "---",
            "## 何时使用",
            "测试",
            "## 步骤",
            "1. 测试",
            "## 验证",
            "通过",
        ].join("\n");
        const rQC = await service.libraryImportSkillMd({ markdown: mdQuotedComment });
        assert.equal(rQC.saved, true, `Expected quoted multiline with comment to import, got: ${rQC.error}`);
        const sQC = await service.libraryGet("quoted_comment_skill");
        assert.equal(sQC.description, "多行引号描述第一行 多行引号描述第二行");

        // 3. Plain multiline description with `# comment` after key and at line ends (preserving C# without space!)
        const mdPlainComment = [
            "---",
            "name: plain_comment_skill",
            "description: # header comment before multiline plain scalar",
            "  调试 C# 构建脚本 # line 1 comment",
            "  修复编译错误 # line 2 comment",
            "---",
            "## 何时使用",
            "测试",
            "## 步骤",
            "1. 测试",
            "## 验证",
            "通过",
        ].join("\n");
        const rPC = await service.libraryImportSkillMd({ markdown: mdPlainComment });
        assert.equal(rPC.saved, true, `Expected plain multiline with comments to import, got: ${rPC.error}`);
        const sPC = await service.libraryGet("plain_comment_skill");
        assert.equal(sPC.description, "调试 C# 构建脚本 修复编译错误");

        // 4. Malformed descriptions MUST fail closed and NEVER be saved!
        const malformedCases = [
            "---\nname: bad_colon\ndescription: Fix error: unquoted colon\n---\n## 步骤\n1. x",
            "---\nname: bad_sq\ndescription: 'don't save malformed single quote'\n---\n## 步骤\n1. x",
            '---\nname: bad_esc\ndescription: "bad \\q escape"\n---\n## 步骤\n1. x',
            '---\nname: bad_tail\ndescription: "closed" trailing_garbage\n---\n## 步骤\n1. x',
            "---\nname: bad_block_comment\ndescription: |#no space before hash\n  text\n---\n## 步骤\n1. x",
            "---\nname: bad_indent\ndescription: |4\n  only two spaces\n---\n## 步骤\n1. x",
            "---\nname: bad_desc_list\ndescription:\n  - item1\n  - item2\n---\n## 步骤\n1. x",
            "---\nname: bad_reserved\ndescription: @reserved_indicator\n---\n## 步骤\n1. x",
            "---\nname: bad_dup\ndescription: first\ndescription: second\n---\n## 步骤\n1. x",
            "---\nname: bad_tab\ndescription: |\n\ttab indented\n---\n## 步骤\n1. x",
        ];
        for (const md of malformedCases) {
            const res = await service.libraryImportSkillMd({ markdown: md });
            assert.equal(res.saved, false, `Malformed YAML description MUST NOT save:\n${md}`);
            assert.ok(typeof res.error === "string" && res.error.length > 0);
        }
    }],

    ["HERMES-12: YAML 1.2 Chinese metadata keys/values accepted & boolean/numeric/null descriptions strictly rejected", async () => {
        createMockHost(null, null);

        // 1. Valid Chinese metadata keys, nested blocks, sequence-of-mappings with quoted `#`, flow mapping with empty null value, and `...` YAML doc end
        const mdChineseMeta = [
            "---",
            "name: zh_meta_skill",
            "description: |-",
            "  支持合法中文元数据字段的技能导入。",
            "  包含嵌套映射、列表与流式映射。",
            "元数据:",
            "  作者: 张三",
            "  是否启用: true",
            "  权重: 10",
            "  版本: 2.5",
            "  条目:",
            '    - 名称: "规则一 # 保留井号"',
            "      数量: 2",
            "    - 名称: 规则二",
            "      备注: null",
            "metadata:",
            "  作者: 李四",
            "  来源: https://example.com/zh",
            "  流式: { 维护者: 王五, 标签: [工具, 中文], 留空: }",
            "tags: [工具, 中文元数据]",
            "...",
            "## 何时使用",
            "导入包含中文元数据的标准 SKILL.md",
            "## 步骤",
            "1. 解析 YAML 1.2 头部",
            "## 验证",
            "导入成功且保留完整描述",
        ].join("\n");
        const rZh = await service.libraryImportSkillMd({ markdown: mdChineseMeta });
        assert.equal(rZh.saved, true, `Valid Chinese YAML 1.2 metadata MUST import, got: ${rZh.error}`);
        const sZh = await service.libraryGet("zh_meta_skill");
        assert.ok(sZh.description.includes("支持合法中文元数据字段的技能导入。"));
        assert.deepEqual(sZh.tags, ["工具", "中文元数据"]);

        // 2. Quoted boolean/numeric strings & block scalar numbers ARE strings in YAML 1.2 and should be accepted
        const mdQuotedScalar = [
            "---",
            "name: quoted_bool_desc",
            'description: "true"',
            "---",
            "## 何时使用",
            "测试",
            "## 步骤",
            "1. 执行",
            "## 验证",
            "通过",
        ].join("\n");
        assert.equal((await service.libraryImportSkillMd({ markdown: mdQuotedScalar })).saved, true);

        const mdBlockNumDesc = [
            "---",
            "name: block_num_desc",
            "description: |-",
            "  12345",
            "---",
            "## 何时使用",
            "测试",
            "## 步骤",
            "1. 执行",
            "## 验证",
            "通过",
        ].join("\n");
        const rBlkNum = await service.libraryImportSkillMd({ markdown: mdBlockNumDesc });
        assert.equal(rBlkNum.saved, true);
        assert.equal((await service.libraryGet("block_num_desc")).description, "12345");

        // 3. Unquoted boolean, numeric, null, and whitespace-only descriptions (and names) MUST be rejected per YAML 1.2 Core Schema!
        const nonStringDescs = [
            "description: true",
            "description: True",
            "description: TRUE",
            "description: false",
            "description: False",
            "description: FALSE",
            "description: 123",
            "description: -42",
            "description: +99",
            "description: 3.14",
            "description: 1e5",
            "description: 0x1a",
            "description: 0o77",
            "description: .inf",
            "description: -.Inf",
            "description: .nan",
            "description: null",
            "description: ~",
            "description:",
            'description: "   "',
            "description: ''",
        ];
        for (const descLine of nonStringDescs) {
            const md = `---\nname: reject_non_str\n${descLine}\n---\n## 何时使用\n测试\n## 步骤\n1. 执行\n## 验证\n通过`;
            const res = await service.libraryImportSkillMd({ markdown: md });
            assert.equal(res.saved, false, `Non-string/empty YAML 1.2 description MUST be rejected: ${descLine}`);
            assert.ok(String(res.error || "").includes("description"), `Expected description error for ${descLine}, got: ${res.error}`);
        }

        // Also reject boolean/numeric name
        for (const nameLine of ["name: true", "name: 123", "name: null"]) {
            const md = `---\n${nameLine}\ndescription: 合法描述\n---\n## 何时使用\n测试\n## 步骤\n1. 执行\n## 验证\n通过`;
            const res = await service.libraryImportSkillMd({ markdown: md });
            assert.equal(res.saved, false, `Non-string YAML 1.2 name MUST be rejected: ${nameLine}`);
        }
    }],

    ["HERMES-13: Pure-numeric skill names/tags/categories round-trip via YAML 1.2 export->import + full valid Chinese YAML 1.2 headers", async () => {
        createMockHost(null, null);

        // 1. Save a skill with pure-numeric name, numeric tags, numeric category, numeric triggers -> export -> delete -> re-import identically!
        const numericCases = [
            { id: "2026", tags: ["2026", "001", "3.14", "0x1a", "0o77", "true", "null", "中文"], category: "404", triggers: ["500", "2026"] },
            { id: "3.14", tags: ["1e5", "-1", "yes", "on"], category: "007", triggers: ["0x10"] },
        ];
        for (const tc of numericCases) {
            const saved = await service.librarySave({
                name: tc.id,
                description: "纯数字名称与标签往返测试",
                content: "## 何时使用\n测试导出导入\n## 步骤\n1. 导出再导入\n## 验证\n完全一致",
                category: tc.category,
                tags: tc.tags,
                triggers: tc.triggers,
            });
            assert.equal(saved.saved, true, `Failed to save numeric skill ${tc.id}: ${saved.error}`);

            const exported = await service.libraryExportSkillMd(tc.id);
            assert.equal(exported.ok, true);
            assert.ok(exported.markdown.includes(`name: "${tc.id}"`), `Exported numeric name must be quoted:\n${exported.markdown}`);
            for (const tag of tc.tags) {
                if (/^(?:[0-9]|-|true|null|yes|on)/i.test(tag)) {
                    assert.ok(exported.markdown.includes(`"${tag}"`), `Exported numeric/bool tag ${tag} must be quoted:\n${exported.markdown}`);
                }
            }

            await service.libraryDelete(tc.id);
            const reimported = await service.libraryImportSkillMd({ markdown: exported.markdown });
            assert.equal(reimported.saved, true, `Exported numeric skill ${tc.id} MUST re-import cleanly, got: ${reimported.error}\n${exported.markdown}`);
            const reloaded = await service.libraryGet(tc.id);
            assert.equal(reloaded.id, tc.id);
            assert.equal(reloaded.category, tc.category);
            assert.deepEqual(reloaded.tags, tc.tags);
            assert.deepEqual(reloaded.triggers, tc.triggers);
        }

        // 2. Valid complex Chinese YAML 1.2 headers: %YAML 1.2 directive, comments on ---/..., quoted key without space (`"作者":"张三"`),
        //    block key with brackets (`标签[中文]: 值`), YAML 1.2 !!str tag, Chinese anchors & aliases (`&默认作者` / `*默认作者`),
        //    explicit key (`? 中文说明\n: 值`), multiline flow plain scalar, single-pair flow mapping (`[作者: 张三]`), nested block sequence (`- - 项`)!
        const mdComplexZh = [
            "%YAML 1.2 # 标准 YAML 1.2 指令",
            "--- # 技能头部开始",
            'name: !!str 2027',
            'description: "支持复杂合法中文 YAML 1.2 头部',
            '第一行与零缩进续行"',
            '"作者":"张三"',
            "标签[中文]: 工具集合",
            "元数据:",
            "  默认维护者: &默认作者 李四",
            "  审核人: *默认作者",
            "  版本标记: !!str 1.0",
            "  ? 显式中文键",
            "  : 显式中文值",
            "  嵌套列表:",
            "    - - 子项一",
            "      - 子项二",
            "  流式配置: {",
            "    简介: 第一行中文",
            "      第二行续行,",
            "    条目: [负责人: 王五]",
            "  }",
            'tags: ["2027", 中文头部]',
            "... # 技能头部结束",
            "## 何时使用",
            "导入各种合法中文 YAML 1.2 头部",
            "## 步骤",
            "1. 解析标准 YAML 1.2",
            "## 验证",
            "成功导入",
        ].join("\n");
        const rComplex = await service.libraryImportSkillMd({ markdown: mdComplexZh });
        assert.equal(rComplex.saved, true, `Complex valid Chinese YAML 1.2 header MUST import, got: ${rComplex.error}`);
        const sComplex = await service.libraryGet("2027");
        assert.equal(sComplex.id, "2027");
        assert.equal(sComplex.description, "支持复杂合法中文 YAML 1.2 头部 第一行与零缩进续行");
        assert.deepEqual(sComplex.tags, ["2027", "中文头部"]);

        // 3. Invalid YAML 1.2 (undefined alias, mismatched tag type, non-string description) STILL rejected!
        const badYamlCases = [
            "---\nname: bad_alias\ndescription: *未定义别名\n---\n## 步骤\n1. x",
            "---\nname: bad_bool_tag\ndescription: !!bool true\n---\n## 步骤\n1. x",
            "---\nname: bad_int_tag\ndescription: !!int 123\n---\n## 步骤\n1. x",
            "---\nname: 2028\ndescription: 纯数字未加引号名称\n---\n## 步骤\n1. x",
        ];
        for (const md of badYamlCases) {
            const res = await service.libraryImportSkillMd({ markdown: md });
            assert.equal(res.saved, false, `Invalid YAML 1.2 MUST be rejected:\n${md}`);
        }
    }],

    ["HERMES-14: YAML 1.2 standalone indented Chinese alias lines (nested mapping, root description, sequence item, with comments) & strict rejection of invalid indented aliases", async () => {
        createMockHost(null, null);

        // 1. Valid SKILL.md with standalone indented Chinese alias lines in nested metadata, root description, and sequence item
        const mdIndentedChineseAliases = [
            "---",
            "name: zh_indented_alias_skill",
            "预设说明: &中文技能说明 用于处理多端同步配置与异常排查的标准流程",
            "description:",
            "  *中文技能说明",
            "元数据:",
            "  默认维护者: &默认作者 李四",
            "  审核人:",
            "    *默认作者",
            "  复核人:",
            "    *默认作者 # 行尾注释同样合法",
            "  版本标记:",
            "    !!str 1.2",
            "  扩展说明:",
            "    |-",
            "      独立缩进块标量",
            "tags:",
            "  - &默认标签 中文别名",
            "  -",
            "    *默认标签",
            "---",
            "## 何时使用",
            "导入含独立缩进行中文别名的标准 SKILL.md",
            "## 步骤",
            "1. 解析独立缩进行别名",
            "## 验证",
            "成功导入且字段值正确解析",
        ].join("\n");
        const rOk = await service.libraryImportSkillMd({ markdown: mdIndentedChineseAliases });
        assert.equal(rOk.saved, true, `Valid SKILL.md with standalone indented Chinese alias MUST import, got: ${rOk.error}`);
        const imported = await service.libraryGet("zh_indented_alias_skill");
        assert.equal(imported.description, "用于处理多端同步配置与异常排查的标准流程");
        assert.deepEqual(imported.tags, ["中文别名"]);

        // 2. Invalid indented aliases MUST still fail closed (undefined alias, non-string description alias, unexpected extra indented line)
        const badIndentedAliasCases = [
            "---\nname: bad_indented_undef\ndescription:\n  *未定义中文别名\n---\n## 步骤\n1. x",
            "---\nname: bad_indented_num\n数字值: &数字锚点 12345\ndescription:\n  *数字锚点\n---\n## 步骤\n1. x",
            "---\nname: bad_indented_bool\n开关: &布尔锚点 true\ndescription:\n  *布尔锚点\n---\n## 步骤\n1. x",
            "---\nname: bad_indented_extra\n作者: &默认作者 张三\ndescription: 合法描述\n审核人:\n  *默认作者\n  意外多出一行\n---\n## 步骤\n1. x",
        ];
        for (const md of badIndentedAliasCases) {
            const res = await service.libraryImportSkillMd({ markdown: md });
            assert.equal(res.saved, false, `Invalid indented alias MUST be rejected:\n${md}`);
        }
    }],
];
