// Serialized by Playwright. Keep all state inside this snapshot so a CSS
// change or breakpoint cannot inherit a consensus from a previous scan.
export function inferDesign() {
    const groups = new Map();
    const warnings = [];
    const profiles = [];
    const signatures = new WeakMap();
    function signature(node) {
        if (!signatures.has(node)) signatures.set(node,JSON.stringify([
            node.localName, [...node.classList].sort(), node.getAttribute("role"), node.getAttribute("type"),
            node.matches(":disabled,[aria-disabled=true]"), node.getAttribute("aria-level"),
        ]));
        return signatures.get(node);
    }
    const selected = '[aria-current]:not([aria-current=false]),[aria-selected=true],[aria-pressed=true],[aria-expanded=true],:checked,:focus-visible';
    const roots = document.querySelectorAll("body *");
    for (const node of roots) {
        if (!(node instanceof HTMLElement) || node.matches("script,style,template,br,wbr")) continue;
        const path = [];
        // A nested label must occupy the same slot inside each repeated item.
        for (let ancestor=node; ancestor && ancestor!==document.body && path.length<6; ancestor=ancestor.parentElement) {
            const parent = ancestor.parentElement;
            if (!parent) break;
            path.push(signature(ancestor));
            if (parent.childElementCount >= 4) {
                if (!groups.has(parent)) groups.set(parent,new Map());
                const slots = groups.get(parent);
                const key = JSON.stringify(path);
                if (!slots.has(key)) slots.set(key,[]);
                slots.get(key).push({node,ancestor});
            }
            if (parent.childElementCount > 12) break;
            path[path.length-1] += ":"+Array.prototype.indexOf.call(parent.children,ancestor);
        }
    }
    const selector = node => {
        const parts = [];
        for (let item=node; item && item!==document.body; item=item.parentElement) {
            parts.unshift(item.localName+":nth-child("+(Array.prototype.indexOf.call(item.parentElement.children,item)+1)+")");
        }
        return "body > "+parts.join(" > ");
    };
    const measured = new WeakMap();
    function measure(node) {
        if (measured.has(node)) return measured.get(node);
        const style = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        const values = {};
        function read(property, threshold) {
            const value = style.getPropertyValue(property);
            if (/^[\d.]+px$/.test(value)) values[property] = [parseFloat(value),threshold];
        }
        for (const side of ["left","right","top","bottom"]) read("padding-"+side,4);
        if (/flex|grid/.test(style.display) && node.childNodes.length >= 2) {
            const both = style.display.includes("grid") || style.flexWrap!=="nowrap";
            if (both || style.flexDirection.startsWith("row")) read("column-gap",4);
            if (both || style.flexDirection.startsWith("column")) read("row-gap",4);
        }
        if ([...node.childNodes].some(child=>child.nodeType===3 && child.textContent.trim())) {
            read("font-size",2);
            read("line-height",4);
            const weight = Number(style.fontWeight);
            if (Number.isFinite(weight)) values["font-weight"] = [weight,200];
        }
        if (style.backgroundColor !== "rgba(0, 0, 0, 0)" || parseFloat(style.borderTopWidth) || style.boxShadow !== "none") {
            read("border-radius",3);
        }
        const entry = {node,rect,values};
        measured.set(node,entry);
        return entry;
    }
    const seen = new WeakMap();
    for (const slots of groups.values()) {
        for (const group of slots.values()) {
            if (group.length < 4) continue;
            const peers = group.filter(({node,ancestor}) =>
                !ancestor.matches(selected) && !node.closest(selected+",[aria-hidden=true],[hidden],[inert]") &&
                node.checkVisibility({opacityProperty:true,visibilityProperty:true,contentVisibilityAuto:true}) &&
                !node.getAnimations().some(a=>a.playState==="running")
            ).map(({node})=>measure(node)).filter(item=>item.rect.width && item.rect.height);
            if (peers.length < 4) continue;
            for (const property of new Set(peers.flatMap(peer=>Object.keys(peer.values)))) {
                const votes = new Map();
                for (const peer of peers) {
                    const value = peer.values[property]?.[0];
                    if (value !== undefined) votes.set(value,(votes.get(value) ?? 0)+1);
                }
                const [expected,count] = [...votes].sort((a,b)=>b[1]-a[1])[0];
                if (count < 3 || count < peers.length*0.75) continue;
                const unit = property==="font-weight" ? "" : "px";
                const sample = peers.find(peer=>peer.values[property]?.[0]===expected);
                if (expected || votes.size>1) profiles.push({property,expected,unit,count,total:peers.length,example:selector(sample.node)});
                for (const {node,rect,values} of peers) {
                    if (!values[property]) continue;
                    const [actual,minimum] = values[property];
                    if (Math.abs(actual-expected)<minimum) continue;
                    // A unitless line height grows with the type size. A
                    // second fix would override the intended proportion.
                    if (property==="line-height" && seen.get(node)?.has("font-size") &&
                        Math.abs(actual/values["font-size"][0]-expected/sample.values["font-size"][0])<0.005) continue;
                    if (!seen.has(node)) seen.set(node,new Set());
                    if (seen.get(node).has(property)) continue;
                    seen.get(node).add(property);
                    const {left,top,width,height} = rect;
                    warnings.push({kind:"design-outlier",selector:selector(node),element:node.localName,
                        box:{left,top,width,height},design:{property,actual,expected,unit,count,total:peers.length},
                        message:property+" is "+actual+unit+", "+count+" of "+peers.length+" peers use "+expected+unit});
                }
            }
        }
    }
    return {profiles,warnings};
}
