// A navigation connector and an icon live in separate SVG coordinate systems.
// Sample the painted stroke in screen space, including pointer-events:none.
export function inspectConnectors(ctx, report) {
    const kind = "connector-icon-overlap";
    const {getStyle,getRect} = ctx;
    const region = 'aside,nav,ul,ol,[role="tree"],[role="navigation"],[role="list"]';
    const overlays = ctx.lookup("aside svg,nav svg,ul svg,ol svg,[role=tree] svg,[role=navigation] svg,[role=list] svg");
    if (!overlays.length) return;
    const visible = node => {
        for (let parent=node; parent && parent!==document.body; parent=parent.parentElement) {
            const style = getStyle(parent);
            if (style.display==="none" || style.visibility!=="visible" || +style.opacity<.1 ||
                style.clipPath!=="none" || style.maskImage!=="none") return false;
        }
        return true;
    };
    const painted = color=>color!=="none" && !ctx.isClearColor(color);
    // Body overflow can propagate to the viewport. Its own box can be
    // empty when the page contains only positioned surfaces.
    const clipped = (node,x,y)=>{
        if (x<0 || x>=innerWidth || y<0 || y>=innerHeight) return true;
        for (let parent=node.parentElement; parent && parent!==document.body; parent=parent.parentElement) {
            const style = getStyle(parent);
            if (style.overflowX==="visible" && style.overflowY==="visible") continue;
            const rect = getRect(parent);
            if (style.overflowX!=="visible" && (x<rect.left || x>rect.right)) return true;
            if (style.overflowY!=="visible" && (y<rect.top || y>rect.bottom)) return true;
        }
        return false;
    };
    const shapes = svg=>[...svg.querySelectorAll("path,rect,circle,ellipse,line,polyline,polygon")]
        .filter(node=>!node.closest("defs,mask,clipPath,symbol") && visible(node))
        .map(node=>{
            const style = getStyle(node);
            return {node,inverse:node.getScreenCTM()?.inverse(),
                fill:painted(style.fill) && +style.fillOpacity>0,
                stroke:painted(style.stroke) && parseFloat(style.strokeWidth)>0 && +style.strokeOpacity>0};
        }).filter(shape=>shape.inverse && (shape.fill || shape.stroke));
    const inkAt = (shape,point)=>{
        const local = point.matrixTransform(shape.inverse);
        return shape.stroke && shape.node.isPointInStroke(local) || shape.fill && shape.node.isPointInFill(local);
    };
    // A timeline often runs behind opaque nodes by design. Do not infer
    // overlap from a line that a foreground icon tile paints over.
    const covered = (overlay,icon,x,y)=>{
        const order = Number.parseInt(getStyle(overlay).zIndex,10) || 0;
        for (let node=icon; node && !node.contains(overlay); node=node.parentElement) {
            const style = getStyle(node);
            const layer = Number.parseInt(style.zIndex,10) || 0;
            if (layer<order || layer===order && !(overlay.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING)) continue;
            if (style.position==="static" && order>=0 && style.transform==="none") continue;
            if (ctx.parseRgba(style.backgroundColor)?.[3]!==1 || +style.opacity!==1) continue;
            const box = getRect(node);
            if (x>box.left && x<box.right && y>box.top && y<box.bottom) return true;
        }
        return false;
    };
    const reported = new Set();
    for (const overlay of overlays) {
        if (overlay.ownerSVGElement || ctx.activeModal && !ctx.activeModal.contains(overlay)) continue;
        const bounds = getRect(overlay);
        if (bounds.height<28 || !["absolute","fixed"].includes(getStyle(overlay).position) ||
            !visible(overlay) || overlay.closest("button,a,[role=img]")) continue;
        const container = overlay.closest(region);
        const candidates = [];
        for (const icon of container.querySelectorAll("svg")) {
            if (icon===overlay || icon.ownerSVGElement || reported.has(icon)) continue;
            const rect = getRect(icon);
            if (rect.width<10 || rect.width>48 || rect.height<10 || rect.height>48 ||
                rect.bottom<=0 || rect.top>=innerHeight || rect.right<=0 || rect.left>=innerWidth ||
                rect.right<bounds.left || rect.left>bounds.right || rect.bottom<bounds.top || rect.top>bounds.bottom) continue;
            const host = icon.parentElement.closest('li,a,button,[role=treeitem],[role=listitem]') || icon.parentElement;
            if (!host.textContent.trim() && !host.parentElement?.textContent.trim()) continue;
            candidates.push({icon,rect});
        }
        if (!candidates.length) continue;
        for (const path of overlay.querySelectorAll("path,line,polyline")) {
            const box = getRect(path);
            if (box.height<16 || box.width>box.height || path.closest("defs,mask,clipPath,symbol") ||
                ctx.isRuleIgnoredOnElement(path,kind)) continue;
            const paint = getStyle(path);
            if (!painted(paint.stroke) || +paint.strokeOpacity<.1 || !(parseFloat(paint.strokeWidth)>0) ||
                !visible(path)) continue;
            const matrix = path.getScreenCTM();
            if (!matrix) continue;
            const length = path.getTotalLength();
            const scale = Math.max(Math.hypot(matrix.a,matrix.b),Math.hypot(matrix.c,matrix.d));
            if (!length || !scale || length*scale>4096) continue;
            for (const candidate of candidates) {
                const {icon,rect} = candidate;
                if (reported.has(icon) || box.left>=rect.right || box.right<=rect.left ||
                    box.bottom<=rect.top || box.top>=rect.bottom || !visible(icon)) continue;
                candidate.shapes ??= shapes(icon);
                if (!candidate.shapes.length) continue;
                // Only branches that enter or leave an icon. This excludes
                // internal strokes drawn on top of the icon itself.
                if (box.bottom<rect.bottom+4 && box.top>rect.top-4) continue;
                let depth = 0;
                for (let distance=0; distance<=length; distance+=.5/scale) {
                    const local = path.getPointAtLength(distance);
                    const point = local.matrixTransform(matrix);
                    const {x,y} = point;
                    const inset = Math.min(x-rect.left,rect.right-x,y-rect.top,rect.bottom-y);
                    if (inset<2 || inset<=depth || !path.isPointInStroke(local) ||
                        clipped(icon,x,y) || clipped(path,x,y)) continue;
                    if (candidate.shapes.some(shape=>inkAt(shape,point)) && !covered(overlay,icon,x,y)) depth = inset;
                }
                if (!depth) continue;
                reported.add(icon);
                const size = ctx.findings.length;
                report(icon,kind,"A navigation connector crosses the painted icon by "+
                    depth.toFixed(1)+"px from its edge","inkInsetPx",depth,2,"finding");
                if (ctx.findings.length>size) ctx.findings.at(-1).connector = ctx.buildCssSelector(path);
            }
        }
    }
}
