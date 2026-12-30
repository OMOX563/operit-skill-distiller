import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);

// 1. Verify manifest.json
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
assert.equal(manifest.toolpkg_id, "com.operit2.skill_distiller");
assert.equal(manifest.installation_scope, "space");
assert.equal(manifest.main, "dist/main.js");
assert.match(manifest.version, /^\d+\.\d+\.\d+$/);

// 2. Verify tools.js METADATA & exports
const toolsSrc = fs.readFileSync(path.join(root, "src/tools.js"), "utf8");
const metaMatch = toolsSrc.match(/\/\*\s*METADATA\s*([\s\S]*?)\*\//);
assert.ok(metaMatch, "src/tools.js missing METADATA block");
const metadata = JSON.parse(metaMatch[1]);
assert.equal(metadata.name, "skill_distiller");
assert.equal(metadata.env.length, 9, `Expected 9 env vars, got ${metadata.env.length}`);
assert.equal(metadata.tools.length, 14, `Expected 14 tools, got ${metadata.tools.length}`);

const model = require(path.join(root, "src/model.js"));
const envNames = new Set(metadata.env.map(e => e.name));
for (const key of Object.values(model.ENV_KEYS)) {
    assert.ok(envNames.has(key), `ENV_KEY missing in tools METADATA: ${key}`);
}

const toolsMod = require(path.join(root, "src/tools.js"));
for (const tool of metadata.tools) {
    assert.equal(typeof toolsMod[tool.name], "function", `Missing exported tool function: ${tool.name}`);
}

// 3. Verify main.js registration & hooks in mocked runtime
const registered = { hooks: [], uiRoutes: [], navs: [], ipc: [] };
globalThis.Icons = { AutoAwesome: "autoAwesome" };
globalThis.ToolPkg = {
    ipc: { on: ch => registered.ipc.push(ch) },
    registerChatRuntimeHook: h => registered.hooks.push(h.id),
    registerToolLifecycleHook: h => registered.hooks.push(h.id),
    registerHostEventHook: h => registered.hooks.push(h.id),
    registerAppLifecycleHook: h => registered.hooks.push(h.id),
    registerPromptInputHook: h => registered.hooks.push(h.id),
    registerSystemPromptComposeHook: h => registered.hooks.push(h.id),
    registerUiRoute: r => registered.uiRoutes.push(r.id),
    registerNavigationEntry: n => registered.navs.push(n.id),
};

const mainMod = require(path.join(root, "src/main.js"));
assert.equal(mainMod.registerToolPkg(), true);
assert.equal(mainMod.test_connection().passed, true);
assert.equal(registered.hooks.length, 7);
assert.deepEqual(registered.uiRoutes, ["skill_library"]);
assert.deepEqual(registered.navs, ["skill_library_toolbox"]);
assert.deepEqual(registered.ipc, ["skill_distiller.request"]);

// 4. Verify UI screen module loads cleanly
const uiMod = require(path.join(root, "src/ui/library.ui.js"));
assert.equal(typeof uiMod.default, "function");

// 5. Operit2 ToolPkg compatibility guard: forbid parent-directory `require("../...")`
// so every runtime module loads via proven flat `./` relative paths inside `dist/`.
function collectJs(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory())
            out.push(...collectJs(full));
        else if (entry.name.endsWith(".js"))
            out.push(full);
    }
    return out;
}
for (const file of collectJs(path.join(root, "src"))) {
    const src = fs.readFileSync(file, "utf8");
    assert.ok(!/require\(\s*["']\.\.\//.test(src), `Disallowed parent require("../...") in ${file}`);
}

console.log(`CHECK PASSED: v${manifest.version} (${metadata.tools.length} tools, ${metadata.env.length} env vars, ${registered.hooks.length} hooks, 0 parent-requires)`);
