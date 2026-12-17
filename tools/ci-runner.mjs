#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import http from "node:http";
import { comparePNGBuffers } from "./png-compare.mjs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { createRequire } from "node:module";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const cwd = process.cwd();
const require = createRequire(import.meta.url);
const isCI = process.env.CI === "true" || process.env.CI === "1";

// Terminal colors
const colors = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  red: "\x1b[31m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
};

function log(msg, type = "info") {
  const prefix =
    {
      info: `${colors.blue}[INFO]${colors.reset}`,
      success: `${colors.green}[PASS]${colors.reset}`,
      warn: `${colors.yellow}[WARN]${colors.reset}`,
      error: `${colors.red}[FAIL]${colors.reset}`,
      header: `${colors.bold}${colors.cyan}==>${colors.reset}`,
    }[type] || colors.blue;

  console.log(`${prefix} ${msg}`);
}

// Parse Command Line Arguments
const args = process.argv.slice(2);
let runUnit = args.includes("--unit");
let runCatalog = args.includes("--catalog");
let runSchema = args.includes("--schema");
let runA11y = args.includes("--a11y");
let runVisual = args.includes("--visual");
let runContrast = args.includes("--contrast");
let runLinks = args.includes("--links");
let runSyntax = args.includes("--syntax");
const updateSnapshots =
  args.includes("--update-snapshots") || args.includes("--update");
const helpFlag = args.includes("--help") || args.includes("-h");

const portArgIdx = args.indexOf("--port");
let customPort =
  portArgIdx !== -1 && args[portArgIdx + 1]
    ? parseInt(args[portArgIdx + 1], 10)
    : 0;

if (helpFlag) {
  console.log(`
${colors.bold}Unified Design System Validation CLI (tools/ci-runner.mjs)${colors.reset}

${colors.bold}USAGE:${colors.reset}
  node tools/ci-runner.mjs [FLAGS]

${colors.bold}FLAGS:${colors.reset}
  --unit              Run unit test suites
  --catalog           Run theme catalog parity checks
  --schema            Run Ktheme theme schema validation
  --a11y              Run automated WCAG 2.1 AA accessibility auditing
  --visual            Run Playwright visual snapshot regression suite
  --contrast          Run WCAG 2.2 AA palette contrast verification
  --links             Run HTML link & static asset verification
  --syntax            Run JS/MJS syntax validation
  --all               Run all validation suites
  --update-snapshots  Update visual baseline snapshots
  --port <number>     Specify static server port override
  --help, -h          Show this help message

  ${colors.gray}If no task flags are specified, all applicable validation tasks for the current repository will run.${colors.reset}
`);
  process.exit(0);
}

// If no specific task flag was passed (or --all was supplied), run all tasks applicable to the current repo
if (
  args.includes("--all") ||
  (!runUnit &&
    !runCatalog &&
    !runSchema &&
    !runA11y &&
    !runVisual &&
    !runContrast &&
    !runLinks &&
    !runSyntax)
) {
  runUnit = true;
  runCatalog = true;
  runSchema = true;
  runA11y = true;
  runVisual = true;
  runContrast = true;
  runLinks = true;
  runSyntax = true;
}

// Signal and process cleanup handler
const activeServers = new Set();
function cleanup() {
  for (const s of activeServers) {
    try {
      s.close();
    } catch (_) {}
  }
  activeServers.clear();
}
process.on("exit", cleanup);
process.on("SIGINT", () => {
  cleanup();
  process.exit(130);
});
process.on("SIGTERM", () => {
  cleanup();
  process.exit(143);
});

// Server Harness Helper
async function findFreePort(startingPort = 0) {
  if (startingPort > 0) return startingPort;
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".yaml": "text/yaml; charset=utf-8",
    ".yml": "text/yaml; charset=utf-8",
  };
  return map[ext] || "application/octet-stream";
}

async function startServerHarness(rootDirectory, requestedPort = 0) {
  const port = await findFreePort(requestedPort);
  const server = http.createServer((req, res) => {
    let reqUrl = req.url.split("?")[0];
    if (reqUrl === "/") reqUrl = "/index.html";

    let decodedUrl = reqUrl;
    try {
      decodedUrl = decodeURIComponent(reqUrl);
    } catch (_) {}

    let safePath = path.normalize(decodedUrl).replace(/^(\.\.[\/\\])+/, "");
    let fullPath = path.join(rootDirectory, safePath);

    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isDirectory()) {
      fullPath = path.join(fullPath, "index.html");
    }

    if (!fs.existsSync(fullPath)) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("404 Not Found");
      return;
    }

    try {
      const data = fs.readFileSync(fullPath);
      res.writeHead(200, {
        "Content-Type": getMimeType(fullPath),
        "Cache-Control": "no-store",
      });
      res.end(data);
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end(`500 Internal Server Error: ${err.message}`);
    }
  });

  return new Promise((resolve, reject) => {
    server.listen(port, "127.0.0.1", () => {
      activeServers.add(server);
      log(
        `Static server harness listening at http://127.0.0.1:${port}/ serving ${rootDirectory}`,
        "info"
      );
      resolve({
        port,
        url: `http://127.0.0.1:${port}`,
        close: async () => {
          activeServers.delete(server);
          return new Promise((res) => server.close(res));
        },
      });
    });
    server.on("error", reject);
  });
}

