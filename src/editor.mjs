// Lives inside one document handle. No field values leave the browser.
export function trackEditor(selector) {
    const editing = () => {
        const node = document.activeElement;
        return node?.isContentEditable || node?.matches("textarea,input:is(:not([type]),[type=text],[type=search],[type=tel],[type=url],[type=password],[type=email],[type=number])");
    };
    if (!editing() || !document.querySelector(selector) || document.body.getElementsByTagName("*").length > 2500) return null;
    const memo = {};
    // A selector-sensitive stylesheet can restyle a distant sibling on a value edit.
    let valueSensitive = true;
    let styleSensitive = true;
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
    const observer = new MutationObserver(record);
    observer.observe(document,{attributes:true,attributeOldValue:true,characterData:true,childList:true,subtree:true});
    const box = rect => [rect.x,rect.y,rect.width,rect.height];
    const paint = node => {
        const style = getComputedStyle(node);
        return [style.color,style.background,style.opacity,style.visibility,style.display,style.font,style.letterSpacing,style.transform,
            style.boxShadow,style.textShadow,style.filter,style.backdropFilter,style.clipPath,style.mixBlendMode,style.zIndex,style.pointerEvents,
            style.border,style.padding,style.overflow,style.position,style.textAlign,style.lineHeight,style.textDecoration];
    };
    const sheets = () => [...document.styleSheets,...document.adoptedStyleSheets].map(sheet=>{
        try {
            return [sheet.disabled,sheet.media.mediaText,[...sheet.cssRules].map(rule=>rule.cssText)];
        } catch {
            return [sheet.disabled,sheet.href];
        }
    });
    function read() {
        if (!editing()) return {reason:"editor closed"};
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
        const css = JSON.stringify(sheets());
        if (css !== memo.css) {
            memo.css = css;
            invalidate();
            valueSensitive = /\[\s*value\b/i.test(css);
            styleSensitive = /\[\s*style\b/i.test(css);
        }
        const state = [innerWidth,innerHeight,scrollX,scrollY,devicePixelRatio,location.hash,
            document.fonts.status,document.fonts.size,document.documentElement.scrollHeight,document.documentElement.scrollWidth];
        const next = new Map();
        for (const node of document.querySelectorAll("input,textarea,select")) {
            const value = node.value;
            if (fields.get(node) !== value) dirty.add(node);
            next.set(node,value);
            state.push([node.checked,node.matches(":valid"),node.matches(":placeholder-shown"),
                node.matches(":user-invalid"),node.matches(":user-valid"),node.matches(":in-range"),
                !value && !node.placeholder && Boolean(node.parentElement?.querySelector(':scope > button[aria-label]')),paint(node),box(node.getBoundingClientRect())]);
        }
        fields = next;
        for (const node of document.querySelectorAll("img")) state.push([node.complete,node.naturalWidth,node.currentSrc]);
        for (const node of document.querySelectorAll(":hover,:focus-visible,:active")) state.push(identity(node));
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
        const changed = dirty.size;
        dirty.clear();
        return {memo,changed};
    }
    // Reuse captures independently of layout work. Include overlapping layers
    // even when pointer-events:none keeps them out of elementsFromPoint.
    function samePaint(collected) {
        const targets = collected.targets;
        if (!targets.length) {
            pixels = null;
            return false;
        }
        const layers = [collected,devicePixelRatio,scrollX,scrollY,document.fonts.status,document.fonts.size];
        for (const node of document.querySelectorAll("*")) {
            const r = node.getBoundingClientRect();
            if (!r.width || !r.height || !targets.some(({rect:b})=>
                r.top < b.bottom+24 && r.bottom > b.top-24 && r.left < b.right+24 && r.right > b.left-24)) continue;
            const overlap = targets.some(({rect:b})=>r.top < b.bottom && r.bottom > b.top && r.left < b.right && r.right > b.left);
            // Sibling icons inside a blurred toolbar are painted after its backdrop.
            if (!overlap && node.matches("svg,img") && node.closest("header,nav") &&
                getComputedStyle(node).filter === "none" && getComputedStyle(node).boxShadow === "none") continue;
            if (node.matches("video,canvas,img,iframe,svg") || node.getAnimations().some(a=>a.playState==="running") ||
                /url\((?!["\']?data:image\/svg\+xml)/i.test(getComputedStyle(node).backgroundImage)) {
                pixels = null;
                return false;
            }
            for (const pseudo of ["::before","::after"]) {
                const style = getComputedStyle(node,pseudo);
                if (style.content !== "none" && style.content !== "normal") {
                    layers.push([style.content,style.background,style.color,style.opacity,style.transform,style.position,
                        style.inset,style.width,style.height,style.boxShadow]);
                }
            }
            layers.push([node.localName,box(r),paint(node),node.scrollTop,node.scrollLeft,
                overlap && node.matches("input,textarea") ? node.value : null,
                [...node.childNodes].filter(n=>n.nodeType===3).map(n=>n.data)]);
        }
        const key = JSON.stringify(layers);
        const same = pixels === key;
        pixels = key;
        return same;
    }
    return {read,samePaint,dispose:()=>{
        document.removeEventListener("scroll",invalidate,true);
        observer.disconnect();
    }};
}
