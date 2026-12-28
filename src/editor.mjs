// Lives inside one document handle. No field values leave the browser.
export function trackEditor(selector) {
    const editing = () => {
        const node = document.activeElement;
        return node?.isContentEditable || node?.matches("textarea,input:is(:not([type]),[type=text],[type=search],[type=tel],[type=url],[type=password],[type=email],[type=number])");
    };
    if (!editing() || !document.querySelector(selector) || document.body.getElementsByTagName("*").length > 2500) return null;
    const memo = {styles:new WeakMap()};
    // A selector-sensitive stylesheet can restyle a distant sibling on a value edit.
    let valueSensitive = true;
    let styleSensitive = true;
    let placeholderSensitive = true;
    const dirty = new Set();
    const ids = new WeakMap();
    let serial = 0;
    const identity = node => {
        if (!ids.has(node)) ids.set(node,++serial);
        return ids.get(node);
    };
    const invalidate = () => { memo.core = null; };
    document.addEventListener("scroll",invalidate,true);
    const attributes = new Map();
    let previous;
    let active;
    let pixels;
    let fields = new Map();
    let prepare;
    let timeout;
    let idle;
    let generation = 0;
    let preparationMs = 0;
    let preparedChanges = 0;
    function cancel() {
        generation++;
        clearTimeout(timeout);
        if (idle !== undefined) cancelIdleCallback(idle);
        idle = undefined;
    }
    function schedule() {
        if (!prepare || !editing() || document.hidden) return;
        cancel();
        let task;
        const current = generation;
        let retries = 0;
        function advance(deadline) {
            if (current !== generation) return;
            idle = undefined;
            if (!editing() || document.hidden || document.body.getElementsByTagName("*").length > 2500) return;
            const start = performance.now();
            try {
                if (!task) {
                    if (document.querySelector("canvas")) return;
                    if (document.getAnimations().some(a=>a.playState==="running")) {
                        if (++retries < 3) timeout = setTimeout(begin,55);
                        return;
                    }
                    const state = read(true);
                    if (state.reason || memo.core) return;
                    task = prepare(state);
                }
                // Publish only a complete snapshot. A foreground scan or a
                // mutation cancels unfinished work between detector passes.
                do {
                    if (task.next().done) return;
                } while (deadline?.timeRemaining() > 12 && performance.now()-start < 9);
                // Short idle deadlines can starve subsequent passes. Keep
                // them behind input and rendering, one task at a time.
                if (window.scheduler?.postTask) {
                    window.scheduler.postTask(()=>advance(),{priority:"background"}).catch(()=>{});
                } else begin();
            } catch {
                // A probe that needs to modify the page must run on demand.
                invalidate();
            } finally {
                preparationMs += performance.now()-start;
            }
        }
        function begin() {
            idle = requestIdleCallback(advance,{timeout:50});
        }
        // Large result lists often render a pending state before replacing
        // the rows. Coalesce those updates. A scan never waits for the timer.
        timeout = setTimeout(begin,document.body.getElementsByTagName("*").length > 600 ? 380 : 145);
    }
    const record = changes => {
        for (const change of changes) {
            const node = change.target;
            if (change.type === "attributes") {
                const key = change.attributeName;
                if (key === "data-loupe-pixel-id") continue;
                if (!attributes.has(node)) attributes.set(node,new Map());
                const values = attributes.get(node);
                if (!values.has(key)) values.set(key,change.oldValue);
            } else if (![...change.addedNodes,...change.removedNodes].every(item =>
                item.matches?.("style[data-loupe-pixel-probe]")) || change.type === "characterData") dirty.add(node);
        }
    };
    const observer = new MutationObserver(changes=>{
        const start = performance.now();
        record(changes);
        if (dirty.size || attributes.size) schedule();
        if (prepare) preparationMs += performance.now()-start;
    });
    observer.observe(document,{attributes:true,attributeOldValue:true,characterData:true,childList:true,subtree:true});
    const box = rect => [rect.x,rect.y,rect.width,rect.height];
    const paint = node => {
        const style = getComputedStyle(node);
        return [style.color,style.background,style.opacity,style.visibility,style.display,style.font,style.letterSpacing,style.transform,
            style.boxShadow,style.textShadow,style.filter,style.backdropFilter,style.clipPath,style.mixBlendMode,style.zIndex,style.pointerEvents,
            style.border,style.padding,style.overflow,style.position,style.textAlign,style.lineHeight,style.textDecoration];
    };
    // CSSOM edits do not emit DOM mutations. Compare the live declarations
    // without serializing every stylesheet into one string on every keystroke.
    const declarations = [];
    const media = new Map();
    let contrastSelectors;
    // Prove a missing author rule locally before asking Chrome for the
    // entire matched-style tree again. An unknown cascade needs CDP.
    function hasContrastStyle(style) {
        return style.color || style.background || style.backgroundColor || style.opacity;
    }
    function inheritedContrast(selector) {
        if (!contrastSelectors || !selector) return false;
        try {
            const element = document.querySelector(selector);
            return Boolean(element?.style && !hasContrastStyle(element.style) &&
                (!contrastSelectors.length || !element.matches(contrastSelectors.join(","))));
        } catch {
            return false;
        }
    }
    function watchMedia(query) {
        if (query && !media.has(query)) media.set(query,matchMedia(query));
    }
    function watchRules(rules) {
        for (const rule of rules) {
            watchMedia(rule.media?.mediaText);
            if (rule instanceof CSSImportRule || rule instanceof CSSStyleRule && rule.cssRules?.length) {
                contrastSelectors = null;
            } else if (rule instanceof CSSStyleRule && hasContrastStyle(rule.style)) {
                contrastSelectors?.push(rule.selectorText);
            }
            if (rule.cssRules?.length) watchRules(rule.cssRules);
        }
    }
    function checkSheets() {
        let index = 0;
        let changed = false;
        const compare = value => {
            if (declarations[index] !== value) {
                declarations[index] = value;
                changed = true;
            }
            index++;
        };
        for (const sheet of [...document.styleSheets,...document.adoptedStyleSheets]) {
            compare(sheet);
            compare(sheet.disabled);
            compare(sheet.media.mediaText);
            try {
                const rules = sheet.cssRules;
                compare(rules.length);
                for (let i=0; i<rules.length; i++) compare(rules[i].cssText);
            } catch {
                compare("unreadable-sheet");
                compare(sheet.href);
            }
        }
        if (!changed && declarations.length === index) return;
        declarations.length = index;
        invalidate();
        const css = declarations.filter(value=>typeof value === "string").join("\n");
        media.clear();
        contrastSelectors = [];
        for (const sheet of [...document.styleSheets,...document.adoptedStyleSheets]) {
            watchMedia(sheet.media.mediaText);
            try {
                watchRules(sheet.cssRules);
            } catch {
                contrastSelectors = null;
                // Cross-origin stylesheets hide their conditions.
                for (const query of ["prefers-color-scheme: dark","prefers-reduced-motion: reduce",
                    "forced-colors: active","prefers-contrast: more","pointer: coarse","hover: hover","print"]) {
                    watchMedia(query === "print" ? query : "("+query+")");
                }
            }
        }
        placeholderSensitive = /:placeholder-shown|unreadable-sheet/i.test(css);
        valueSensitive = /\[\s*value\b/i.test(css);
        styleSensitive = /\[\s*style\b/i.test(css);
    }
    function read(background = false) {
        if (!background) cancel();
        if (!document.querySelector(selector)) return {reason:"editor scope removed"};
        if (!editing()) invalidate();
        record(observer.takeRecords());
        for (const [node,values] of attributes) {
            for (const [key,value] of values) {
                const current = node.getAttribute(key);
                if (current === value) continue;
                // Playwright can leave an empty style after restoring caret-color.
                if (key === "style" && !current && !value && !styleSensitive) continue;
                if (key !== "value" || !node.matches("input") || valueSensitive) invalidate();
                dirty.add(node);
            }
        }
        attributes.clear();
        checkSheets();
        const state = [innerWidth,innerHeight,scrollX,scrollY,devicePixelRatio,location.hash,
            document.fonts.status,document.fonts.size,document.documentElement.scrollHeight,document.documentElement.scrollWidth];
        for (const query of media.values()) state.push(query.matches);
        // Drawing into an existing canvas emits no mutation record.
        if (document.querySelector("canvas")) invalidate();
        const next = new Map();
        for (const node of document.querySelectorAll("input,textarea,select")) {
            const value = node.value;
            if (fields.get(node) !== value) dirty.add(node);
            next.set(node,value);
            state.push([node.checked,node.matches(":valid"),placeholderSensitive && node.matches(":placeholder-shown"),
                node.matches(":user-invalid"),node.matches(":user-valid"),node.matches(":in-range"),
                !value && !node.placeholder && Boolean(node.parentElement?.querySelector(':scope > button[aria-label]')),paint(node),box(node.getBoundingClientRect())]);
        }
        fields = next;
        for (const node of document.querySelectorAll("img")) state.push([node.complete,node.naturalWidth,node.currentSrc]);
        for (const selector of [":hover",":focus-visible",":active",":modal",":popover-open"]) {
            if (CSS.supports("selector("+selector+")")) state.push([...document.querySelectorAll(selector)].map(identity));
        }
        for (const animation of document.getAnimations()) {
            const node = animation.effect?.target;
            if (node) state.push([animation.playState,paint(node),box(node.getBoundingClientRect())]);
        }
        const stamp = JSON.stringify(state);
        const focus = document.activeElement;
        if (previous !== stamp || active !== focus || [...dirty].some(node=>!next.has(node))) {
            memo.core = null;
        }
        previous = stamp;
        active = focus;
        if (dirty.size && memo.core) memo.core.report = null;
        const changed = dirty.size + preparedChanges;
        dirty.clear();
        const elapsed = preparationMs;
        preparedChanges = background ? changed : 0;
        if (!background) preparationMs = 0;
        return {memo,changed,preparationMs:elapsed};
    }
    // Reuse captures independently of layout work. Include overlapping layers
    // even when pointer-events:none keeps them out of elementsFromPoint.
    function samePaint(collected) {
        const targets = collected.targets;
        if (!targets.length) {
            pixels = null;
            return false;
        }
        // Normalize vertical scrolling in document coordinates. Node can reuse only
        // measured scanlines, never estimate pixels newly exposed by scrolling.
        const offset = collected.offsetY;
        const absolute = targets.map(({rect,...target})=>({...target,left:rect.left,right:rect.right}));
        const layers = [absolute,collected.viewportWidth,collected.viewportHeight,devicePixelRatio,
            scrollX,document.fonts.status,document.fonts.size];
        const bottom = Math.max(...targets.map(target=>target.rect.bottom)) + 64;
        // An unchanged layout has the same candidates. Recheck their paint,
        // including generated content, instead of walking every offscreen row.
        const relevant = [];
        const core = memo.core;
        const candidates = core?.layers ?? document.querySelectorAll("*");
        for (const node of candidates) {
            const r = node.getBoundingClientRect();
            if (!r.width || !r.height || !targets.some(({rect:b})=>
                r.top < b.bottom+24 && r.bottom > b.top-24 && r.left < b.right+24 && r.right > b.left-24)) continue;
            relevant.push(node);
            const overlap = targets.some(({rect:b})=>r.top < b.bottom && r.bottom > b.top && r.left < b.right && r.right > b.left);
            // Sibling icons inside a blurred toolbar are painted after its backdrop.
            if (!overlap && node.matches("svg,img") && node.closest("header,nav") &&
                getComputedStyle(node).filter === "none" && getComputedStyle(node).boxShadow === "none") continue;
            if (node.matches("video,canvas,img,iframe,svg") || node.getAnimations().some(a=>a.playState==="running") ||
                /url\((?!["\']?data:image\/svg\+xml)/i.test(getComputedStyle(node).backgroundImage)) {
                pixels = null;
                return false;
            }
            let generated = false;
            for (const pseudo of ["::before","::after"]) {
                const style = getComputedStyle(node,pseudo);
                if (style.content !== "none" && style.content !== "normal") {
                    generated = true;
                    layers.push([style.content,style.background,style.color,style.opacity,style.transform,style.position,
                        style.inset,style.width,style.height,style.boxShadow]);
                }
            }
            // Changes to the far edge of a plain wrapper do not alter toolbar pixels.
            const bounds = box(r);
            bounds[1] += offset;
            const layer = getComputedStyle(node);
            if (layer.backgroundAttachment.includes("fixed") || layer.backdropFilter !== "none" ||
                layer.position === "fixed" || layer.position === "sticky" || generated) layers.push(offset);
            if (r.bottom > bottom && !generated && layer.backgroundImage === "none" && layer.boxShadow === "none" &&
                layer.filter === "none" && layer.maskImage === "none" && layer.clipPath === "none" &&
                layer.borderRadius === "0px" && layer.borderBottomWidth === "0px" && layer.transform === "none" &&
                ![...node.childNodes].some(child=>child.nodeType===3 && child.data.trim())) bounds[3] = null;
            layers.push([node.localName,bounds,paint(node),node === document.scrollingElement ? 0 : node.scrollTop,node.scrollLeft,
                overlap && node.matches("input,textarea") ? node.value : null,
                [...node.childNodes].filter(n=>n.nodeType===3).map(n=>n.data)]);
        }
        if (core) core.layers = relevant;
        const key = JSON.stringify(layers);
        const same = pixels === key;
        pixels = key;
        return same;
    }
    // A non-repeating inline icon can be completely inside the label padding.
    // Only reuse an already measured solid background, never infer an image color.
    function surface(element,rect) {
        const style = getComputedStyle(element);
        const match = /^url\("data:image\/svg\+xml(?:;utf8)?,([^"]+)"\)$/.exec(style.backgroundImage);
        if (!match || style.backgroundRepeat !== "no-repeat" || style.backgroundPositionX !== "0px" ||
            style.backgroundOrigin !== "padding-box" || style.backgroundSize !== "auto" ||
            style.backgroundAttachment !== "scroll" || element.childElementCount) return null;
        let svg;
        try {
            svg = decodeURIComponent(match[1]);
        } catch {
            return null;
        }
        const width = /^<svg(?=\s)[^>]*?\swidth=["'](\d+)(?:px)?["']/i.exec(svg);
        if (!width || /<style|style\s*=|<animate|<set\b|\bdata-width/i.test(svg)) return null;
        if (element.getBoundingClientRect().left + parseFloat(style.borderLeftWidth) + Number(width[1]) + 2 >= rect.left) return null;
        let color;
        for (let node = element; node; node = node.parentElement) {
            const layer = getComputedStyle(node);
            if (layer.opacity !== "1" || layer.filter !== "none" || layer.transform !== "none" ||
                layer.mixBlendMode !== "normal" || layer.backdropFilter !== "none" || layer.zoom !== "1" ||
                layer.boxShadow.includes("inset") || layer.maskImage !== "none" ||
                node !== element && layer.backgroundImage !== "none") return null;
            for (const pseudo of ["::before","::after"]) {
                if (!["none","normal"].includes(getComputedStyle(node,pseudo).content)) return null;
            }
            if (!color && layer.backgroundColor !== "rgba(0, 0, 0, 0)") {
                if (!/^rgb\(\d+, \d+, \d+\)$/.test(layer.backgroundColor)) return null;
                color = layer.backgroundColor.match(/\d+/g).map(Number);
            }
        }
        if (!color) return null;
        for (const other of document.querySelectorAll("body *")) {
            if (other.contains(element)) continue;
            const box = other.getBoundingClientRect();
            if (box.width && box.height && box.left < rect.right && box.right > rect.left &&
                box.top < rect.bottom && box.bottom > rect.top) return null;
        }
        return color.join(",");
    }
    return {read,samePaint,surface,inheritedContrast,arm(callback) {
        if (typeof requestIdleCallback === "function" && document.body.getElementsByTagName("*").length >= 150) {
            prepare = callback;
        }
    },dispose:()=>{
        cancel();
        prepare = null;
        document.removeEventListener("scroll",invalidate,true);
        observer.disconnect();
    }};
}