// Helper to resolve Playwright browser launch
async function getPlaywrightBrowser() {
  const nodeMajor = parseInt(process.versions.node.split(".")[0], 10);
  if (nodeMajor < 20) {
    log(
      `Node.js version v${process.versions.node} detected. Playwright requires Node.js 20 or higher.`,
      "warn"
    );
    return null;
  }
  let playwright;
  try {
    playwright = await import("playwright");
  } catch (err) {
    log(`Failed to import playwright: ${err.message}`, "warn");
    return null;
  }
  const possiblePaths = [
    process.env.CHROMIUM_PATH,
    "/bin/google-chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
  ].filter(Boolean);

  const fallbackPath = possiblePaths.find((p) => fs.existsSync(p));

  const launchOpts = {
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--font-render-hinting=none",
      "--force-color-profile=srgb",
    ],
  };

  if (process.env.CHROMIUM_PATH) {
    return await playwright.chromium.launch({
      ...launchOpts,
      executablePath: process.env.CHROMIUM_PATH,
    });
  }
  try {
    return await playwright.chromium.launch({
      ...launchOpts,
      channel: "chromium",
    });
  } catch (error) {
    if (
      !fallbackPath ||
      (!error.message.includes("Executable doesn") &&
        !error.message.includes("Unsupported"))
    ) {
      throw error;
    }
    try {
      return await playwright.chromium.launch({
        ...launchOpts,
        executablePath: fallbackPath,
      });
    } catch (err) {
      return await playwright.chromium.launch(launchOpts);
    }
  }
}

// TASK 1: Unit Tests
async function taskUnitTests() {
  log("Running Unit Test Suite...", "header");

  const hasKthemeJest =
    fs.existsSync(path.join(cwd, "jest.config.js")) ||
    fs.existsSync(path.join(cwd, "src/core/ThemeEngine.ts"));
  const hasReactVitest = fs.existsSync(
    path.join(cwd, "docs/react/package.json")
  );

  const designChecks = [
    "tests/verify_contrast.js",
    "tests/verify_system.js",
    "tests/verify_motion.mjs",
    "tests/verify_layout_contract.js",
    "tests/verify_spatial_tokens.js",
    "tests/verify_images.mjs",
    "tests/verify_layouts.mjs",
  ].filter((script) => fs.existsSync(path.join(cwd, script)));
  let success = true;

  for (const script of designChecks) {
    log(`Executing ${script}...`, "info");
    const res = spawnSync(process.execPath, [script], {
      cwd,
      stdio: "inherit",
    });
    if (res.status !== 0) success = false;
  }

  if (hasKthemeJest) {
    log("Executing Ktheme Jest Unit Tests...", "info");
    const res = spawnSync("npm", ["test"], {
      cwd,
      stdio: "inherit",
      shell: true,
    });
    if (res.status !== 0) success = false;
  }

  if (hasReactVitest) {
    log("Executing React Linkpoint Vitest Suite...", "info");
    const reactDir = path.join(cwd, "docs/react");
    const res = spawnSync("npm", ["test"], {
      cwd: reactDir,
      stdio: "inherit",
      shell: true,
    });
    if (res.status !== 0) success = false;
  }

  if (!hasKthemeJest && !hasReactVitest && designChecks.length === 0) {
    log(
      "No specific unit test runner found for this directory. Skipped.",
      "warn"
    );
    return true;
  }

  if (success) {
    log("Unit tests passed successfully.", "success");
  } else {
    log("Unit tests failed.", "error");
  }
  return success;
}

// TASK 2: Catalog Parity Check
async function taskCatalogCheck() {
  const scriptPath = path.join(cwd, "scripts/generate-theme-catalog.mjs");
  if (!fs.existsSync(scriptPath)) {
    if (isCI) {
      log(
        "Required theme catalog generator script scripts/generate-theme-catalog.mjs is missing in CI.",
        "error"
      );
      return false;
    }
    log(
      "No theme catalog generator script found in this repository. Skipped.",
      "warn"
    );
    return true;
  }

  log("Checking Theme Catalog Parity...", "header");
  const res = spawnSync(process.execPath, [scriptPath, "--check"], {
    cwd,
    stdio: "inherit",
  });
  if (res.status === 0) {
    log("Theme catalog parity verified.", "success");
    return true;
  } else {
    log(
      "Theme catalog is out of sync. Run 'node scripts/generate-theme-catalog.mjs' to regenerate.",
      "error"
    );
    return false;
  }
}

// TASK: Theme Schema Validation
async function taskSchemaValidation() {
  log("Running Theme Schema Validation...", "header");
  const repoRoot = path.resolve(__dirname, "..");
  const targetDir =
    cwd === repoRoot || cwd.startsWith(repoRoot) ? cwd : repoRoot;
  const binPath = path.join(targetDir, "node_modules", ".bin", "ktheme-schema");
  const themesDir = path.join(targetDir, "docs", "themes");
  const schemaTargets = fs.existsSync(themesDir) ? [themesDir] : [];
  let cmd = "ktheme-schema";
  let cmdArgs = ["sync", "--check", "--min-processed", "1", ...schemaTargets];
  if (fs.existsSync(binPath)) {
    cmd = binPath;
  }
  let res = spawnSync(cmd, cmdArgs, {
    cwd: targetDir,
    stdio: "inherit",
    shell: true,
  });
  if (res.status !== 0 && !fs.existsSync(binPath)) {
    res = spawnSync("npx", ["ktheme-schema", ...cmdArgs], {
      cwd: targetDir,
      stdio: "inherit",
      shell: true,
    });
  }
  if (res.status === 0) {
    log("Theme schema validation passed.", "success");
    return true;
  } else {
    log("Theme schema validation failed.", "error");
    return false;
  }
}

// Shared Playwright asset + font interception for deterministic offline rendering
function loadLocalReactAssets() {
  const assets = new Map();
  try {
    assets.set(
      "https://unpkg.com/react@18.3.1/umd/react.production.min.js",
      fs.readFileSync(
        require
          .resolve("react", { paths: [cwd] })
          .replace(/index\.js$/, "umd/react.production.min.js")
      )
    );
    assets.set(
      "https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js",
      fs.readFileSync(
        require
          .resolve("react-dom", { paths: [cwd] })
          .replace(/index\.js$/, "umd/react-dom.production.min.js")
      )
    );
  } catch (_) {}
  return assets;
}

