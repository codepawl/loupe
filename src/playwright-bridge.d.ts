import type { DesignProfile, ProbeFinding, ProbeResult } from "./index.js";

export interface AuditPageOptions {
    inferDesign?: boolean;
    designChecks?: Array<{
        selector: string;
        property: "padding-left" | "padding-top" | "padding-right" | "padding-bottom" |
            "row-gap" | "column-gap" | "border-top-left-radius" | "font-size";
        px: number;
    }>;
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
    designProfiles?: DesignProfile[];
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
export declare function previewRepairs(page: unknown, options?: AuditPageOptions): Promise<{
    before: AuditPageReport;
    after: AuditPageReport;
    edits: Array<{kind: string; selector: string; property: string; value: string}>;
    verified: boolean;
    undo(): Promise<void>;
}>;

export interface IncrementalAuditReport extends AuditPageReport {
    mode: "full" | "incremental";
    reason?: string;
    path?: "fields" | "pixels" | "refresh" | "prepared" | "edge";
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
