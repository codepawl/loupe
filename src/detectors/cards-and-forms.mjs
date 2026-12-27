export function inspectCardsAndForms(ctx, report) {
    const { getRect, getStyle, isVisible, select } = ctx;
    const fields = select('input:not([type]), input:is([type=text],[type=search],[type=email],[type=tel],[type=url]), textarea');
    let canvas;
    for (const field of fields) {
        const style = getStyle(field);
        const rect = getRect(field);
        const available = rect.height - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth)
            - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        const text = field.value || field.placeholder;
        if (!text || field.disabled) continue;
        const fontSize = parseFloat(style.fontSize);
        if (available < fontSize - 3 && field.localName === "input") {
            report(field, "input-text-clipped", "Field has too little height for its text", "contentHeightPx", available, fontSize - 3);
        }
        if (field.localName !== "input") continue;
        const left = rect.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
        const right = rect.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth);
        canvas ??= document.createElement("canvas").getContext("2d");
        if (!canvas) continue;
        const ink = field.value ? style : getComputedStyle(field,"::placeholder");
        canvas.font = ink.font || (ink.fontStyle + " " + ink.fontWeight + " " + ink.fontSize + " " + ink.fontFamily);
        canvas.letterSpacing = ink.letterSpacing === "normal" ? "0px" : ink.letterSpacing;
        const width = canvas.measureText(text.slice(0, 256)).width;
        if (!field.value && width > right - left + 4 && style.textOverflow !== "ellipsis") {
            report(field, "placeholder-clipped", "Placeholder exceeds the field width", "overflowPx", width - right + left, 4);
        }
        if (style.textAlign === "center") continue;
        const rtl = style.textAlign === "right" || (style.direction === "rtl" && style.textAlign === "start");
        const start = rtl ? Math.max(left, right - width) : left;
        const end = rtl ? right : Math.min(right, left + width);
        for (const icon of field.parentElement.children) {
            if (icon === field || !icon.matches('svg,i,button,[aria-hidden=true],[role=img]') ||
                getStyle(icon).position !== "absolute" || getStyle(icon).visibility !== "visible" || Number(getStyle(icon).opacity) === 0) continue;
            const box = getRect(icon);
            const overlap = Math.min(end, box.right) - Math.max(start, box.left);
            if (overlap >= 3 && box.top < rect.bottom - 4 && box.bottom > rect.top + 4) {
                report(field, "input-icon-overlap", "Field text runs underneath an icon", "overlapPx", overlap, 3, "finding");
                break;
            }
        }
    }
    for (const error of select('[role="alert"], [data-error], .invalid-feedback, .field-error')) {
        if (!error.textContent.trim()) continue;
        const a = getRect(error);
        for (const field of fields) {
            const b = getRect(field);
            const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (height >= 4 && Math.min(a.right, b.right) - Math.max(a.left, b.left) >= 12) {
                report(error, "validation-overlap", "Validation feedback covers a field", "overlapPx", height, 4, "finding");
                break;
            }
        }
    }
    for (const table of select("table")) {
        if (!table.querySelector("th") || table.querySelector("tbody td, caption, tfoot") ||
            table.closest('[aria-busy=true]') || table.parentElement.querySelector('[role=status], [data-empty], .empty-state')) continue;
        const cell = table.querySelector("th");
        if ([cell, table].some(element => parseFloat(getStyle(element).borderBottomWidth) > 0)) {
            report(table, "raw-empty-table", "Table has headers but no rows or empty state", "rows", 0, 1);
        }
    }
    for (const grid of ctx.groups) {
        const style = getStyle(grid);
        if (!["grid", "flex"].includes(style.display) || grid.matches('nav,header,footer,[data-masonry],[class*="masonry"]')) continue;
        const rows = new Map();
        for (const card of grid.children) {
            if (!card.matches("article,li,section,div") || !isVisible(card)) continue;
            const cs = getStyle(card);
            if (cs.position === "absolute" || cs.transform !== "none" ||
                (ctx.isClearColor(cs.backgroundColor) && !parseFloat(cs.borderTopWidth) && cs.boxShadow === "none")) continue;
            const box = getRect(card);
            if (box.width < 110 || box.height < 72) continue;
            const key = Math.round(box.top) + ":" + Math.round(box.width);
            if (!rows.has(key)) rows.set(key, []);
            rows.get(key).push({ card, box });
        }
        for (const row of rows.values()) {
            if (row.length < 2) continue;
            const heights = row.map(item => item.box.height);
            const drift = Math.max(...heights) - Math.min(...heights);
            if (drift >= 16) {
                report(grid, "uneven-card-row", "Cards in one row have uneven heights", "heightDeltaPx", drift, 16);
            } else if (drift <= 2) {
                const footers = row.map(({ card }) => card.querySelector('footer,[data-card-footer],.card-footer,:scope > button:last-child'));
                if (footers.some(element => !element || !isVisible(element))) continue;
                const bottoms = footers.map(element => getRect(element).bottom);
                const delta = Math.max(...bottoms) - Math.min(...bottoms);
                if (delta >= 12) report(grid, "misaligned-card-footer", "Card footers end at different heights", "bottomDeltaPx", delta, 12);
            }
        }
    }
}