function loadLocalFontCss() {
  const fonts = [
    ["Inter", "@fontsource-variable/inter", "inter-latin-wght-normal.woff2"],
    [
      "JetBrains Mono",
      "@fontsource-variable/jetbrains-mono",
      "jetbrains-mono-latin-wght-normal.woff2",
    ],
  ];
  const rules = [];
  for (const [family, pkg, file] of fonts) {
    const fontPath = path.join(cwd, "node_modules", pkg, "files", file);
    if (fs.existsSync(fontPath)) {
      const bytes = fs.readFileSync(fontPath);
      rules.push(
        `@font-face{font-family:'${family}';font-style:normal;font-weight:100 900;font-display:block;src:url(data:font/woff2;base64,${bytes.toString(
          "base64"
        )}) format('woff2')}`
      );
    }
  }
  return rules.join("\n");
}

async function setupDeterministicRoutes(page, reactAssets, fontCss) {
  await page.route(
    (url) => !url.href.includes("127.0.0.1") && !url.href.includes("localhost"),
    (route) => {
      const url = route.request().url();
      if (reactAssets.has(url)) {
        return route.fulfill({
          status: 200,
          contentType: "application/javascript",
          headers: { "access-control-allow-origin": "*" },
          body: reactAssets.get(url),
        });
      }
      if (url.startsWith("https://fonts.googleapis.com/") && fontCss) {
        return route.fulfill({
          status: 200,
          contentType: "text/css",
          body: fontCss,
        });
      }
      return route.fulfill({ status: 200, body: "" });
    }
  );
}

async function waitForEmbeddedFrames(page, queryStr) {
  const params = new URLSearchParams((queryStr || "").replace(/^\?/, ""));
  const expectedLayout = params.get("layout");
  const expectedPalette = params.get("palette");
  const expectedEffect = params.get("effect");

  try {
    await page.waitForFunction(
      ({ expectedLayout, expectedPalette, expectedEffect }) => {
        const frames = Array.from(
          document.querySelectorAll("iframe[data-cf-embed]")
        );
        if (frames.length === 0) return true;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const visible = frames.filter((f) => {
          const r = f.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            r.right > 0 &&
            r.left < vw &&
            r.bottom > 0 &&
            r.top < vh
          );
        });
        if (visible.length === 0) return true;
        return visible.every((f) => {
          try {
            const w = f.contentWindow;
            const d = f.contentDocument;
            if (!w || !d || d.readyState !== "complete") return false;
            if (!d.querySelector(".cf-screen")) return false;
            const app = w.__app;
            if (!app || !app.state || !app.state.theme) return false;
            if (expectedLayout && app.state.theme.layout !== expectedLayout) {
              return false;
            }
            if (
              expectedPalette &&
              app.state.theme.palette !== expectedPalette
            ) {
              return false;
            }
            if (expectedEffect && app.state.theme.effect !== expectedEffect) {
              return false;
            }
            return true;
          } catch (_) {
            return false;
          }
        });
      },
      { expectedLayout, expectedPalette, expectedEffect },
      { timeout: 10000 }
    );
    await page.evaluate(async () => {
      const frames = Array.from(
        document.querySelectorAll("iframe[data-cf-embed]")
      );
      await Promise.all(
        frames.map(async (f) => {
          try {
            if (f.contentDocument?.fonts?.ready) {
              await f.contentDocument.fonts.ready;
            }
            if (f.contentWindow?.requestAnimationFrame) {
              await new Promise((resolve) =>
                f.contentWindow.requestAnimationFrame(() =>
                  f.contentWindow.requestAnimationFrame(resolve)
                )
              );
            }
          } catch (_) {}
        })
      );
    });
  } catch (err) {
    log(
      `Timed out waiting for embedded iframes to finish theme sync: ${err.message}`,
      "warn"
    );
  }
}

