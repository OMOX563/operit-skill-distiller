import { securityTests } from "./security.test.mjs";
import { hermesTests } from "./hermes.test.mjs";

const allTests = [...securityTests, ...hermesTests];

(async () => {
    let passed = 0;
    const failures = [];
    for (const [name, fn] of allTests) {
        try {
            await fn();
            passed += 1;
            console.log(`PASS  ${name}`);
        }
        catch (err) {
            console.error(`FAIL  ${name}`);
            failures.push({ name, err });
        }
    }
    console.log(`\nSummary: ${passed}/${allTests.length} passed, ${failures.length} failed.`);
    if (failures.length > 0) {
        for (const item of failures) {
            console.error(`\n--- ${item.name} ---`);
            console.error(item.err?.stack || item.err);
        }
        process.exit(1);
    }
})();
