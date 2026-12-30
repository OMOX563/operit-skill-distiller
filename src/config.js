"use strict";
/**
 * Reads the plugin configuration from Operit2's unified per-package
 * environment-variable entry. The installation environment is shared by the
 * container and its subpackages, so the subpackage name is tried first and the
 * container id is the fallback owner when the first lookup throws.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadConfig = loadConfig;
const model_js_1 = require("./model.js");
const logger_js_1 = require("./logger.js");
const ENV_OWNERS = [model_js_1.SUBPACKAGE_NAME, model_js_1.PLUGIN_ID];
async function readEnvironment(owner) {
    try {
        const [enabled, delayMinutes, minToolCalls, minRounds, skillName, debug, maxContentChars, maxFilesChars, maxHistory] = await Promise.all([
            Tools.SoftwareSettings.readEnvironmentVariable(owner, model_js_1.ENV_KEYS.enabled),
            Tools.SoftwareSettings.readEnvironmentVariable(owner, model_js_1.ENV_KEYS.delayMinutes),
            Tools.SoftwareSettings.readEnvironmentVariable(owner, model_js_1.ENV_KEYS.minToolCalls),
            Tools.SoftwareSettings.readEnvironmentVariable(owner, model_js_1.ENV_KEYS.minRounds),
            Tools.SoftwareSettings.readEnvironmentVariable(owner, model_js_1.ENV_KEYS.skillName),
            Tools.SoftwareSettings.readEnvironmentVariable(owner, model_js_1.ENV_KEYS.debug),
            Tools.SoftwareSettings.readEnvironmentVariable(owner, model_js_1.ENV_KEYS.maxContentChars),
            Tools.SoftwareSettings.readEnvironmentVariable(owner, model_js_1.ENV_KEYS.maxFilesChars),
            Tools.SoftwareSettings.readEnvironmentVariable(owner, model_js_1.ENV_KEYS.maxHistory),
        ]);
        const value = (result) => result && (result.exists || typeof result.value === "string") && typeof result.value === "string"
            ? result.value
            : undefined;
        return {
            enabled: value(enabled),
            delayMinutes: value(delayMinutes),
            minToolCalls: value(minToolCalls),
            minRounds: value(minRounds),
            skillName: value(skillName),
            debug: value(debug),
            maxContentChars: value(maxContentChars),
            maxFilesChars: value(maxFilesChars),
            maxHistory: value(maxHistory),
        };
    }
    catch (error) {
        (0, logger_js_1.logWarn)("config", "read-failed", { owner, error: (0, model_js_1.errorText)(error) });
        return null;
    }
}
/** Reads all declared environment values and returns validated defaults. */
async function loadConfig() {
    for (const owner of ENV_OWNERS) {
        const raw = await readEnvironment(owner);
        if (raw)
            return (0, model_js_1.parseConfig)(raw);
    }
    return (0, model_js_1.parseConfig)({});
}
