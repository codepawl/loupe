import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findConfigFile, loadConfigFile, mergeConfigWithCli } from "./config.mjs";
import { PROBE_PRESETS, createDefaultOptions, parseViewportToken } from "./constants.mjs";
import { getDaemonStatus, runViaDaemon, serveDaemon, startDaemon, stopDaemon } from "./daemon.mjs";
import { runMcpServer } from "./mcp.mjs";
import { runProbe, runProbeBatch } from "./probe.mjs";
import { writeLastRunReceipt } from "./receipt.mjs";
import { discoverRoutes } from "./routes.mjs";
import { startManagedServer } from "./serve.mjs";
import { runStorybookProbe } from "./storybook.mjs";
import { collectSearchRoots, launchBrowser, loadPlaywright } from "./browser.mjs";
import {
    addTasteEntry,
    buildVariantReviewHtml,
    initTasteBank,
    listTasteBank,
    queryTasteBank,
} from "./taste.mjs";
import {
    formatAgentBatchSummary,
    formatAgentSummary,
    formatBatchSummary,
    formatGitHubBatchSummary,
    formatGitHubSummary,
    formatSarifReport,
    formatSummary,
} from "./report.mjs";

const PACKAGE_VERSION = JSON.parse(
    fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")
).version;

const VALID_FORMATS = new Set(["text", "agent", "json", "github", "sarif"]);
const AUTO_PROOF_SENTINEL = "__AUTO__";

function computeEditDistance(first, second) {
    const rows = first.length + 1;
    const cols = second.length + 1;
    const matrix = Array.from({ length: rows }, (_, rowIndex) => {
        const row = new Array(cols).fill(0);
        row[0] = rowIndex;
        return row;
    });
    for (let colIndex = 0; colIndex < cols; colIndex += 1) {
        matrix[0][colIndex] = colIndex;
    }
    for (let rowIndex = 1; rowIndex < rows; rowIndex += 1) {
        for (let colIndex = 1; colIndex < cols; colIndex += 1) {
            const cost = first[rowIndex - 1] === second[colIndex - 1] ? 0 : 1;
            matrix[rowIndex][colIndex] = Math.min(
                matrix[rowIndex - 1][colIndex] + 1,
                matrix[rowIndex][colIndex - 1] + 1,
                matrix[rowIndex - 1][colIndex - 1] + cost
            );
        }
    }
    return matrix[rows - 1][cols - 1];
}

function suggestNearestFlag(rawFlag) {
    let bestFlag = "";
    let bestDistance = Infinity;
    for (const candidate of KNOWN_FLAGS) {
        const distance = computeEditDistance(rawFlag, candidate);
        if (distance < bestDistance) {
            bestDistance = distance;
            bestFlag = candidate;
        }
    }
    const maxAllowed = Math.max(2, Math.floor(rawFlag.length / 3));
    return bestDistance <= maxAllowed ? bestFlag : "";
}

function parseHeaderOption(rawHeader) {
    const separatorIndex = rawHeader.indexOf(":");
    if (separatorIndex <= 0) {
        throw new Error(`Invalid value "${rawHeader}" for --header. Expected "Key: Value".`);
    }
    const key = rawHeader.slice(0, separatorIndex).trim();
    const value = rawHeader.slice(separatorIndex + 1).trim();
    if (!key) {
        throw new Error(`Invalid value "${rawHeader}" for --header. Header name cannot be empty.`);
    }
    return { key, value };
}

const KNOWN_FLAGS = new Set([
    "--help",
    "-h",
    "--version",
    "-v",
    "--url",
    "--file",
    "--config",
    "--no-config",
    "--preset",
    "--viewports",
    "--no-receipt",
    "--deep",
    "--probe-inputs",
    "--crawl",
    "--no-crawl",
    "--max-states",
    "--ready",
    "--wait",
    "--screenshots",
    "--out",
    "--no-screenshots",
    "--proof",
    "--themes",
    "--dpr",
    "--before",
    "--strict-warnings",
    "--slop-copy",
    "--infer-design",
    "--no-infer-design",
    "--text-load",
    "--no-text-load",
    "--no-slop-copy",
    "--a11y",
    "--no-a11y",
    "--stress",
    "--baseline",
    "--save-baseline",
    "--storage-state",
    "--header",
    "--sweep",
    "--serve",
    "--serve-timeout",
    "--discover",
    "--project-dir",
    "--no-pixel-contrast",
    "--vlm-handoff",
    "--ignore-rule",
    "--ignore-url",
    "--format",
    "--daemon",
    "--json",
]);

