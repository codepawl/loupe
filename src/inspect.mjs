import { createInspectContext } from "./detectors/context.mjs";
import { runLayoutDetectors } from "./detectors/layout.mjs";
import { runSpacingDetectors } from "./detectors/spacing.mjs";
import { runVisualDetectors } from "./detectors/visual.mjs";

const INSPECT_PAGE_FN = new Function(
    "evalOptions",
    `
const createInspectContext = ${createInspectContext.toString()};
const runLayoutDetectors = ${runLayoutDetectors.toString()};
const runVisualDetectors = ${runVisualDetectors.toString()};
const runSpacingDetectors = ${runSpacingDetectors.toString()};
const ctx = createInspectContext(evalOptions);
runLayoutDetectors(ctx);
runVisualDetectors(ctx);
runSpacingDetectors(ctx);
return ctx.finalize();
`
);

export async function inspectPageState(page, inspectOptions = {}) {
    return page.evaluate(INSPECT_PAGE_FN, { slopCopy: Boolean(inspectOptions.slopCopy) });
}
