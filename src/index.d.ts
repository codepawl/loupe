import type { Browser } from "playwright-core";

export interface ViewportSpec {
    name: string;
    width: number;
    height: number;
}

export type ViewportPresetName = "desktop" | "narrow" | "mobile";

export const VIEWPORT_PRESETS: Readonly<Record<ViewportPresetName, ViewportSpec>>;

export interface ProbeOptions {
    url?: string;
    file?: string;
    viewports?: Array<ViewportSpec | ViewportPresetName | string>;
    crawl?: boolean;
    maxStates?: number;
    readyExpression?: string;
    waitMilliseconds?: number;
    screenshotsDirectory?: string;
    noScreenshots?: boolean;
    strictWarnings?: boolean;
    asJson?: boolean;
    help?: boolean;
    version?: boolean;
    browser?: Browser | null;
    onProgress?: ((message: string) => void) | null;
}

export interface ParsedArguments extends Omit<ProbeOptions, "browser" | "onProgress"> {
    url: string;
    file: string;
    viewports: ViewportSpec[];
    crawl: boolean;
    maxStates: number;
    readyExpression: string;
    waitMilliseconds: number;
    screenshotsDirectory: string;
    noScreenshots: boolean;
    strictWarnings: boolean;
    asJson: boolean;
    help: boolean;
    version: boolean;
}

export interface ProbeFinding {
    kind: string;
    element?: string;
    first?: string;
    second?: string;
    overlap?: string;
    point?: [number, number];
    sides?: string[];
    src?: string;
    box?: { left: number; top: number; width: number; height: number };
    message?: string;
}

export interface ProbeWarning {
    kind: string;
    element: string;
    size?: string;
    scrollWidth?: number;
    clientWidth?: number;
    message?: string;
}

export interface RuntimeError {
    kind: "page-error" | "console-error" | "http-error";
    message?: string;
    status?: number;
    url?: string;
}

export interface StateIssueReport {
    state: string;
    findings?: ProbeFinding[];
    findingsTotal?: number;
    warningsTotal?: number;
    newErrors?: RuntimeError[];
    screenshot?: string | null;
    clickError?: string;
}

export interface ViewportReport {
    viewport: string;
    runtimeErrors: RuntimeError[];
    base: {
        interactiveCount: number;
        findingsTotal: number;
        warningsTotal: number;
        findings: ProbeFinding[];
        warnings: ProbeWarning[];
        screenshot: string | null;
    };
    deadControls: string[];
    statesWithNewIssues: StateIssueReport[];
}

export interface ProbeResult {
    url: string;
    durationMs: number;
    totalFindings: number;
    totalWarnings: number;
    passed: boolean;
    viewports: ViewportReport[];
}

export function parseArguments(argv: string[]): ParsedArguments;
export function runCli(argv: string[]): Promise<void>;
export function runProbe(options: ProbeOptions): Promise<ProbeResult>;
export function formatFindingDetail(finding: ProbeFinding): string;
export function formatSummary(result: ProbeResult): string;