export function printUsage() {
    const usage = [
        "Usage:",
        "  loupe <url-or-file>... [options]",
        "  loupe (--url <url> | --file <html-path>)... [options]",
        "  loupe miss start <url> [--template action-clip|hint-contrast|squeezed-copy] [--recent] [--no-crops]",
        "  loupe miss finish <id> <url> [--also <other-id>] | loupe miss export <id>",
        "  loupe rules list | loupe rules dismiss <template> | loupe rules disable <template>",
        "  loupe daemon <start|status|stop>",
        "  loupe taste <init|add|query|list|review> [options]",
        "  loupe storybook <url-or-dir> [--filter <pattern>] [--limit <N>] [options]",
        "  loupe mcp",
        "",
        "Examples:",
        "  npx @codepawlhq/loupe http://127.0.0.1:5173",
        "  loupe https://codepawl.com https://an.codepawl.com --format agent",
        "  loupe http://127.0.0.1:5173 --daemon --format agent",
        "",
        "Options:",
        "  --url <url>             Target HTTP(S) URL to probe (repeatable)",
        "  --file <html-path>      Local HTML file to serve and probe (repeatable)",
        "  --config <path>         Path to .louperc.json config file",
        "  --no-config             Skip loading .louperc.json",
        "  --preset <name>         Preset: default, responsive, app, landing, strict",
        "  --viewports <list>      Comma-separated WxH sizes or presets (default: desktop,mobile)",
        "                          Presets: desktop-lg (1440x900), desktop (1280x720), tablet (768x1024),",
        "                          tablet-landscape (1024x768), narrow (720x720), mobile (390x844), reflow (320x568)",
        "  --no-receipt            Skip receipts, local history and promotion counters",
        "  --deep                  Check pixels and keyboard focus in opened states",
        "  --probe-inputs          Test text fields in an isolated offline page after loading",
        "  --crawl                 Enable interactive crawl (default: enabled)",
        "  --no-crawl              Inspect initial paint only; skip clicking interactive controls",
        "  --max-states <n>        Max interactive controls to click per viewport (default: 8)",
        "  --ready <js-expr>       JS expression to wait for before inspecting",
        "  --wait <ms>             Extra settle delay after Smart Settle in ms (default: 0)",
        "  --screenshots <dir>     Output folder for annotated failure PNGs (+ cropped PNGs)",
        "  --out <dir>             Output folder (routes to --proof when set, else --screenshots)",
        "  --no-screenshots        Skip writing failure screenshots",
        "  --proof [dir]           Capture clean HiDPI Proof Pack (auto temp dir when [dir] omitted)",
        "  --themes <list>         Themes for --proof: light,dark (default: light,dark)",
        "  --dpr <1-3>             Device pixel ratio for probe/proof (proof defaults to 2)",
        "  --before <path>         Previous PNG or proof folder to render diff-pair.png",
        "  --strict-warnings       Exit with code 1 on warnings as well as findings",
        "  --slop-copy             Warn on AI marketing clichés in headings/paragraphs (on in landing preset)",
        "  --infer-design          Compare spacing, type and radii across repeated components",
        "  --no-infer-design       Disable design inference from project config",
        "  --text-load             Warn on high text-to-visual ratio, wordy cards, or 3+ text-only card groups",
        "  --no-text-load          Disable text-load warnings from project config",
        "  --no-slop-copy          Disable slop-copy warnings (overrides landing preset)",
        "  --a11y                  Run opt-in axe-core accessibility audit (requires optional axe-core)",
        "  --no-a11y               Disable axe-core accessibility audit",
        "  --stress                Expand visible UI text by 1.5x to stress wrapping and overflow",
        "  --baseline <path>       Compare against a saved loupe JSON baseline (fails on new/bloat)",
        "  --save-baseline <path>  Save current JSON result as a baseline file",
        "  --storage-state <path>  Playwright storageState JSON (cookies/localStorage) for auth pages",
        "  --header <Key: Value>   Extra HTTP request header (repeatable)",
        "  --ignore-rule <list>    Comma-separated rule IDs to ignore (repeatable)",
        "  --ignore-url <list>     Comma-separated URL substrings/wildcards to ignore (repeatable)",
        "  --format <mode>         Output format: text, agent, json, github, sarif (default: text)",
        "  --daemon                Reuse persistent warm browser daemon",
        "  --json                  Alias for --format json",
        "  -v, --version           Print version number",
        "  -h, --help              Show this help text",
        "",
        "Exit codes:",
        "  0  All checks passed",
        "  1  Findings reported (or warnings with --strict-warnings)",
        "  2  Invalid input or browser launch error",
        "",
    ].join("\n");
    process.stdout.write(usage);
}

