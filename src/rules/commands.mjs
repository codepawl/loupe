import path from "node:path";
import { launchBrowser, loadPlaywright } from "../browser.mjs";
import { startMiss, finishMiss, exportMiss, manageRules } from "./miss.mjs";

export async function ruleCommand(options, cwd = process.cwd()) {
    const {action, id, template, group} = options;
    const projectDir = path.resolve(cwd,options.projectDir || ".");
    const args = { projectDir, template, id, also:options.also };
    if (group === "rules") return manageRules({...args, action});
    if (action === "export") return exportMiss(args);
    if (!["start","finish"].includes(action)) throw Error("Expected miss start, finish or export");
    const url = new URL(options.url);
    if (!["http:","https:"].includes(url.protocol)) throw Error("Expected an HTTP page");
    const browser = await launchBrowser(loadPlaywright([cwd,process.cwd()]));
    try {
        const width = Number(options.width || 1280);
        const height = Number(options.height || 720);
        if (![width,height].every(size=>Number.isInteger(size) && size >= 100 && size <= 4096)) throw Error("Invalid viewport");
        const page = await browser.newPage({
            viewport:{width,height},
            ...(options.storageStatePath ? {storageState:path.resolve(cwd,options.storageStatePath)} : {}),
        });
        await page.goto(url.href,{waitUntil:"load",timeout:20000});
        await page.evaluate(()=>document.fonts.ready.then(()=>true));
        await page.waitForTimeout(300);
        if (action === "start") return await startMiss(page,{ ...args, recent: options.recent === true, crops: options.crops !== false });
        return await finishMiss(page,args);
    } finally {
        await browser.close();
    }
}

export function parseRuleCommand([group,action,...tokens]) {
    const options = {group,action};
    if (group === "rules") {
        if (action !== "list") options.template = tokens.shift();
    }
    else if (action !== "start") options.id = tokens.shift();
    if (group === "miss" && action !== "export") options.url = tokens.shift();
    const keys = new Map([["--project-dir","projectDir"],["--storage-state","storageStatePath"],
        ["--width","width"],["--height","height"],["--template","template"],["--also","also"]]);
    while (tokens.length) {
        const flag = tokens.shift();
        if (flag === "--recent") options.recent = true;
        else if (flag === "--no-crops") options.crops = false;
        else if (keys.has(flag) && tokens.length) options[keys.get(flag)] = tokens.shift();
        else throw Error("Unknown or incomplete option " + flag);
    }
    return options;
}
