import type { Browser } from "playwright-core";
import {
    BASELINE_BLOAT_THRESHOLDS,
    PROBE_PRESETS,
    VIEWPORT_PRESETS,
    addTasteEntry,
    auditPage,
    createIncrementalAudit,
    buildVariantReviewHtml,
    buildVlmHandoff,
    captureProofPack,
    compareBatchWithBaseline,
    compareProbeWithBaseline,
    createMcpHandler,
    decodePngBuffer,
    detectLoginWall,
    discoverFrameworkRoutes,
    discoverRoutes,
    discoverSitemapRoutes,
    discoverStorybookStories,
    extractBreakpointViewports,
    findConfigFile,
    findingSignature,
    formatAgentBatchSummary,
    formatAgentSummary,
    formatBatchSummary,
    formatFindingDetail,
    formatGitHubBatchSummary,
    formatGitHubSummary,
    formatSarifReport,
    formatSummary,
    getDaemonStatePath,
    getDaemonStatus,
    initTasteBank,
    listTasteBank,
    loadBaselineFile,
    loadConfigFile,
    mergeConfigWithCli,
    parseArguments,
    queryTasteBank,
    resolveCliOptions,
    resolveTasteBankDirectory,
    runCli,
    runDualCapturePixelContrast,
    runMcpServer,
    runProbe,
    runProbeBatch,
    runStorybookProbe,
    runViaDaemon,
    runtimeErrorSignature,
    saveBaselineFile,
    startDaemon,
    startManagedServer,
    startStaticDirectoryServer,
    startStaticFileServer,
    stopDaemon,
    warningSignature,
    withLoupe,
    type BatchProbeResult,
    type PixelContrastSample,
    type PixelDiffStats,
    type ProbeOptions,
    type ProbeResult,
    type ProofManifest,
    type VlmHandoffPacket,
} from "../src/index.js";

async function checkPublicTypes(browser: Browser): Promise<void> {
    const options: ProbeOptions = {
        url: "https://example.com",
        preset: "responsive",
        viewports: [VIEWPORT_PRESETS["desktop-xl"], VIEWPORT_PRESETS.mobile, "768x1024"],
        crawl: true,
        maxStates: 4,
        slopCopy: true,
        a11y: true,
        storageStatePath: "auth.json",
        extraHTTPHeaders: { Authorization: "Bearer test" },
        stress: false,
        themes: ["light", "dark"],
        dpr: 2,
        format: "agent",
        daemon: false,
        browser,
    };

    const parsed = parseArguments(["https://example.com", "--a11y", "--slop-copy"]);
    const configPath = findConfigFile(process.cwd());
    if (configPath) {
        const loaded = loadConfigFile(configPath);
        mergeConfigWithCli(loaded, parsed);
    }
    const resolved = resolveCliOptions(["https://example.com"]);
    const defaultPreset = PROBE_PRESETS.responsive;
    void defaultPreset.viewports;
    void BASELINE_BLOAT_THRESHOLDS.chromeHeightRatio;

    const result: ProbeResult = await runProbe(options);
    const batch: BatchProbeResult = await runProbeBatch([{ url: "https://example.com" }], resolved);

    const proof: ProofManifest = await captureProofPack(browser, "https://example.com", {
        proofDirectory: "proof",
        themes: ["light", "dark"],
        dpr: 2,
    });
    const diff: PixelDiffStats | undefined = proof.pixelDiff;
    const samples: PixelContrastSample[] | undefined = proof.pixelContrast?.desktopDark;
    void diff?.changedPercent;
    void samples?.[0]?.contrast;

    const summaryText: string = formatSummary(result);
    const agentText: string = formatAgentSummary(result);
    const batchText: string = formatBatchSummary(batch);
    const agentBatchText: string = formatAgentBatchSummary(batch);
    const detailText: string = formatFindingDetail({ kind: "overlap", first: "a", second: "b", cssRule: "styles.css:4 .a { position: absolute }" });
    const githubText: string = formatGitHubSummary(result);
    const githubBatchText: string = formatGitHubBatchSummary(batch);
    const sarifText: string = formatSarifReport(result);
    void [summaryText, agentText, batchText, agentBatchText, detailText, githubText, githubBatchText, sarifText];

    const baselinePath = saveBaselineFile("baseline.json", result);
    const loadedBaseline = loadBaselineFile(baselinePath) as ProbeResult;
    const diffSummary = compareProbeWithBaseline(result, loadedBaseline, { baselinePath, strictWarnings: true });
    const batchDiff = compareBatchWithBaseline(batch, batch);
    void [diffSummary.regressed, batchDiff.bloatCount];
    void [
        findingSignature({ kind: "x" }),
        warningSignature({ kind: "w", element: "div" }),
        runtimeErrorSignature({ kind: "page-error", message: "boom" }),
    ];

    const daemonStatePath: string = getDaemonStatePath();
    const daemonStatus = await getDaemonStatus();
    void daemonStatePath;
    void daemonStatus.running;
    await startDaemon();
    await stopDaemon();
    await runViaDaemon({ url: "https://example.com" }, "/probe");
    await runCli(["--version"]);

    const handler = createMcpHandler({ runProbeFn: runProbe });
    await handler.handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    await runMcpServer();

    const packet: VlmHandoffPacket = buildVlmHandoff(result, { archetype: "landing" });
    void packet.shouldEscalate;
    void [
        auditPage,
        createIncrementalAudit,
        withLoupe,
        decodePngBuffer,
        runDualCapturePixelContrast,
        detectLoginWall,
        discoverFrameworkRoutes,
        discoverRoutes,
        discoverSitemapRoutes,
        discoverStorybookStories,
        extractBreakpointViewports,
        runStorybookProbe,
        startManagedServer,
        startStaticDirectoryServer,
        startStaticFileServer,
    ];

    const bankDir = resolveTasteBankDirectory();
    initTasteBank(bankDir);
    addTasteEntry({ bankDir, winPath: "a.png", note: "Sharp contrast" });
    queryTasteBank({ bankDir, archetype: "landing", limit: 3 });
    listTasteBank(bankDir);
    buildVariantReviewHtml({ variants: ["a.png", "b.png"], outPath: "review.html" });
}

void checkPublicTypes;
