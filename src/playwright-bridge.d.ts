import type { ProbeFinding, ProbeResult } from "./index.js";

export interface AuditPageOptions {
    projectDir?: string;
    noReceipt?: boolean;
    ignoreRules?: string[];
    strictWarnings?: boolean;
    slopCopy?: boolean;
    a11y?: boolean;
    pixelContrast?: boolean;
    checkFocus?: boolean;
    prepareOnIdle?: boolean;
}

export interface AuditPageReport {
    focusDeferred?: boolean;
    url: string;
    passed: boolean;
    findings: ProbeFinding[];
    warnings: ProbeFinding[];
    summary: string;
    agentSummary: string;
    result: ProbeResult;
    assertClean(): void;
}

export interface LoupeFixture {
    audit(overrides?: AuditPageOptions): Promise<AuditPageReport>;
    assertClean(overrides?: AuditPageOptions): Promise<AuditPageReport>;
}

export declare function auditPage(page: unknown, options?: AuditPageOptions): Promise<AuditPageReport>;

export interface IncrementalAuditReport extends AuditPageReport {
    mode: "full" | "incremental";
    reason?: string;
    path?: "fields" | "pixels" | "refresh" | "prepared";
    preparationMs?: number;
    scanned: number;
    changed: number;
}

export declare function createIncrementalAudit(page: unknown, rowSelector: string, options?: AuditPageOptions): {
    scan(): Promise<IncrementalAuditReport>;
    dispose(): Promise<void>;
};

export declare function withLoupe<T extends { extend: (fixtures: Record<string, unknown>) => unknown }>(
    baseTest: T,
    defaultOptions?: AuditPageOptions
): ReturnType<T["extend"]>;
