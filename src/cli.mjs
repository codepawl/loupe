import fs from "node:fs";
import { createDefaultOptions, parseViewportToken } from "./constants.mjs";
import { runProbe } from "./probe.mjs";
import { formatSummary } from "./report.mjs";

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
    "--viewports",
    "--no-crawl",
    "--max-states",
    "--ready",
    "--wait",
    "--screenshots",
    "--no-screenshots",
    "--strict-warnings",
    "--json",
]);

export function printUsage() {
    const usage = [
        "Usage:",
        "  loupe <url-or-file> [options]",
        "  loupe (--url <url> | --file <html-path>) [options]",
        "",
        "Examples:",
        "  npx @codepawlhq/loupe http://127.0.0.1:5173",
        "  loupe path/to/index.html --viewports desktop,mobile --no-screenshots",
        "",
        "Options:",
        "  --url <url>             Target HTTP(S) URL to probe",
        "  --file <html-path>      Local HTML file to serve and probe",
        "  --viewports <list>      Comma-separated WxH sizes or presets (default: desktop,mobile)",
        "                          Presets: desktop (1280x720), narrow (720x720), mobile (390x844)",
        "  --no-crawl              Inspect initial paint only; skip clicking interactive controls",
        "  --max-states <n>        Max interactive controls to click per viewport (default: 8)",
        "  --ready <js-expr>       JS expression to wait for before inspecting",
        "  --wait <ms>             Extra settle delay after load in ms (default: 0)",
        "  --screenshots <dir>     Output folder for annotated failure PNGs",
        "  --no-screenshots        Skip writing failure screenshots",
        "  --strict-warnings       Exit with code 1 on warnings as well as findings",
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

function assignTarget(options, value, sourceLabel) {
    if (options.url || options.file) {
        throw new Error(`Unexpected extra target "${value}" (${sourceLabel}). Pass only one URL or file.`);
    }
    if (/^https?:\/\//i.test(value)) {
        options.url = value;
    } else {
        options.file = value;
    }
}

export function parseArguments(argv) {
    const options = createDefaultOptions();
    delete options.browser;

    for (let index = 0; index < argv.length; index += 1) {
        const argument = argv[index];
        if (!argument.startsWith("-")) {
            assignTarget(options, argument, "positional argument");
            continue;
        }
        const { flag, inlineValue } = splitFlagAndValue(argument);
        if (flag === "--help" || flag === "-h") {
            options.help = true;
        } else if (flag === "--version" || flag === "-v") {
            options.version = true;
        } else if (flag === "--url") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            if (options.url || options.file) {
                throw new Error(`Target already set. Remove duplicate "${flag}".`);
            }
            options.url = parsed.value;
            index = parsed.nextIndex;
        } else if (flag === "--file") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            if (options.url || options.file) {
                throw new Error(`Target already set. Remove duplicate "${flag}".`);
            }
            options.file = parsed.value;
            index = parsed.nextIndex;
        } else if (flag === "--viewports") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            const tokens = parsed.value.split(",").map((token) => token.trim()).filter(Boolean);
            if (tokens.length === 0) {
                throw new Error(`Invalid value "${parsed.value}" for --viewports. Provide at least one viewport.`);
            }
            options.viewports = tokens.map(parseViewportToken);
            index = parsed.nextIndex;
        } else if (flag === "--no-crawl") {
            options.crawl = false;
        } else if (flag === "--max-states") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.maxStates = parseNonNegativeInteger(parsed.value, flag);
            index = parsed.nextIndex;
        } else if (flag === "--ready") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.readyExpression = parsed.value;
            index = parsed.nextIndex;
        } else if (flag === "--wait") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.waitMilliseconds = parseNonNegativeNumber(parsed.value, flag);
            index = parsed.nextIndex;
        } else if (flag === "--screenshots") {
            const parsed = readOptionValue(argv, index, flag, inlineValue);
            options.screenshotsDirectory = parsed.value;
            index = parsed.nextIndex;
        } else if (flag === "--no-screenshots") {
            options.noScreenshots = true;
        } else if (flag === "--strict-warnings") {
            options.strictWarnings = true;
        } else if (flag === "--json") {
            options.asJson = true;
        } else {
            throw new Error(`Unknown argument "${argument}". Pass --help for usage.`);
        }
    }
    return options;
}

export async function runCli(argv) {
    let wroteProgress = false;
    try {
        const options = parseArguments(argv);
        if (options.help) {
            printUsage();
            return;
        }
        if (options.version) {
            process.stdout.write(`${PACKAGE_VERSION}\n`);
            return;
        }
        const showProgress = !options.asJson && Boolean(process.stderr.isTTY);
        const onProgress = showProgress
            ? (message) => {
                  wroteProgress = true;
                  process.stderr.write(`\r\x1b[2K${message}`);
              }
            : null;
        const result = await runProbe({ ...options, onProgress });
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
    } catch (error) {
        if (wroteProgress) {
            process.stderr.write("\r\x1b[2K");
        }
        process.stderr.write(`loupe error: ${error.message}\n`);
        process.exitCode = 2;
    }
}
