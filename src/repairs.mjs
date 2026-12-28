// This runs in the page. Keep the actual elements for undo: selectors can
// resolve to different nodes after an application re-render.
export function tryRepairs(issues) {
    const changes = [];
    function address(node) {
        const parts = [];
        for (let item=node; item && item!==document.body; item=item.parentElement) {
            const position = Array.prototype.indexOf.call(item.parentElement.children,item)+1;
            parts.unshift(item.localName+":nth-child("+position+")");
        }
        return "body > "+parts.join(" > ");
    }
    const lookup = selector=>{
        if (!selector) return null;
        const nodes = document.querySelectorAll(selector);
        return nodes.length===1 ? nodes[0] : null;
    };
    function set(node,issue,property,value) {
        if (changes.some(change=>change.node===node && change.property===property)) return;
        const previous = node.style.getPropertyValue(property);
        const priority = node.style.getPropertyPriority(property);
        const original = node.getAttribute("style");
        node.style.setProperty(property,value,"important");
        changes.push({node,issue,property,previous,priority,original,applied:node.getAttribute("style"),
            value:node.style.getPropertyValue(property)});
    }
    function undo() {
        for (const change of changes.splice(0).reverse()) {
            const {node,property,value,previous,priority,original,applied} = change;
            if (node.getAttribute("style")===applied) {
                if (original===null) node.removeAttribute("style");
                else node.setAttribute("style",original);
                continue;
            }
            if (node.style.getPropertyValue(property)!==value || node.style.getPropertyPriority(property)!=="important") continue;
            node.style.setProperty(property,previous,priority);
        }
    }
    function shorten(issue,icon) {
        const path = lookup(issue.connector);
        if (!(path instanceof SVGPathElement) || !CSS.supports("d",'path("M0 0V1")')) return;
        const matrix = path.getScreenCTM();
        if (!matrix || matrix.b || matrix.c || matrix.d<=0) return;
        // Preserve the endpoint and every subsequent command. Never remove
        // a path, hide an icon, or shorten a stroke past its first bend.
        const source = path.getAttribute("d") ?? "";
        const start = /^\s*M\s*([-\d.]+)[ ,]+([-\d.]+)\s*([vV])\s*([-\d.]+)(?=\s*[a-zA-Z]|\s*$)/.exec(source);
        if (!start || !/^[a-zA-Z\d.,+\s-]+$/.test(source)) return;
        const y = Number(start[2]);
        const end = Number(start[4]) + (start[3]==="v" ? y : 0);
        const next = (icon.getBoundingClientRect().bottom+6-matrix.f)/matrix.d;
        if (!(next>y && (end-next)*matrix.d>=4)) return;
        const adjusted = "M"+start[1]+" "+next+"V"+end+source.slice(start[0].length);
        set(path,issue,"d",'path("'+adjusted+'")');
    }
    try {
        for (const issue of issues) {
            const node = lookup(issue.selector);
            if (!node) continue;
            if (issue.kind==="connector-icon-overlap") shorten(issue,node);
            if (issue.kind==="design-outlier" && issue.design) {
                const {property,expected,unit} = issue.design;
                set(node,issue,property,expected+unit);
            }
        }
        for (const issue of issues.filter(item=>item.kind==="card-label-overflow")) {
            const node = lookup(issue.selector);
            if (!node) continue;
            const box = node.getBoundingClientRect();
            const row = [...node.parentElement.children].filter(peer=>{
                if (peer.tagName!==node.tagName || peer.className!==node.className) return false;
                const rect = peer.getBoundingClientRect();
                return Math.abs(rect.top-box.top)<1 && Math.abs(rect.height-box.height)<1;
            });
            const extra = Math.max(...row.map(peer=>peer.scrollHeight-peer.clientHeight));
            if (!(extra>0 && extra<node.clientHeight/2)) continue;
            const sizes = row.map(peer=>parseFloat(getComputedStyle(peer).height));
            row.forEach((peer,index)=>{
                if (!Number.isFinite(sizes[index])) return;
                const selector = peer===node ? issue.selector : address(peer);
                set(peer,{...issue,selector},"height",sizes[index]+extra+8+"px");
            });
        }
    } catch (error) {
        undo();
        throw error;
    }
    return {
        edits: changes.map(({issue,property,value})=>({kind:issue.kind,selector:issue.connector || issue.selector,property,value})),
        undo,
    };
}