function loadContrastAllowlist() {
  const allowlistPath = path.join(cwd, "tools/a11y-contrast-allowlist.json");
  if (!fs.existsSync(allowlistPath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(allowlistPath, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    log(`Failed to parse ${allowlistPath}: ${err.message}`, "error");
    return [];
  }
}

function isAllowlistedContrastIssue(issue, allowlist) {
  return allowlist.some(
    (entry) =>
      entry.surface === issue.surface &&
      entry.theme === issue.theme &&
      entry.selector === issue.selector
  );
}

// TASK 3: WCAG 2.1 AA Accessibility Audit
async function taskA11yAudit() {
  log("Running WCAG 2.1 AA Accessibility Audit on Live DOM Nodes...", "header");

  const docsIndex = path.join(cwd, "docs/index.html");
  const docsApp = path.join(cwd, "docs/app.dc.html");
  const docsThemeSystem = path.join(cwd, "docs/theme-system.dc.html");
  const kthemeHtml = path.join(cwd, "Ktheme.html");
  const rootIndex = path.join(cwd, "index.html");

  const targets = [];
  if (
    fs.existsSync(docsIndex) ||
    fs.existsSync(docsApp) ||
    fs.existsSync(docsThemeSystem)
  ) {
    const requiredDocs = [
      {
        surface: "docs/index.html",
        file: docsIndex,
        themes: [{ id: "default", query: "" }],
        waitSelector: "main",
      },
      {
        surface: "docs/app.dc.html",
        file: docsApp,
        themes: [
          {
            id: "dark-navy",
            query: "?layout=compose&palette=navy&effect=flat&motion=off",
          },
          {
            id: "light-paper",
            query: "?layout=press&palette=paper&effect=flat&motion=off",
          },
          {
            id: "high-contrast",
            query: "?layout=compose&palette=contrast&effect=flat&motion=off",
          },
        ],
        waitSelector: ".cf-screen",
      },
      {
        surface: "docs/theme-system.dc.html",
        file: docsThemeSystem,
        themes: [
          {
            id: "dark-navy",
            query: "?layout=compose&palette=navy&effect=flat&motion=off",
          },
          {
            id: "light-paper",
            query: "?layout=press&palette=paper&effect=flat&motion=off",
          },
          {
            id: "high-contrast",
            query: "?layout=compose&palette=contrast&effect=flat&motion=off",
          },
        ],
        waitSelector: "#layouts",
      },
    ];

    for (const entry of requiredDocs) {
      if (!fs.existsSync(entry.file)) {
        if (isCI) {
          log(`Required HTML surface missing in CI: ${entry.surface}`, "error");
          return false;
        }
        log(`Skipping missing HTML surface: ${entry.surface}`, "warn");
        continue;
      }
      targets.push(entry);
    }
  } else if (fs.existsSync(kthemeHtml)) {
    targets.push({
      surface: "Ktheme.html",
      file: kthemeHtml,
      themes: [{ id: "default", query: "" }],
      waitSelector: "body",
    });
  } else if (fs.existsSync(rootIndex)) {
    targets.push({
      surface: "index.html",
      file: rootIndex,
      themes: [{ id: "default", query: "" }],
      waitSelector: "body",
    });
  } else {
    if (isCI) {
      log(
        "No target HTML entry file found to run live DOM accessibility audit in CI.",
        "error"
      );
      return false;
    }
    log(
      "No target HTML entry file found to run live DOM accessibility audit.",
      "warn"
    );
    return true;
  }

  let server;
  let browser;
  try {
    server = await startServerHarness(cwd, customPort);
    browser = await getPlaywrightBrowser();
    if (!browser) {
      const msg =
        "Playwright browser is unavailable. Install Playwright & Chromium (npx playwright install chromium) to run live DOM accessibility audit.";
      if (isCI) {
        log(`${msg} Failing closed because CI=true.`, "error");
        return false;
      }
      log(`${msg} Skipping locally.`, "warn");
      return true;
    }

    const reactAssets = loadLocalReactAssets();
    const fontCss = loadLocalFontCss();
    const allowlist = loadContrastAllowlist();

    const allAriaIssues = [];
    const allContrastIssues = [];
    let allowlistedCount = 0;
    let totalAuditedNodes = 0;

    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });

    for (const target of targets) {
      for (const theme of target.themes) {
        const page = await context.newPage();
        await setupDeterministicRoutes(page, reactAssets, fontCss);
        const targetUrl = `${server.url}/${target.surface}${theme.query}`;

        try {
          await page.goto(targetUrl, {
            waitUntil: "domcontentloaded",
            timeout: 15000,
          });
        } catch (_) {
          await page.goto(targetUrl, { waitUntil: "commit", timeout: 15000 });
        }

        if (target.waitSelector) {
          try {
            await page
              .locator(target.waitSelector)
              .first()
              .waitFor({ timeout: 8000 });
          } catch (_) {}
        }
        await waitForEmbeddedFrames(page, theme.query);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(400);

        const auditResults = await page.evaluate(() => {
          function getLuminance(r, g, b) {
            const [rs, gs, bs] = [r, g, b].map((c) => {
              c = c / 255;
              return c <= 0.03928
                ? c / 12.92
                : Math.pow((c + 0.055) / 1.055, 2.4);
            });
            return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
          }

          function parseRgb(colorStr) {
            if (!colorStr) return null;
            const match = colorStr.match(
              /rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/
            );
            if (!match) return null;
            return {
              r: parseFloat(match[1]),
              g: parseFloat(match[2]),
              b: parseFloat(match[3]),
              a: match[4] !== undefined ? parseFloat(match[4]) : 1,
            };
          }

          function compositeOver(fg, bg) {
            const a = Math.max(0, Math.min(1, fg.a));
            return {
              r: fg.r * a + bg.r * (1 - a),
              g: fg.g * a + bg.g * (1 - a),
              b: fg.b * a + bg.b * (1 - a),
              a: 1,
            };
          }

          function formatRgb(c) {
            return `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(
              c.b
            )})`;
          }

          function getElementSelector(el) {
            if (el.id) return `#${el.id}`;
            const parts = [];
            let cur = el;
            while (cur && cur.nodeType === 1 && parts.length < 5) {
              let seg = cur.tagName.toLowerCase();
              if (cur.id) {
                parts.unshift(`#${cur.id}`);
                break;
              }
              const cls = Array.from(cur.classList || [])
                .slice(0, 2)
                .join(".");
              if (cls) seg += `.${cls}`;
              parts.unshift(seg);
              cur = cur.parentElement;
            }
            return parts.join(" > ");
          }

          function isElementVisible(el) {
            const style = window.getComputedStyle(el);
            if (
              style.display === "none" ||
              style.visibility === "hidden" ||
              parseFloat(style.opacity) === 0
            ) {
              return false;
            }
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          }

          function getEffectiveColors(el) {
            const chain = [];
            let cur = el;
            while (cur && cur.nodeType === 1) {
              const st = window.getComputedStyle(cur);
              chain.push({
                bg: parseRgb(st.backgroundColor),
                bgImage: st.backgroundImage,
                opacity: parseFloat(st.opacity),
              });
              cur = cur.parentElement;
            }

            // Walk from outermost ancestor down to el, alpha-compositing translucent layers
            let effectiveBg = { r: 255, g: 255, b: 255, a: 1 };
            let cumulativeOpacity = 1;
            let hasOpaqueGradient = false;

            for (let i = chain.length - 1; i >= 0; i--) {
              const layer = chain[i];
              const layerOpacity = Number.isFinite(layer.opacity)
                ? Math.max(0, Math.min(1, layer.opacity))
                : 1;
              cumulativeOpacity *= layerOpacity;

              if (
                layer.bgImage &&
                layer.bgImage !== "none" &&
                (!layer.bg || layer.bg.a < 0.1)
              ) {
                hasOpaqueGradient = true;
              }

              if (layer.bg && layer.bg.a > 0) {
                effectiveBg = compositeOver(
                  {
                    r: layer.bg.r,
                    g: layer.bg.g,
                    b: layer.bg.b,
                    a: layer.bg.a * cumulativeOpacity,
                  },
                  effectiveBg
                );
                if (layer.bg.a >= 0.99 && cumulativeOpacity >= 0.99) {
                  hasOpaqueGradient = false;
                }
              }
            }

            const elStyle = window.getComputedStyle(el);
            const rawFg = parseRgb(elStyle.color);
            if (!rawFg) return null;

            const effectiveFg = compositeOver(
              {
                r: rawFg.r,
                g: rawFg.g,
                b: rawFg.b,
                a: rawFg.a * cumulativeOpacity,
              },
              effectiveBg
            );

            return { effectiveFg, effectiveBg, hasOpaqueGradient };
          }

          function getContrastRatio(fg, bg) {
            const l1 = getLuminance(fg.r, fg.g, fg.b);
            const l2 = getLuminance(bg.r, bg.g, bg.b);
            const lighter = Math.max(l1, l2);
            const darker = Math.min(l1, l2);
            return (lighter + 0.05) / (darker + 0.05);
          }

          const issues = [];
          const interactiveSelector =
            'button, [role="button"], a[href], input, select, textarea, [tabindex]';
          const interactiveElements = Array.from(
            document.querySelectorAll(interactiveSelector)
          );

          let auditedNodes = 0;

          // 1. ARIA & Accessible Name Audit
          for (const el of interactiveElements) {
            if (!isElementVisible(el)) continue;
            auditedNodes++;

            const ariaLabel = el.getAttribute("aria-label");
            const ariaLabelledby = el.getAttribute("aria-labelledby");
            const textContent = (el.innerText || el.textContent || "").trim();
            const title = el.getAttribute("title");
            const alt = el.getAttribute("alt");
            const placeholder = el.getAttribute("placeholder");
            const associatedLabels = Array.from(el.labels || [])
              .map((l) => (l.innerText || l.textContent || "").trim())
              .filter(Boolean)
              .join(" ");

            const accessibleName =
              ariaLabel ||
              ariaLabelledby ||
              associatedLabels ||
              textContent ||
              title ||
              alt ||
              placeholder;

            if (!accessibleName) {
              issues.push({
                type: "aria-missing-name",
                selector: getElementSelector(el),
                element: el.tagName.toLowerCase(),
                snippet: el.outerHTML.slice(0, 80),
                message: `Interactive element <${el.tagName.toLowerCase()}> (${getElementSelector(
                  el
                )}) lacks accessible name`,
              });
            }

            const tabIndex = el.getAttribute("tabindex");
            if (tabIndex !== null && parseInt(tabIndex, 10) < -1) {
              issues.push({
                type: "aria-invalid-tabindex",
                selector: getElementSelector(el),
                element: el.tagName.toLowerCase(),
                message: `Element (${getElementSelector(
                  el
                )}) has invalid negative tabindex "${tabIndex}"`,
              });
            }
          }

          // 2. WCAG Contrast Audit with ancestor alpha-compositing
          const textNodesSelector =
            "p, span, h1, h2, h3, h4, h5, h6, button, a, label, div, dt, dd, li, th, td, code, b, strong, em, small";
          const textElements = Array.from(
            document.querySelectorAll(textNodesSelector)
          );

          for (const el of textElements) {
            if (!isElementVisible(el)) continue;
            if (el.closest('[aria-hidden="true"]')) continue;
            const directText = Array.from(el.childNodes).some(
              (n) => n.nodeType === 3 && n.textContent.trim().length > 0
            );
            if (!directText) continue;

            auditedNodes++;
            const style = window.getComputedStyle(el);
            const colors = getEffectiveColors(el);
            if (!colors || colors.hasOpaqueGradient) continue;

            const ratio = getContrastRatio(
              colors.effectiveFg,
              colors.effectiveBg
            );
            const fontSize = parseFloat(style.fontSize);
            const isBold =
              style.fontWeight === "bold" ||
              parseInt(style.fontWeight, 10) >= 700;
            // WCAG 2.1 AA: 3.0:1 for large text (>= 24px or >= 18.66px bold), 4.5:1 for normal text
            const requiredRatio =
              fontSize >= 24 || (fontSize >= 18.66 && isBold) ? 3.0 : 4.5;

            if (ratio < requiredRatio) {
              const snippet = (el.innerText || el.textContent || "")
                .trim()
                .replace(/\s+/g, " ")
                .slice(0, 40);
              const selector = getElementSelector(el);
              issues.push({
                type: "wcag-contrast",
                selector,
                element: el.tagName.toLowerCase(),
                snippet,
                ratio: parseFloat(ratio.toFixed(2)),
                requiredRatio,
                fgColor: formatRgb(colors.effectiveFg),
                bgColor: formatRgb(colors.effectiveBg),
                message: `Insufficient text contrast (${ratio.toFixed(
                  2
                )}:1 < ${requiredRatio}:1) on ${selector} [fg=${formatRgb(
                  colors.effectiveFg
                )}, bg=${formatRgb(colors.effectiveBg)}] "${snippet}"`,
              });
            }
          }

          return { auditedNodes, issues };
        });

        totalAuditedNodes += auditResults.auditedNodes;
        log(
          `Audited ${auditResults.auditedNodes} live DOM nodes on ${target.surface} [${theme.id}]`,
          "info"
        );

        for (const issue of auditResults.issues) {
          const enriched = {
            ...issue,
            surface: target.surface,
            theme: theme.id,
          };
          if (issue.type === "wcag-contrast") {
            if (isAllowlistedContrastIssue(enriched, allowlist)) {
              allowlistedCount++;
            } else {
              allContrastIssues.push(enriched);
            }
          } else {
            allAriaIssues.push(enriched);
          }
        }

        await page.close();
      }
    }

    await context.close();

    if (allowlistedCount > 0) {
      log(
        `Ignored ${allowlistedCount} allowlisted legacy contrast exception(s) from tools/a11y-contrast-allowlist.json.`,
        "info"
      );
    }

    if (allAriaIssues.length > 0) {
      log(`Found ${allAriaIssues.length} ARIA compliance error(s):`, "error");
      allAriaIssues
        .slice(0, 20)
        .forEach((i) =>
          console.error(
            `  - [${i.surface} | ${i.theme}] ${i.message} (snippet: ${
              i.snippet || "n/a"
            })`
          )
        );
    }

    if (allContrastIssues.length > 0) {
      log(
        `Found ${allContrastIssues.length} blocking live DOM contrast failure(s):`,
        "error"
      );
      allContrastIssues
        .slice(0, 20)
        .forEach((i) =>
          console.error(`  - [${i.surface} | ${i.theme}] ${i.message}`)
        );
    }

    if (allAriaIssues.length === 0 && allContrastIssues.length === 0) {
      log(
        `WCAG 2.1 AA ARIA and live DOM contrast audit passed across ${totalAuditedNodes} nodes!`,
        "success"
      );
      return true;
    }

    const diffDir = path.join(cwd, "docs/screenshots/diffs");
    fs.mkdirSync(diffDir, { recursive: true });
    const reportPath = path.join(diffDir, "a11y-report.json");
    fs.writeFileSync(
      reportPath,
      JSON.stringify(
        {
          totalAuditedNodes,
          allowlistedCount,
          ariaIssues: allAriaIssues,
          contrastIssues: allContrastIssues,
        },
        null,
        2
      ) + "\n"
    );
    log(`Saved accessibility failure report: ${reportPath}`, "warn");
    log(
      "WCAG 2.1 AA audit failed due to ARIA and/or live DOM contrast errors.",
      "error"
    );
    return false;
  } catch (err) {
    if (
      !isCI &&
      (err.code === "ERR_MODULE_NOT_FOUND" ||
        err.message?.includes("Cannot find package 'playwright'"))
    ) {
      log(
        "Playwright package is not installed. Skipping live DOM accessibility audit locally.",
        "warn"
      );
      return true;
    }
    log(`Accessibility audit error: ${err.message}`, "error");
    return false;
  } finally {
    if (browser) await browser.close();
    if (server) await server.close();
  }
}

