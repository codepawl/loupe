import type { Browser } from "playwright-core";

export interface ViewportSpec {
    name: string;
    width: number;
    height: number;
}

export type ViewportPresetName = "desktop" | "narrow" | "mobile";
export type ProbePresetName = "default" | "app" | "landing" | "strict";
export type OutputFormat = "text" | "agent" | "json";

export interface ProbeTarget {
    url?: string;
    file?: string;
}

export interface ProbePresetSpec {
    readonly viewports: readonly ViewportSpec[];
    readonly crawl: boolean;
    readonly maxStates: number;
    readonly strictWarnings: boolean;
}

export const VIEWPORT_PRESETS: Readonly<Record<ViewportPresetName, ViewportSpec>>;
export const PROBE_PRESETS: Readonly<Record<ProbePresetName, ProbePresetSpec>>;

export interface ProbeOptions {
    url?: string;
    file?: string;
    targets?: ProbeTarget[];
    preset?: ProbePresetName | "";
    configPath?: string;
    noConfig?: boolean;
    viewports?: Array<ViewportSpec | ViewportPresetName | string>;
    crawl?: boolean;
    maxStates?: number;
    readyExpression?: string;
    waitMilliseconds?: number;
    screenshotsDirectory?: string;
    noScreenshots?: boolean;
    strictWarnings?: boolean;
    ignoreRules?: string[];
    ignoreUrls?: string[];
    format?: OutputFormat;
    daemon?: boolean;
    asJson?: boolean;
    help?: boolean;
    version?: boolean;
    browser?: Browser | null;
    onProgress?: ((message: string) => void) | null;
}

export interface ParsedArguments extends Omit<ProbeOptions, "browser" | "onProgress"> {
    url: string;
    file: string;
    targets: ProbeTarget[];
    preset: ProbePresetName | "";
    configPath: string;
    noConfig: boolean;
    viewports: ViewportSpec[];
    crawl: boolean;
    maxStates: number;
    readyExpression: string;
    waitMilliseconds: number;
    screenshotsDirectory: string;
    noScreenshots: boolean;
    strictWarnings: boolean;
    ignoreRules: string[];
    ignoreUrls: string[];
    format: OutputFormat;
    daemon: boolean;
    asJson: boolean;
    help: boolean;
    version: boolean;
}

export interface LoadedConfigFile {
    configPath: string;
    preset?: ProbePresetName;
    targets?: ProbeTarget[];
    viewports?: Array<ViewportSpec | ViewportPresetName | string>;
    crawl?: boolean;
    maxStates?: number;
    readyExpression?: string;
    waitMilliseconds?: number;
    screenshotsDirectory?: string;
    noScreenshots?: boolean;
    strictWarnings?: boolean;
    ignoreRules: string[];
    ignoreUrls: string[];
    format?: OutputFormat;
    daemon?: boolean;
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
    screenshotCrop?: string | null;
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
        screenshotCrop: string | null;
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

export interface BatchProbeResult {
    passed: boolean;
    durationMs: number;
    totalFindings: number;
    totalWarnings: number;
    targets: ProbeResult[];
}

export function findConfigFile(startDirectory: string): string | null;
export function loadConfigFile(configPath: string): LoadedConfigFile;
export function mergeConfigWithCli(
    configOptions: Partial<LoadedConfigFile>,
    cliOptions: ParsedArguments,
    providedFlags?: Set<string>
): ParsedArguments;
export function parseArguments(argv: string[]): ParsedArguments;
export function resolveCliOptions(argv: string[], cwd?: string): ParsedArguments;
export function runCli(argv: string[]): Promise<void>;
export function runProbe(options: ProbeOptions): Promise<ProbeResult>;
export function runProbeBatch(targets: ProbeTarget[], options?: ProbeOptions): Promise<BatchProbeResult>;
export interface DaemonStatus {
    running: boolean;
    ok?: boolean;
    pid?: number;
    port?: number;
    startedAt?: number;
    requests?: number;
    idleMs?: number;
}

export function getDaemonStatePath(): string;
export function getDaemonStatus(): Promise<DaemonStatus>;
export function startDaemon(): Promise<DaemonStatus>;
export function stopDaemon(): Promise<{ stopped: boolean; pid?: number; stale?: boolean; reason?: string }>;
export function runViaDaemon(payload: Record<string, unknown>, endpoint?: "/probe" | "/batch"): Promise<unknown>;
export function formatFindingDetail(finding: ProbeFinding): string;
export function formatSummary(result: ProbeResult): string;
export function formatAgentSummary(result: ProbeResult): string;
export function formatBatchSummary(batchResult: BatchProbeResult): string;
export function formatAgentBatchSummary(batchResult: BatchProbeResult): string;
