import fs from "node:fs";
import { findConfigFile, loadConfigFile, mergeConfigWithCli } from "./config.mjs";
import { PROBE_PRESETS, createDefaultOptions, parseViewportToken } from "./constants.mjs";
import { runProbe, runProbeBatch } from "./probe.mjs";
import { formatBatchSummary, formatSummary } from "./report.mjs";

const PACKAGE_VERSION = JSON.parse(
    fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")
).version;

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
    "--no-crawl",
    "--max-states",
    "--ready",
    "--wait",
    "--screenshots",
    "--no-screenshots",
    "--strict-warnings",
    "--ignore-rule",
    "--ignore-url",
    "--json",
]);

export function printUsage() {
    const usage = [
        "Usage:",
        "  loupe <url-or-file>... [options]",
        "  loupe (--url <url> | --file <html-path>)... [options]",
        "",
        "Examples:",
        "  npx @codepawlhq/loupe http://127.0.0.1:5173",
        "  loupe https://codepawl.com https://an.codepawl.com --no-screenshots",
        "  loupe --preset app --ignore-rule orphan-wrap",
        "",
        "Options:",
        "  --url <url>             Target HTTP(S) URL to probe (repeatable)",
        "  --file <html-path>      Local HTML file to serve and probe (repeatable)",
        "  --config <path>         Path to .louperc.json config file",
        "  --no-config             Skip loading .louperc.json",
        "  --preset <name>         Preset: default, app, landing, strict",
        "  --viewports <list>      Comma-separated WxH sizes or presets (default: desktop,mobile)",
        "                          Presets: desktop (1280x720), narrow (720x720), mobile (390x844)",
        "  --no-crawl              Inspect initial paint only; skip clicking interactive controls",
        "  --max-states <n>        Max interactive controls to click per viewport (default: 8)",
        "  --ready <js-expr>       JS expression to wait for before inspecting",
        "  --wait <ms>             Extra settle delay after Smart Settle in ms (default: 0)",
        "  --screenshots <dir>     Output folder for annotated failure PNGs",
        "  --no-screenshots        Skip writing failure screenshots",
        "  --strict-warnings       Exit with code 1 on warnings as well as findings",
        "  --ignore-rule <list>    Comma-separated rule IDs to ignore (repeatable)",
        "  --ignore-url <list>     Comma-separated URL substrings/wildcards to ignore (repeatable)",
        "  --json                  Print full JSON report to stdout",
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
        } else if (flag === "--no-screenshots") {
            options.noScreenshots = true;
            providedFlags.add("noScreenshots");
        } else if (flag === "--strict-warnings") {
            options.strictWarnings = true;
            providedFlags.add("strictWarnings");
        } else if (flag === "--ignore-rule") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            pushListTokens(options.ignoreRules, parsed.value);
            index = parsed.nextIndex;
        } else if (flag === "--ignore-url") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            pushListTokens(options.ignoreUrls, parsed.value);
            index = parsed.nextIndex;
        } else if (flag === "--json") {
            options.asJson = true;
        } else {
            throw new Error(`Unknown argument "${argument}". Pass --help for usage.`);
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
    if (options.help || options.version || options.noConfig) {
        return mergeConfigWithCli({}, options, providedFlags);
    }
    const configPath = options.configPath || findConfigFile(cwd);
    const configOptions = configPath ? loadConfigFile(configPath) : {};
    return mergeConfigWithCli(configOptions, options, providedFlags);
}

export async function runCli(argv) {
    let wroteProgress = false;
    try {
        const options = resolveCliOptions(argv, process.cwd());
        if (options.help) {
            printUsage();
            return;
        }
        if (options.version) {
            process.stdout.write(`${PACKAGE_VERSION}\n`);
            return;
        }
        if (!options.targets || options.targets.length === 0) {
            throw new Error('Pass at least one <url-or-file>, --url, --file, or configure "targets" in .louperc.json.');
        }
        const showProgress = !options.asJson && Boolean(process.stderr.isTTY);
        const onProgress = showProgress
            ? (message) => {
                  wroteProgress = true;
                  process.stderr.write(`\r\x1b[2K${message}`);
              }
            : null;
        if (options.targets.length === 1) {
            const singleTarget = options.targets[0];
            const result = await runProbe({
                ...options,
                url: singleTarget.url || "",
                file: singleTarget.file || "",
                onProgress,
            });
            if (wroteProgress) {
                process.stderr.write("\r\x1b[2K");
                wroteProgress = false;
            }
            if (options.asJson) {
                process.stdout.write(JSON.stringify(result, null, 2) + "\n");
            } else {
                process.stdout.write(formatSummary(result));
            }
            process.exitCode = result.passed ? 0 : 1;
            return;
        }
        const batchResult = await runProbeBatch(options.targets, { ...options, onProgress });
        if (wroteProgress) {
            process.stderr.write("\r\x1b[2K");
            wroteProgress = false;
        }
        if (options.asJson) {
            process.stdout.write(JSON.stringify(batchResult, null, 2) + "\n");
        } else {
            process.stdout.write(formatBatchSummary(batchResult));
        }
        process.exitCode = batchResult.passed ? 0 : 1;
    } catch (error) {
        if (wroteProgress) {
            process.stderr.write("\r\x1b[2K");
        }
        process.stderr.write(`loupe error: ${error.message}\n`);
        process.exitCode = 2;
    }
}