function splitFlagAndValue(argument) {
    const equalsIndex = argument.indexOf("=");
    if (equalsIndex === -1) {
        return { flag: argument, inlineValue: null };
    }
    return {
        flag: argument.slice(0, equalsIndex),
        inlineValue: argument.slice(equalsIndex + 1),
    };
}

function readOptionValue(argv, index, flag, inlineValue) {
    if (inlineValue !== null) {
        if (inlineValue.length === 0) {
            throw new Error(`Missing value for ${flag}.`);
        }
        return { value: inlineValue, nextIndex: index };
    }
    const nextValue = argv[index + 1];
    if (nextValue === undefined || KNOWN_FLAGS.has(nextValue)) {
        throw new Error(`Missing value for ${flag}.`);
    }
    return { value: nextValue, nextIndex: index + 1 };
}

function parseNonNegativeInteger(rawValue, flag) {
    if (!/^\d+$/.test(rawValue)) {
        throw new Error(`Invalid value "${rawValue}" for ${flag}. Expected a non-negative integer.`);
    }
    return Number(rawValue);
}

function parseNonNegativeNumber(rawValue, flag) {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed) || parsed < 0 || rawValue.trim() === "") {
        throw new Error(`Invalid value "${rawValue}" for ${flag}. Expected a non-negative number.`);
    }
    return parsed;
}

function pushListTokens(targetList, rawValue) {
    for (const token of rawValue.split(",")) {
        const cleaned = token.trim();
        if (cleaned && !targetList.includes(cleaned)) {
            targetList.push(cleaned);
        }
    }
}

function pushTarget(options, providedFlags, targetEntry) {
    options.targets.push(targetEntry);
    providedFlags.add("targets");
    if (targetEntry.url && !options.url) {
        options.url = targetEntry.url;
    }
    if (targetEntry.file && !options.file) {
        options.file = targetEntry.file;
    }
}

