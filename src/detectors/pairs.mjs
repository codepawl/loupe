// Return candidate indices in DOM order. A null result selects the original
// exhaustive loops, including when a pathological stack exceeds the pair cap.
export function createPairSearch(search, encodedModule, mode = "auto") {
    let wasm;
    return (items, spacing) => {
        if (mode === "baseline" || (mode === "auto" && items.length < 48)) return null;
        if (mode === "rust" || (mode === "auto" && items.length >= 768)) {
            try {
                if (wasm === undefined) {
                    const bytes = Uint8Array.from(atob(encodedModule), character => character.charCodeAt(0));
                    wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
                }
                if (wasm) return search(items, spacing, wasm);
            } catch (error) {
                // A site can prohibit WebAssembly. Never relax its CSP.
                if (mode === "rust") throw error;
                wasm = null;
            }
        }
        return search(items, spacing);
    };
}

export function candidates(items, spacing, wasm) {
    const rows = Array.from({length: items.length}, () => []);
    const emit = (first, second) => rows[first].push(second);
    if (wasm) {
        const address = wasm.input(items.length);
        const data = new Float64Array(wasm.memory.buffer, address, items.length * 4);
        for (let i = 0; i < items.length; i++) {
            const {left, top, right, bottom, width, height} = items[i].box;
            data[i*4] = spacing ? left + width/2 : left;
            data[i*4+1] = spacing ? top + height/2 : top;
            data[i*4+2] = right;
            data[i*4+3] = bottom;
        }
        const count = wasm.sweep(spacing ? 1 : 0);
        if (count < 0) return null;
        const pairs = new Uint32Array(wasm.memory.buffer, wasm.output(), count * 2);
        for (let k = 0; k < pairs.length; k += 2) emit(pairs[k], pairs[k+1]);
        return rows;
    }
    const order = items.map(({box}, index) => ({
        index,
        x: spacing ? box.left + box.width / 2 : box.left,
        y: spacing ? box.top + box.height / 2 : box.top,
        right: box.right,
        bottom: box.bottom,
    })).sort((a,b) => a.y - b.y);
    let count = 0;
    for (let i = 0; i < order.length; i++) {
        const a = order[i];
        for (let j = i+1; j < order.length; j++) {
            const b = order[j];
            if (spacing) {
                if (b.y - a.y >= 24) break;
                if (Math.abs(a.x - b.x) >= 24) continue;
            } else {
                if (a.bottom - b.y <= 3) break;
                if (Math.min(a.right,b.right) - Math.max(a.x,b.x) <= 3) continue;
            }
            if (++count > 262144) return null;
            emit(Math.min(a.index,b.index), Math.max(a.index,b.index));
        }
    }
    for (const row of rows) if (row.length > 1) row.sort((a,b) => a-b);
    return rows;
}
