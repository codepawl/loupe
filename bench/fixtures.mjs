import { stateFixtures } from "./state-fixtures.mjs";

export const CLEAN_FIXTURES = [
    ...stateFixtures(false),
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
              <article id="docs" class="card"><h2>Fast</h2><p>Zero configuration required to begin testing layouts.</p></article>
              <article id="privacy" class="card"><h2>Accurate</h2><p>Deterministic geometry rules with minimal false positives.</p></article>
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
            <p id="notes">Read the <a href="#notes">engineering notes</a> for benchmarks across desktop and mobile viewports.</p>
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
          <h1 id="docs">Custom Focus Ring</h1>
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
          <div id="outside"></div>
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
    {
        name: "sticky-footer-cta-bar",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; font-family: system-ui, sans-serif; color: #111114; background: #fff; padding-bottom: 84px; }
          main { max-width: 680px; margin: 0 auto; padding: 36px 24px; }
          h1 { font-size: 32px; margin: 0 0 12px; }
          p { font-size: 16px; line-height: 1.6; }
          footer.bar { position: fixed; bottom: 0; left: 0; right: 0; height: 56px; padding: 0 24px; background: #fff; border-top: 1px solid #e4e4e7; display: flex; align-items: center; justify-content: space-between; }
          button { height: 36px; padding: 0 16px; border: 0; border-radius: 999px; background: #111114; color: #fff; font-weight: 500; }
        </style></head>
        <body>
          <main><h1>Release checklist</h1><p>Compact single bottom bar stays well inside the desktop chrome budget.</p></main>
          <footer class="bar"><span>Draft ready</span><button type="button">Continue</button></footer>
        </body></html>`,
    },
    {
        name: "icon-toolbar-uniform",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          [role="toolbar"] { display: inline-flex; gap: 8px; padding: 6px; border: 1px solid #e4e4e7; border-radius: 10px; background: #fff; }
          [role="toolbar"] button { width: 36px; height: 36px; display: grid; place-items: center; border: 1px solid transparent; border-radius: 8px; background: #f4f4f5; color: #18181b; }
        </style></head>
        <body>
          <div role="toolbar" aria-label="Editor tools">
            <button type="button" aria-label="Bold"><svg width="16" height="16"><rect width="12" height="12" x="2" y="2" fill="currentColor"/></svg></button>
            <button type="button" aria-label="Italic"><svg width="16" height="16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg></button>
            <button type="button" aria-label="Code"><svg width="16" height="16"><path d="M2 8h12" stroke="currentColor" stroke-width="2"/></svg></button>
          </div>
        </body></html>`,
    },
    {
        name: "bento-feature-grid",
        viewports: ["desktop", "tablet"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 32px 24px; font-family: system-ui, sans-serif; color: #111114; background: #fafafa; }
          main { max-width: 960px; margin: 0 auto; }
          h1 { font-size: 28px; margin: 0 0 20px; }
          .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
          .tile { min-width: 0; padding: 20px; border: 1px solid #e4e4e7; border-radius: 10px; background: #fff; }
          .tile h2 { font-size: 18px; margin: 0 0 8px; }
          .tile p { font-size: 14px; line-height: 1.5; margin: 0; color: #3f3f46; }
        </style></head>
        <body>
          <main>
            <h1>Core modules</h1>
            <div class="grid">
              <article class="tile"><h2>Layout</h2><p>Checks bounding boxes and wrapping.</p></article>
              <article class="tile"><h2>Visual</h2><p>Measures contrast and card nesting.</p></article>
              <article class="tile"><h2>Spacing</h2><p>Detects tight borders and backdrop gaps.</p></article>
              <article class="tile"><h2>Focus</h2><p>Verifies modal traps and focus rings.</p></article>
            </div>
          </main>
        </body></html>`,
    },
    {
        name: "data-table-scrollable",
        viewports: ["desktop", "mobile"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 24px 16px; font-family: system-ui, sans-serif; color: #111114; background: #fff; }
          .table-wrap { max-width: 100%; overflow-x: auto; border: 1px solid #e4e4e7; border-radius: 8px; }
          table { width: 100%; min-width: 560px; border-collapse: collapse; }
          th, td { text-align: left; padding: 10px 14px; border-bottom: 1px solid #e4e4e7; font-size: 14px; }
        </style></head>
        <body>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Service</th><th>Region</th><th>p50</th><th>Status</th></tr></thead>
              <tbody><tr><td>api</td><td>sin1</td><td>18ms</td><td>Healthy</td></tr></tbody>
            </table>
          </div>
        </body></html>`,
    },
    {
        name: "dropdown-menu-dismissible",
        viewports: ["desktop"],
        crawl: true,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          button { height: 34px; padding: 0 12px; border: 1px solid #d4d4d8; border-radius: 8px; background: #fff; color: #111114; }
          .menu { position: fixed; top: 64px; left: 24px; padding: 8px; border: 1px solid #d4d4d8; border-radius: 8px; background: #fff; display: flex; flex-direction: column; gap: 6px; }
          .menu[hidden] { display: none; }
        </style></head>
        <body>
          <button type="button" id="trigger" aria-expanded="false">Options</button>
          <div id="menu" role="menu" class="menu" hidden>
            <button type="button" role="menuitem">Rename</button>
            <button type="button" role="menuitem">Duplicate</button>
          </div>
          <script>
            const trigger = document.getElementById("trigger");
            const menu = document.getElementById("menu");
            trigger.addEventListener("click", () => {
              const open = menu.hidden;
              menu.hidden = !open;
              trigger.setAttribute("aria-expanded", String(open));
            });
            document.addEventListener("click", (event) => {
              if (!trigger.contains(event.target) && !menu.contains(event.target)) {
                menu.hidden = true;
                trigger.setAttribute("aria-expanded", "false");
              }
            });
          </script>
        </body></html>`,
    },
    {
        name: "segmented-theme-tabs",
        viewports: ["desktop"],
        crawl: true,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          [role="tablist"] { display: inline-flex; gap: 4px; padding: 4px; border-radius: 999px; background: #f4f4f5; }
          [role="tab"] { height: 32px; padding: 0 14px; border: 0; border-radius: 999px; background: transparent; color: #3f3f46; }
          [role="tab"][aria-selected="true"] { background: #111114; color: #fff; }
        </style></head>
        <body>
          <div role="tablist" aria-label="View">
            <button type="button" role="tab" aria-selected="true" id="tab-a">Overview</button>
            <button type="button" role="tab" aria-selected="false" id="tab-b">Metrics</button>
          </div>
          <p id="panel">Overview content</p>
          <script>
            const tabA = document.getElementById("tab-a");
            const tabB = document.getElementById("tab-b");
            const panel = document.getElementById("panel");
            tabA.addEventListener("click", () => { tabA.setAttribute("aria-selected", "true"); tabB.setAttribute("aria-selected", "false"); panel.textContent = "Overview content"; });
            tabB.addEventListener("click", () => { tabB.setAttribute("aria-selected", "true"); tabA.setAttribute("aria-selected", "false"); panel.textContent = "Metrics content"; });
          </script>
        </body></html>`,
    },
    {
        name: "hero-picture-dark",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; font-family: system-ui, sans-serif; background: #111114; color: #f4f4f5; }
          .hero { position: relative; min-height: 360px; display: flex; flex-direction: column; justify-content: center; padding: 48px; }
          h1 { font-size: 36px; margin: 0 0 12px; color: #ffffff; }
          p { font-size: 16px; margin: 0; color: #d4d4d8; max-width: 56ch; }
        </style></head>
        <body>
          <section class="hero">
            <h1>Dark canvas</h1>
            <p>High-contrast foreground copy on a clean dark background surface.</p>
          </section>
        </body></html>`,
    },
    {
        name: "badge-metadata-row",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #111114; background: #fff; }
          .card { max-width: 420px; padding: 20px; border: 1px solid #e4e4e7; border-radius: 10px; }
          h2 { font-size: 20px; margin: 0 0 8px; }
          .meta { display: flex; align-items: center; gap: 12px; font-size: 13px; color: #52525b; }
          .tag { padding: 4px 10px; border-radius: 999px; background: #f4f4f5; color: #18181b; }
        </style></head>
        <body>
          <article class="card">
            <h2>Changelog note</h2>
            <div class="meta"><span class="tag">v0.1.1</span><span>Dec 2026</span></div>
          </article>
        </body></html>`,
    },
    {
        name: "dialog-native-modal",
        viewports: ["desktop"],
        crawl: true,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          button { height: 34px; padding: 0 14px; border: 1px solid #d4d4d8; border-radius: 8px; background: #fff; }
          dialog { border: 1px solid #d4d4d8; border-radius: 12px; padding: 20px; }
        </style></head>
        <body>
          <button type="button" id="open">Open modal</button>
          <dialog id="dlg"><p>Clean native modal dialog.</p><button type="button" id="close">Close</button></dialog>
          <script>
            const dlg = document.getElementById("dlg");
            document.getElementById("open").addEventListener("click", () => dlg.showModal());
            document.getElementById("close").addEventListener("click", () => dlg.close());
          </script>
        </body></html>`,
    },
    {
        name: "code-block-with-slop-words",
        viewports: ["desktop"],
        crawl: false,
        slopCopy: true,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #111114; background: #fff; }
          h1 { font-size: 28px; margin: 0 0 12px; }
          pre { padding: 14px 16px; border-radius: 8px; background: #18181b; color: #fafafa; }
        </style></head>
        <body>
          <h1>Measure DOM geometry directly</h1>
          <p>Runs headless Chromium and reports selector coordinates in milliseconds.</p>
          <pre><code>// Example bad phrase: Elevate your workflow seamlessly</code></pre>
        </body></html>`,
    },
    {
        name: "avatar-object-cover",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          img { width: 64px; height: 64px; object-fit: cover; border-radius: 999px; display: block; }
        </style></head>
        <body>
          <img alt="Member avatar" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAADklEQVQIHWNgYGD4zwABAAwAA//xH8kAAAAASUVORK5CYII=">
        </body></html>`,
    },
    {
        name: "split-two-column-docs",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; font-family: system-ui, sans-serif; color: #111114; background: #fff; display: grid; grid-template-columns: 240px minmax(0, 1fr); min-height: 100vh; }
          aside { border-right: 1px solid #e4e4e7; padding: 20px; display: flex; flex-direction: column; gap: 8px; }
          aside a { color: #3f3f46; text-decoration: none; padding: 8px 10px; border-radius: 6px; }
          main { padding: 36px 40px; max-width: 66ch; }
          h1 { font-size: 30px; margin: 0 0 12px; }
          p { font-size: 16px; line-height: 1.6; }
        </style></head>
        <body>
          <aside><a href="#intro">Introduction</a><a href="#cli">CLI flags</a></aside>
          <main><h1 id="intro">Documentation</h1><p id="cli">Two-column documentation layout with readable prose measure and uniform links.</p></main>
        </body></html>`,
    },
    {
        name: "tablet-grid-768",
        viewports: ["tablet"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #111114; background: #fff; }
          .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
          .card { padding: 18px; border: 1px solid #e4e4e7; border-radius: 10px; }
          button { height: 40px; padding: 0 16px; border-radius: 8px; border: 1px solid #d4d4d8; background: #fff; }
        </style></head>
        <body>
          <div class="grid">
            <div class="card"><p>First card copy.</p><button type="button">Inspect</button></div>
            <div class="card"><p>Second card copy.</p><button type="button">Compare</button></div>
          </div>
        </body></html>`,
    },
    {
        name: "mobile-stacked-actions",
        viewports: ["mobile"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 20px; font-family: system-ui, sans-serif; color: #111114; background: #fff; }
          h1 { font-size: 24px; margin: 0 0 12px; }
          .actions { display: flex; flex-direction: column; gap: 10px; }
          button, a { display: flex; align-items: center; justify-content: center; width: 100%; height: 44px; border-radius: 10px; font-size: 15px; text-decoration: none; }
          button { border: 0; background: #111114; color: #fff; }
          a { border: 1px solid #d4d4d8; background: #fff; color: #111114; }
        </style></head>
        <body>
          <h1 id="docs">Mobile actions</h1>
          <div class="actions"><button type="button">Start probe</button><a href="#docs">Read docs</a></div>
        </body></html>`,
    },
    {
        name: "dark-mode-color-scheme-ok",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en" style="color-scheme: dark;"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #f4f4f5; background: #111114; }
          select { background: #18181b; color: #f4f4f5; border: 1px solid #3f3f46; padding: 8px 12px; border-radius: 6px; }
        </style></head>
        <body>
          <h1>Dark settings</h1>
          <select aria-label="Mode"><option>Auto</option><option>Dark</option></select>
        </body></html>`,
    },
    {
        name: "inline-ignore-anchor",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }</style></head>
        <body>
          <a href="#top">Back to top</a>
          <a href="#deferred-section" data-loupe-ignore="broken-anchor-link">Deferred link</a>
        </body></html>`,
    },
    {
        name: "media-contrast-ok",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: system-ui, sans-serif; }
          .hero { height: 260px; background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); display: flex; align-items: center; justify-content: center; }
          h1 { color: #f8fafc; font-size: 32px; margin: 0; }
        </style></head>
        <body><section class="hero"><h1>Readable Hero</h1></section></body></html>`,
    },
    {
        name: "transformed-fixed-clean",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding-top: 60px; font-family: system-ui, sans-serif; }
          header { position: fixed; top: 0; left: 0; right: 0; height: 48px; background: #111114; color: #fff; display: flex; align-items: center; padding: 0 20px; }
          .card { transform: scale(1); margin: 20px; padding: 16px; border: 1px solid #e4e4e7; }
        </style></head>
        <body><header>Bar</header><div class="card">Independent card transform</div></body></html>`,
    },
    {
        name: "reduced-motion-respected",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.6; } }
          .dot { width: 24px; height: 24px; border-radius: 999px; background: #2563eb; animation: pulse 2s linear infinite; }
          @media (prefers-reduced-motion: reduce) { .dot { animation: none; } }
        </style></head>
        <body style="margin:0;padding:24px;"><div class="dot" aria-label="Status"></div></body></html>`,
    },
    {
        name: "sized-media-ok",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body { margin: 0; padding: 24px; } img { display: block; object-fit: cover; border-radius: 8px; }</style></head>
        <body><img width="240" height="140" alt="Sample cover" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="></body></html>`,
    },
    {
        name: "glass-header-fixed-dropdown",
        viewports: ["desktop", "mobile"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; font-family: system-ui, sans-serif; color: #111114; background: #fff; }
          header { position: sticky; top: 0; height: 56px; padding: 0 20px; display: flex; align-items: center; justify-content: space-between; background: rgba(255,255,255,0.8); backdrop-filter: blur(10px); overflow: visible; border-bottom: 1px solid #e4e4e7; }
          .menu { position: fixed; top: 60px; right: 16px; width: 220px; padding: 12px; border: 1px solid #e4e4e7; border-radius: 10px; background: #fff; display: flex; flex-direction: column; gap: 6px; }
          .menu a { color: #111114; text-decoration: none; padding: 8px 10px; }
          main { padding: 32px 20px; }
        </style></head>
        <body>
          <header><strong>Brand</strong><div class="menu" role="menu"><a href="#docs">Docs</a><a href="#pricing">Pricing</a></div></header>
          <main><h1 id="docs">Docs</h1><p id="pricing">Clean dropdown anchored below glassmorphic header.</p></main>
        </body></html>`,
    },
    {
        name: "aligned-action-rows",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          .list { width: 460px; display: flex; flex-direction: column; gap: 8px; }
          .row { display: flex; align-items: center; justify-content: space-between; height: 44px; padding: 0 12px; border: 1px solid #e4e4e7; border-radius: 8px; }
          .row button { height: 30px; padding: 0 12px; }
        </style></head>
        <body>
          <div class="list">
            <div class="row"><span>OpenAI</span><button type="button">Edit</button></div>
            <div class="row"><span>Anthropic</span><button type="button">Edit</button></div>
            <div class="row"><span>Google</span><button type="button">Edit</button></div>
          </div>
        </body></html>`,
    },
    {
        name: "centered-title-subtitle-row",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          .row { display: flex; align-items: center; gap: 10px; height: 40px; }
          .title { font-size: 20px; line-height: 28px; }
          .meta { font-size: 12px; line-height: 16px; color: #52525b; }
        </style></head>
        <body><div class="row"><span class="title">Command</span><span class="meta">Cmd+K</span></div></body></html>`,
    },
    {
        name: "spacious-prose-table",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          p { margin: 0; font-size: 15px; line-height: 1.5; }
          table { width: 420px; border-collapse: collapse; margin: 16px 0; }
          th, td { border: 1px solid #e4e4e7; padding: 8px 12px; text-align: left; }
        </style></head>
        <body>
          <main><p>Overview copy.</p><table><thead><tr><th>Rule</th><th>Rate</th></tr></thead><tbody><tr><td>layout</td><td>100%</td></tr></tbody></table><p>Footer note.</p></main>
        </body></html>`,
    },
    {
        name: "responsive-main-visible",
        viewports: ["desktop", "tablet"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; display: flex; min-height: 100vh; font-family: system-ui, sans-serif; }
          aside { width: 220px; background: #f4f4f5; padding: 16px; display: none; }
          main { flex: 1; padding: 24px; }
          @media (min-width: 1024px) { aside { display: block; } }
        </style></head>
        <body><aside><h2>Sidebar</h2></aside><main><h1>Workspace</h1><p>Main pane stays visible at every width.</p></main></body></html>`,
    },
    {
        name: "wrapped-label-with-hint",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
          form { max-width: 320px; }
          label.wrapped { display: block; margin-bottom: 18px; }
          label.wrapped span { display: block; margin-bottom: 4px; }
          input { display: block; width: 100%; height: 36px; box-sizing: border-box; }
          .hint { margin: 2px 0 6px; font-size: 12px; color: #52525b; }
        </style></head>
        <body><form>
          <label class="wrapped"><span>Email</span><input type="email" aria-label="Email"></label>
          <label for="token">API Token</label>
          <p class="hint">Stored locally.</p>
          <input id="token" type="text">
        </form></body></html>`,
    },
    {
        name: "article-date-kicker-heading",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
          article { max-width: 560px; }
          .kicker { margin: 0 0 4px; font-size: 12px; color: #52525b; }
          h2 { margin: 0 0 12px; font-size: 20px; }
          p { margin: 0; line-height: 1.5; }
        </style></head>
        <body><article><p class="kicker">Dec 2026</p><h2>Release notes</h2><p>Body paragraph beneath a short date kicker.</p></article></body></html>`,
    },
    {
        name: "split-corner-media-card",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; }
          .card { width: 320px; padding: 8px; border: 1px solid #d4d4d8; border-radius: 16px; background: #fff; }
          .media { width: 100%; height: 120px; border-radius: 7px 7px 0 0; background: #e4e4e7; }
        </style></head>
        <body><div class="card"><div class="media"></div></div></body></html>`,
    },
    {
        name: "tailwind-rounded-xl-inner-lg",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; }
          .card { width: 320px; padding: 12px; border: 1px solid #d4d4d8; border-radius: 12px; background: #fff; }
          .inner { width: 100%; height: 120px; border-radius: 8px; background: #f4f4f5; }
        </style></head>
        <body><div class="card"><div class="inner"></div></div></body></html>`,
    },
    {
        name: "prechecked-single-address-radio",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; } input[type="radio"] { width: 20px; height: 20px; vertical-align: middle; }</style></head>
        <body><form><label><input type="radio" name="address" checked> Primary saved address</label></form></body></html>`,
    },
    {
        name: "cancel-delete-dialog-footer",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; }
          .footer { display: flex; gap: 8px; }
          button { height: 34px; padding: 0 14px; border-radius: 8px; border: 1px solid #d4d4d8; background: #fff; color: #111114; }
          .danger { background: #dc2626; color: #fff; border-color: #dc2626; }
        </style></head>
        <body><div class="footer"><button type="button">Cancel</button><button type="button" class="danger">Delete</button></div></body></html>`,
    },
    {
        name: "save-for-later-remove-row",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; }
          .row { display: flex; gap: 8px; }
          button { height: 34px; padding: 0 14px; border-radius: 8px; border: 1px solid #d4d4d8; background: #fff; color: #111114; }
        </style></head>
        <body><div class="row"><button type="button">Save for later</button><button type="button">Remove</button></div></body></html>`,
    },
    {
        name: "trailing-chevron-accordion",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; }
          button { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; }
          svg { width: 14px; height: 14px; }
        </style></head>
        <body><button type="button" aria-expanded="false"><svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10"/></svg><span>Details</span><svg viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg></button></body></html>`,
    },
    {
        name: "exception-only-status-badge",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
          ul { list-style: none; padding: 0; margin: 0; max-width: 560px; }
          li { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #e4e4e7; }
          .meta { color: #52525b; font-size: 13px; }
          .alert { background: #fee2e2; color: #991b1b; padding: 2px 10px; border-radius: 999px; font-size: 12px; }
        </style></head>
        <body><ul>
          <li><span>Rotterdam to Oslo</span><span class="meta">Delivered Dec 18</span></li>
          <li><span>Porto to Dublin</span><span class="meta">Arrives Dec 23</span></li>
          <li><span>Hamburg to Gdansk</span><span class="meta">Arrives Dec 24</span></li>
          <li><span>Antwerp to Bergen</span><span class="alert">Delayed</span></li>
          <li><span>Malmo to Tallinn</span><span class="meta">Arrives Dec 27</span></li>
          <li><span>Lisbon to Cork</span><span class="meta">Delivered Dec 17</span></li>
        </ul></body></html>`,
    },
    {
        name: "clean-blockquote-left-border",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
          .quotes { max-width: 480px; display: grid; gap: 12px; }
          blockquote { margin: 0; padding: 8px 16px; border-left: 4px solid #d4d4d8; color: #3f3f46; }
          nav { display: flex; flex-direction: column; width: 220px; margin-top: 20px; gap: 6px; }
          nav a { padding: 8px 12px; border-left: 3px solid #2563eb; color: #111114; text-decoration: none; }
        </style></head>
        <body>
          <div class="quotes">
            <blockquote>First quoted line with neutral structural border.</blockquote>
            <blockquote>Second quoted line with neutral structural border.</blockquote>
            <blockquote>Third quoted line with neutral structural border.</blockquote>
          </div>
          <nav aria-label="Section">
            <a href="/overview" aria-current="page">Overview</a>
            <a href="/details">Details</a>
          </nav>
        </body></html>`,
    },
    {
        name: "single-modal-double-wrapper",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #f4f4f5; color: #111114; }
          dialog { padding: 0; border: 1px solid #d4d4d8; border-radius: 12px; width: 420px; background: #fff; }
          .inner { padding: 20px; }
          h2 { margin: 0 0 12px; font-size: 18px; }
          label { display: block; margin-bottom: 6px; font-size: 13px; }
          input { width: 100%; height: 36px; box-sizing: border-box; padding: 0 10px; border: 1px solid #d4d4d8; border-radius: 8px; }
        </style></head>
        <body>
          <dialog open><div role="dialog" aria-modal="true" aria-label="New event" class="inner">
            <h2>New event</h2>
            <label for="guest-input">Guests</label>
            <input id="guest-input" type="text" placeholder="Search guests">
          </div></dialog>
        </body></html>`,
    },
    {
        name: "full-row-stretched-link-and-actions",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
          ul { list-style: none; padding: 0; margin: 0 0 24px; max-width: 520px; }
          li.patient { position: relative; display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #e4e4e7; }
          li.patient a { color: #18181b; text-decoration: none; }
          li.patient a::after { content: ""; position: absolute; inset: 0; }
          li.setting { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #e4e4e7; }
          li.setting button { height: 32px; padding: 0 12px; border: 1px solid #d4d4d8; border-radius: 6px; background: #fff; color: #111114; }
        </style></head>
        <body>
          <ul>
            <li class="patient"><span>Amara Osei</span><a href="/patients/1">View</a></li>
            <li class="patient"><span>Felix Brandt</span><a href="/patients/2">View</a></li>
            <li class="patient"><span>Rosa Delgado</span><a href="/patients/3">View</a></li>
            <li class="patient"><span>Wen Li</span><a href="/patients/4">View</a></li>
          </ul>
          <ul>
            <li class="setting"><span>Storage</span><button type="button">Add storage</button></li>
            <li class="setting"><span>Backups</span><button type="button">Back up now</button></li>
            <li class="setting"><span>Deleted files</span><button type="button">Delete forever</button></li>
          </ul>
        </body></html>`,
    },
    {
        name: "single-shape-matched-skeleton",
        viewports: ["desktop"],
        crawl: false,
        waitMilliseconds: 350,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
          main { max-width: 560px; }
          .skeleton-row { height: 40px; margin-bottom: 8px; border-radius: 8px; background: #e4e4e7; }
          ul { list-style: none; padding: 0; margin: 0; }
          li { padding: 10px 12px; border-bottom: 1px solid #e4e4e7; }
        </style></head>
        <body>
          <main id="inbox">
            <div class="skeleton-row" data-skeleton></div>
            <div class="skeleton-row" data-skeleton></div>
            <div class="skeleton-row" data-skeleton></div>
            <div class="skeleton-row" data-skeleton></div>
          </main>
          <script>
            setTimeout(() => {
              document.getElementById("inbox").innerHTML = '<ul><li>Hana Brooks: Can we move Thursday to 4 PM?</li><li>Owen Diaz: Finished chapter 6 problems.</li><li>Priya Nair: Thanks, the diagram helped.</li><li>Leo Kowalski: Is the mock exam still on?</li><li>Sofia Almeida: Here is my essay draft.</li></ul>';
            }, 140);
          </script>
        </body></html>`,
    },
    {
        name: "genuine-empty-state",
        viewports: ["desktop"],
        crawl: false,
        waitMilliseconds: 200,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }</style></head>
        <body><main><h1>Messages</h1><p>No messages yet</p></main></body></html>`,
    },
    {
        name: "section-top-divider-open-sides",
        viewports: ["desktop"],
        crawl: false,
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px 40px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
          section { max-width: 960px; border-top: 1px solid #e4e4e7; padding-top: 32px; padding-inline: 0; }
          h2 { margin: 0 0 12px; font-size: 22px; }
          p { margin: 0; line-height: 1.6; max-width: 65ch; }
        </style></head>
        <body><main><section><h2>Method</h2><p>Sections separated only by a top hairline rule have no visible left or right borders to feel cramped against.</p></section></main></body></html>`,
    },
];

export const BROKEN_FIXTURES = [
    ...stateFixtures(true),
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
    {
        name: "text-collision-heading",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["text-collision"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: system-ui, sans-serif; color: #111; background: #fff; }
          .a { position: absolute; left: 24px; top: 24px; font-size: 24px; margin: 0; }
          .b { position: absolute; left: 44px; top: 28px; font-size: 20px; margin: 0; }
        </style></head>
        <body>
          <h1 class="a">Primary Headline</h1>
          <p class="b">Colliding subtitle</p>
        </body></html>`,
    },
    {
        name: "bad-nav-wrap-multiline",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["bad-control-wrap"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: system-ui, sans-serif; }
          nav { display: flex; padding: 12px; border-bottom: 1px solid #e4e4e7; }
          nav a { width: 72px; line-height: 1.25; text-decoration: none; color: #111; }
        </style></head>
        <body>
          <nav><a href="#settings">Account Settings Overview</a></nav>
        </body></html>`,
    },
    {
        name: "low-contrast-dark-card",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["contrast-check"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #111114; }
          p { font-size: 16px; color: #26262b; margin: 0; }
        </style></head>
        <body><p>Barely visible dark grey text on dark background.</p></body></html>`,
    },
    {
        name: "chrome-budget-stacked-bars",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["chrome-budget"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: system-ui, sans-serif; height: 1400px; }
          .top { position: fixed; top: 0; left: 0; right: 0; height: 160px; background: #18181b; color: #fff; }
          .bottom { position: fixed; bottom: 0; left: 0; right: 0; height: 100px; background: #27272a; color: #fff; }
        </style></head>
        <body>
          <header class="top">Oversized fixed header</header>
          <footer class="bottom">Oversized fixed bar</footer>
        </body></html>`,
    },
    {
        name: "badge-sprawl-card",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["badge-pill-sprawl"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          .badges { display: flex; flex-wrap: wrap; gap: 8px; }
          .pill { padding: 4px 10px; border-radius: 999px; background: #f4f4f5; font-size: 12px; color: #18181b; }
        </style></head>
        <body>
          <div class="badges">
            <span class="pill">Fast</span>
            <span class="pill">Smart</span>
            <span class="pill">Beta</span>
            <span class="pill">New</span>
            <span class="pill">AI</span>
          </div>
        </body></html>`,
    },
    {
        name: "toolbar-action-overload",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["action-overload"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          [role="toolbar"] { display: flex; gap: 8px; }
          button { height: 34px; padding: 0 12px; border: 1px solid #d4d4d8; border-radius: 6px; background: #fff; }
        </style></head>
        <body>
          <div role="toolbar" aria-label="Many actions">
            <button type="button">One</button><button type="button">Two</button>
            <button type="button">Three</button><button type="button">Four</button>
            <button type="button">Five</button><button type="button">Six</button>
            <button type="button">Seven</button><button type="button">Eight</button>
          </div>
        </body></html>`,
    },
    {
        name: "stretched-hero-image",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["distorted-image"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; }
          img { width: 320px; height: 80px; object-fit: fill; display: block; }
        </style></head>
        <body>
          <img alt="Stretched sample" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAADklEQVQIHWNgYGD4zwABAAwAA//xH8kAAAAASUVORK5CYII=">
        </body></html>`,
    },
    {
        name: "missing-alt-photo",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["missing-alt-text"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; }
          img { width: 80px; height: 40px; display: block; }
        </style></head>
        <body>
          <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAADklEQVQIHWNgYGD4zwABAAwAA//xH8kAAAAASUVORK5CYII=">
        </body></html>`,
    },
    {
        name: "silent-ellipsis-no-title",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["silent-truncation"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          .clip { width: 120px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 14px; }
        </style></head>
        <body><div class="clip">Extremely long title clipped without any tooltip attribute</div></body></html>`,
    },
    {
        name: "duplicate-search-bars",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["duplicate-control"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; display: flex; gap: 16px; }
          input { height: 34px; padding: 0 10px; }
        </style></head>
        <body>
          <input type="search" aria-label="Search header">
          <input type="search" aria-label="Search body">
        </body></html>`,
    },
    {
        name: "nested-overlay-scroll",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["nested-scroll"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: system-ui, sans-serif; }
          .outer { position: fixed; top: 20px; left: 20px; width: 280px; height: 180px; overflow-y: auto; border: 1px solid #d4d4d8; background: #fff; padding: 12px; }
          .inner { height: 90px; overflow-y: auto; border: 1px solid #e4e4e7; padding: 8px; }
          .tall { height: 400px; }
        </style></head>
        <body>
          <div role="dialog" class="outer">
            <div class="inner"><div class="tall">Inner scroll area</div></div>
            <div class="tall">Outer scroll spacer</div>
          </div>
        </body></html>`,
    },
    {
        name: "all-disabled-context-menu",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["all-disabled-menu"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: system-ui, sans-serif; }
          [role="menu"] { position: fixed; top: 20px; left: 20px; width: 180px; border: 1px solid #d4d4d8; background: #fff; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
          button { height: 32px; }
        </style></head>
        <body>
          <div role="menu">
            <button type="button" role="menuitem" disabled>Cut</button>
            <button type="button" role="menuitem" disabled>Paste</button>
          </div>
        </body></html>`,
    },
    {
        name: "slop-marketing-hero",
        viewports: ["desktop"],
        crawl: false,
        slopCopy: true,
        expectedFindings: [],
        expectedWarnings: ["slop-copy"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #111; background: #fff; }</style></head>
        <body>
          <h1>Unlock the full potential of your workflow</h1>
          <p>In today's fast-paced world, this platform ships faster.</p>
        </body></html>`,
    },
    {
        name: "a11y-broken-aria-role",
        viewports: ["desktop"],
        crawl: false,
        a11y: true,
        expectedFindings: ["a11y"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Broken ARIA</title>
        <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #111; background: #fff; }</style></head>
        <body>
          <main>
            <h1>ARIA fixture</h1>
            <div role="madeup">Invalid role value</div>
          </main>
        </body></html>`,
    },
    {
        name: "broken-anchor-jump",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["broken-anchor-link"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }</style></head>
        <body><a href="#nonexistent-section">Jump to docs</a></body></html>`,
    },
    {
        name: "click-intercepted-overlay",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["click-intercepted"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          .wrap { position: relative; display: inline-block; }
          .shield { position: absolute; inset: 0; z-index: 4; background: rgba(0,0,0,0.01); }
          button { height: 40px; padding: 0 16px; }
        </style></head>
        <body><div class="wrap"><button type="button">Submit</button><div class="shield"></div></div></body></html>`,
    },
    {
        name: "dark-mode-missing-scheme",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["dark-mode-native-control-mismatch"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #f4f4f5; background: #111114; }
          select { margin-top: 12px; }
        </style></head>
        <body><h1>Dark page</h1><select aria-label="Pick"><option>One</option></select></body></html>`,
    },
    {
        name: "focus-obscured-fixed-bar",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["focus-obscured"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: system-ui, sans-serif; }
          .cover { position: fixed; top: 0; left: 0; right: 0; height: 48px; background: #111; z-index: 50; }
          a.hidden { position: fixed; top: 10px; left: 20px; z-index: 1; color: #111; }
        </style></head>
        <body><div class="cover" aria-hidden="true"></div><a class="hidden" href="#top">Hidden link</a></body></html>`,
    },
    {
        name: "ssr-hydration-mismatch",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["hydration-mismatch"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }</style></head>
        <body><h1>App</h1><script>console.warn("[Vue warn]: Hydration class mismatch on div.hero");</script></body></html>`,
    },
    {
        name: "pixel-contrast-over-photo",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["pixel-contrast"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: system-ui, sans-serif; }
          .hero { height: 240px; background: linear-gradient(90deg, #f8fafc 0%, #e2e8f0 100%); display: flex; align-items: center; justify-content: center; }
          h1 { color: #f1f5f9; font-size: 30px; margin: 0; }
        </style></head>
        <body><section class="hero"><h1>Hidden Headline</h1></section></body></html>`,
    },
    {
        name: "transformed-fixed-trap",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["transformed-fixed-trap"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; }
          .outer { transform: translateZ(0); width: 300px; height: 180px; }
          .fixed { position: fixed; inset: 0; background: rgba(0,0,0,0.1); }
        </style></head>
        <body><div class="outer"><div class="fixed" role="dialog" aria-label="Trapped"></div></div></body></html>`,
    },
    {
        name: "stacking-context-clip",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["stacking-context-clip"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; }
          .wrap { width: 220px; height: 48px; overflow: hidden; position: relative; }
          .menu { position: absolute; top: 8px; left: 8px; width: 160px; height: 140px; background: #fff; border: 1px solid #999; z-index: 20; }
        </style></head>
        <body><div class="wrap"><div class="menu" role="menu">Item</div></div></body></html>`,
    },
    {
        name: "unsized-media-photo",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["unsized-media"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body { margin: 0; padding: 24px; } img { width: 240px; height: 140px; display: block; }</style></head>
        <body><img alt="External photo" src="http://127.0.0.1:9/unsized-photo.png"></body></html>`,
    },
    {
        name: "reduced-motion-ignored",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["reduced-motion-ignored"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
          .dot { width: 28px; height: 28px; background: #2563eb; animation: spin 2s linear infinite; }
        </style></head>
        <body style="margin:0;padding:24px;"><div class="dot"></div></body></html>`,
    },
    {
        name: "quirks-mode-page",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["quirks-mode"],
        html: `<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }</style></head>
        <body><h1>Missing doctype</h1></body></html>`,
    },
    {
        name: "popover-covers-trigger",
        viewports: ["desktop"],
        crawl: true,
        expectedFindings: ["popover-covers-trigger"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 180px 40px; font-family: system-ui, sans-serif; }
          .wrap { position: relative; display: inline-block; }
          .menu { position: absolute; top: -8px; left: -8px; width: 160px; height: 110px; background: #fff; border: 1px solid #d4d4d8; z-index: 20; }
          .menu[hidden] { display: none; }
        </style></head>
        <body>
          <div class="wrap"><button type="button" class="open" aria-haspopup="menu" aria-expanded="false">More</button><div class="menu" role="menu" hidden><button type="button">Edit</button></div></div>
          <script>
            const trigger = document.querySelector(".open");
            const menu = document.querySelector(".menu");
            trigger.addEventListener("click", () => { menu.hidden = false; trigger.setAttribute("aria-expanded", "true"); });
            document.addEventListener("keydown", (event) => { if (event.key === "Escape") { menu.hidden = true; trigger.setAttribute("aria-expanded", "false"); } });
          </script>
        </body></html>`,
    },
    {
        name: "empty-modal-sidebar-pane",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: ["empty-layout-pane"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          .modal { display: flex; width: 520px; height: 260px; border: 1px solid #d4d4d8; }
          aside { width: 200px; background: #f4f4f5; }
          .body { flex: 1; padding: 20px; }
        </style></head>
        <body><div class="modal" role="dialog" aria-label="Edit"><aside></aside><div class="body"><h2>Edit</h2></div></div></body></html>`,
    },
    {
        name: "main-collapsed-on-tablet",
        viewports: ["desktop", "tablet"],
        crawl: false,
        expectedFindings: ["main-content-collapsed"],
        expectedWarnings: [],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; display: flex; min-height: 100vh; font-family: system-ui, sans-serif; }
          aside { width: 280px; background: #f4f4f5; padding: 16px; }
          main { flex: 1; padding: 24px; display: none; }
          @media (min-width: 1024px) { main { display: block; } }
        </style></head>
        <body><aside><h2>Sidebar</h2></aside><main><h1>Chat</h1></main></body></html>`,
    },
    {
        name: "vertical-align-drift-row",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["vertical-align-drift"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          .row { display: flex; align-items: flex-start; gap: 10px; height: 40px; }
          .title { font-size: 20px; line-height: 32px; }
          .sub { font-size: 11px; line-height: 14px; }
        </style></head>
        <body><div class="row"><span class="title">Title</span><span class="sub">Meta</span></div></body></html>`,
    },
    {
        name: "vertical-align-drift-mixed-mono",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["vertical-align-drift"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          .meta { display: flex; align-items: center; gap: 6px; height: 22px; font-size: 13px; }
          .meta code { font-family: ui-monospace, monospace; font-size: 12px; transform: translateY(3px); }
        </style></head>
        <body><div class="meta"><span>batten, Codex</span><code>ChatCut/chatcut-mcp.cmd</code></div></body></html>`,
    },
    {
        name: "column-action-zigzag",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["column-action-misaligned"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          .list { width: 460px; display: flex; flex-direction: column; gap: 8px; }
          .row { display: flex; align-items: center; justify-content: space-between; height: 44px; padding: 0 12px; border: 1px solid #e4e4e7; }
          .row.b button { margin-right: 16px; }
          .row.c button { margin-right: 32px; }
        </style></head>
        <body>
          <div class="list">
            <div class="row"><span>One</span><button type="button">Edit</button></div>
            <div class="row b"><span>Two</span><button type="button">Edit</button></div>
            <div class="row c"><span>Three</span><button type="button">Edit</button></div>
          </div>
        </body></html>`,
    },
    {
        name: "hover-bleed-row",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["hover-geometry-shift"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 32px; font-family: system-ui, sans-serif; }
          .wrap { width: 420px; padding: 12px; border: 1px solid #e4e4e7; }
          .row { display: block; width: 100%; height: 40px; text-align: left; border: 0; background: transparent; padding: 0 12px; }
          .row:hover { background: #f4f4f5; margin-left: -12px; margin-right: -12px; width: calc(100% + 24px); }
        </style></head>
        <body><div class="wrap"><button type="button" class="row">Row A</button><button type="button" class="row">Row B</button></div></body></html>`,
    },
    {
        name: "prose-table-cramped",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["prose-block-cramped"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          p { margin: 0; font-size: 15px; }
          table { width: 400px; border-collapse: collapse; margin: 2px 0; }
          th, td { border: 1px solid #d4d4d8; padding: 8px; }
        </style></head>
        <body><main><p>Above</p><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table><p>Below</p></main></body></html>`,
    },
    {
        name: "gestalt-label-inverted",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["gestalt-proximity-violation"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
          form { max-width: 320px; }
          label, input { display: block; width: 100%; box-sizing: border-box; }
          input { height: 36px; margin-bottom: 4px; }
          label.bad { margin-top: 2px; margin-bottom: 16px; }
        </style></head>
        <body><form><label for="a">First</label><input id="a" type="text"><label class="bad" for="b">Last</label><input id="b" type="text"></form></body></html>`,
    },
    {
        name: "non-concentric-nested-card",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["non-concentric-radius"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; }
          .outer { width: 320px; padding: 8px; border: 1px solid #d4d4d8; border-radius: 16px; background: #fff; }
          .inner { width: 100%; height: 120px; border-radius: 16px; background: #f4f4f5; }
        </style></head>
        <body><div class="outer"><div class="inner"></div></div></body></html>`,
    },
    {
        name: "orphan-radio-standalone",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["orphan-radio-input"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
        <body><form><label><input type="radio" name="solo"> Only option</label></form></body></html>`,
    },
    {
        name: "destructive-save-delete-touching",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["destructive-cta-adjacent"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; }
          .actions { display: flex; gap: 6px; }
          button { height: 34px; padding: 0 14px; border: 1px solid #d4d4d8; background: #fff; color: #111114; border-radius: 8px; }
        </style></head>
        <body><div class="actions"><button type="button">Save</button><button type="button">Delete</button></div></body></html>`,
    },
    {
        name: "double-leading-icon-tree",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["double-leading-icon"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; }
          button { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; }
          svg { width: 14px; height: 14px; }
        </style></head>
        <body><button type="button" aria-expanded="false"><svg viewBox="0 0 16 16"><path d="M6 4l4 4-4 4"/></svg><svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10"/></svg><span>Project</span></button></body></html>`,
    },
    {
        name: "row-status-badge-noise",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["status-badge-noise"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
          ul { list-style: none; padding: 0; margin: 0; max-width: 560px; }
          li { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #e4e4e7; }
          .pill { padding: 2px 10px; border-radius: 999px; font-size: 12px; }
          .ok { background: #dcfce7; color: #166534; }
          .info { background: #dbeafe; color: #1e40af; }
          .bad { background: #fee2e2; color: #991b1b; }
        </style></head>
        <body><ul>
          <li><span>Rotterdam to Oslo</span><span class="pill ok">Delivered</span></li>
          <li><span>Porto to Dublin</span><span class="pill info">On time</span></li>
          <li><span>Hamburg to Gdansk</span><span class="pill info">On time</span></li>
          <li><span>Antwerp to Bergen</span><span class="pill bad">Delayed</span></li>
          <li><span>Malmo to Tallinn</span><span class="pill info">On time</span></li>
          <li><span>Lisbon to Cork</span><span class="pill ok">Delivered</span></li>
        </ul></body></html>`,
    },
    {
        name: "rainbow-left-border-cards",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["decorative-left-border"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
          .list { max-width: 520px; display: grid; gap: 10px; }
          .order { padding: 14px 16px; background: #f4f4f5; border-radius: 8px; }
          .blue { border-left: 4px solid #2563eb; }
          .orange { border-left: 4px solid #ea580c; }
          .green { border-left: 4px solid #16a34a; }
          .purple { border-left: 4px solid #9333ea; }
        </style></head>
        <body><div class="list">
          <div class="order blue">Three tier wedding cake</div>
          <div class="order orange">24 butter croissants</div>
          <div class="order green">Lemon birthday cake</div>
          <div class="order purple">6 sourdough loaves</div>
        </div></body></html>`,
    },
    {
        name: "nested-modal-stack",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["nested-modal"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; font-family: system-ui, sans-serif; background: #f4f4f5; color: #111114; }
          .modal-a { position: fixed; top: 80px; left: 200px; width: 480px; height: 320px; padding: 20px; background: #fff; border: 1px solid #d4d4d8; border-radius: 12px; z-index: 10; }
          .modal-b { position: fixed; top: 140px; left: 320px; width: 320px; height: 220px; padding: 20px; background: #fff; border: 1px solid #a1a1aa; border-radius: 12px; z-index: 20; }
        </style></head>
        <body>
          <div role="dialog" aria-modal="true" aria-label="New event" class="modal-a"><h2>New event</h2><p>Event fields</p></div>
          <div role="dialog" aria-modal="true" aria-label="Add guests" class="modal-b"><h2>Add guests</h2><p>Guest picker</p></div>
        </body></html>`,
    },
    {
        name: "narrow-row-view-link",
        viewports: ["desktop"],
        crawl: false,
        expectedFindings: [],
        expectedWarnings: ["narrow-row-hit-target"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
          ul { list-style: none; padding: 0; margin: 0; max-width: 560px; }
          li { display: flex; justify-content: space-between; align-items: center; height: 52px; padding: 0 16px; border-bottom: 1px solid #e4e4e7; }
          a { color: #18181b; text-decoration: underline; font-size: 14px; }
        </style></head>
        <body><ul>
          <li><span>Amara Osei</span><a href="/patients/1">View</a></li>
          <li><span>Felix Brandt</span><a href="/patients/2">View</a></li>
          <li><span>Rosa Delgado</span><a href="/patients/3">View</a></li>
          <li><span>Wen Li</span><a href="/patients/4">View</a></li>
        </ul></body></html>`,
    },
    {
        name: "premature-empty-flash",
        viewports: ["desktop"],
        crawl: false,
        waitMilliseconds: 450,
        expectedFindings: [],
        expectedWarnings: ["premature-empty-state-flash"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
          ul { list-style: none; padding: 0; margin: 0; }
          li { padding: 10px 12px; border-bottom: 1px solid #e4e4e7; }
        </style></head>
        <body>
          <main id="inbox"><p>No messages yet</p></main>
          <script>
            setTimeout(() => {
              document.getElementById("inbox").innerHTML = '<ul><li>Hana Brooks: Can we move Thursday to 4 PM?</li><li>Owen Diaz: Finished chapter 6 problems.</li><li>Priya Nair: Thanks, the diagram helped.</li><li>Leo Kowalski: Is the mock exam still on?</li><li>Sofia Almeida: Here is my essay draft.</li></ul>';
            }, 180);
          </script>
        </body></html>`,
    },
    {
        name: "multi-phase-skeleton-thrash",
        viewports: ["desktop"],
        crawl: false,
        waitMilliseconds: 650,
        expectedFindings: [],
        expectedWarnings: ["skeleton-thrash", "premature-empty-state-flash"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
          main { max-width: 560px; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
          .tile { height: 80px; border-radius: 8px; background: #e4e4e7; }
          .bar { height: 28px; margin-bottom: 8px; border-radius: 6px; background: #e4e4e7; }
          ul { list-style: none; padding: 0; margin: 0; }
          li { padding: 10px 12px; border-bottom: 1px solid #e4e4e7; }
        </style></head>
        <body>
          <main id="inbox">
            <div class="grid">
              <div class="tile" data-skeleton></div>
              <div class="tile" data-skeleton></div>
              <div class="tile" data-skeleton></div>
              <div class="tile" data-skeleton></div>
            </div>
          </main>
          <script>
            const inbox = document.getElementById("inbox");
            setTimeout(() => { inbox.innerHTML = "<p>No messages yet</p>"; }, 140);
            setTimeout(() => { inbox.innerHTML = '<div class="bar" data-skeleton></div><div class="bar" data-skeleton></div><div class="bar" data-skeleton></div>'; }, 280);
            setTimeout(() => { inbox.innerHTML = '<ul><li>Hana Brooks: Can we move Thursday to 4 PM?</li><li>Owen Diaz: Finished chapter 6 problems.</li><li>Priya Nair: Thanks, the diagram helped.</li><li>Leo Kowalski: Is the mock exam still on?</li><li>Sofia Almeida: Here is my essay draft.</li></ul>'; }, 440);
          </script>
        </body></html>`,
    },
    {
        name: "slop-copy-self-narration",
        viewports: ["desktop"],
        crawl: false,
        slopCopy: true,
        expectedFindings: [],
        expectedWarnings: ["slop-copy"],
        html: `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #111114; background: #fff; }</style></head>
        <body>
          <h1>Export transactions</h1>
          <p>Clicking this button will start your export. Your file will download automatically when it is ready.</p>
        </body></html>`,
    },
];
