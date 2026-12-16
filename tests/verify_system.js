// Structural checks for the design system data and the pages that consume it.
// Run: node tests/verify_system.js
const fs = require("fs");
const path = require("path");
const CF = require(path.join(__dirname, "../docs/cf-system.js"));
const docs = (f) => fs.readFileSync(path.join(__dirname, "../docs", f), "utf8");

let failures = 0,
  checks = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    failures++;
    console.error("[FAIL] " + msg);
  }
};
const HEX = /^#[0-9A-F]{6}$/i;

// Colour packs
for (const [id, [name, roles, light]] of Object.entries(CF.PALETTES)) {
  const parts = roles.split(" ");
  check(
    parts.length === CF.KEYS.length,
    `${id}: expected ${CF.KEYS.length} roles, got ${parts.length}`
  );
  check(
    parts.every((h) => HEX.test("#" + h)),
    `${id}: invalid hex in roles`
  );
  check(typeof name === "string" && name.length > 0, `${id}: missing name`);
  check(
    light === undefined || light === 1,
    `${id}: light flag must be 1 or absent`
  );
}
const famIds = CF.FAMILIES.flatMap((f) => f[1]);
check(
  famIds.length === new Set(famIds).size,
  "a pack appears in more than one family"
);
for (const id of Object.keys(CF.PALETTES))
  check(famIds.includes(id), `${id}: not in any family`);
for (const id of famIds)
  check(!!CF.PALETTES[id], `family lists unknown pack ${id}`);
for (const [family, ids] of CF.FAMILIES)
  for (const id of ids) {
    check(
      CF.familyOf(id) === family,
      `${id}: familyOf expected ${family}, got ${CF.familyOf(id)}`
    );
    check(
      CF.palette(id).family === family,
      `${id}: palette().family expected ${family}, got ${CF.palette(id).family}`
    );
  }
for (const unknown of [
  "unknown_palette",
  "",
  "toString",
  "constructor",
  "__proto__",
  null,
  undefined,
  42,
  {},
  ["ink"],
  Object.create(null),
])
  check(
    CF.familyOf(unknown) === "Other",
    `unknown family lookup should return Other`
  );
for (const [id, stops] of Object.entries(CF.METAL))
  check(
    stops.length === 4 && stops.every((h) => HEX.test(h)),
    `${id}: metal needs 4 hex stops`
  );
for (const id of Object.keys(CF.CLAMPS))
  check(!!CF.PALETTES[id], `clamp for unknown pack ${id}`);

// Layout and effect packs
const LAYOUT_KEYS = [
  "name",
  "nav",
  "navSpec",
  "fontName",
  "ff",
  "dff",
  "lf",
  "rl",
  "rp",
  "rt",
  "rc",
  "rs",
  "ri",
  "ra",
  "tt",
  "htls",
  "tw",
  "card",
  "qgap",
  "desc",
  "note",
];
for (const [id, l] of Object.entries(CF.LAYOUTS))
  for (const k of LAYOUT_KEYS)
    check(l[k] !== undefined, `layout ${id}: missing ${k}`);
for (const [id, e] of Object.entries(CF.EFFECTS))
  check(
    Array.isArray(e.slots) && e.slots.length === 6,
    `effect ${id}: needs 6 slots`
  );

// Elevation and z-index foundations
const ELEVATION_KEYS = [
  "elevation-0",
  "elevation-1",
  "elevation-2",
  "elevation-3",
  "elevation-4",
  "elevation-5",
];
const Z_INDEX_KEYS = [
  "base",
  "card",
  "window",
  "dock",
  "taskbar",
  "header",
  "dropdown",
  "overlay",
  "toast",
  "modal",
  "popover",
  "tooltip",
];
check(
  CF.ELEVATION &&
    ELEVATION_KEYS.every(
      (k) => typeof CF.ELEVATION[k] === "string" && CF.ELEVATION[k].length > 0
    ) &&
    CF.ELEVATION["elevation-0"] === "none",
  "ELEVATION must define elevation-0 ('none') through elevation-5 shadow strings"
);
check(
  CF.Z_INDEX &&
    Z_INDEX_KEYS.every(
      (k) =>
        typeof CF.Z_INDEX[k] === "number" && Number.isInteger(CF.Z_INDEX[k])
    ),
  "Z_INDEX must define integer values for base through tooltip"
);
for (let i = 1; i < Z_INDEX_KEYS.length; i++) {
  const prev = Z_INDEX_KEYS[i - 1],
    curr = Z_INDEX_KEYS[i];
  check(
    CF.Z_INDEX[curr] > CF.Z_INDEX[prev],
    `Z_INDEX.${curr} (${CF.Z_INDEX[curr]}) must exceed Z_INDEX.${prev} (${CF.Z_INDEX[prev]})`
  );
}