function parseArgumentsInternal(argv) {
    const options = createDefaultOptions();
    delete options.browser;
    const providedFlags = new Set();
    let explicitOutDirectory = "";

    for (let index = 0; index < argv.length; index += 1) {
        const argument = argv[index];
        if (!argument.startsWith("-")) {
            if (/^https?:\/\//i.test(argument)) {
                pushTarget(options, providedFlags, { url: argument });
            } else {
                pushTarget(options, providedFlags, { file: argument });
            }
            continue;
        }
        const { flag, inlineValue } = splitFlagAndValue(argument);
        if (flag === "--help" || flag === "-h") {
            options.help = true;
        } else if (flag === "--version" || flag === "-v") {
            options.version = true;
        } else if (flag === "--url") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            pushTarget(options, providedFlags, { url: parsed.value });
            index = parsed.nextIndex;
        } else if (flag === "--file") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            pushTarget(options, providedFlags, { file: parsed.value });
            index = parsed.nextIndex;
        } else if (flag === "--config") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.configPath = parsed.value;
            index = parsed.nextIndex;
        } else if (flag === "--no-config") {
            options.noConfig = true;
        } else if (flag === "--preset") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            const presetKey = parsed.value.trim().toLowerCase();
            if (!PROBE_PRESETS[presetKey]) {
                throw new Error(
                    `Invalid preset "${parsed.value}". Valid presets: ${Object.keys(PROBE_PRESETS).join(", ")}.`
                );
            }
            options.preset = presetKey;
            providedFlags.add("preset");
            index = parsed.nextIndex;
        } else if (flag === "--viewports") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            const tokens = parsed.value.split(",").map((token) => token.trim()).filter(Boolean);
            if (tokens.length === 0) {
                throw new Error(`Invalid value "${parsed.value}" for --viewports. Provide at least one viewport.`);
            }
            options.viewports = tokens.map(parseViewportToken);
            providedFlags.add("viewports");
            index = parsed.nextIndex;
        } else if (flag === "--no-receipt") {
            options.noReceipt = true;
            providedFlags.add("noReceipt");
        } else if (flag === "--deep" || flag === "--probe-inputs") {
            const key = flag === "--deep" ? "deep" : "probeInputs";
            options[key] = true;
            providedFlags.add(key);
        } else if (flag === "--crawl") {
            options.crawl = true;
            providedFlags.add("crawl");
        } else if (flag === "--no-crawl") {
            options.crawl = false;
            providedFlags.add("crawl");
        } else if (flag === "--max-states") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.maxStates = parseNonNegativeInteger(parsed.value, flag);
            providedFlags.add("maxStates");
            index = parsed.nextIndex;
        } else if (flag === "--ready") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.readyExpression = parsed.value;
            providedFlags.add("readyExpression");
            index = parsed.nextIndex;
        } else if (flag === "--wait") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.waitMilliseconds = parseNonNegativeNumber(parsed.value, flag);
            providedFlags.add("waitMilliseconds");
            index = parsed.nextIndex;
        } else if (flag === "--screenshots") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.screenshotsDirectory = parsed.value;
            providedFlags.add("screenshotsDirectory");
            index = parsed.nextIndex;
        } else if (flag === "--out") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            explicitOutDirectory = parsed.value;
            index = parsed.nextIndex;
        } else if (flag === "--no-screenshots") {
            options.noScreenshots = true;
            providedFlags.add("noScreenshots");
        } else if (flag === "--proof") {
            if (inlineValue !== null && inlineValue !== undefined) {
                options.proofDirectory = inlineValue.trim() ? inlineValue : AUTO_PROOF_SENTINEL;
            } else {
                const nextArgument = argv[index + 1];
                const looksLikeFlagOrTarget =
                    nextArgument === undefined ||
                    nextArgument.startsWith("-") ||
                    /^https?:\/\//i.test(nextArgument) ||
                    /\.html?$/i.test(nextArgument);
                if (looksLikeFlagOrTarget) {
                    options.proofDirectory = AUTO_PROOF_SENTINEL;
                } else {
                    options.proofDirectory = nextArgument;
                    index += 1;
                }
            }
            providedFlags.add("proofDirectory");
        } else if (flag === "--themes") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            const themes = parsed.value
                .split(",")
                .map((token) => token.trim().toLowerCase())
                .filter(Boolean);
            if (themes.length === 0 || themes.some((item) => item !== "light" && item !== "dark")) {
                throw new Error(`Invalid value "${parsed.value}" for --themes. Expected light, dark, or light,dark.`);
            }
            options.themes = [...new Set(themes)];
            providedFlags.add("themes");
            index = parsed.nextIndex;
        } else if (flag === "--dpr") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            const dprValue = Number(parsed.value);
            if (!Number.isFinite(dprValue) || dprValue < 1 || dprValue > 3 || parsed.value.trim() === "") {
                throw new Error(`Invalid value "${parsed.value}" for --dpr. Expected a number between 1 and 3.`);
            }
            options.dpr = dprValue;
            providedFlags.add("dpr");
            index = parsed.nextIndex;
        } else if (flag === "--before") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.beforePath = parsed.value;
            providedFlags.add("beforePath");
            index = parsed.nextIndex;
        } else if (flag === "--strict-warnings") {
            options.strictWarnings = true;
            providedFlags.add("strictWarnings");
        } else if (flag === "--infer-design" || flag === "--no-infer-design") {
            options.inferDesign = flag === "--infer-design";
            providedFlags.add("inferDesign");
        } else if (flag === "--text-load" || flag === "--no-text-load") {
            options.textLoad = flag === "--text-load";
            providedFlags.add("textLoad");
        } else if (flag === "--slop-copy") {
            options.slopCopy = true;
            providedFlags.add("slopCopy");
        } else if (flag === "--no-slop-copy") {
            options.slopCopy = false;
            providedFlags.add("slopCopy");
        } else if (flag === "--a11y") {
            options.a11y = true;
            providedFlags.add("a11y");
        } else if (flag === "--no-a11y") {
            options.a11y = false;
            providedFlags.add("a11y");
        } else if (flag === "--stress") {
            options.stress = true;
            providedFlags.add("stress");
        } else if (flag === "--baseline") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.baselinePath = parsed.value;
            providedFlags.add("baselinePath");
            index = parsed.nextIndex;
        } else if (flag === "--save-baseline") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.saveBaselinePath = parsed.value;
            providedFlags.add("saveBaselinePath");
            index = parsed.nextIndex;
        } else if (flag === "--storage-state") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.storageStatePath = parsed.value;
            providedFlags.add("storageStatePath");
            index = parsed.nextIndex;
        } else if (flag === "--header") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            const { key, value } = parseHeaderOption(parsed.value);
            options.extraHTTPHeaders[key] = value;
            index = parsed.nextIndex;
        } else if (flag === "--sweep") {
            if (inlineValue !== null && inlineValue !== undefined) {
                const count = parseNonNegativeInteger(inlineValue, flag);
                if (count < 1) {
                    throw new Error(`Invalid value "${inlineValue}" for --sweep. Expected a positive integer.`);
                }
                options.sweep = count;
            } else {
                const nextArg = argv[index + 1];
                if (nextArg !== undefined && /^\d+$/.test(nextArg)) {
                    const count = parseNonNegativeInteger(nextArg, flag);
                    if (count < 1) {
                        throw new Error(`Invalid value "${nextArg}" for --sweep. Expected a positive integer.`);
                    }
                    options.sweep = count;
                    index += 1;
                } else {
                    options.sweep = 6;
                }
            }
            providedFlags.add("sweep");
        } else if (flag === "--serve") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.serve = parsed.value;
            providedFlags.add("serve");
            index = parsed.nextIndex;
        } else if (flag === "--serve-timeout") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            const timeoutMs = parseNonNegativeInteger(parsed.value, flag);
            if (timeoutMs < 1000) {
                throw new Error(`Invalid value "${parsed.value}" for --serve-timeout. Expected >= 1000 ms.`);
            }
            options.serveTimeout = timeoutMs;
            providedFlags.add("serveTimeout");
            index = parsed.nextIndex;
        } else if (flag === "--discover") {
            if (inlineValue !== null && inlineValue !== undefined) {
                const count = parseNonNegativeInteger(inlineValue, flag);
                if (count < 1) {
                    throw new Error(`Invalid value "${inlineValue}" for --discover. Expected a positive integer.`);
                }
                options.discover = count;
            } else {
                const nextArg = argv[index + 1];
                if (nextArg !== undefined && /^\d+$/.test(nextArg)) {
                    const count = parseNonNegativeInteger(nextArg, flag);
                    if (count < 1) {
                        throw new Error(`Invalid value "${nextArg}" for --discover. Expected a positive integer.`);
                    }
                    options.discover = count;
                    index += 1;
                } else {
                    options.discover = 10;
                }
            }
            providedFlags.add("discover");
        } else if (flag === "--project-dir") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.projectDir = parsed.value;
            providedFlags.add("projectDir");
            index = parsed.nextIndex;
        } else if (flag === "--no-pixel-contrast") {
            options.pixelContrast = false;
            providedFlags.add("pixelContrast");
        } else if (flag === "--vlm-handoff") {
            options.vlmHandoff = true;
            providedFlags.add("vlmHandoff");
        } else if (flag === "--ignore-rule") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            pushListTokens(options.ignoreRules, parsed.value);
            index = parsed.nextIndex;
        } else if (flag === "--ignore-url") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            pushListTokens(options.ignoreUrls, parsed.value);
            index = parsed.nextIndex;
        } else if (flag === "--format") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            const formatKey = parsed.value.trim().toLowerCase();
            if (!VALID_FORMATS.has(formatKey)) {
                throw new Error(`Invalid value "${parsed.value}" for --format. Expected text, agent, json, github, or sarif.`);
            }
            options.format = formatKey;
            options.asJson = formatKey === "json";
            providedFlags.add("format");
            index = parsed.nextIndex;
        } else if (flag === "--daemon") {
            options.daemon = true;
            providedFlags.add("daemon");
        } else if (flag === "--json") {
            options.format = "json";
            options.asJson = true;
            providedFlags.add("format");
        } else {
            const suggestion = suggestNearestFlag(flag);
            const hint = suggestion ? ` Did you mean "${suggestion}"?` : "";
            throw new Error(`Unknown argument "${argument}".${hint} Pass --help for usage.`);
        }
    }
    if (explicitOutDirectory) {
        if (providedFlags.has("proofDirectory")) {
            options.proofDirectory = explicitOutDirectory;
        } else {
            options.screenshotsDirectory = explicitOutDirectory;
            providedFlags.add("screenshotsDirectory");
        }
    }
    return { options, providedFlags };
}

