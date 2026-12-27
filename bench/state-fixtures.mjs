// Each pair changes one condition. Vary the UI geometry as well as the viewport.
export function stateFixtures(broken) {
    const fixtures = [];
    const sizes = ["desktop", "desktop-lg", "tablet", "tablet-landscape", "mobile", "reflow"];
    for (const [i, viewport] of sizes.entries()) {
        const n = 16 + i * 2;
        const style = '<style>*{box-sizing:border-box}body{margin:0;padding:16px;font:16px Arial;background:white;color:black}' +
            'button,input{font:16px Arial;height:44px;padding:8px 12px;background:white;color:black;border:1px solid #555}' +
            'button{display:grid;place-items:center;min-width:44px}svg{display:block}th,td{padding:12px;border-bottom:1px solid}</style>';
        const add = (kind, content, severity = "warning", opts = {}) => {
            const fixture = {
                name: (broken ? "bad-" : "ok-") + kind + "-" + viewport,
                html: '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Audit</title>' +
                    style + '<body>' + content + '</body></html>',
                viewports: [viewport], crawl: false, ...opts,
            };
            if (broken) fixture[severity === "warning" ? "expectedWarnings" : "expectedFindings"] = [kind];
            fixtures.push(fixture);
        };
        const icon = (color, x, offset) => '<button aria-label="Add" style="padding:0;width:44px"><svg width="' + n +
            '" height="' + n + '" viewBox="0 0 24 24" style="transform:translateX(' + offset +
            'px)"><rect x="' + x + '" y="4" width="16" height="16" fill="' + color + '"/></svg></button>';
        add("invisible-icon", icon(broken ? "#fafafa" : "#333", 4, 0), "finding");
        add("svg-viewbox-clipped", icon("black", broken ? 11 : 4, 0), "finding");
        add("icon-off-center", icon("black", 4, broken ? 7 : 2));
        const dark = '<style>:root{color-scheme:dark}body{background:#111;color:white}</style><p>Account settings</p>';
        add("dark-mode-white-input", dark + '<input aria-label="Name" style="width:' + (n * 9) +
            'px;background:' + (broken ? 'white;color:black' : '#222;color:white') + '">');
        add("dark-mode-white-island", dark + '<section ' + (broken ? '' : 'data-theme="light"') +
            ' style="padding:20px;min-height:' + (n * 5) + 'px;background:white;color:black">Account overview</section>');
        const cards = (height, footer) => '<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:12px">' +
            [0,1].map(j => '<article style="background:#eee;padding:16px;position:relative;height:' +
                (130 + n + j * height) + 'px">Plan<footer style="position:absolute;bottom:' +
                (16 + j * footer) + 'px">Pricing</footer></article>').join("") + '</div>';
        add("uneven-card-row", cards(broken ? 21 : 4, 0));
        add("misaligned-card-footer", cards(0, broken ? 16 : 4));
        add("input-text-clipped", '<input aria-label="Name" value="Example" style="font-size:' + n +
            'px;height:' + (broken ? n + 10 : n + 24) + 'px;width:220px">');
        add("placeholder-clipped", '<input aria-label="Search" placeholder="Search transactions" style="width:' +
            (broken ? 88 + n : 208 + n) + 'px">');
        add("input-icon-overlap", '<div style="position:relative;width:' + (170 + n) +
            'px"><input aria-label="Search" value="Search transaction history" style="width:100%;padding-right:' +
            (broken ? 4 : 42) + 'px"><i aria-hidden="true" style="position:absolute;right:8px;top:10px;background:black;width:22px;height:22px"></i></div>', "finding");
        add("validation-overlap", '<input aria-label="Name"><div role="alert" style="position:relative;top:' +
            (broken ? -n : n) + 'px">Required</div>', "finding");
        add("raw-empty-table", '<table style="width:' + (n * 10) + 'px"><thead><tr><th>Order</th></tr></thead><tbody>' +
            (broken ? '' : '<tr><td>No entries</td></tr>') + '</tbody></table>');
        const long = '<div style="height:180vh"></div>';
        const bar = '<div style="position:fixed;left:0;width:100%;background:#444;height:' + (n + 40) + 'px;';
        add("sticky-collision", bar + 'top:0"></div><div style="position:sticky;top:' +
            (broken ? 8 : 70) + 'px;background:#999;height:40px"></div>' + long, "finding");
        add("bottom-bar-permanent-occlusion", long + '<button>Continue</button>' +
            (broken ? '' : '<div style="height:90px"></div>') + bar + 'bottom:0"></div>', "finding");
        add("anchor-occluded", bar + 'top:0"></div>' + long + '<h2 id="target" style="scroll-margin-top:' +
            (broken ? 0 : 90) + 'px">Orders</h2>' + long + '<script>location.hash="target"</script>', "finding");
        add("stuck-loading-state", '<main><div class="' + (i % 2 ? 'spinner' : 'skeleton') +
            '" style="background:#ddd;width:160px;height:' + (n + 8) + 'px"></div></main>' +
            (broken ? '' : '<script>setTimeout(()=>document.querySelector("main").textContent="Ready",100)</script>'));
    }
    return fixtures;
}