// TASK 4: Playwright Visual Snapshot Regression Suite
async function taskVisualSuite() {
  log("Running Playwright Visual Snapshot Regression Testing...", "header");

  const docsIndex = path.join(cwd, "docs/index.html");
  const docsApp = path.join(cwd, "docs/app.dc.html");
  const docsThemeSystem = path.join(cwd, "docs/theme-system.dc.html");
  const kthemeHtml = path.join(cwd, "Ktheme.html");
  const rootIndex = path.join(cwd, "index.html");

  const scenarios = [];
  if (
    fs.existsSync(docsIndex) ||
    fs.existsSync(docsApp) ||
    fs.existsSync(docsThemeSystem)
  ) {
    const requiredScenarios = [
      {
        id: "index_default",
        surface: "docs/index.html",
        file: docsIndex,
        query: "",
        waitSelector: "main",
      },
      {
        id: "app_compose_navy",
        surface: "docs/app.dc.html",
        file: docsApp,
        query: "?layout=compose&palette=navy&effect=flat&motion=off",
        waitSelector: ".cf-screen",
      },
      {
        id: "app_press_paper",
        surface: "docs/app.dc.html",
        file: docsApp,
        query: "?layout=press&palette=paper&effect=flat&motion=off",
        waitSelector: ".cf-screen",
      },
      {
        id: "app_sweep_lcars",
        surface: "docs/app.dc.html",
        file: docsApp,
        query: "?layout=sweep&palette=lcars&effect=flat&motion=off",
        waitSelector: ".cf-screen",
      },
      {
        id: "theme_system_compose_navy",
        surface: "docs/theme-system.dc.html",
        file: docsThemeSystem,
        query: "?layout=compose&palette=navy&effect=flat&motion=off",
        waitSelector: "#layouts",
      },
      {
        id: "theme_system_press_paper",
        surface: "docs/theme-system.dc.html",
        file: docsThemeSystem,
        query: "?layout=press&palette=paper&effect=flat&motion=off",
        waitSelector: "#layouts",
      },
    ];

    for (const sc of requiredScenarios) {
      if (!fs.existsSync(sc.file)) {
        if (isCI) {
          log(`Required HTML surface missing in CI: ${sc.surface}`, "error");
          return false;
        }
        log(`Skipping missing visual surface: ${sc.surface}`, "warn");
        continue;
      }
      scenarios.push(sc);
    }
  } else if (fs.existsSync(kthemeHtml)) {
    scenarios.push({
      id: "ktheme_default",
      surface: "Ktheme.html",
      file: kthemeHtml,
      query: "",
      waitSelector: "body",
    });
  } else if (fs.existsSync(rootIndex)) {
    scenarios.push({
      id: "root_default",
      surface: "index.html",
      file: rootIndex,
      query: "",
      waitSelector: "body",
    });
  } else {
    if (isCI) {
      log("No target HTML file found for visual testing in CI.", "error");
      return false;
    }
    log("No target HTML file found for visual testing. Skipped.", "warn");
    return true;
  }

  const snapshotDir = path.join(cwd, "docs/screenshots/baseline");
  if (updateSnapshots) {
    fs.mkdirSync(snapshotDir, { recursive: true });
  }

  const viewports = [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 375, height: 667 },
  ];

  let server;
  let browser;
  let allMatched = true;

  try {
    server = await startServerHarness(cwd, customPort);
    browser = await getPlaywrightBrowser();
    if (!browser) {
      const msg =
        "Playwright browser is unavailable. Install Playwright & Chromium (npx playwright install chromium) to run visual snapshot regression testing.";
      if (isCI) {
        log(`${msg} Failing closed because CI=true.`, "error");
        return false;
      }
      log(`${msg} Skipping locally.`, "warn");
      return true;
    }

    const reactAssets = loadLocalReactAssets();
    const fontCss = loadLocalFontCss();

    for (const sc of scenarios) {
      for (const vp of viewports) {
        const snapshotName = `${vp.name}_${sc.id}.png`;
        const baselineFile = path.join(snapshotDir, snapshotName);

        log(
          `Capturing visual snapshot: ${sc.id} [${vp.name} ${vp.width}x${vp.height}]`,
          "info"
        );
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          reducedMotion: "reduce",
        });
        const page = await context.newPage();
        await setupDeterministicRoutes(page, reactAssets, fontCss);

        const targetUrl = `${server.url}/${sc.surface}${sc.query}`;
        await page.goto(targetUrl, {
          waitUntil: "domcontentloaded",
          timeout: 15000,
        });
        if (sc.waitSelector) {
          try {
            await page
              .locator(sc.waitSelector)
              .first()
              .waitFor({ timeout: 8000 });
          } catch (_) {}
        }
        await waitForEmbeddedFrames(page, sc.query);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(400);

        const currentBuf = await page.screenshot({ fullPage: false });

        if (updateSnapshots) {
          fs.writeFileSync(baselineFile, currentBuf);
          log(`Saved baseline snapshot: ${baselineFile}`, "success");
        } else if (!fs.existsSync(baselineFile)) {
          allMatched = false;
          log(
            `Missing visual baseline image: ${path.relative(
              cwd,
              baselineFile
            )}. Run 'node tools/ci-runner.mjs --visual --update-snapshots' to generate baselines.`,
            "error"
          );
          const diffDir = path.join(cwd, "docs/screenshots/diffs");
          fs.mkdirSync(diffDir, { recursive: true });
          const actualFile = path.join(
            diffDir,
            `${vp.name}_${sc.id}_actual.png`
          );
          fs.writeFileSync(actualFile, currentBuf);
        } else {
          const baselineBuf = fs.readFileSync(baselineFile);
          const result = comparePNGBuffers(currentBuf, baselineBuf);

          if (result.match) {
            log(
              `Visual match for ${snapshotName} (${result.diffPercent}% diff)`,
              "success"
            );
          } else {
            allMatched = false;
            log(
              `Visual regression detected for ${snapshotName}! Diff: ${result.diffPercent}% (${result.diffPixels} diff pixels)`,
              "error"
            );
            const diffDir = path.join(cwd, "docs/screenshots/diffs");
            fs.mkdirSync(diffDir, { recursive: true });
            const diffFile = path.join(diffDir, `${vp.name}_${sc.id}_diff.png`);
            fs.writeFileSync(diffFile, currentBuf);
            log(`Saved diff snapshot: ${diffFile}`, "warn");
          }
        }

        await context.close();
      }
    }

    if (allMatched) {
      log(
        "All visual snapshot comparisons matched baseline successfully!",
        "success"
      );
      return true;
    } else {
      log("Visual regression test failures detected.", "error");
      return false;
    }
  } catch (err) {
    if (
      !isCI &&
      (err.code === "ERR_MODULE_NOT_FOUND" ||
        err.message?.includes("Cannot find package 'playwright'"))
    ) {
      log(
        "Playwright package is not installed. Skipping visual snapshot regression testing locally.",
        "warn"
      );
      return true;
    }
    log(`Visual suite error: ${err.message}`, "error");
    return false;
  } finally {
    if (browser) await browser.close();
    if (server) await server.close();
  }
}