export function parseArguments(argv) {
    const { options, providedFlags } = parseArgumentsInternal(argv);
    return mergeConfigWithCli({}, options, providedFlags);
}

export function resolveCliOptions(argv, cwd = process.cwd()) {
    const { options, providedFlags } = parseArgumentsInternal(argv);
    const configOptions = options.help || options.version || options.noConfig
        ? {}
        : (() => {
              const configPath = options.configPath || findConfigFile(cwd);
              return configPath ? loadConfigFile(configPath) : {};
          })();
    const merged = mergeConfigWithCli(configOptions, options, providedFlags);
    if (providedFlags.has("baselinePath") && merged.baselinePath) {
        merged.baselinePath = path.resolve(cwd, merged.baselinePath);
    }
    if (providedFlags.has("saveBaselinePath") && merged.saveBaselinePath) {
        merged.saveBaselinePath = path.resolve(cwd, merged.saveBaselinePath);
    }
    if (providedFlags.has("proofDirectory") && merged.proofDirectory) {
        merged.proofDirectory =
            merged.proofDirectory === AUTO_PROOF_SENTINEL
                ? path.join(os.tmpdir(), `loupe-proof-${Date.now()}`)
                : path.resolve(cwd, merged.proofDirectory);
    }
    if (providedFlags.has("storageStatePath") && merged.storageStatePath) {
        merged.storageStatePath = path.resolve(cwd, merged.storageStatePath);
    }
    if (providedFlags.has("beforePath") && merged.beforePath) {
        merged.beforePath = path.resolve(cwd, merged.beforePath);
    }
    if (providedFlags.has("projectDir") && merged.projectDir) {
        merged.projectDir = path.resolve(cwd, merged.projectDir);
    }
    return merged;
}

