export function content(type, n) {
    const head = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>Inventory</title><style>
    body{margin:0;padding:16px;font:16px/1.4 Arial;background:white;color:#171717}
    article,section{display:flex;align-items:center;gap:12px;height:56px}
    button{height:38px;width:64px;font:14px Arial}
    #pay{margin-left:-30px} #dim{color:#eee}
    #block{position:relative;width:120px} #cover{position:absolute;inset:0;background:black;opacity:0}
    #clip{width:100px;height:22px;overflow:hidden}
    #tiny,#twin{width:17px;height:17px;padding:0}
    </style></head><body>
    <section><button id="back">Back</button><button id="pay">Pay</button></section>
    <div id="block"><button id="play">Play</button><div id="cover"></div></div>
    <p id="dim">Pending</p><p id="clip">This line should not be clipped</p>
    <div><button id="tiny" aria-label="Plus">+</button><button id="twin" aria-label="Minus">-</button></div>
    <button id="empty"></button><a href="#absent">Missing section</a>`;
    const sample =
        type === "text"
            ? "<b>Stock</b><span>East</span><span>Ready</span><small>Today</small>"
            : type === "mixed"
              ? "<b>Stock</b><span>East</span><span>Ready</span><button>Open</button>"
              : "<button>Open</button><button>Save</button><button>Copy</button><button>Close</button>";
    const count = Math.floor((n - 13) / 5);
    return (
        head +
        Array.from({ length: count }, (_, i) => '<article id="row' + i + '">' + sample + "</article>").join("") +
        "<span>End</span>".repeat(n - 13 - count * 5) +
        "</body></html>"
    );
}