// Helper: Scan directory for files with given extensions
function findFiles(dir, extensions, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && !entry.name.startsWith(".")) {
        findFiles(fullPath, extensions, fileList);
      }
    } else if (entry.isFile()) {
      if (extensions.some((ext) => entry.name.endsWith(ext))) {
        fileList.push(fullPath);
      }
    }
  }
  return fileList;
}

// TASK 5: WCAG Contrast Palette Audit
async function taskContrastAudit() {
  const testFile = path.join(cwd, "tests/verify_contrast.js");
  if (!fs.existsSync(testFile)) {
    log(
      "No tests/verify_contrast.js found in this repository. Skipped.",
      "info"
    );
    return true;
  }

  log("Running WCAG Contrast Palette Audit...", "header");
  const res = spawnSync("node", [testFile], { cwd, stdio: "inherit" });
  if (res.status === 0) {
    log("WCAG Contrast audit passed.", "success");
    return true;
  } else {
    log("WCAG Contrast audit failed.", "error");
    return false;
  }
}

// TASK 6: HTML Link & Asset Verification
async function taskLinkCheck() {
  log("Running HTML Link & Asset Verification...", "header");
  const docsDir = path.join(cwd, "docs");
  const htmlFiles = findFiles(docsDir, [".html"]);

  let totalLinks = 0;
  let brokenLinks = 0;
  const errors = [];
  const linkRegex = /(?:href|src)=["']([^"']+)["']/gi;

  for (const htmlFile of htmlFiles) {
    const content = fs.readFileSync(htmlFile, "utf8");
    const relativeHtmlPath = path.relative(cwd, htmlFile);
    let match;

    while ((match = linkRegex.exec(content)) !== null) {
      const link = match[1].trim();
      if (!link) continue;
      if (/^(https?:|mailto:|tel:|javascript:|data:|\/\/)/i.test(link))
        continue;
      if (link.includes("{{") || link.includes("}}")) continue;

      totalLinks++;
      const [urlPart, hashPart] = link.split("#");
      const cleanPath = urlPart.split("?")[0];

      if (!cleanPath) {
        if (hashPart) {
          const idPattern = new RegExp(`(?:id|name)=["']${hashPart}["']`, "i");
          if (!idPattern.test(content)) {
            errors.push(
              `${relativeHtmlPath}: anchor '#${hashPart}' not found in document`
            );
            brokenLinks++;
          }
        }
        continue;
      }

      const targetPath = path.resolve(path.dirname(htmlFile), cleanPath);
      if (!fs.existsSync(targetPath)) {
        errors.push(
          `${relativeHtmlPath}: link target '${link}' not found (${path.relative(
            cwd,
            targetPath
          )})`
        );
        brokenLinks++;
      } else if (
        hashPart &&
        (cleanPath.endsWith(".html") || cleanPath.endsWith(".dc.html"))
      ) {
        const targetContent = fs.readFileSync(targetPath, "utf8");
        const idPattern = new RegExp(`(?:id|name)=["']${hashPart}["']`, "i");
        if (!idPattern.test(targetContent)) {
          errors.push(
            `${relativeHtmlPath}: anchor '#${hashPart}' not found in target ${cleanPath}`
          );
          brokenLinks++;
        }
      }
    }
  }

  if (brokenLinks === 0) {
    log(
      `HTML link check passed (${htmlFiles.length} HTML files / ${totalLinks} local links verified).`,
      "success"
    );
    return true;
  } else {
    log(
      `${brokenLinks} broken link(s) found across ${htmlFiles.length} HTML files:`,
      "error"
    );
    errors.forEach((e) => console.error(`  - ${e}`));
    return false;
  }
}

