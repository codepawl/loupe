import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { candidates, createPairSearch } from "../../src/detectors/pairs.mjs";
const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(process.argv[2]))).exports;
let seed = 357;
function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
}
for (let trial = 0; trial < 160; trial++) {
    const items = Array.from({ length: trial }, () => {
        const left = (random() - 0.3) * 240;
        const top = (random() - 0.3) * 800;
        const width = random() * 80;
        const height = random() * 88;
        return { box: { left, top, width, height, right: left + width, bottom: top + height } };
    });
    for (const spacing of [true, false]) {
        const pairs = candidates(items, spacing, wasm);
        assert.deepEqual(pairs, candidates(items, spacing));
        for (let i = 0; i < items.length; i++) {
            const first = items[i].box;
            for (let j = i + 1; j < items.length; j++) {
                const second = items[j].box;
                const intersects =
                    Math.min(first.right, second.right) - Math.max(first.left, second.left) > 3 &&
                    Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top) > 3;
                const crowded =
                    Math.hypot(
                        first.left + first.width / 2 - (second.left + second.width / 2),
                        first.top + first.height / 2 - (second.top + second.height / 2),
                    ) < 23.5;
                if (spacing ? crowded : intersects) assert.ok(pairs[i].includes(j));
            }
        }
    }
}
const stack = Array(730).fill({ box: { left: 0, top: 0, right: 60, bottom: 60, width: 60, height: 60 } });
assert.equal(candidates(stack, false, wasm), null);
assert.equal(candidates(stack, true), null);
const bytes = readFileSync(process.argv[2]).toString("base64");
const auto = createPairSearch(candidates, bytes);
const unavailable = createPairSearch(candidates, "invalid");
const controls = Array.from({ length: 800 }, (_, index) => ({
    box: { left: 0, top: index * 18, width: 30, height: 30, right: 30, bottom: index * 18 + 30 },
}));
for (const spacing of [false, true]) {
    assert.deepEqual(auto(controls, spacing), candidates(controls, spacing));
    assert.deepEqual(unavailable(controls, spacing), candidates(controls, spacing));
}
console.log("Both kernels passed 320 differential tests and dense overlap fallback.");
