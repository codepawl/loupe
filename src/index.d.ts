import type { Browser } from "playwright-core";

export interface ViewportSpec {
    name: string;
    width: number;
    height: number;
    touch?: boolean;
    isMobile?: boolean;
}

export type ViewportPresetName = "desktop-xl" | "desktop-lg" | "desktop" | "tablet" | "tablet-landscape" | "narrow" | "mobile" | "reflow";
export type ProbePresetName = "default" | "responsive" | "app" | "landing" | "strict";
export type OutputFormat = "text" | "agent" | "json" | "github" | "sarif";

export interface ProbeTarget {
    url?: string;
    file?: string;
}

export interface ProbePresetSpec {
    readonly viewports: readonly ViewportSpec[];
    readonly crawl: boolean;
    readonly maxStates: number;
    readonly strictWarnings: boolean;
    readonly slopCopy?: boolean;
}

export const VIEWPORT_PRESETS: Readonly<Record<ViewportPresetName, ViewportSpec>>;
export const PROBE_PRESETS: Readonly<Record<ProbePresetName, ProbePresetSpec>>;

export interface ProbeOptions {
    noReceipt?: boolean;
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
    proofDirectory?: string;
    themes?: Array<"light" | "dark">;
    dpr?: number | null;
    beforePath?: string;
    strictWarnings?: boolean;
    slopCopy?: boolean;
    inferDesign?: boolean;
    textLoad?: boolean;
    a11y?: boolean;
    stress?: boolean;
    baselinePath?: string;
    saveBaselinePath?: string;
    storageStatePath?: string;
    extraHTTPHeaders?: Record<string, string>;
    sweep?: boolean | number;
    serve?: string;
    serveTimeout?: number;
    discover?: boolean | number;
    projectDir?: string;
    pixelContrast?: boolean;
    deep?: boolean;
    probeInputs?: boolean;
    vlmHandoff?: boolean;
    tasteBankDir?: string;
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
    proofDirectory: string;
    themes: Array<"light" | "dark">;
    dpr: number | null;
    beforePath: string;
    strictWarnings: boolean;
    slopCopy: boolean;
    inferDesign: boolean;
    textLoad: boolean;
    a11y: boolean;
    stress: boolean;
    baselinePath: string;
    saveBaselinePath: string;
    storageStatePath: string;
    extraHTTPHeaders: Record<string, string>;
    sweep: boolean | number;
    serve: string;
    serveTimeout: number;
    discover: boolean | number;
    projectDir: string;
    pixelContrast: boolean;
    vlmHandoff: boolean;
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
    proofDirectory?: string;
    themes?: Array<"light" | "dark">;
    dpr?: number | null;
    beforePath?: string;
    strictWarnings?: boolean;
    slopCopy?: boolean;
    inferDesign?: boolean;
    textLoad?: boolean;
    a11y?: boolean;
    stress?: boolean;
    baselinePath?: string;
    saveBaselinePath?: string;
    storageStatePath?: string;
    extraHTTPHeaders?: Record<string, string>;
    sweep?: boolean | number;
    serve?: string;
    serveTimeout?: number;
    discover?: boolean | number;
    projectDir?: string;
    pixelContrast?: boolean;
    deep?: boolean;
    probeInputs?: boolean;
    vlmHandoff?: boolean;
    ignoreRules: string[];
    ignoreUrls: string[];
    format?: OutputFormat;
    daemon?: boolean;
}

export interface RuleEvidence {
    schemaVersion: 1;
    state: string;
    metric: string;
    value: number;
    threshold: number;
    viewport: [number, number];
}

export interface DesignProfile {
    property: string;
    expected: number;
    unit: string;
    count: number;
    total: number;
    example: string;
}