// TASK 7: JS Syntax Validation
async function taskSyntaxCheck() {
  log("Running JS/MJS Syntax Validation...", "header");
  const dirsToScan = ["docs", "tests", "tools"].map((d) => path.join(cwd, d));
  let jsFiles = [];
  for (const dir of dirsToScan) {
    findFiles(dir, [".js", ".mjs"], jsFiles);
  }

  let syntaxFailures = 0;
  const errors = [];

  for (const jsFile of jsFiles) {
    const relativePath = path.relative(cwd, jsFile);
    const proc = spawnSync("node", ["--check", jsFile], {
      cwd,
      encoding: "utf8",
    });
    if (proc.status !== 0) {
      syntaxFailures++;
      errors.push(
        `Syntax error in ${relativePath}:\n${proc.stderr || proc.stdout}`
      );
    }
  }

  if (syntaxFailures === 0) {
    log(
      `JS syntax validation passed (${jsFiles.length} JS/MJS files verified).`,
      "success"
    );
    return true;
  } else {
    log(`${syntaxFailures} file(s) failed syntax check:`, "error");
    errors.forEach((e) => console.error(`  - ${e}`));
    return false;
  }
}

// MAIN RUNNER ORCHESTRATION
async function main() {
  console.log(`
${colors.bold}${
    colors.cyan
  }=====================================================${colors.reset}
${colors.bold}  UNIFIED CROSS-REPO DESIGN SYSTEM VALIDATION CLI   ${
    colors.reset
  }
${colors.bold}${
    colors.cyan
  }=====================================================${colors.reset}
Working Directory: ${cwd}
Active Tasks: ${[
    runUnit && "Unit",
    runCatalog && "Catalog",
    runSchema && "Schema",
    runA11y && "A11y",
    runVisual && "Visual",
    runContrast && "Contrast",
    runLinks && "Links",
    runSyntax && "Syntax",
  ]
    .filter(Boolean)
    .join(", ")}
`);

  const results = {};

  if (runUnit) {
    results.unit = await taskUnitTests();
  }

  if (runCatalog) {
    results.catalog = await taskCatalogCheck();
  }

  if (runSchema) {
    results.schema = await taskSchemaValidation();
  }

  if (runA11y) {
    results.a11y = await taskA11yAudit();
  }

  if (runVisual) {
    results.visual = await taskVisualSuite();
  }

  if (runContrast) {
    results.contrast = await taskContrastAudit();
  }

  if (runLinks) {
    results.links = await taskLinkCheck();
  }

  if (runSyntax) {
    results.syntax = await taskSyntaxCheck();
  }

  console.log(`
${colors.bold}${colors.cyan}=====================================================${colors.reset}
${colors.bold}                 VALIDATION SUMMARY                 ${colors.reset}
${colors.bold}${colors.cyan}=====================================================${colors.reset}`);

  let overallPass = true;
  for (const [task, pass] of Object.entries(results)) {
    const statusText = pass
      ? `${colors.green}PASS${colors.reset}`
      : `${colors.red}FAIL${colors.reset}`;
    console.log(`  - Task [${task.toUpperCase()}]: ${statusText}`);
    if (!pass) overallPass = false;
  }

  console.log(`-----------------------------------------------------`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      let md = `## Unified Design System Validation Summary\n\n`;
      md += `| Task | Status |\n| --- | --- |\n`;
      for (const [task, pass] of Object.entries(results)) {
        md += `| **${task.toUpperCase()}** | ${
          pass ? "✅ PASS" : "❌ FAIL"
        } |\n`;
      }
      md += `\n**Overall Result:** ${
        overallPass ? "✅ ALL CHECKS PASSED" : "❌ CHECKS FAILED"
      }\n`;
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
    } catch (_) {}
  }

  if (overallPass) {
    console.log(
      `${colors.bold}${colors.green}ALL VALIDATION CHECKS PASSED SUCCESSFULLY!${colors.reset}\n`
    );
    process.exit(0);
  } else {
    console.log(
      `${colors.bold}${colors.red}VALIDATION CHECKS FAILED. PLEASE REVIEW ERRORS ABOVE.${colors.reset}\n`
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`Fatal CLI runner error:`, err);
  process.exit(1);
});
