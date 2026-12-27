// Serialized into the page by inspect.mjs. Keep this synchronous so the
// browser never paints the trial stylesheet or dispatches a real click.
export function createHitTestProbe({ buildCssSelector, getStyle, isClearColor, evalOptions }) {
    const proofs = evalOptions?.scope?.proofs;
    let budget = 12;
    const interactive = 'button, a[href], input, textarea, select, label, [role="button"], [onclick], [contenteditable="true"]';

    function candidates(node, ancestor) {
        // Chromium reports a pseudo-element as its originating element.
        if (ancestor) {
            return ["::after", "::before"].filter((suffix) => {
                const style = getComputedStyle(node, suffix);
                return style.content !== "none" && style.content !== "normal" && style.pointerEvents !== "none";
            });
        }
        if (node.matches(interactive) || node.querySelector(interactive)) {
            return [];
        }
        const style = getStyle(node);
        const empty = !node.children.length && !node.textContent.trim() && isClearColor(style.backgroundColor)
            && style.backgroundImage === "none" && !node.matches("img, video, iframe, canvas, svg");
        return style.opacity === "0" || empty ? [""] : [];
    }

    function trial(selector, blocker, sample, reaches) {
        const sheet = new CSSStyleSheet();
        const rule = selector + " { pointer-events: none; }";
        sheet.insertRule(rule);
        const original = [...document.adoptedStyleSheets];
        const before = sample();
        if (before.some((hit) => !blocker.contains(hit) || reaches(hit))) return null;
        let during;
        try {
            document.adoptedStyleSheets = [...original, sheet];
            during = sample();
        } finally {
            document.adoptedStyleSheets = original;
        }
        const restored = sample();
        if (!during.every(reaches) || !restored.every((hit, i) => hit === before[i])) return null;
        return {
            selector,
            css: rule,
            samples: before.length,
            before: before.filter(reaches).length,
            during: during.filter(reaches).length,
            restored: restored.filter(reaches).length,
        };
    }

    return (control, blocker, points) => {
        if (budget <= 0 || !document.adoptedStyleSheets || !blocker.isConnected) return null;
        const suffixes = candidates(blocker, blocker.contains(control));
        if (!suffixes.length) return null;
        // Reject only a real CSS trial. Visible menus and ordinary ancestors
        // can be ruled out above without changing the document.
        if (evalOptions?.prepare) throw Error("live hit test required");
        const selector = buildCssSelector(blocker);
        if (!selector) return null;
        try {
            const matches = document.querySelectorAll(selector);
            if (matches.length !== 1 || matches[0] !== blocker) return null;
            const sample = () => points.map(([x, y]) => document.elementFromPoint(x, y));
            const reaches = (hit) => hit === control || control.contains(hit);
            // Reuse a successful static overlay trial only while the live hit
            // stack still places this control immediately below the same layer.
            const cached = proofs?.get(control);
            if (cached?.blocker === blocker && cached.proof.samples === points.length && cached.selector === selector && suffixes[0] === "" &&
                points.every(([x, y]) => {
                    const stack = document.elementsFromPoint(x, y);
                    return stack[0] === blocker && stack[1] && reaches(stack[1]);
                })) {
                budget--;
                return cached.proof;
            }
            for (const suffix of suffixes) {
                if (budget <= 0) break;
                budget -= 1;
                const evidence = trial(selector + suffix, blocker, sample, reaches);
                if (evidence) {
                    if (proofs && !suffix) proofs.set(control, { blocker, selector, proof: evidence });
                    return evidence;
                }
            }
        } catch {
            // An invalid selector or unsupported CSSOM must not suppress a normal finding.
        }
        return null;
    };
}