const TASTE_FLAGS = new Set([
    "--bank",
    "--win",
    "--lose",
    "--note",
    "--archetype",
    "--scope",
    "--tags",
    "--limit",
    "--variants",
    "--labels",
    "--out",
    "--title",
    "--json",
]);

function parseTasteFlags(args) {
    const parsed = { asJson: false, variants: [], labels: [], tags: [] };
    for (let index = 0; index < args.length; index += 1) {
        const argument = args[index];
        const { flag, inlineValue } = splitFlagAndValue(argument);
        if (!TASTE_FLAGS.has(flag)) {
            throw new Error(`Unknown taste argument "${argument}".`);
        }
        if (flag === "--json") {
            parsed.asJson = true;
            continue;
        }
        const readNext = () => {
            if (inlineValue !== null) {
                return inlineValue;
            }
            const nextValue = args[index + 1];
            if (nextValue === undefined || TASTE_FLAGS.has(splitFlagAndValue(nextValue).flag)) {
                throw new Error(`Missing value for ${flag}.`);
            }
            index += 1;
            return nextValue;
        };
        const value = readNext();
        if (flag === "--bank") parsed.bankDir = value;
        else if (flag === "--win") parsed.winPath = value;
        else if (flag === "--lose") parsed.losePath = value;
        else if (flag === "--note") parsed.note = value;
        else if (flag === "--archetype") parsed.archetype = value;
        else if (flag === "--scope") parsed.scope = value;
        else if (flag === "--tags") pushListTokens(parsed.tags, value);
        else if (flag === "--limit") parsed.limit = parseNonNegativeInteger(value, flag);
        else if (flag === "--variants") pushListTokens(parsed.variants, value);
        else if (flag === "--labels") pushListTokens(parsed.labels, value);
        else if (flag === "--out") parsed.outPath = value;
        else if (flag === "--title") parsed.title = value;
    }
    return parsed;
}

function handleTasteCommand(subcommand, restArgs) {
    const flags = parseTasteFlags(restArgs);
    if (subcommand === "init") {
        const result = initTasteBank(flags.bankDir);
        if (flags.asJson) {
            process.stdout.write(JSON.stringify(result, null, 2) + "\n");
        } else {
            process.stdout.write(`taste-bank ready: ${result.bankDir}\n`);
        }
        return;
    }
    if (subcommand === "add") {
        const entry = addTasteEntry({
            bankDir: flags.bankDir,
            winPath: flags.winPath,
            losePath: flags.losePath,
            note: flags.note,
            archetype: flags.archetype,
            scope: flags.scope,
            tags: flags.tags,
        });
        if (flags.asJson) {
            process.stdout.write(JSON.stringify(entry, null, 2) + "\n");
        } else {
            process.stdout.write(`added ${entry.id} (${entry.scope}/${entry.archetype}): ${entry.note}\n`);
        }
        return;
    }
    if (subcommand === "query") {
        const result = queryTasteBank({
            bankDir: flags.bankDir,
            archetype: flags.archetype,
            scope: flags.scope,
            limit: flags.limit || 3,
        });
        if (flags.asJson) {
            process.stdout.write(JSON.stringify(result, null, 2) + "\n");
            return;
        }
        if (result.entries.length === 0) {
            process.stdout.write(`taste-bank empty (${result.bankDir})\n`);
            return;
        }
        const lines = result.entries.map(
            (entry) => `[${entry.id}] ${entry.scope}/${entry.archetype} | win=${entry.winPath}${entry.losePath ? ` lose=${entry.losePath}` : ""} | ${entry.note}`
        );
        process.stdout.write(lines.join("\n") + "\n");
        return;
    }
    if (subcommand === "list") {
        const result = listTasteBank(flags.bankDir);
        if (flags.asJson) {
            process.stdout.write(JSON.stringify(result, null, 2) + "\n");
            return;
        }
        process.stdout.write(`taste-bank: ${result.total} entries in ${result.bankDir}\n`);
        for (const entry of result.entries) {
            process.stdout.write(`  - [${entry.id}] ${entry.scope}/${entry.archetype}: ${entry.note}\n`);
        }
        return;
    }
    if (subcommand === "review") {
        const result = buildVariantReviewHtml({
            variants: flags.variants,
            labels: flags.labels,
            outPath: flags.outPath,
            title: flags.title,
        });
        if (flags.asJson) {
            process.stdout.write(JSON.stringify(result, null, 2) + "\n");
        } else {
            process.stdout.write(`variant review ready (${result.count} variants): ${result.outPath}\n`);
        }
        return;
    }
    throw new Error(`Unknown taste subcommand "${subcommand || ""}". Use init, add, query, list, or review.`);
}

