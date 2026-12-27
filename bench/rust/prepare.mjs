import { readFileSync, writeFileSync, cpSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Use an isolated directory below the project so each variant resolves the same dependencies.
const project = fileURLToPath(new URL("../../", import.meta.url));
const work = resolve(process.argv[2]);
const directory = join(work, "loupe-bench");
mkdirSync(directory, { recursive: true });
for (const mode of ["baseline", "rust", "sweep", "auto"]) {
    const dest = join(directory, mode, "src");
    cpSync(join(project, "src"), dest, { recursive: true });
    const file = join(dest, "inspect.mjs");
    const code = readFileSync(file, "utf8");
    const marker = '", "auto");';
    if (code.split(marker).length !== 2) throw Error("Cannot locate the engine selector");
    writeFileSync(file, code.replace(marker, '", "' + mode + '");'));
}
console.log(directory);
