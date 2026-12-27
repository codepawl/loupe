// This is the entire browser-side vocabulary. No project text or predicates
// enter the page. Numeric facts can be replayed without the original DOM.
export function readScene(visibleRoots) {
    const facts = [];
    const ignored = (node, kind) => Boolean(node.closest(
        '[data-loupe-ignore="*"],[data-loupe-ignore*="local-' + kind + '"]'
    ));
    // Match controls by tag and position without saving text or attributes.
    function slot(node) {
        const path = [];
        for (let depth = 0; depth < 10 && node && node !== document.body; depth++, node = node.parentElement) {
            let index = 0;
            let previousSibling = node.previousElementSibling;
            for (let count = 0; previousSibling && count < 300; count++, previousSibling = previousSibling.previousElementSibling) {
                if (previousSibling.tagName === node.tagName) index++;
            }
            path.push(["BUTTON","INPUT","TEXTAREA","DIV","P","SPAN","LABEL","A"].indexOf(node.tagName),index);
        }
        return path.join(".");
    }
    const selector = 'button,a[href],[role=button],input[placeholder],textarea[placeholder],[contenteditable][data-placeholder]';
    const candidates = visibleRoots
        ? visibleRoots.flatMap(root => root.matches(selector) ? [root,...root.querySelectorAll(selector)] : [...root.querySelectorAll(selector)])
        : document.querySelectorAll(selector);
    const nodes = [];
    for (const candidate of candidates) {
        const bounds = candidate.getBoundingClientRect();
        if (bounds.bottom > 0 && bounds.top < innerHeight) nodes.push(candidate);
        if (nodes.length > 300) break;
    }
    const start = performance.now();
    const modal = visibleRoots ? null : [...document.querySelectorAll('dialog:modal,[aria-modal=true]')].at(-1);
    let colorContext;
    const rgba = value => {
        if (!/^rgba?\(/.test(value)) {
            if (!CSS.supports("color",value)) return null;
            colorContext ??= document.createElement("canvas").getContext("2d",{willReadFrequently:true});
            if (!colorContext) return null;
            colorContext.clearRect(0,0,1,1);
            colorContext.fillStyle = value;
            colorContext.fillRect(0,0,1,1);
            const [red,green,blue,alpha] = colorContext.getImageData(0,0,1,1).data;
            return [red,green,blue,alpha/255];
        }
        const [red, green, blue, alpha = 1] = value.match(/[\d.]+/g).map(Number);
        return [red, green, blue, alpha];
    };
    const blend = (front, back) => back.slice(0,3).map((value,i) => front[i]*front[3] + value*(1-front[3]));
    const luminance = rgb => rgb.map(value => value/255).map(value =>
        value <= .04045 ? value/12.92 : ((value+.055)/1.055)**2.4
    ).reduce((sum,value,i) => sum + value*[.2126,.7152,.0722][i], 0);
    let complete = true;
    for (let index = 0; index < nodes.length; index++) {
        if (index >= 300 || performance.now() - start > 15) {
            complete = false;
            break;
        }
        const node = nodes[index];
        if (modal && !modal.contains(node)) continue;
        if (node.matches(":disabled") || node.closest('[hidden],[inert],[aria-hidden=true],[aria-disabled=true]')) continue;
        const rect = node.getBoundingClientRect();
        if (rect.width < 8 || rect.height < 8 || rect.top >= innerHeight || rect.bottom <= 0 ||
            rect.left >= innerWidth || rect.right <= 0) continue;
        const style = getComputedStyle(node);
        if (style.visibility !== "visible" || +style.opacity < .5) continue;
        const box = [rect.left,rect.top,rect.width,rect.height].map(Math.round);
        if (node.matches("input,textarea,[contenteditable]")) {
            if (node.matches("input,textarea") ? !node.matches(":placeholder-shown") : node.textContent.trim()) continue;
            if (ignored(node,"hint-contrast")) continue;
            const hint = getComputedStyle(node, node.isContentEditable ? "::before" : "::placeholder");
            if (node.isContentEditable && ["none","normal",'""'].includes(hint.content)) continue;
            const ink = rgba(hint.color);
            if (!ink || !ink[3]) continue;
            const layers = [];
            for (let parent = node; parent; parent = parent.parentElement) {
                const paint = getComputedStyle(parent);
                if (paint.backgroundImage !== "none" || +paint.opacity !== 1) break;
                const bg = rgba(paint.backgroundColor);
                if (!bg) break;
                layers.push(bg);
                if (bg[3] >= 1) break;
            }
            if (layers.at(-1)?.[3] !== 1) continue;
            const bg = layers.reverse().reduce((back,front) => blend(front,back), [255,255,255]);
            ink[3] *= +hint.opacity;
            const light = luminance(bg);
            const dark = luminance(blend(ink,bg));
            const ratio = (Math.max(light,dark)+.05)/(Math.min(light,dark)+.05);
            facts.push({ template: "hint-contrast", slot:slot(node), value: +ratio.toFixed(3), box });
            continue;
        }
        const overlay = node.closest('dialog[open],[role=dialog],[aria-modal=true]');
        if (!overlay || ignored(node,"action-clip") || node.closest('[role=tablist],nav,[role=menu]') || style.transform !== "none") continue;
        let clip = 0;
        let eligible = false;
        for (let parent = node.parentElement; parent; parent = parent.parentElement) {
            const container = getComputedStyle(parent);
            if (/auto|scroll/.test(container.overflowX) && parent.scrollWidth > parent.clientWidth + 1) {
                eligible = false;
                break;
            }
            if (/hidden|clip/.test(container.overflowX)) {
                const left = parent.getBoundingClientRect().left + parent.clientLeft;
                const right = left + parent.clientWidth;
                eligible = true;
                clip = Math.max(clip, left - rect.left, rect.right - right);
            }
            if (parent === overlay) break;
        }
        if (eligible && clip < rect.width) facts.push({ template: "action-clip", slot:slot(node), value: Math.round(clip), box });
    }
    // A control can squeeze adjacent copy into a column of single words.
    // Keep the clean counterpart too, so deleting a label cannot verify a fix.
    const rows = new Set();
    for (let index = 0; index < Math.min(nodes.length,300); index++) {
        const control = nodes[index];
        if (performance.now() - start > 15) {
            complete = false;
            break;
        }
        if (modal && !modal.contains(control)) continue;
        if (!control.getClientRects().length) continue;
        let branch = control;
        for (let level = 0; level < 5 && branch.parentElement; level++, branch = branch.parentElement) {
            const row = branch.parentElement;
            if (rows.has(row) || row.childElementCount > 5 || row.childElementCount < 2) continue;
            const layout = getComputedStyle(row);
            if (!layout.display.includes("flex") || !layout.flexDirection.startsWith("row")) continue;
            rows.add(row);
            for (const sibling of row.children) {
                if (sibling === branch || sibling.matches("button,nav,a,select")) continue;
                for (const copy of [sibling,...sibling.children]) {
                    if (copy.childElementCount || !copy.matches("span,p,div,label") || copy.textContent.trim().length < 42) continue;
                    if (ignored(copy,"squeezed-copy") || copy.closest('[aria-hidden=true],[inert]')) continue;
                    const rect = copy.getBoundingClientRect();
                    const style = getComputedStyle(copy);
                    const line = parseFloat(style.lineHeight);
                    if (!line || !rect.width || rect.top >= innerHeight || rect.bottom <= 0 || style.visibility !== "visible") continue;
                    const lines = Math.round(rect.height / line);
                    const narrow = rect.width < 8 * parseFloat(style.fontSize);
                    facts.push({ template: "squeezed-copy", slot:slot(copy), value: narrow ? lines : 0,
                        box: [rect.left,rect.top,rect.width,rect.height].map(Math.round) });
                }
            }
        }
    }
    return { schemaVersion: 1, viewport: [innerWidth,innerHeight], complete, facts };
}