// Every combination resolves to a complete set of CSS variables
for (const layout of Object.keys(CF.LAYOUTS))
  for (const palette of Object.keys(CF.PALETTES))
    for (const effect of Object.keys(CF.EFFECTS)) {
      const R = CF.resolve(
        { layout, palette, effect, motion: "system" },
        { reduced: false }
      );
      const bad = Object.entries(R.vars).filter(
        ([, v]) =>
          v === undefined ||
          v === null ||
          String(v).includes("undefined") ||
          String(v).includes("NaN")
      );
      check(
        bad.length === 0,
        `${layout}/${palette}/${effect}: bad vars ${bad
          .map((b) => b[0])
          .join(", ")}`
      );
      const missingElevation = ELEVATION_KEYS.filter(
        (k) =>
          typeof R.vars["--" + k] !== "string" || R.vars["--" + k].length === 0
      );
      check(
        missingElevation.length === 0,
        `${layout}/${palette}/${effect}: missing elevation vars ${missingElevation.join(
          ", "
        )}`
      );
      const missingZ = Z_INDEX_KEYS.filter(
        (k) =>
          typeof R.vars["--z-" + k] !== "string" ||
          !/^\d+$/.test(R.vars["--z-" + k])
      );
      check(
        missingZ.length === 0,
        `${layout}/${palette}/${effect}: missing z-index vars ${missingZ.join(
          ", "
        )}`
      );
      if (CF.CLAMPS[palette] && CF.CLAMPS[palette].effect)
        check(
          R.T.effect === CF.CLAMPS[palette].effect,
          `${palette} should lock effect`
        );
      if (CF.CLAMPS[palette] && CF.CLAMPS[palette].motion)
        check(
          R.T.motion === CF.CLAMPS[palette].motion,
          `${palette} should lock motion`
        );
    }

// DTCG motion tokens, standard easing coordinates, and reduced-motion resolution
const REQUIRED_EASINGS = [
  "linear",
  "ease",
  "ease-in",
  "ease-out",
  "ease-in-out",
  "emphasized",
];
for (const easingName of REQUIRED_EASINGS) {
  const coords = CF.MOTION_EASING_COORDINATES[easingName];
  check(
    Array.isArray(coords) &&
      coords.length === 4 &&
      coords.every((n) => typeof n === "number" && Number.isFinite(n)),
    `motion easing ${easingName}: expected 4 finite cubic-bezier coordinates`
  );
}
const fullMotion = CF.resolve(
  { layout: "compose", palette: "navy", effect: "architect", motion: "system" },
  { reduced: false }
);
const reducedMotion = CF.resolve(
  { layout: "compose", palette: "navy", effect: "architect", motion: "system" },
  { reduced: true }
);
const einkMotion = CF.resolve(
  { layout: "compose", palette: "eink", effect: "architect", motion: "on" },
  { reduced: false }
);
check(
  fullMotion.vars["--motion-duration-fast"] === "100ms" &&
    fullMotion.vars["--motion-duration-normal"] === "200ms" &&
    fullMotion.vars["--motion-duration-slow"] === "320ms",
  "resolve() full-motion should emit --motion-duration-fast/normal/slow"
);
check(
  fullMotion.vars["--motion-easing-emphasized"] ===
    "cubic-bezier(0.2, 0, 0, 1)" &&
    fullMotion.vars["--motion-easing-linear"] === "cubic-bezier(0, 0, 1, 1)",
  "resolve() should emit --motion-easing-* custom properties"
);
check(
  fullMotion.vars["--enter"].includes("cfIn") &&
    fullMotion.vars["--pulse"].includes("cfPulse") &&
    fullMotion.vars["--shim"].includes("cfShimmer"),
  "resolve() full-motion should retain cfIn, cfPulse, and cfShimmer keyframes"
);
check(
  reducedMotion.vars["--motion-duration-fast"] === "0ms" &&
    reducedMotion.vars["--motion-duration-normal"] === "0ms" &&
    reducedMotion.vars["--motion-duration-slow"] === "0ms" &&
    reducedMotion.vars["--enter"] === "none" &&
    reducedMotion.vars["--pulse"] === "none" &&
    reducedMotion.vars["--shim"] === "none" &&
    reducedMotion.vars["--press"] === "none",
  "resolve() with reduced: true should clamp durations to 0ms and disable animations/press"
);
check(
  !einkMotion.motionOn &&
    einkMotion.vars["--motion-duration-normal"] === "0ms" &&
    einkMotion.vars["--enter"] === "none" &&
    einkMotion.vars["--pulse"] === "none" &&
    einkMotion.motionTokens.duration.$value === "0ms",
  "eink palette must lock motion to off even when motion: on is requested"
);

