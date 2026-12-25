import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function resolveLastRunReceiptPath() {
    if (process.env.LOUPE_LAST_RUN_FILE && process.env.LOUPE_LAST_RUN_FILE.trim()) {
        return path.resolve(process.env.LOUPE_LAST_RUN_FILE.trim());
    }
    return path.join(os.homedir(), ".cache", "loupe", "last-run.json");
}

function collectProbeKinds(probeResult, findingKinds, warningKinds) {
    if (!probeResult || !Array.isArray(probeResult.viewports)) {
        return;
    }
    for (const report of probeResult.viewports) {
        if (!report) {
            continue;
        }
        for (const runtimeError of report.runtimeErrors || []) {
            if (runtimeError && runtimeError.kind) {
                findingKinds.add(String(runtimeError.kind));
            }
        }
        for (const finding of report.base?.findings || []) {
            if (finding && finding.kind) {
                findingKinds.add(String(finding.kind));
            }
        }
        for (const warning of report.base?.warnings || []) {
            if (warning && warning.kind) {
                warningKinds.add(String(warning.kind));
            }
        }
        if (Array.isArray(report.deadControls) && report.deadControls.length > 0) {
            warningKinds.add("dead-control");
        }
        for (const state of report.statesWithNewIssues || []) {
            for (const finding of state?.findings || []) {
                if (finding && finding.kind) {
                    findingKinds.add(String(finding.kind));
                }
            }
            for (const runtimeError of state?.newErrors || []) {
                if (runtimeError && runtimeError.kind) {
                    findingKinds.add(String(runtimeError.kind));
                }
            }
        }
    }
    if (probeResult.baseline && probeResult.baseline.bloatCount > 0) {
        findingKinds.add("baseline-bloat");
    }
}

export function writeLastRunReceipt(resultOrBatch) {
    if (!resultOrBatch || typeof resultOrBatch !== "object") {
        return null;
    }
    if (process.env.LOUPE_NO_RECEIPT === "1") {
        return null;
    }
    if (process.env.NODE_TEST_CONTEXT && !process.env.LOUPE_LAST_RUN_FILE) {
        return null;
    }

    const findingKinds = new Set();
    const warningKinds = new Set();
    let url = "";

    if (Array.isArray(resultOrBatch.targets)) {
        for (const targetResult of resultOrBatch.targets) {
            collectProbeKinds(targetResult, findingKinds, warningKinds);
        }
        if (resultOrBatch.baseline && resultOrBatch.baseline.bloatCount > 0) {
            findingKinds.add("baseline-bloat");
        }
        url = resultOrBatch.targets
            .map((target) => target?.url)
            .filter(Boolean)
            .slice(0, 3)
            .join(", ");
    } else {
        collectProbeKinds(resultOrBatch, findingKinds, warningKinds);
        url = typeof resultOrBatch.url === "string" ? resultOrBatch.url : "";
    }

    const receipt = {
        finishedAtMs: Date.now(),
        passed: Boolean(resultOrBatch.passed),
        totalFindings: Number(resultOrBatch.totalFindings || 0),
        totalWarnings: Number(resultOrBatch.totalWarnings || 0),
        url,
        findingKinds: [...findingKinds],
        warningKinds: [...warningKinds],
    };

    const receiptPath = resolveLastRunReceiptPath();
    const tempPath = `${receiptPath}.${process.pid}.${Date.now()}.tmp`;
    try {
        fs.mkdirSync(path.dirname(receiptPath), { recursive: true });
        fs.writeFileSync(tempPath, JSON.stringify(receipt), "utf8");
        fs.renameSync(tempPath, receiptPath);
        return receiptPath;
    } catch {
        try {
            if (fs.existsSync(tempPath)) {
                fs.unlinkSync(tempPath);
            }
        } catch {
            // ignore cleanup failure
        }
        return null;
    }
}