async function handleDaemonCommand(subcommand) {
    if (subcommand === "__serve") {
        await serveDaemon();
        return;
    }
    if (subcommand === "start") {
        const status = await startDaemon();
        process.stdout.write(`loupe daemon running (pid=${status.pid}, port=${status.port}, idleMs=${status.idleMs})\n`);
        return;
    }
    if (subcommand === "status") {
        const status = await getDaemonStatus();
        if (status.running) {
            process.stdout.write(`loupe daemon running (pid=${status.pid}, port=${status.port}, requests=${status.requests}, idleMs=${status.idleMs})\n`);
        } else {
            process.stdout.write("loupe daemon stopped\n");
            process.exitCode = 1;
        }
        return;
    }
    if (subcommand === "stop") {
        const result = await stopDaemon();
        process.stdout.write(result.stopped ? "loupe daemon stopped\n" : "loupe daemon was not running\n");
        return;
    }
    throw new Error(`Unknown daemon subcommand "${subcommand || ""}". Use start, status, or stop.`);
}

function renderSingleResult(result, format) {
    if (format === "json") {
        return JSON.stringify(result, null, 2) + "\n";
    }
    if (format === "agent") {
        return formatAgentSummary(result);
    }
    if (format === "github") {
        return formatGitHubSummary(result);
    }
    if (format === "sarif") {
        return formatSarifReport(result);
    }
    return formatSummary(result);
}

function renderBatchResult(batchResult, format) {
    if (format === "json") {
        return JSON.stringify(batchResult, null, 2) + "\n";
    }
    if (format === "agent") {
        return formatAgentBatchSummary(batchResult);
    }
    if (format === "github") {
        return formatGitHubBatchSummary(batchResult);
    }
    if (format === "sarif") {
        return formatSarifReport(batchResult);
    }
    return formatBatchSummary(batchResult);
}

async function handleStorybookCommand(restArgs) {
    let target = "";
    let filter = "";
    let limit = 20;
    const forwarded = [];
    for (let index = 0; index < restArgs.length; index += 1) {
        const arg = restArgs[index];
        const { flag, inlineValue } = splitFlagAndValue(arg);
        if (flag === "--filter") {
            const parsed = readOptionValue(restArgs, index, flag, inlineValue);
            filter = parsed.value;
            index = parsed.nextIndex;
        } else if (flag === "--limit") {
            const parsed = readOptionValue(restArgs, index, flag, inlineValue);
            limit = Math.max(1, parseNonNegativeInteger(parsed.value, flag));
            index = parsed.nextIndex;
        } else if (!arg.startsWith("-") && !target) {
            target = arg;
        } else {
            forwarded.push(arg);
        }
    }
    if (!target) {
        throw new Error("Pass a Storybook URL or built directory: loupe storybook <url-or-dir>.");
    }
    const probeOptions = resolveCliOptions(forwarded, process.cwd());
    const effectiveFormat = probeOptions.asJson ? "json" : probeOptions.format || "text";
    const result = await runStorybookProbe({ target, filter, limit, probeOptions });
    writeLastRunReceipt(result);
    process.stdout.write(renderBatchResult(result, effectiveFormat));
    process.exitCode = result.passed ? 0 : 1;
}