// Screens: registry, app template and logic agree
const app = docs("app.dc.html");
for (const s of CF.SCREENS) {
  const flag = "s" + s.id.charAt(0).toUpperCase() + s.id.slice(1);
  check(
    app.includes(`{{ ${flag} }}`),
    `app.dc.html: no template block for screen ${s.id} (${flag})`
  );
  check(
    app.includes(`${flag}: screen === '${s.id}'`),
    `app.dc.html: no ${flag} flag in renderVals`
  );
}

// Library management data
for (const it of CF.INBOX) {
  check(!!CF.NAMING[it.lib], `inbox ${it.id}: unknown library ${it.lib}`);
  for (const f of it.fixes)
    check(!!CF.FIXES[f], `inbox ${it.id}: unknown fix ${f}`);
  check(
    it.conf >= 0 && it.conf <= 100,
    `inbox ${it.id}: confidence out of range`
  );
}
for (const [id, [sev]] of Object.entries(CF.FIXES))
  check(!!CF.SEVERITY[sev], `fix ${id}: unknown severity ${sev}`);
const sample = {
  books: "tbp",
  audiobooks: "rec",
  comics: "saga",
  movies: "arr",
  tv: "tz",
  music: "kob",
  webfiction: "hfy",
};
for (const [lib, n] of Object.entries(CF.NAMING))
  for (const [, , tpl] of n.options) {
    const out = CF.applyTemplate(
      tpl,
      CF.INBOX.find((x) => x.id === sample[lib]).vals
    );
    check(
      !/[{}]/.test(out) && !out.includes("//"),
      `naming ${lib}: template leaves gaps: ${out}`
    );
  }
for (const [, , tags] of CF.TAG_GROUPS)
  for (const [, , src] of tags)
    check(!!CF.TAG_SOURCES[src], `tag source ${src} unknown`);

// Calibre plugin manifests
const FIELD_TYPES = ["switch", "text", "secret", "seg", "chips"];
for (const p of CF.PLUGINS) {
  check(/^\d+\.\d+\.\d+$/.test(p.version), `plugin ${p.id}: bad version`);
  for (const f of p.fields)
    check(
      FIELD_TYPES.includes(f[0]),
      `plugin ${p.id}: unknown field type ${f[0]}`
    );
  const target = p.handoff.split(":")[0];
  check(
    target === "detail" || CF.SCREENS.some((s) => s.id === target),
    `plugin ${p.id}: hands off to unknown screen ${target}`
  );
}

