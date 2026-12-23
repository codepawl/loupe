export async function applyContentStress(page, factor = 1.5) {
    const safeFactor = Number.isFinite(factor) && factor > 1 ? factor : 1.5;
    return page.evaluate(async (expansionFactor) => {
        const skipTags = new Set([
            "SCRIPT",
            "STYLE",
            "NOSCRIPT",
            "SVG",
            "CANVAS",
            "CODE",
            "PRE",
            "KBD",
            "SAMP",
            "TEXTAREA",
            "INPUT",
            "SELECT",
            "OPTION",
        ]);
        const letterPattern = /\p{L}/u;
        const targets = [];

        const isVisibleElement = (element) => {
            if (!element || element.nodeType !== 1) {
                return false;
            }
            if (element.closest('[hidden], [hidden="until-found"], [aria-hidden="true"]')) {
                return false;
            }
            const style = getComputedStyle(element);
            if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
                return false;
            }
            const rect = element.getBoundingClientRect();
            return rect.width > 1 && rect.height > 1;
        };

        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                const parent = node.parentElement;
                if (!parent) {
                    return NodeFilter.FILTER_REJECT;
                }
                for (let ancestor = parent; ancestor; ancestor = ancestor.parentElement) {
                    if (skipTags.has(ancestor.tagName)) {
                        return NodeFilter.FILTER_REJECT;
                    }
                }
                if (!isVisibleElement(parent)) {
                    return NodeFilter.FILTER_REJECT;
                }
                const trimmed = (node.nodeValue || "").trim();
                if (trimmed.length < 4 || !letterPattern.test(trimmed)) {
                    return NodeFilter.FILTER_REJECT;
                }
                return NodeFilter.FILTER_ACCEPT;
            },
        });

        let currentNode = walker.nextNode();
        while (currentNode) {
            targets.push(currentNode);
            currentNode = walker.nextNode();
        }

        const expandText = (rawText) => {
            const leading = rawText.match(/^\s*/)?.[0] || "";
            const trailing = rawText.match(/\s*$/)?.[0] || "";
            const trimmed = rawText.trim();
            const targetLength = Math.ceil(trimmed.length * expansionFactor);
            if (targetLength <= trimmed.length) {
                return rawText;
            }
            const words = trimmed.split(/\s+/).filter(Boolean);
            if (words.length === 0) {
                return rawText;
            }
            const extraWords = [];
            let combinedLength = trimmed.length;
            let wordIndex = 0;
            while (combinedLength < targetLength && extraWords.length < 80) {
                const word = words[wordIndex % words.length];
                extraWords.push(word);
                combinedLength += 1 + word.length;
                wordIndex += 1;
            }
            return `${leading}${trimmed} ${extraWords.join(" ")}${trailing}`;
        };

        let expandedNodes = 0;
        for (const textNode of targets) {
            const original = textNode.nodeValue || "";
            const expanded = expandText(original);
            if (expanded !== original) {
                textNode.nodeValue = expanded;
                expandedNodes += 1;
            }
        }

        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return { expandedNodes };
    }, safeFactor);
}
