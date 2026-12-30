export const TEXT_LOAD_BUDGET = Object.freeze({
    firstViewportWords: 40,
    paragraphWords: 25,
    cardWords: 12,
    wordsPerVisual: 60,
});

/**
 * Self-contained browser evaluator measuring text density against visible visuals
 * on the rendered DOM. Must stay closure-free so `page.evaluate(measureTextLoad)` works.
 */
export function measureTextLoad(budgetOverrides) {
    const budget = {
        firstViewportWords: 40,
        paragraphWords: 25,
        cardWords: 12,
        wordsPerVisual: 60,
        ...(budgetOverrides && typeof budgetOverrides === "object" ? budgetOverrides : {}),
    };
    const MINIMUM_VISUAL_SIDE = 96;
    const MINIMUM_CARD_WIDTH = 120;
    const MINIMUM_CARD_HEIGHT = 60;
    const VISUAL_TAGS = new Set(["IMG", "VIDEO", "CANVAS", "SVG", "IFRAME", "MODEL-VIEWER", "OBJECT", "EMBED"]);
    const SKIPPED_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD"]);
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;

    const countWords = (text) => (String(text || "").trim().match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) || []).length;

    const isRendered = (element) => {
        if (!element) return false;
        const style = getComputedStyle(element);
        if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
        const box = element.getBoundingClientRect();
        return box.width > 2 && box.height > 2;
    };

    const pageTop = (element) => element.getBoundingClientRect().top + window.scrollY;

    const isVisual = (element) => {
        if (!isRendered(element)) return false;
        const box = element.getBoundingClientRect();
        if (box.width < MINIMUM_VISUAL_SIDE || box.height < MINIMUM_VISUAL_SIDE) return false;
        if (VISUAL_TAGS.has(element.tagName.toUpperCase())) return true;
        return getComputedStyle(element).backgroundImage.includes("url(");
    };

    let pageWords = 0;
    let firstViewportWords = 0;
    if (document.body) {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const parent = node.parentElement;
            if (!parent || SKIPPED_TAGS.has(parent.tagName) || parent.closest("svg") || !isRendered(parent)) continue;
            const words = countWords(node.nodeValue);
            if (!words) continue;
            pageWords += words;
            if (pageTop(parent) < viewportHeight) firstViewportWords += words;
        }
    }

    const allElements = document.body ? [...document.body.querySelectorAll("*")] : [];
    const visuals = allElements.filter(isVisual).filter((element) => !isVisual(element.parentElement || document.body));
    const firstViewportVisuals = visuals.filter((element) => pageTop(element) < viewportHeight).length;

    const longParagraphs = (document.body ? [...document.body.querySelectorAll("p, li, dd, blockquote, figcaption")] : [])
        .filter(isRendered)
        .map((element) => ({
            words: countWords(element.innerText || ""),
            text: (element.innerText || "").trim().slice(0, 60),
        }))
        .filter((paragraph) => paragraph.words > budget.paragraphWords);

    const hasSurface = (style) =>
        (parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== "none") ||
        style.boxShadow !== "none" ||
        !["rgba(0, 0, 0, 0)", "transparent"].includes(style.backgroundColor);

    const isCard = (element) => {
        if (!isRendered(element)) return false;
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        return (
            parseFloat(style.borderTopLeftRadius) > 0 &&
            hasSurface(style) &&
            box.width >= MINIMUM_CARD_WIDTH &&
            box.height >= MINIMUM_CARD_HEIGHT &&
            box.width < viewportWidth * 0.8 &&
            !["BUTTON", "A", "INPUT", "SELECT", "TEXTAREA", "LABEL"].includes(element.tagName) &&
            !VISUAL_TAGS.has(element.tagName.toUpperCase())
        );
    };

    const cards = allElements.filter(isCard);
    const containsVisual = (element) => visuals.some((visual) => element.contains(visual));
    const textOnlyCards = cards.filter((card) => !containsVisual(card) && countWords(card.innerText || "") >= 8);
    const wordyCards = cards.filter((card) => {
        const heading = card.querySelector("h1, h2, h3, h4, h5, h6, strong");
        const headingWords = heading ? countWords(heading.innerText || "") : 0;
        return countWords(card.innerText || "") - headingWords > budget.cardWords;
    });

    const shapeOf = (element) => [...element.querySelectorAll("*")].slice(0, 12).map((child) => child.tagName).join(">");
    const repeatedCardGroups = [];
    const seenParents = new Set();
    for (const card of textOnlyCards) {
        const parent = card.parentElement;
        if (!parent || seenParents.has(parent)) continue;
        seenParents.add(parent);
        const siblings = [...parent.children].filter((child) => textOnlyCards.includes(child));
        const groups = new Map();
        for (const sibling of siblings) {
            const shape = shapeOf(sibling);
            groups.set(shape, (groups.get(shape) || 0) + 1);
        }
        for (const count of groups.values()) {
            if (count >= 3) {
                repeatedCardGroups.push({
                    cards: count,
                    sample: (card.innerText || "").trim().slice(0, 50),
                });
            }
        }
    }

    const wordsPerVisual = visuals.length ? Math.round(pageWords / visuals.length) : null;
    const flags = [];
    if (firstViewportWords > budget.firstViewportWords) {
        flags.push(`first viewport has ${firstViewportWords} words (budget ${budget.firstViewportWords})`);
    }
    if (firstViewportVisuals === 0) {
        flags.push("first viewport shows no visual");
    }
    if (wordsPerVisual === null && pageWords > budget.wordsPerVisual) {
        flags.push(`page has ${pageWords} words and no visual`);
    }
    if (wordsPerVisual !== null && wordsPerVisual > budget.wordsPerVisual) {
        flags.push(`${wordsPerVisual} words per visual (budget ${budget.wordsPerVisual})`);
    }
    if (longParagraphs.length) {
        flags.push(`${longParagraphs.length} paragraph(s) over ${budget.paragraphWords} words`);
    }
    if (wordyCards.length) {
        flags.push(`${wordyCards.length} card(s) over ${budget.cardWords} words beside the title`);
    }
    if (repeatedCardGroups.length) {
        flags.push(`${repeatedCardGroups.length} group(s) of 3+ same-shaped text-only cards`);
    }

    return {
        viewport: `${viewportWidth}x${viewportHeight}`,
        firstViewportWords,
        firstViewportVisuals,
        pageWords,
        visuals: visuals.length,
        wordsPerVisual,
        longParagraphs,
        cards: cards.length,
        textOnlyCards: textOnlyCards.length,
        wordyCards: wordyCards.length,
        repeatedCardGroups,
        flags,
        verdict: flags.length ? "over budget" : "within budget",
    };
}

export function textLoadWarnings(report) {
    if (!report || !Array.isArray(report.flags) || report.flags.length === 0) return [];
    return report.flags.map((message) => ({
        kind: "text-load",
        element: "document",
        message,
    }));
}