// LCARS conformance is documented
check(
  CF.LCARS.deviations.some((d) => d[1] === "Overlay on a bar"),
  "LCARS: overlay-on-a-bar deviation must stay documented"
);
const frame = CF.lcarsGeometry();
// The header's bottom-left outer/inner curves share both coordinates of their center.
check(
  frame.outerX === frame.rail + frame.inner,
  "LCARS header: horizontal curve centers differ"
);
check(
  frame.headerBottom - frame.outerY ===
    frame.headerTop + frame.header - frame.bar - frame.inner,
  "LCARS header: vertical curve centers differ"
);
// The content's top-left curve uses the same center as the content cutout.
check(
  frame.contentTop + frame.outerY === frame.shellTop + frame.inner,
  "LCARS content: vertical curve centers differ"
);
check(
  frame.contentTop - frame.headerBottom === frame.gap,
  "LCARS: opposing bars need a black gap"
);
check(
  CF.palette("lcars").c.bg === "#000000",
  "LCARS reference field must be black"
);

// Pages load the shared module and kit
for (const f of ["app.dc.html", "theme-system.dc.html"]) {
  const html = docs(f);
  check(
    html.includes('src="./cf-system.js"'),
    `${f}: does not load cf-system.js`
  );
  check(html.includes('href="cf-ui.css"'), `${f}: does not load cf-ui.css`);
  check(/<html lang="en">/.test(html), `${f}: missing lang`);
}
check(
  docs("index.html").includes('src="cf-system.js"'),
  "index.html: does not load cf-system.js"
);

// Reduced motion CSS rules and live matchMedia subscription
const uiCss = docs("cf-ui.css");
check(
  /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/.test(uiCss),
  "cf-ui.css: missing @media (prefers-reduced-motion: reduce) block"
);
for (const kf of ["cfShimmer", "cfPulse", "cfIn", "cfSkel", "cfEq"]) {
  check(
    uiCss.includes(kf),
    `cf-ui.css: missing reduced-motion coverage for ${kf}`
  );
}
check(
  typeof CF.onReducedMotionChange === "function",
  "cf-system.js: missing CF.onReducedMotionChange helper"
);
for (const f of ["app.dc.html", "theme-system.dc.html"]) {
  const html = docs(f);
  check(
    html.includes("CF.onReducedMotionChange"),
    `${f}: does not subscribe to CF.onReducedMotionChange`
  );
  check(html.includes("cf-anim-off"), `${f}: does not toggle cf-anim-off`);
}
{
  const vm = require("vm");
  let matches = false;
  const listeners = new Set();
  const mql = {
    get matches() {
      return matches;
    },
    addEventListener(type, fn) {
      if (type === "change") listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === "change") listeners.delete(fn);
    },
  };
  const sandbox = {
    window: {
      matchMedia: () => mql,
    },
    module: { exports: {} },
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(docs("cf-system.js"), sandbox);
  const isolatedCF = sandbox.window.CF;
  const events = [];
  const unsub = isolatedCF.onReducedMotionChange((val) => events.push(val));

  const before = isolatedCF.resolve({ motion: "system" });
  check(
    before.motionOn === true,
    "cf-system.js: motionOn should be true when OS reduced motion is false"
  );

  matches = true;
  listeners.forEach((fn) => fn({ matches: true }));
  const after = isolatedCF.resolve({ motion: "system" });
  check(
    events.length === 1 && events[0] === true,
    "cf-system.js: onReducedMotionChange did not fire on matchMedia change"
  );
  check(
    after.motionOn === false,
    "cf-system.js: motionOn should flip to false when OS reduced motion becomes true"
  );

  unsub();
  matches = false;
  listeners.forEach((fn) => fn({ matches: false }));
  check(
    events.length === 1,
    "cf-system.js: unsubscribed listener should not receive further events"
  );
}

// Stylesheet layering rules must use --z-* tokens instead of hardcoded numbers
const hardcodedZ = uiCss.match(/z-index\s*:\s*-?\d+/gi) || [];
check(
  hardcodedZ.length === 0,
  `cf-ui.css: hardcoded numeric z-index declarations remain (${hardcodedZ.join(
    ", "
  )})`
);

console.log(`System checks: ${checks} · failures: ${failures}`);
if (failures) process.exit(1);
console.log("SUCCESS: design system data and pages are consistent.");
