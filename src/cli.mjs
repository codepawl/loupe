import { VIEWPORT_PRESETS } from "./constants.mjs";
import { runProbe } from "./probe.mjs";
import { formatSummary } from "./report.mjs";

export function printUsage() {
    process.stdout.write(
        "Usage: loupe (--url <url> | --file <html-path>) [--viewports 1280x720,390x844] [--no-crawl] [--max-states 8] [--ready <expr>] [--wait 400] [--screenshots <dir>] [--strict-warnings] [--json]\n"
    );
}

function parseViewportToken(token) {
    const cleaned = token.trim().toLowerCase();
    if (VIEWPORT_PRESETS[cleaned]) {
        return VIEWPORT_PRESETS[cleaned];
    }
    const match = /^(\d+)x(\d+)$/.exec(cleaned);
    if (!match) {
        throw new Error(`Invalid viewport "${token}". Use WxH (for example 1280x720) or preset (desktop, narrow, mobile).`);
    }
    const width = Number(match[1]);
    const height = Number(match[2]);
    return { name: `${width}x${height}`, width, height };
}

export function parseArguments(argv) {
    const options = {
        url: "",
        file: "",
        viewports: [VIEWPORT_PRESETS.desktop, VIEWPORT_PRESETS.mobile],
        crawl: true,
        maxStates: 8,
        readyExpression: "",
        waitMilliseconds: 400,
        screenshotsDirectory: "",
        strictWarnings: false,
        asJson: false,
        help: false,
    };

    for (let index = 0; index < argv.length; index += 1) {
        const argument = argv[index];
        if (argument === "--help" || argument === "-h") {
            options.help = true;
        } else if (argument === "--url") {
            options.url = argv[++index] || "";
        } else if (argument === "--file") {
            options.file = argv[++index] || "";
        } else if (argument === "--viewports") {
            const rawList = argv[++index] || "";
            options.viewports = rawList.split(",").filter(Boolean).map(parseViewportToken);
        } else if (argument === "--no-crawl") {
            options.crawl = false;
        } else if (argument === "--max-states") {
            options.maxStates = Math.max(0, Number(argv[++index] || "8"));
        } else if (argument === "--ready") {
            options.readyExpression = argv[++index] || "";
        } else if (argument === "--wait") {
            options.waitMilliseconds = Math.max(0, Number(argv[++index] || "400"));
        } else if (argument === "--screenshots") {
            options.screenshotsDirectory = argv[++index] || "";
        } else if (argument === "--strict-warnings") {
            options.strictWarnings = true;
        } else if (argument === "--json") {
            options.asJson = true;
        } else {
            throw new Error(`Unknown argument "${argument}". Pass --help for usage.`);
        }
    }
    return options;
}

export async function runCli(argv) {
    try {
        const options = parseArguments(argv);
        if (options.help) {
            printUsage();
            return;
        }
        const result = await runProbe(options);
        if (options.asJson) {
            process.stdout.write(JSON.stringify(result, null, 2) + "\n");
        } else {
            process.stdout.write(formatSummary(result));
        }
        process.exitCode = result.passed ? 0 : 1;
    } catch (error) {
        process.stderr.write(`loupe error: ${error.message}\n`);
        process.exitCode = 2;
    }
}
