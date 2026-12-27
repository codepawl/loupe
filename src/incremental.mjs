// Runs in the document. Only independent sibling rows can be omitted.
// The surrounding UI and every row edited in this session stay in scope.
export function trackRows(selector) {
    const rows = [...document.querySelectorAll(selector)];
    const unsupported = (reason) => ({ read: () => ({ reason }), dispose() {} });
    const parent = rows[0]?.parentElement;
    if (!parent || rows.some(row => row.parentElement !== parent)) return unsupported("expected sibling rows");
    // Flatten plain mount wrappers without traversing the list twice.
    // Outside siblings stay in DOM order and are always inspected.
    const wrappers = new Set();
    for (let node = parent; node !== document.body; node = node.parentElement) {
        if (!node || !node.matches("div,section,main,article,ul,ol") || node.matches("[role],[tabindex],[hidden],[aria-hidden=true]")) {
            return unsupported("nontrivial list container");
        }
        const style = getComputedStyle(node);
        if (style.position === "fixed" || style.position === "sticky" || style.overflowY !== "visible" ||
            style.transform !== "none" || style.backgroundImage !== "none" || style.visibility !== "visible" ||
            style.opacity !== "1" || style.display === "none") return unsupported("dynamic list container");
        wrappers.add(node);
    }
    const flatten = node => wrappers.has(node) ? [...node.children].flatMap(flatten) : [node];
    const portalSelector = '[role="dialog"][aria-modal="true"],dialog[open]';
    const rowOf = node => {
        while (node && node.parentElement !== parent) node = node.parentElement;
        return node;
    };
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
                if (rule instanceof CSSKeyframesRule) {
                    rules.push({rule,keyframes:rule.cssText});
                    continue;
                }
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
    const roots = [...document.body.children].flatMap(flatten);
    const order = new Map(roots.map((root, i) => [root, i]));
    let nextOrder = order.get(rows.at(-1));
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
    let initial = signature();
    const initialSizes = new WeakMap();
    const initialControls = new WeakMap();
    function controls(members) {
        const counts = [0,0,0];
        for (const node of members) {
            if (node.matches('button,[role=button],[role=tab],input:not([type=hidden]),select,textarea,a[href]')) counts[0]++;
            if (node.matches('button,[role=button],[role=tab]')) counts[1]++;
            if (node.matches('a[href]')) counts[2]++;
        }
        return counts;
    }
    const removedControls = [0,0,0];
    const modified = new Set();
    const pending = new Set();
    let portal;
    let structureChanged = false;
    // The row guard already excludes :focus selectors, sticky/fixed rows
    // and custom Tab order. Only author styles can remove a native ring.
    const focusStyle = /(?:^|[;{\s])(?:outline(?:-[\w-]+)?|all|appearance)\s*:/i;
    let customFocus = rules.some(entry=>focusStyle.test(entry.css ?? entry.keyframes));
    let refreshFocus = false;
    let tail = false;
    const initialWords = new WeakMap();
    const words = node => node.innerText.trim().split(/\s+/).filter(Boolean).length;
    let removedWords = 0;
    let revision = 0;
    const structuralSelectors = rules.some(item=>/:(?:last|nth|only|first)-|[+~]/.test(item.selector || ""));
    let removed = 0;
    const forbidden = 'iframe,video,audio,img,canvas,svg,[contenteditable],[tabindex],style,script,link,[onfocus],[onblur],input[type=radio]';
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
        const members = nodes(root);
        if (row) {
            initialSizes.set(root,members.length);
            initialControls.set(root,controls(members));
            initialWords.set(root,words(root));
        }
        for (const node of members) {
            if (!customFocus && node.hasAttribute("style")) customFocus = focusStyle.test(node.style.cssText);
            const style = getComputedStyle(node);
            if (
                node.shadowRoot ||
                style.position === "fixed" ||
                style.position === "sticky" ||
                style.backgroundImage !== "none" ||
                (!row && (style.animationName !== "none" || style.transitionDuration !== "0s")) ||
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
    // Native edits and programmatic .value writes need not emit a mutation.
    const fields = new Map();
    const fieldSelector = "input,textarea,select";
    function indexFields(root) {
        for (const node of root.querySelectorAll(fieldSelector)) fields.set(node,[node.value,node.checked]);
    }
    indexFields(document);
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
    function lastHasTrailingContent() {
        return fixed.some(node=>order.get(node)>order.get(rows.at(-1)));
    }
    function record(records) {
        for (const change of records) {
            if (change.target === document.documentElement && change.attributeName === "tabindex" &&
                !change.target.hasAttribute("tabindex")) continue;
            // Only evict cached document queries whose membership can change.
            // CSS attribution uses a separate, live lookup below.
            if (change.type === "childList") {
                for (const node of [...change.addedNodes,...change.removedNodes]) {
                    if (node.nodeType !== 1) continue;
                    if (!customFocus && (node.hasAttribute("style") || node.querySelector("[style]"))) {
                        customFocus = [node,...node.querySelectorAll("[style]")].some(item=>focusStyle.test(item.style.cssText));
                    }
                    for (const query of selections.keys()) {
                        if (node.matches(query) || node.querySelector(query)) selections.delete(query);
                    }
                }
            } else if (change.type === "attributes" && !["class","style"].includes(change.attributeName)) {
                selections.clear();
            }
            const target = change.type === "characterData" ? change.target.parentElement : change.target;
            if (change.type === "attributes" && change.attributeName === "style" && !portal?.contains(target)) {
                if (!changes.has(target)) changes.set(target,change.oldValue || "");
                continue;
            }
            if (change.type === "childList" && target === document.body) {
                const added = change.addedNodes[0];
                if (!portal && change.addedNodes.length === 1 && !change.removedNodes.length && added.matches?.(portalSelector)) {
                    portal = added;
                    structureChanged = true;
                    continue;
                }
                if (portal && change.removedNodes.length === 1 && !change.addedNodes.length && change.removedNodes[0] === portal) {
                    portal = null;
                    structureChanged = true;
                    continue;
                }
            }
            if (change.type === "childList" && target === parent && !change.nextSibling && !lastHasTrailingContent()) {
                const added = change.addedNodes[0];
                const last = rows.at(-1);
                if (change.addedNodes.length === 1 && !change.removedNodes.length && added.matches?.(selector) && change.previousSibling === last) {
                    index.set(added,rows.length);
                    rows.push(added);
                    order.set(added,++nextOrder);
                    modified.add(added);
                    pending.add(added);
                    tail = structureChanged = true;
                    continue;
                }
                if (rows.length > 2 && change.removedNodes.length === 1 && !change.addedNodes.length && change.removedNodes[0] === last) {
                    rows.pop();
                    removed += initialSizes.get(last) || 0;
                    removedWords += initialWords.get(last) || 0;
                    initialSizes.delete(last);
                    initialControls.get(last)?.forEach((count,i)=>removedControls[i]+=count);
                    initialControls.delete(last);
                    initialWords.delete(last);
                    modified.delete(last);
                    pending.delete(last);
                    const position = visibleRoots.indexOf(last);
                    if (position >= 0) visibleRoots.splice(position,1);
                    index.delete(last);
                    bounds.delete(last);
                    order.delete(last);
                    tail = structureChanged = true;
                    continue;
                }
            }
            if (portal?.contains(target)) {
                revision++;
                if (change.type !== "attributes") structureChanged = true;
                continue;
            }
            if (change.type === "childList") {
                for (const node of change.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (node.matches(fieldSelector)) fields.set(node,[node.value,node.checked]);
                    indexFields(node);
                }
            }
            const row = rowOf(target);
            if (change.type === "attributes" && change.attributeName === "value" && target.matches("input") &&
                !rules.some(entry=>/\[\s*value\b/i.test(entry.selector))) {
                if (index.has(row)) pending.add(row);
                continue;
            }
            if (!index.has(row) || (change.type === "attributes" && change.attributeName !== "class")) {
                reason = "DOM or stylesheet structure changed";
                continue;
            }
            modified.add(row);
            pending.add(row);
            structureChanged = true;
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
    function read(baselineWords) {
        record(observer.takeRecords());
        if (reason) return { reason };
        const currentView = signature();
        if (tail) {
            if (initial.slice(0,initial.lastIndexOf("/")) !== currentView.slice(0,currentView.lastIndexOf("/"))) {
                return { reason:"viewport moved during list update" };
            }
            initial = currentView;
            tail = false;
        }
        if (initial !== currentView || document.fonts.status === "loading") {
            return { reason: "viewport, scroll extent or fonts changed" };
        }
        if (portal && (!portal.matches(portalSelector) || getComputedStyle(portal).position !== "fixed" ||
            !visible(portal) || portal.matches('[aria-hidden=true],[hidden]') || getComputedStyle(portal).visibility !== "visible" ||
            +getComputedStyle(portal).opacity === 0 || portal.querySelector(forbidden) || portal.querySelector(portalSelector))) {
            return { reason:"unsupported modal" };
        }
        for (const [field,last] of fields) {
            if (!field.isConnected) {
                fields.delete(field);
                continue;
            }
            if (last[0] !== field.value || last[1] !== field.checked || field === document.activeElement) {
                const row = rowOf(field);
                if (index.has(row)) {
                    modified.add(row);
                    pending.add(row);
                }
                last[0] = field.value;
                last[1] = field.checked;
            }
        }
        const changed = new Set(pending);
        if (structureChanged && structuralSelectors) return {reason:"structural selector"};
        if (structureChanged) revision++;
        if (structureChanged || portal || pending.size) proofs = new WeakMap();
        const frames = new Set();
        for (const animation of document.getAnimations()) {
            const target = animation.effect?.target;
            const row = target && rowOf(target);
            if (target && portal?.contains(target)) continue;
            if (!index.has(row) || animation.effect.pseudoElement) return { reason:"nonlocal animation" };
            frames.add(row);
            changed.add(row);
        }
        if (frames.size) proofs = new WeakMap();
        if (frames.size > 16) return { reason:"shared animation" };
        pending.clear();
        const current = sheets();
        let offset = 0;
        if (current.length !== original.length) return { reason: "stylesheets changed" };
        for (const [i, sheet] of current.entries()) {
            if (sheet !== original[i] || sheet.disabled || sheet.media.length) return { reason: "stylesheet replaced" };
            for (const rule of sheet.cssRules) {
                const entry = rules[offset++];
                if (entry?.keyframes) {
                    if (rule !== entry.rule || entry.keyframes !== rule.cssText) return { reason:"keyframes changed" };
                    continue;
                }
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
            if (!initialSizes.has(node)) continue;
            if (boxKey(node.getBoundingClientRect()) !== bounds.get(node)) return { reason: "list moved" };
        }
        const dirty = new Set();
        included.clear();
        for (const root of fixed) included.add(root);
        include(rows[0]);
        include(rows.at(-1));
        const active = new Set([...edited, ...ruleTargets, ...modified, ...frames]);
        if (active.size > 512) return { reason:"too many edited nodes" };
        for (const node of new Set([...changed, ...active])) {
            const root = rowOf(node) || fixed.find(item=>item.contains(node));
            if (!root || (!index.has(root) && !fixed.includes(root))) return { reason: "global change" };
            dirty.add(root);
            if (active.has(node)) include(root);
            if (!visible(node))
                return { reason: "visibility changed" };
        }
        let wordCount = baselineWords - removedWords;
        let elementDelta = -removed;
        const controlDelta = removedControls.map(count=>-count);
        for (const root of dirty) {
            if (!index.has(root)) continue;
            if (!bounds.has(root)) {
                const box = root.getBoundingClientRect();
                if (box.height < 24 || box.top < rows[index.get(root)-1].getBoundingClientRect().bottom) return { reason:"dependent new row" };
                bounds.set(root,boxKey(box));
                if (box.top < innerHeight && box.bottom > 0) visibleRoots.push(root);
            }
            const rect = root.getBoundingClientRect();
            if (boxKey(rect) !== bounds.get(root)) return { reason: "row moved or resized" };
            const members = nodes(root);
            if (modified.has(root)) {
                if (!root.matches(selector) || root.querySelector(forbidden) || root.querySelector(portalSelector)) return {reason:"unsupported row content"};
                const baseline = initialControls.get(root);
                controls(members).forEach((count,i)=>controlDelta[i]+=count-(baseline?.[i] || 0));
                wordCount += words(root) - (initialWords.get(root) || 0);
                elementDelta += members.length - (initialSizes.get(root) || 0);
            }
            for (const node of members) {
                if (modified.has(root) || frames.has(root)) {
                    const style = getComputedStyle(node);
                    if (style.visibility !== "visible" || +style.opacity === 0 || style.backgroundImage !== "none" ||
                        ["sticky","fixed"].includes(style.position) || node.matches('[hidden],[aria-hidden=true]')) return {reason:"dynamic visibility"};
                }
                const box = node.getBoundingClientRect();
                if (!visible(node) || box.top < rect.top || box.bottom > rect.bottom) {
                    return { reason: "row overflow" };
                }
            }
        }
        const bodyNodes = portal ? nodes(portal) : [...included].sort((a, b) => order.get(a) - order.get(b)).flatMap(nodes);
        // The app mount stays outside the row inspector. Walking its text
        // descendants would revisit the entire list for every local edit.
        if (bodyNodes.length > 512) return { reason: "working set exceeded 512 elements" };
        if (portal) wordCount += words(portal);
        // A class change can suppress a native outline without moving the control.
        // Keep probing after a structural edit until a fresh baseline is taken.
        if (customFocus && (structureChanged || changed.size || frames.size)) refreshFocus = true;
        structureChanged = false;
        return { bodyNodes, refreshFocus, visibleRoots:portal ? [portal] : visibleRoots, modal:Boolean(portal),
            revision, textWords:wordCount, elementDelta, controlDelta, changed: changed.size, styleKey, lookup, proofs };
    }
    return { read, dispose: () => observer.disconnect() };
}
