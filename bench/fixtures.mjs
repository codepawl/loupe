export const CLEAN_FIXTURES = [
    {
        name: "saas-landing",
        viewports: ["desktop", "mobile"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; font-family: system-ui, sans-serif; color: #18181b; background: #fff; }
          header { display: flex; align-items: center; justify-content: space-between; padding: 12px 20px; border-bottom: 1px solid #e4e4e7; gap: 12px; }
          nav { display: flex; gap: 16px; }
          nav a { color: #18181b; text-decoration: none; white-space: nowrap; font-size: 14px; }
          main { max-width: 960px; margin: 0 auto; padding: 32px 20px; }
          h1 { font-size: 32px; margin: 0 0 12px; }
          .lead { font-size: 16px; max-width: 60ch; color: #3f3f46; }
          .cta { display: inline-flex; align-items: center; height: 38px; padding: 0 18px; background: #111114; color: #fff; border: 0; border-radius: 999px; margin-top: 12px; }
          .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin-top: 28px; }
          .card { border: 1px solid #e4e4e7; border-radius: 12px; padding: 16px; }
          footer { border-top: 1px solid #e4e4e7; padding: 16px 20px; display: flex; gap: 16px; font-size: 13px; }
          footer a { color: #3f3f46; }
        </style></head>
        <body>
          <header><a href="#top">Acme</a><nav><a href="#features">Features</a><a href="#pricing">Pricing</a></nav></header>
          <main>
            <h1 id="top">Simple workflow tooling</h1>
            <p class="lead">Built for small engineering teams shipping reliable software on desktop and mobile viewports.</p>
            <button type="button" class="cta">Get started</button>
            <section id="features" class="grid">
              <article class="card"><h2>Fast</h2><p>Zero configuration required to begin testing layouts.</p></article>
              <article class="card"><h2>Accurate</h2><p>Deterministic geometry rules with minimal false positives.</p></article>
            </section>
          </main>
          <footer id="pricing"><a href="#docs">Documentation</a><a href="#privacy">Privacy</a></footer>
        </body></html>`,
    },
    {
        name: "docs-page",
        viewports: ["desktop", "mobile"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; font-family: system-ui, sans-serif; color: #18181b; background: #fff; padding-top: 56px; }
          header { position: fixed; top: 0; left: 0; right: 0; height: 56px; background: #fff; border-bottom: 1px solid #e4e4e7; display: flex; align-items: center; padding: 0 20px; z-index: 10; }
          main { max-width: 760px; margin: 0 auto; padding: 24px 20px; }
          h1 { font-size: 28px; margin: 0 0 12px; }
          p { font-size: 15px; max-width: 62ch; line-height: 1.5; }
          pre { background: #18181b; color: #f4f4f5; padding: 14px; border-radius: 8px; overflow-x: auto; }
        </style></head>
        <body>
          <header><strong>Docs</strong></header>
          <main>
            <h1>Error Handling</h1>
            <p>Values like <code>undefined</code> and <code>NaN</code> inside code examples should never trigger broken copy errors.</p>
            <pre><code>const value = undefined;
const count = Number.isNaN(value) ? 0 : value;</code></pre>
          </main>
        </body></html>`,
    },
    {
        name: "app-dashboard",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; font-family: system-ui, sans-serif; color: #18181b; background: #f4f4f5; display: flex; min-height: 100vh; }
          aside { width: 260px; background: #fff; border-right: 1px solid #e4e4e7; padding: 12px; display: flex; flex-direction: column; gap: 6px; }
          aside button { width: 100%; height: 34px; text-align: left; border: 1px solid #e4e4e7; background: #fff; border-radius: 6px; padding: 0 10px; }
          .workspace { flex: 1; display: flex; flex-direction: column; }
          header { height: 48px; background: #fff; border-bottom: 1px solid #e4e4e7; display: flex; align-items: center; gap: 8px; padding: 0 12px; }
          .icon { width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid #e4e4e7; border-radius: 6px; background: #fff; }
          main { padding: 20px; }
          h1 { font-size: 22px; margin: 0 0 12px; }
        </style></head>
        <body>
          <aside>
            <button type="button">Overview</button>
            <button type="button">Threads</button>
            <button type="button" style="margin-top:auto;">Settings</button>
          </aside>
          <div class="workspace">
            <header>
              <button type="button" class="icon" aria-label="Toggle sidebar"><svg width="16" height="16"><rect width="16" height="16"/></svg></button>
              <button type="button" class="icon" aria-label="Back"><svg width="16" height="16"><rect width="16" height="16"/></svg></button>
              <button type="button" class="icon" aria-label="Forward"><svg width="16" height="16"><rect width="16" height="16"/></svg></button>
            </header>
            <main><h1>Dashboard</h1><p>Aligned sidebar and uniform toolbar icons.</p></main>
          </div>
        </body></html>`,
    },
    {
        name: "accessible-form",
        viewports: ["desktop", "mobile"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #18181b; background: #fff; }
          form { max-width: 420px; display: flex; flex-direction: column; gap: 12px; }
          label { display: block; font-size: 14px; font-weight: 500; margin-bottom: 4px; }
          input, select, textarea { width: 100%; padding: 8px 10px; border: 1px solid #d4d4d8; border-radius: 6px; font-size: 14px; }
          button { height: 38px; border: 0; border-radius: 8px; background: #111114; color: #fff; font-size: 14px; }
        </style></head>
        <body>
          <h1>Contact support</h1>
          <form>
            <div><label for="email">Email</label><input id="email" type="email" /></div>
            <div><label for="topic">Topic</label><select id="topic"><option>Billing</option><option>Technical</option></select></div>
            <div><label for="notes">Details</label><textarea id="notes" rows="3"></textarea></div>
            <button type="button">Save draft</button>
          </form>
        </body></html>`,
    },
    {
        name: "modal-and-tabs",
        viewports: ["desktop"],
        crawl: true,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 20px; font-family: system-ui, sans-serif; }
          .tabs { display: flex; gap: 8px; margin-bottom: 12px; }
          button { height: 34px; padding: 0 12px; }
          dialog { border: 1px solid #d4d4d8; padding: 20px; border-radius: 8px; width: 280px; }
          dialog::backdrop { background: rgba(0,0,0,0.4); }
        </style></head>
        <body>
          <div class="tabs" role="tablist">
            <button type="button" role="tab" aria-selected="true">General</button>
            <button type="button" role="tab" aria-selected="false" onclick="this.setAttribute('aria-selected','true')">Security</button>
          </div>
          <button type="button" id="open" aria-expanded="false">Open dialog</button>
          <dialog id="modal">
            <p>Dialog content</p>
            <button type="button" id="close">Close</button>
          </dialog>
          <script>
            const open = document.getElementById("open");
            const modal = document.getElementById("modal");
            const close = document.getElementById("close");
            open.addEventListener("click", () => { modal.showModal(); open.setAttribute("aria-expanded", "true"); });
            close.addEventListener("click", () => { modal.close(); open.setAttribute("aria-expanded", "false"); });
            modal.addEventListener("close", () => { open.setAttribute("aria-expanded", "false"); });
          </script>
        </body></html>`,
    },
    {
        name: "dark-mode-app",
        viewports: ["desktop", "mobile"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; }
          h1 { font-size: 28px; margin: 0 0 8px; }
          p { font-size: 15px; color: #e2e8f0; max-width: 60ch; }
          img { width: 160px; height: 90px; object-fit: cover; border-radius: 8px; display: block; margin-top: 16px; }
        </style></head>
        <body>
          <h1>Dark surface</h1>
          <p>High-contrast light copy rendered cleanly over a dark slate surface with properly cropped media.</p>
          <img id="cover" alt="" />
          <script>
            const canvas = document.createElement("canvas");
            canvas.width = 320;
            canvas.height = 180;
            const context = canvas.getContext("2d");
            context.fillStyle = "#334155";
            context.fillRect(0, 0, 320, 180);
            document.getElementById("cover").src = canvas.toDataURL("image/png");
          </script>
        </body></html>`,
    },
    {
        name: "mobile-nav-drawer",
        viewports: ["desktop", "mobile"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: system-ui, sans-serif; }
          .sidebar { padding: 12px; width: 220px; }
          .backdrop { position: fixed; inset: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.3); border: 0; z-index: 10; }
          .menu { position: fixed; top: 12px; left: 12px; width: 180px; background: #fff; border: 1px solid #d4d4d8; z-index: 20; display: flex; flex-direction: column; }
          button { height: 34px; text-align: left; }
        </style></head>
        <body>
          <div class="sidebar"><button type="button">New thread</button></div>
          <button type="button" class="backdrop" aria-label="Close menu"></button>
          <div class="menu" role="menu"><button type="button">File</button><button type="button">Edit</button></div>
        </body></html>`,
    },
    {
        name: "pricing-cards",
        viewports: ["desktop", "mobile"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #18181b; background: #fff; }
          h1 { font-size: 28px; margin: 0 0 16px; }
          .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
          .card { border: 1px solid #e4e4e7; border-radius: 12px; padding: 16px; }
          .tags { display: flex; gap: 6px; margin-bottom: 8px; }
          .tag { font-size: 11px; padding: 2px 8px; border-radius: 6px; background: #f4f4f5; color: #18181b; }
        </style></head>
        <body>
          <h1>Plans</h1>
          <div class="grid">
            <article class="card"><div class="tags"><span class="tag">Free</span><span class="tag">OSS</span></div><h2>Starter</h2><p>Core checks for local development.</p></article>
            <article class="card"><div class="tags"><span class="tag">Team</span><span class="tag">CI</span></div><h2>Standard</h2><p>Shared config and quality benchmarks.</p></article>
          </div>
        </body></html>`,
    },
    {
        name: "editorial-article",
        viewports: ["desktop", "mobile"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 32px 20px; font-family: system-ui, sans-serif; color: #18181b; background: #fff; }
          article { max-width: 62ch; margin: 0 auto; }
          h1 { font-size: 30px; margin: 0 0 12px; }
          p { font-size: 16px; line-height: 1.6; }
          a { color: #111114; }
        </style></head>
        <body>
          <article>
            <h1>Why deterministic layout checks beat guesswork</h1>
            <p>Checking rendered bounding boxes directly catches real regressions in milliseconds without maintaining brittle selectors or burning vision tokens on every edit.</p>
            <p>Read the <a href="#notes">engineering notes</a> for benchmarks across desktop and mobile viewports.</p>
          </article>
        </body></html>`,
    },
    {
        name: "indented-tree-sidebar",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; font-family: system-ui, sans-serif; display: flex; }
          aside { width: 272px; height: 100vh; display: flex; flex-direction: column; padding: 12px; gap: 6px; border-right: 1px solid #e4e4e7; }
          aside button { width: 100%; height: 34px; text-align: left; border: 1px solid #d4d4d8; background: #fff; border-radius: 6px; padding: 0 10px; }
          .nested { padding-left: 16px; }
        </style></head>
        <body>
          <aside>
            <button type="button">Workspace</button>
            <div class="nested"><button type="button">Nested item</button></div>
          </aside>
          <main style="padding:20px;"><h1>Main</h1></main>
        </body></html>`,
    },
    {
        name: "focus-ring-tailwind-style",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          button, a { display: inline-flex; align-items: center; height: 36px; padding: 0 14px; margin-right: 8px; border: 1px solid #d4d4d8; border-radius: 8px; background: #fff; color: #18181b; text-decoration: none; }
          button:focus-visible, a:focus-visible { outline: none; box-shadow: 0 0 0 3px #2563eb; }
        </style></head>
        <body>
          <h1>Custom Focus Ring</h1>
          <button type="button">Primary</button>
          <a href="#docs">Docs</a>
        </body></html>`,
    },
    {
        name: "stress-responsive-320",
        viewports: ["reflow"],
        crawl: false,
        stress: true,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 16px; font-family: system-ui, sans-serif; }
          h1 { font-size: 22px; margin: 0 0 8px; }
          p { font-size: 14px; line-height: 1.5; max-width: 100%; }
          .card { border: 1px solid #e4e4e7; border-radius: 10px; padding: 12px; width: 100%; }
        </style></head>
        <body>
          <div class="card">
            <h1>Responsive heading</h1>
            <p>Reflows cleanly across narrow screens when copy grows longer in translation.</p>
          </div>
        </body></html>`,
    },
    {
        name: "canvas-shader-tabs",
        viewports: ["desktop"],
        crawl: true,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 20px; font-family: system-ui, sans-serif; }
          .tabs { display: flex; gap: 8px; margin-bottom: 12px; }
          button { height: 34px; padding: 0 12px; border: 1px solid #d4d4d8; background: #fff; }
          canvas { display: block; border: 1px solid #d4d4d8; }
        </style></head>
        <body>
          <div class="tabs">
            <button type="button" id="solid">Solid</button>
            <button type="button" id="stripe">Stripe</button>
          </div>
          <canvas id="stage" width="240" height="120"></canvas>
          <script>
            const canvas = document.getElementById("stage");
            const context = canvas.getContext("2d");
            context.fillStyle = "#e4e4e7";
            context.fillRect(0, 0, 240, 120);
            document.getElementById("solid").addEventListener("click", () => {
              context.fillStyle = "#18181b";
              context.fillRect(0, 0, 240, 120);
            });
            document.getElementById("stripe").addEventListener("click", () => {
              context.fillStyle = "#2563eb";
              context.fillRect(0, 0, 240, 120);
            });
          </script>
        </body></html>`,
    },
    {
        name: "non-modal-banner",
        viewports: ["desktop"],
        crawl: true,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 20px; font-family: system-ui, sans-serif; }
          button { height: 34px; padding: 0 12px; }
          .banner { margin-top: 12px; padding: 12px; border: 1px solid #d4d4d8; width: 280px; }
        </style></head>
        <body>
          <button type="button" id="toggle" aria-expanded="false">Info</button>
          <a href="#outside">Outside Link</a>
          <div class="banner" id="banner" role="dialog" hidden>
            <p style="margin:0 0 8px;">Non-modal notice</p>
            <button type="button" id="dismiss">Got it</button>
          </div>
          <script>
            const toggle = document.getElementById("toggle");
            const banner = document.getElementById("banner");
            const dismiss = document.getElementById("dismiss");
            toggle.addEventListener("click", () => { banner.hidden = false; toggle.setAttribute("aria-expanded", "true"); });
            dismiss.addEventListener("click", () => { banner.hidden = true; toggle.setAttribute("aria-expanded", "false"); });
            document.addEventListener("keydown", (event) => {
              if (event.key === "Escape") { banner.hidden = true; toggle.setAttribute("aria-expanded", "false"); }
            });
          </script>
        </body></html>`,
    },
    {
        name: "full-bleed-hero-xl",
        viewports: ["desktop-xl"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; font-family: system-ui, sans-serif; color: #111114; background: #fff; }
          .hero-backdrop { position: fixed; inset: 0 0 auto 0; height: 420px; background: linear-gradient(135deg, #f3ece2 0%, #e7eef8 100%); pointer-events: none; z-index: 0; }
          main { position: relative; z-index: 1; max-width: 960px; margin: 0 auto; padding: 96px 24px; }
          h1 { font-size: 40px; margin: 0 0 12px; }
          p { font-size: 16px; line-height: 1.6; max-width: 60ch; }
        </style></head>
        <body>
          <div class="hero-backdrop" aria-hidden="true"></div>
          <main>
            <h1>Edge-to-edge canvas</h1>
            <p>Full-bleed backdrop spans the entire 1920px viewport without empty side gaps.</p>
          </main>
        </body></html>`,
    },
    {
        name: "spacious-install-card",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 40px; font-family: system-ui, sans-serif; color: #111114; background: #fafafa; }
          .card { max-width: 640px; padding: 28px 30px; border: 1px solid #d4d4d8; border-radius: 12px; background: #fff; display: flex; flex-direction: column; gap: 18px; }
          .head { display: flex; align-items: center; justify-content: space-between; gap: 24px; }
          h2 { margin: 0; font-size: 20px; }
          .switcher { display: inline-flex; gap: 4px; padding: 4px; border-radius: 999px; background: #f4f4f5; }
          .switcher button { border: 0; background: transparent; padding: 8px 14px; border-radius: 999px; font-size: 13px; color: #3f3f46; }
          .switcher button[aria-pressed="true"] { background: #111114; color: #fff; }
          pre { margin: 0; padding: 16px 18px; border-radius: 10px; background: #111114; color: #fafafa; font-size: 13px; }
        </style></head>
        <body>
          <section class="card">
            <div class="head">
              <h2>Install package</h2>
              <div class="switcher">
                <button type="button" aria-pressed="true">npm</button>
                <button type="button" aria-pressed="false">pnpm</button>
              </div>
            </div>
            <pre><code>npm install @codepawlhq/loupe</code></pre>
          </section>
        </body></html>`,
    },
];

export const BROKEN_FIXTURES = [
    {
        name: "overlap-and-clip",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["overlap", "viewport-clip", "horizontal-overflow"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: sans-serif; }
          .a, .b { position: absolute; top: 40px; width: 120px; height: 40px; }
          .a { left: 20px; }
          .b { left: 80px; }
          .clip { position: absolute; top: 120px; left: 1240px; width: 120px; height: 36px; }
        </style></head>
        <body>
          <button type="button" class="a">Alpha</button>
          <button type="button" class="b">Beta</button>
          <button type="button" class="clip">Offscreen</button>
        </body></html>`,
    },
    {
        name: "sticky-occlusion",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["text-occluded", "surface-overlap"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: sans-serif; }
          header { position: fixed; top: 0; left: 0; right: 0; height: 60px; background: #111; color: #fff; z-index: 10; }
          h1 { margin: 16px 16px 0; font-size: 20px; }
          a.straddle { position: relative; display: block; margin-top: 4px; height: 60px; width: 200px; background: #eee; }
          .spacer { height: 900px; }
        </style></head>
        <body>
          <header>Header</header>
          <h1>Covered Heading</h1>
          <a class="straddle" href="#x">Cut by header</a>
          <div class="spacer"></div>
        </body></html>`,
    },
    {
        name: "orphan-and-icon-mismatch",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["orphan-wrap", "sibling-size-mismatch"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: sans-serif; }
          header { display: flex; align-items: center; gap: 6px; padding: 8px 12px; }
          .lg { width: 28px; height: 28px; }
          .sm { width: 24px; height: 24px; }
          .pills { display: flex; flex-wrap: wrap; gap: 6px; width: 440px; padding: 12px; }
          .pills button { height: 34px; padding: 0 14px; white-space: nowrap; }
        </style></head>
        <body>
          <header>
            <button type="button" class="lg" aria-label="Toggle"><svg width="16" height="16"></svg></button>
            <button type="button" class="sm" aria-label="Back"><svg width="14" height="14"></svg></button>
          </header>
          <div class="pills">
            <button type="button">Antigravity</button>
            <button type="button">Codex Provider</button>
            <button type="button">Claude Code CLI</button>
            <button type="button">Ollama / OpenAI</button>
          </div>
        </body></html>`,
    },
    {
        name: "sidebar-alignment-drift",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["asymmetric-sibling-alignment"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; display: flex; font-family: sans-serif; }
          aside { width: 272px; height: 100vh; display: flex; flex-direction: column; padding: 12px; border-right: 1px solid #ddd; }
          .wrap { flex: 1; padding-right: 2px; }
          aside button { width: 100%; height: 34px; }
        </style></head>
        <body>
          <aside>
            <div class="wrap"><button type="button">+ New thread</button></div>
            <div><button type="button">Settings</button></div>
          </aside>
        </body></html>`,
    },
    {
        name: "kitchen-sink-slop",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["text-collision", "bad-control-wrap", "contrast-check"],
        expectedWarnings: ["chrome-budget", "badge-pill-sprawl", "action-overload"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; font-family: sans-serif; padding: 140px 16px 80px; }
          .topbar { position: fixed; top: 0; left: 0; right: 0; height: 64px; background: #fff; border-bottom: 1px solid #ddd; display: flex; align-items: center; padding: 0 12px; z-index: 10; }
          .promo { position: fixed; top: 64px; left: 0; right: 0; height: 52px; background: #111; color: #fff; display: flex; align-items: center; justify-content: center; z-index: 9; }
          .bottombar { position: fixed; bottom: 0; left: 0; right: 0; height: 64px; background: #fff; border-top: 1px solid #ddd; display: flex; align-items: center; justify-content: space-around; z-index: 10; }
          .nav-wrap { max-width: 90px; line-height: 1.2; padding: 4px; background: transparent; border: 0; }
          .collide { position: relative; height: 40px; }
          .collide p { margin: 0; font-size: 14px; font-weight: 600; width: 220px; }
          .collide span { position: absolute; top: 0; left: 48px; background: #fef3c7; padding: 2px 6px; font-size: 11px; }
          .low { color: #c8c8cc; background: #fff; font-size: 13px; }
          .pills { display: flex; gap: 6px; }
          .pill { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #eef2ff; color: #3730a3; }
          .bar { display: flex; gap: 6px; margin-top: 8px; }
          .bar button { height: 32px; }
        </style></head>
        <body>
          <header class="topbar"><button type="button" class="nav-wrap">Analytics & Reports</button></header>
          <div class="promo">Promo banner</div>
          <main>
            <div class="collide"><p>Monthly Revenue Growth</p><span>LIVE</span></div>
            <p class="low">Faint text that fails contrast on white.</p>
            <div class="pills">
              <span class="pill">A</span><span class="pill">B</span><span class="pill">C</span>
              <span class="pill">D</span><span class="pill">E</span><span class="pill">F</span>
            </div>
            <div class="bar" role="toolbar">
              <button type="button">1</button><button type="button">2</button><button type="button">3</button>
              <button type="button">4</button><button type="button">5</button><button type="button">6</button>
              <button type="button">7</button><button type="button">8</button>
            </div>
          </main>
          <div class="bottombar"><span>Home</span></div>
        </body></html>`,
    },
    {
        name: "broken-media-and-copy",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["broken-image", "distorted-image", "placeholder-copy"],
        expectedWarnings: ["missing-alt-text"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          .stretch { width: 160px; height: 160px; object-fit: fill; display: block; }
          .no-alt { width: 64px; height: 64px; display: block; }
        </style></head>
        <body>
          <p>Total: [object Object] | Rate: $NaN%</p>
          <img src="/missing.png" alt="Broken" />
          <img id="stretch" class="stretch" alt="Stretched" />
          <img id="noalt" class="no-alt" />
          <script>
            const canvas = document.createElement("canvas");
            canvas.width = 400;
            canvas.height = 100;
            const context = canvas.getContext("2d");
            context.fillStyle = "#2563eb";
            context.fillRect(0, 0, 400, 100);
            const url = canvas.toDataURL("image/png");
            document.getElementById("stretch").src = url;
            document.getElementById("noalt").src = url;
          </script>
        </body></html>`,
    },
    {
        name: "grid-blowout-code",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["grid-blowout"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 16px; }
          .card { display: grid; width: 260px; border: 1px solid #d4d4d8; padding: 12px; }
          pre { margin: 0; width: 420px; background: #18181b; color: #fff; padding: 8px; }
        </style></head>
        <body>
          <div class="card"><pre>const longLine = "grid-blowout-without-min-width-zero";</pre></div>
        </body></html>`,
    },
    {
        name: "form-and-unlabeled",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["unlabeled-control", "unlabeled-input"],
        expectedWarnings: ["unlabeled-input"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>button { width: 32px; height: 32px; }</style></head>
        <body>
          <button type="button"></button>
          <input type="text" />
          <input type="email" placeholder="Enter email" />
        </body></html>`,
    },
    {
        name: "overlays-and-menus",
        viewports: ["desktop"],
        crawl: true,
        expectedFindings: ["undismissible-popover", "all-disabled-menu", "nested-scroll"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 20px; font-family: sans-serif; }
          .menu { position: fixed; top: 80px; left: 20px; width: 220px; height: 140px; overflow-y: auto; background: #fff; border: 1px solid #ccc; }
          .inner { height: 90px; overflow-y: auto; }
          .row { height: 48px; }
          .spacer { height: 120px; }
          .stuck { position: fixed; top: 80px; left: 280px; width: 180px; background: #fff; border: 1px solid #ccc; display: flex; flex-direction: column; }
        </style></head>
        <body>
          <button type="button" id="more" aria-haspopup="menu" aria-expanded="false">More</button>
          <div class="menu" role="menu">
            <div class="inner"><button type="button" disabled class="row">One</button><button type="button" disabled class="row">Two</button><div class="spacer"></div></div>
            <div class="spacer"></div>
          </div>
          <div class="stuck" id="stuck" role="menu" hidden><button type="button">Copy</button><button type="button">Export</button></div>
          <script>
            document.getElementById("more").addEventListener("click", () => {
              document.getElementById("stuck").hidden = false;
              document.getElementById("more").setAttribute("aria-expanded", "true");
            });
          </script>
        </body></html>`,
    },
    {
        name: "crowded-cards-and-type",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["tiny-target", "crowded-targets", "nested-card-depth", "weak-hierarchy"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 16px; font-family: system-ui, sans-serif; }
          h1 { font-size: 14px; margin: 0 0 8px; }
          p.micro { font-size: 9px; }
          .cluster { display: flex; gap: 2px; }
          .cluster button { width: 18px; height: 18px; padding: 0; }
          .card { border: 1px solid #d4d4d8; border-radius: 10px; padding: 12px; margin-top: 12px; }
        </style></head>
        <body>
          <h1>Flat heading</h1>
          <p>Normal body copy sentence that makes the heading hierarchy look completely inverted and flat.</p>
          <p class="micro">Tiny unreadable micro text caption here.</p>
          <div class="cluster">
            <button type="button" aria-label="Pin">•</button>
            <button type="button" aria-label="Star">★</button>
          </div>
          <div class="card"><div class="card"><div class="card"><p style="margin:0;">Deeply nested card.</p></div></div></div>
        </body></html>`,
    },
    {
        name: "modal-focus-escape",
        viewports: ["desktop"],
        crawl: true,
        expectedFindings: ["focus-trap"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 20px; font-family: system-ui, sans-serif; }
          button { height: 34px; padding: 0 12px; }
          .backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; }
          .backdrop[hidden] { display: none; }
          .dialog { background: #fff; padding: 20px; border-radius: 8px; width: 260px; }
        </style></head>
        <body>
          <button type="button" id="open" aria-expanded="false">Open dialog</button>
          <a href="#bg">Background link</a>
          <div class="backdrop" id="modal" hidden>
            <div role="dialog" aria-modal="true" class="dialog">
              <p>No focus trap here</p>
              <button type="button" id="close">Close</button>
            </div>
          </div>
          <script>
            const open = document.getElementById("open");
            const modal = document.getElementById("modal");
            const close = document.getElementById("close");
            open.addEventListener("click", () => { modal.hidden = false; open.setAttribute("aria-expanded", "true"); close.focus(); });
            close.addEventListener("click", () => { modal.hidden = true; open.setAttribute("aria-expanded", "false"); });
            document.addEventListener("keydown", (event) => {
              if (event.key === "Escape") { modal.hidden = true; open.setAttribute("aria-expanded", "false"); }
            });
          </script>
        </body></html>`,
    },
    {
        name: "suppressed-focus-outline",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["focus-visible"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          *:focus, *:focus-visible { outline: none; box-shadow: none; }
          button { height: 34px; padding: 0 12px; }
        </style></head>
        <body>
          <h1>Invisible focus</h1>
          <button type="button">Action</button>
        </body></html>`,
    },
    {
        name: "stress-wrap-break",
        viewports: ["desktop"],
        crawl: false,
        stress: true,
        expectedFindings: ["bad-control-wrap"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: system-ui, sans-serif; }
          header { display: flex; align-items: center; padding: 10px 16px; border-bottom: 1px solid #e4e4e7; }
          header button { max-width: 112px; line-height: 1.2; padding: 6px 10px; }
        </style></head>
        <body>
          <header><button type="button">Save Changes</button></header>
        </body></html>`,
    },
    {
        name: "reflow-320-overflow",
        viewports: ["reflow"],
        crawl: false,
        expectedFindings: ["horizontal-overflow"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 12px; font-family: system-ui, sans-serif; }
          .fixed-box { width: 380px; border: 1px solid #d4d4d8; padding: 12px; }
        </style></head>
        <body>
          <div class="fixed-box">Too wide for 320px reflow viewport.</div>
        </body></html>`,
    },
    {
        name: "capped-backdrop-gap-xl",
        viewports: ["desktop-xl"],
        crawl: false,
        expectedFindings: ["backdrop-gap"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: system-ui, sans-serif; color: #111114; background: #fff; }
          .cp-hero-backdrop { position: fixed; top: 0; left: 50%; transform: translateX(-50%); width: 1280px; height: 480px; background: linear-gradient(135deg, #d6e4ff 0%, #f9e1d2 100%); pointer-events: none; }
          main { position: relative; z-index: 1; max-width: 720px; margin: 0 auto; padding: 96px 24px; }
        </style></head>
        <body>
          <div class="cp-hero-backdrop" aria-hidden="true"></div>
          <main><h1>Capped backdrop</h1><p>Leaves blank side bands on 1920px desktop-xl.</p></main>
        </body></html>`,
    },
    {
        name: "cramped-bordered-card",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["cramped-spacing"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 32px; font-family: system-ui, sans-serif; color: #111114; background: #fff; }
          .tight-card { width: 320px; border: 1px solid #d4d4d8; border-radius: 10px; padding: 4px; background: #fff; }
          .tight-card p { margin: 0; font-size: 14px; line-height: 1.4; }
        </style></head>
        <body>
          <div class="tight-card"><p>Text pressed too tightly against the card border on all sides.</p></div>
        </body></html>`,
    },
];