export interface ProbeFinding {
    connector?: string;
    design?: { property: string; actual: number; expected: number; unit: string; count: number; total: number };
    evidence?: RuleEvidence;
    kind: string;
    element?: string;
    selector?: string;
    source?: string;
    cssRule?: string;
    /** Browser hit counts at the same coordinates before, during and after a temporary CSS rule. */
    hitTest?: {
        selector: string;
        css: string;
        samples: number;
        before: number;
        during: number;
        restored: number;
    };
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
    evidence?: RuleEvidence;
    kind: string;
    element: string;
    selector?: string;
    source?: string;
    size?: string;
    scrollWidth?: number;
    clientWidth?: number;
    box?: { left: number; top: number; width: number; height: number };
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

export interface ProbeMetrics {
    interactiveCount: number;
    buttonCount: number;
    linkCount: number;
    pillCount: number;
    chromeHeightPx: number;
    chromeRatio: number;
    domElements: number;
    textWords: number;
    mainPane?: {
        present: boolean;
        visible: boolean;
        width: number;
        otherPaneVisible: boolean;
    };
}

export interface BaselineBloatItem {
    kind: "baseline-bloat";
    viewport: string;
    metric: "chromeHeightPx" | "buttonCount" | "pillCount";
    before: number;
    after: number;
    delta: number;
    message: string;
}

export interface BaselineViewportDiff {
    viewport: string;
    matched: boolean;
    newFindings: Array<ProbeFinding & { state?: string; source?: string }>;
    resolvedFindingsCount: number;
    unchangedFindingsCount: number;
    newWarnings: ProbeWarning[];
    bloat: BaselineBloatItem[];
    metricsDelta: Record<string, { before: number; after: number; delta: number }> | null;
}

export interface BaselineDiffSummary {
    baselinePath: string;
    regressed: boolean;
    newFindingsCount: number;
    resolvedFindingsCount: number;
    unchangedFindingsCount: number;
    newWarningsCount: number;
    bloatCount: number;
    viewports?: BaselineViewportDiff[];
}

export interface TextLoadLongParagraph {
    words: number;
    text: string;
}

export interface TextLoadCardGroup {
    cards: number;
    sample: string;
}

export interface TextLoadReport {
    viewport: string;
    firstViewportWords: number;
    firstViewportVisuals: number;
    pageWords: number;
    visuals: number;
    wordsPerVisual: number | null;
    longParagraphs: TextLoadLongParagraph[];
    cards: number;
    textOnlyCards: number;
    wordyCards: number;
    repeatedCardGroups: TextLoadCardGroup[];
    flags: string[];
    verdict: "within budget" | "over budget";
}

export interface ViewportReport {
    viewport: string;
    runtimeErrors: RuntimeError[];
    base: {
        interactiveCount: number;
        metrics?: ProbeMetrics;
        designProfiles?: DesignProfile[];
        textLoad?: TextLoadReport;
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

export interface ProofManifestFiles {
    desktopLight?: string;
    desktopDark?: string;
    tabletLight?: string;
    mobileLight?: string;
    mobileDark?: string;
    mobileFull?: string;
    cropHero?: string;
    cropControls?: string;
    statesStrip?: string;
    desktopLightGrid?: string;
    before?: string;
    diffPair?: string;
    proofSheet?: string;
    reviewHtml?: string;
    manifest?: string;
}

export interface PixelDiffStats {
    changedPixels: number;
    totalPixels: number;
    changedPercent: number;
    maxDelta: number;
    identical: boolean;
}

export interface PixelContrastSample {
    role: string;
    text: string;
    contrast: number;
    threshold: number;
    passed: boolean;
    bgHex: string;
    fgHex: string;
}

export interface ProofManifest {
    url: string;
    generatedAt: string;
    dpr: number;
    themes: Array<"light" | "dark">;
    directory: string;
    viewports: { desktop: ViewportSpec; tablet: ViewportSpec; mobile: ViewportSpec };
    pixelDiff?: PixelDiffStats;
    pixelContrast?: Record<string, PixelContrastSample[]>;
    files: ProofManifestFiles;
}

export interface TasteEntry {
    id: string;
    date: string;
    scope: string;
    archetype: string;
    winImg: string;
    loseImg: string | null;
    note: string;
    tags: string[];
    winPath: string;
    losePath: string | null;
}

export interface TasteBankSummary {
    bankDir: string;
    total: number;
    byScope: Record<string, number>;
    byArchetype: Record<string, number>;
    entries: TasteEntry[];
}

export type VlmHandoffMode = "craft" | "walkthrough" | "both";

export interface ScwWalkthroughProtocol {
    readonly executionMode: "interactive-browser-trajectory";
    readonly references: readonly string[];
    readonly facilitatorRules: readonly string[];
    readonly evaluatorPerScreenSchema: Readonly<{
        currentState: string;
        possibleActions: readonly Readonly<{
            action: string;
            rationale: string;
            confidence: string;
        }>[];
        nextAction: string;
        nextActionRationale: string;
        confusionRating: string;
        confusionRationale: string;
    }>;
    readonly reportRubric: readonly Readonly<{
        dimension: string;
        prompt: string;
        evidenceConfidence: string;
    }>[];
}

export interface ScwWalkthroughPacket {
    userGoal: string;
    targetUrl: string;
    interactiveCount: number;
    protocol: ScwWalkthroughProtocol;
}

export interface VlmHandoffPacket {
    shouldEscalate: boolean;
    mode?: VlmHandoffMode;
    reason: string;
    url: string;
    deterministicFindings: number;
    deterministicWarnings: number;
    evidence: Array<{ label: string; path: string }>;
    tasteReferences: Array<{
        id: string;
        scope: string;
        archetype: string;
        winPath: string;
        losePath: string;
        note: string;
    }>;
    rubric: Array<{ dimension: string; prompt: string }>;
    guardrail: string;
    walkthrough?: ScwWalkthroughPacket;
}

export interface ProbeResult {
    url: string;
    durationMs: number;
    stress?: boolean;
    totalFindings: number;
    totalWarnings: number;
    passed: boolean;
    viewports: ViewportReport[];
    sweepViewports?: ViewportSpec[];
    baseline?: BaselineDiffSummary;
    proof?: ProofManifest;
    vlmHandoff?: VlmHandoffPacket;
}

export interface BatchProbeResult {
    passed: boolean;
    durationMs: number;
    stress?: boolean;
    totalFindings: number;
    totalWarnings: number;
    targets: ProbeResult[];
    baseline?: BaselineDiffSummary;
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
export const BASELINE_BLOAT_THRESHOLDS: Readonly<{
    chromeHeightDeltaPx: number;
    chromeHeightRatio: number;
    buttonDelta: number;
    buttonRatio: number;
    pillDelta: number;
    minPillsAfter: number;
}>;
export function findingSignature(finding: ProbeFinding): string;
export function warningSignature(warning: ProbeWarning): string;
export function runtimeErrorSignature(runtimeError: RuntimeError): string;
export function loadBaselineFile(baselinePath: string): ProbeResult | BatchProbeResult;
export function saveBaselineFile(outputPath: string, result: ProbeResult | BatchProbeResult): string;
export function compareProbeWithBaseline(
    currentResult: ProbeResult,
    baselineResult: ProbeResult,
    options?: { baselinePath?: string; strictWarnings?: boolean }
): BaselineDiffSummary;
export function compareBatchWithBaseline(
    currentBatch: BatchProbeResult,
    baselineBatch: BatchProbeResult,
    options?: { baselinePath?: string; strictWarnings?: boolean }
): BaselineDiffSummary;
export interface McpHandler {
    handleMessage(message: Record<string, unknown>): Promise<Record<string, unknown> | null>;
}

export function createMcpHandler(dependencies?: {
    runProbeFn?: typeof runProbe;
    runViaDaemonFn?: typeof runViaDaemon;
    daemonControl?: {
        status?: typeof getDaemonStatus;
        start?: typeof startDaemon;
        stop?: typeof stopDaemon;
    };
}): McpHandler;
export function runMcpServer(
    inputStream?: NodeJS.ReadableStream,
    outputStream?: NodeJS.WritableStream
): Promise<void>;
export function formatFindingDetail(finding: ProbeFinding): string;
export function formatSummary(result: ProbeResult): string;
export function formatAgentSummary(result: ProbeResult): string;
export function formatBatchSummary(batchResult: BatchProbeResult): string;
export function formatAgentBatchSummary(batchResult: BatchProbeResult): string;
export function formatGitHubSummary(result: ProbeResult): string;
export function formatGitHubBatchSummary(batchResult: BatchProbeResult): string;
export function formatSarifReport(resultOrBatch: ProbeResult | BatchProbeResult): string;
export function captureProofPack(
    browser: Browser,
    targetUrl: string,
    options?: Partial<ProbeOptions>
): Promise<ProofManifest>;
export function resolveTasteBankDirectory(explicitDirectory?: string): string;
export function initTasteBank(explicitDirectory?: string): {
    bankDir: string;
    bankFile: string;
    imagesDir: string;
    created: boolean;
};
export function addTasteEntry(input: {
    bankDir?: string;
    winPath: string;
    losePath?: string;
    note: string;
    archetype?: string;
    scope?: string;
    tags?: string[] | string;
}): TasteEntry;
export function queryTasteBank(input?: {
    bankDir?: string;
    archetype?: string;
    scope?: string;
    limit?: number;
}): { bankDir: string; total: number; entries: TasteEntry[] };
export function listTasteBank(explicitDirectory?: string): TasteBankSummary;
export function buildVariantReviewHtml(input: {
    variants: string[];
    labels?: string[];
    outPath: string;
    title?: string;
}): { outPath: string; count: number; variants: Array<{ index: number; key: string; label: string; file: string; sourcePath: string }> };

export function decodePngBuffer(buffer: Buffer): { width: number; height: number; rgba: Uint8Array };
export function runDualCapturePixelContrast(
    page: unknown,
    ignoreRuleSet?: Set<string>
): Promise<{ findings: ProbeFinding[]; warnings: ProbeWarning[]; highlightBoxes: Array<Record<string, unknown>>; checked: number }>;
export function extractBreakpointViewports(
    page: unknown,
    options?: { maxWidths?: number; existingViewports?: ViewportSpec[] }
): Promise<ViewportSpec[]>;
export function startManagedServer(options: {
    command: string;
    url?: string;
    cwd?: string;
    timeoutMs?: number;
}): Promise<{ url: string; pid?: number; logs: string[]; close(): void }>;
export function startStaticDirectoryServer(directoryPath: string): Promise<{ url: string; close(): void }>;
export function startStaticFileServer(filePath: string): Promise<{ url: string; close(): void }>;
export function discoverFrameworkRoutes(projectDir: string): string[];
export function discoverSitemapRoutes(
    baseUrl: string,
    options?: { extraHTTPHeaders?: Record<string, string>; timeoutMs?: number }
): Promise<string[]>;
export function detectLoginWall(
    page: unknown,
    requestedUrl?: string,
    options?: { hasStorageState?: boolean }
): Promise<{ isLoginWall: boolean; reason: string }>;
export function discoverRoutes(options: {
    baseUrl: string;
    projectDir?: string;
    maxRoutes?: number;
    browser?: Browser | null;
    storageStatePath?: string;
    extraHTTPHeaders?: Record<string, string>;
}): Promise<{
    origin: string;
    routes: string[];
    frameworkRoutesCount: number;
    sitemapRoutesCount: number;
    loginWallRoutes: Array<{ url: string; reason: string }>;
}>;
export function discoverStorybookStories(
    baseUrl: string,
    options?: { filter?: string; limit?: number; extraHTTPHeaders?: Record<string, string> }
): Promise<Array<{ id: string; title: string; name: string; url: string }>>;
export function runStorybookProbe(options: {
    target: string;
    filter?: string;
    limit?: number;
    probeOptions?: ProbeOptions;
}): Promise<BatchProbeResult & { stories: Array<{ id: string; title: string; name: string; url: string }> }>;
export function buildVlmHandoff(
    probeResult: ProbeResult,
    options?: {
        tasteBankDir?: string;
        archetype?: string;
        scope?: string;
        mode?: VlmHandoffMode;
        userGoal?: string;
    }
): VlmHandoffPacket;
export function checkHoverGeometryShift(
    page: unknown,
    viewport: ViewportSpec,
    ignoreRuleSet?: Set<string>
): Promise<ProbeWarning[]>;
export type LocalTemplate = "action-clip" | "squeezed-copy" | "hint-contrast";
export interface LocalRuleStatus {
    stage: "canary" | "finding" | "disabled" | "superseded";
    clean: number;
    dismissals: number;
}
export interface LocalRule extends LocalRuleStatus {
    template: LocalTemplate;
    schemaVersion: 1;
    test: {metric: string; op: "gte" | "lt"; threshold: number};
}
export interface MissCase { projectDir?: string; id: string }
export function startMiss(page: unknown, options?: {
    projectDir?: string;
    template?: LocalTemplate;
    recent?: boolean;
    crops?: boolean;
}): Promise<{id: string; template: LocalTemplate; value: number; source: "history" | "live"; dir: string}>;
export function finishMiss(page: unknown, options: MissCase & {also?: string}): Promise<LocalRuleStatus & {
    id: string;
    gate: { pairs: number; corpus: number; applicable: number; recent: number };
    before: number;
    after: number;
    target: string;
}>;
export function exportMiss(options: MissCase): { output: string };
export function manageRules(options: {projectDir?: string; action: "list"}): LocalRule[];
export function manageRules(options: {
    projectDir?: string;
    action: "dismiss" | "disable";
    template: LocalTemplate;
}): LocalRuleStatus;
export declare const TEXT_LOAD_BUDGET: Readonly<{
    firstViewportWords: number;
    paragraphWords: number;
    cardWords: number;
    wordsPerVisual: number;
}>;
export function measureTextLoad(budgetOverrides?: Partial<typeof TEXT_LOAD_BUDGET>): TextLoadReport;
export function textLoadWarnings(report: TextLoadReport | null | undefined): ProbeWarning[];
export { auditPage, createIncrementalAudit, previewRepairs, withLoupe } from "./playwright-bridge.js";
export type { AuditPageOptions, AuditPageReport, IncrementalAuditReport, LoupeFixture } from "./playwright-bridge.js";
