// Runs in the document. Only static, independent sibling rows can be omitted.
// The surrounding UI and every row edited in this session stay in scope.
export function trackRows(selector) {
    const rows = [...document.querySelectorAll(selector)];
    const unsupported = (reason) => ({ read: () => ({ reason }), dispose() {} });
    if (!rows.length || rows.some((row) => row.parentElement !== document.body)) {
        return unsupported("expected rows directly under body");
    }
    if (
        document.querySelector(
            "iframe, video, audio, img, canvas, svg, dialog:modal, [aria-modal=true], [contenteditable], [tabindex]",
        )
    ) {
        return unsupported("dynamic content or custom focus order");
    }
    const allowed = new Set([
        "color",
        "background-color",
        "border-color",
        "border-top-color",
        "border-bottom-color",
        "border-left-color",
        "border-right-color",
        "pointer-events",
        "width",
        "height",
        "margin-left",
        "margin-right",
        "column-gap",
        "row-gap",
        "gap",
        "font-size",
    ]);
    const sheets = () => [...document.styleSheets, ...document.adoptedStyleSheets];
    const original = sheets();
    const rules = [];
    try {
        for (const sheet of original) {
            if (sheet.disabled || sheet.media.length) return unsupported("conditional stylesheet");
            for (const rule of sheet.cssRules) {
                if (!rule.selectorText || /:(has|focus|hover|active|visited)|\[\s*style\b|::(?!placeholder\b)|@/i.test(rule.cssText)) {
                    return unsupported("context-dependent stylesheet");
                }
                rules.push({ rule, selector: rule.selectorText, css: rule.style.cssText, original: rule.style.cssText });
            }
        }
    } catch {
        return unsupported("unreadable stylesheet");
    }
    const index = new Map(rows.map((row, i) => [row, i]));
    const roots = [...document.body.children];
    const order = new Map(roots.map((root, i) => [root, i]));
    const fixed = roots.filter((root) => !index.has(root));
    const included = new Set();
    const bounds = new Map();
    // Stable, independent rows cannot paint outside their vertical bounds.
    // Keep every visible row for local checks, even when it is untouched.
    const visibleRoots = [];
    const signature = () =>
        [
            innerWidth,
            innerHeight,
            scrollX,
            scrollY,
            devicePixelRatio,
            document.documentElement.scrollWidth,
            document.documentElement.scrollHeight,
        ].join("/");
    const initial = signature();
    const nodes = (root) => [root, ...root.querySelectorAll("*")];
    const boxKey = (box) => [box.x, box.y, box.width, box.height].join("/");
    const visible = (node) => {
        const box = node.getBoundingClientRect();
        return box.width > 1 && box.height > 1;
    };
    let lastBottom = -Infinity;
    for (const root of roots) {
        const row = index.has(root);
        const rect = root.getBoundingClientRect();
        if (!row || (rect.bottom > 0 && rect.top < innerHeight)) visibleRoots.push(root);
        if (row) {
            if (rect.height < 24 || rect.top < lastBottom) return unsupported("non-independent rows");
            lastBottom = rect.bottom;
            bounds.set(root, boxKey(rect));
        }
        for (const node of nodes(root)) {
            const style = getComputedStyle(node);
            if (
                node.shadowRoot ||
                style.position === "fixed" ||
                style.position === "sticky" ||
                style.backgroundImage !== "none" ||
                style.animationName !== "none" ||
                style.transitionDuration !== "0s" ||
                node.hasAttribute("onfocus")
            ) {
                return unsupported("dynamic paint or positioning");
            }
            if (row) {
                const box = node.getBoundingClientRect();
                if (
                    box.top < rect.top ||
                    box.bottom > rect.bottom ||
                    !visible(node) ||
                    style.visibility !== "visible" ||
                    style.opacity === "0" ||
                    node.matches("[hidden],[aria-hidden=true]")
                ) {
                    return unsupported("row contents extend outside their row or are hidden");
                }
            }
        }
    }
    const include = (root) => {
        const i = index.get(root);
        if (i === undefined) return;
        for (const neighbor of rows.slice(Math.max(0, i - 1), i + 2)) included.add(neighbor);
    };
    const initialInline = new WeakMap();
    const edited = new Set();
    const ruleTargets = new Set();
    let proofs = new WeakMap();
    const changes = new Map();
    let reason = "";
    // Only the rules affecting this selector can change its CSS attribution.
    // Restoring the original declarations can reuse the baseline attribution.
    const declarations = new WeakMap();
    const styleKey = node => {
        const entries = declarations.get(node);
        return entries?.size ? [...entries] : null;
    };
    function record(records) {
        for (const change of records) {
            if (change.type !== "attributes" || change.attributeName !== "style") {
                reason = "DOM or stylesheet structure changed";
            } else if (!changes.has(change.target)) {
                changes.set(change.target, change.oldValue || "");
            }
        }
    }
    const observer = new MutationObserver(record);
    observer.observe(document, {
        attributes: true,
        attributeOldValue: true,
        childList: true,
        characterData: true,
        subtree: true,
    });
    const scratch = document.createElement("span").style;
    function supported(previous, current) {
        scratch.cssText = previous;
        for (const key of new Set([...scratch, ...current])) {
            if (
                scratch.getPropertyValue(key) === current.getPropertyValue(key) &&
                scratch.getPropertyPriority(key) === current.getPropertyPriority(key)
            )
                continue;
            if (!allowed.has(key)) return false;
        }
        return true;
    }
    // Selector membership is stable until a structural mutation. Only the
    // detector's static selectors use this cache (never selectors on style).
    const selections = new Map();
    const lookup = (selector) => {
        if (!selections.has(selector)) selections.set(selector, document.querySelectorAll(selector));
        return selections.get(selector);
    };
    function read() {
        record(observer.takeRecords());
        if (reason) return { reason };
        if (initial !== signature() || document.getAnimations().length || document.fonts.status === "loading") {
            return { reason: "viewport, scroll extent or animation changed" };
        }
        const changed = new Set();
        const current = sheets();
        let offset = 0;
        if (current.length !== original.length) return { reason: "stylesheets changed" };
        for (const [i, sheet] of current.entries()) {
            if (sheet !== original[i] || sheet.disabled || sheet.media.length) return { reason: "stylesheet replaced" };
            for (const rule of sheet.cssRules) {
                const entry = rules[offset++];
                if (rule !== entry?.rule || rule.selectorText !== entry.selector) return { reason: "rule changed" };
                if (entry.css === rule.style.cssText) continue;
                if (!supported(entry.css, rule.style)) return { reason: "untracked CSS property" };
                if (
                    scratch.pointerEvents !== rule.style.pointerEvents ||
                    scratch.getPropertyPriority("pointer-events") !== rule.style.getPropertyPriority("pointer-events")
                ) {
                    proofs = new WeakMap();
                }
                entry.css = rule.style.cssText;
                const selector = entry.selector.replace(/::placeholder\b/gi, "");
                if (!selector || /(?:^|[\s,>+~])::placeholder/i.test(entry.selector)) {
                    return { reason: "shared placeholder rule" };
                }
                const matches = document.querySelectorAll(selector);
                if (matches.length > 16) return { reason: "shared CSS rule" };
                for (const node of matches) {
                    let entries = declarations.get(node);
                    if (!entries) {
                        entries = new Map();
                        declarations.set(node, entries);
                    }
                    if (entry.css === entry.original) entries.delete(offset);
                    else entries.set(offset, entry.css);
                    if (entries.size) ruleTargets.add(node);
                    else ruleTargets.delete(node);
                    changed.add(node);
                }
            }
        }
        if (offset !== rules.length) return { reason: "rule removed" };
        for (const [node, previous] of changes) {
            if (!node.style || !supported(previous, node.style)) return { reason: "untracked CSS property" };
            if (!initialInline.has(node)) initialInline.set(node, scratch.cssText);
            if (node.style.cssText === initialInline.get(node)) edited.delete(node);
            else edited.add(node);
            if (
                scratch.pointerEvents !== node.style.pointerEvents ||
                scratch.getPropertyPriority("pointer-events") !== node.style.getPropertyPriority("pointer-events")
            ) {
                proofs = new WeakMap();
            }
            changed.add(node);
        }
        changes.clear();
        // Outside content can move the entire stack without changing scroll height.
        for (const node of [rows[0], rows.at(-1)]) {
            if (boxKey(node.getBoundingClientRect()) !== bounds.get(node)) return { reason: "list moved" };
        }
        const dirty = new Set();
        included.clear();
        for (const root of fixed) included.add(root);
        include(rows[0]);
        include(rows.at(-1));
        const active = new Set([...edited, ...ruleTargets]);
        for (const node of new Set([...changed, ...active])) {
            let root = node;
            while (root && root.parentElement !== document.body) root = root.parentElement;
            if (!root) return { reason: "global change" };
            dirty.add(root);
            if (active.has(node)) include(root);
            if (!visible(node) || getComputedStyle(node).transitionDuration !== "0s")
                return { reason: "visibility changed" };
        }
        for (const root of dirty) {
            if (!bounds.has(root)) continue;
            const rect = root.getBoundingClientRect();
            if (boxKey(rect) !== bounds.get(root)) return { reason: "row moved or resized" };
            for (const node of nodes(root)) {
                const box = node.getBoundingClientRect();
                if (!visible(node) || box.top < rect.top || box.bottom > rect.bottom) {
                    return { reason: "row overflow" };
                }
            }
        }
        const bodyNodes = [...included].sort((a, b) => order.get(a) - order.get(b)).flatMap(nodes);
        if (bodyNodes.length > 512) return { reason: "working set exceeded 512 elements" };
        return { bodyNodes, visibleRoots, changed: changed.size, styleKey, lookup, proofs };
    }
    return { read, dispose: () => observer.disconnect() };
}