export async function runCli(argv) {
    let wroteProgress = false;
    let managedServer = null;
    try {
        if (argv[0] === "miss" || argv[0] === "rules") {
            const { ruleCommand, parseRuleCommand } = await import("./rules/commands.mjs");
            const result = await ruleCommand(parseRuleCommand(argv));
            process.stdout.write(JSON.stringify(result,null,2) + "\n");
            return;
        }
        if (argv[0] === "daemon") {
            await handleDaemonCommand(argv[1]);
            return;
        }
        if (argv[0] === "taste") {
            handleTasteCommand(argv[1], argv.slice(2));
            return;
        }
        if (argv[0] === "storybook") {
            await handleStorybookCommand(argv.slice(1));
            return;
        }
        if (argv[0] === "mcp") {
            await runMcpServer();
            return;
        }
        const options = resolveCliOptions(argv, process.cwd());
        options.projectDir ||= process.cwd();
        options.noReceipt ||= process.env.LOUPE_NO_RECEIPT === "1";
        if (options.help) {
            printUsage();
            return;
        }
        if (options.version) {
            process.stdout.write(`${PACKAGE_VERSION}\n`);
            return;
        }
        if (options.serve) {
            const initialUrl = options.targets?.[0]?.url || "";
            managedServer = await startManagedServer({
                command: options.serve,
                url: initialUrl,
                cwd: process.cwd(),
                timeoutMs: options.serveTimeout || 30000,
            });
            if (!options.targets || options.targets.length === 0) {
                options.targets = [{ url: managedServer.url }];
                options.url = managedServer.url;
            }
        }
        if (!options.targets || options.targets.length === 0) {
            throw new Error('Pass at least one <url-or-file>, --url, --file, --serve, or configure "targets" in .louperc.json.');
        }
        if (options.discover && options.targets.length > 0 && options.targets[0].url) {
            const maxRoutes = typeof options.discover === "number" ? options.discover : 10;
            const searchRoots = collectSearchRoots(process.cwd());
            const playwright = loadPlaywright(searchRoots);
            const discoverBrowser = await launchBrowser(playwright);
            try {
                const discovered = await discoverRoutes({
                    baseUrl: options.targets[0].url,
                    projectDir: options.projectDir || process.cwd(),
                    maxRoutes,
                    browser: discoverBrowser,
                    storageStatePath: options.storageStatePath || "",
                    extraHTTPHeaders: options.extraHTTPHeaders || {},
                });
                options.targets = discovered.routes.map((routeUrl) => ({ url: routeUrl }));
            } finally {
                await discoverBrowser.close();
            }
        }
        const useDaemon = (options.daemon || process.env.LOUPE_DAEMON === "1") && !options.serve;
        const effectiveFormat = options.asJson ? "json" : options.format || "text";
        const showProgress = effectiveFormat !== "json" && Boolean(process.stderr.isTTY);
        const onProgress = showProgress
            ? (message) => {
                  wroteProgress = true;
                  process.stderr.write(`\r\x1b[2K${message}`);
              }
            : null;
        if (options.targets.length === 1) {
            const singleTarget = options.targets[0];
            const payload = {
                ...options,
                url: singleTarget.url || "",
                file: singleTarget.file || "",
            };
            const result = useDaemon
                ? await runViaDaemon(payload, "/probe")
                : await runProbe({ ...payload, onProgress });
            if (wroteProgress) {
                process.stderr.write("\r\x1b[2K");
                wroteProgress = false;
            }
            if (!options.noReceipt) writeLastRunReceipt(result);
            process.stdout.write(renderSingleResult(result, effectiveFormat));
            process.exitCode = result.passed ? 0 : 1;
            return;
        }
        const batchResult = useDaemon
            ? await runViaDaemon({ targets: options.targets, options }, "/batch")
            : await runProbeBatch(options.targets, { ...options, onProgress });
        if (wroteProgress) {
            process.stderr.write("\r\x1b[2K");
            wroteProgress = false;
        }
        if (!options.noReceipt) writeLastRunReceipt(batchResult);
        process.stdout.write(renderBatchResult(batchResult, effectiveFormat));
        process.exitCode = batchResult.passed ? 0 : 1;
    } catch (error) {
        if (wroteProgress) {
            process.stderr.write("\r\x1b[2K");
        }
        process.stderr.write(`loupe error: ${error.message}\n`);
        process.exitCode = 2;
    } finally {
        if (managedServer) {
            managedServer.close();
        }
    }
}
