// Validates spatial interaction tokens against Ktheme schema & compiled tokens
// and verifies runtime CSS variable emission and stylesheet bindings.
// Run: node tests/verify_spatial_tokens.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const CF = require("../docs/cf-system.js");

const spatialStandardPath = path.join(
  __dirname,
  "../docs/standards/spatial.v1.json"
);
const cssPath = path.join(__dirname, "../docs/cf-ui.css");
const kthemeTokensPath = path.resolve(
  __dirname,
  "../../Ktheme/packages/tokens/dist/tokens.json"
);
const kthemeSchemaPath = path.resolve(
  __dirname,
  "../../Ktheme/schemas/theme.schema.json"
);

const standard = JSON.parse(fs.readFileSync(spatialStandardPath, "utf8"));
assert.ok(
  standard && standard.spatial,
  "docs/standards/spatial.v1.json must define a spatial object"
);

const parsePx = (value) => {
  const match = String(value)
    .trim()
    .match(/^(\d+(?:\.\d+)?)px$/);
  assert.ok(match, `Expected pixel token value, got: ${value}`);
  return Number(match[1]);
};

// Verify synced spatial standard meets WCAG 2.2 touch target minimums
assert.ok(
  parsePx(standard.spatial.touchTargetMinMobile) >= 44,
  "touchTargetMinMobile must be >= 44px"
);
assert.equal(
  standard.spatial.touchTargetMinDesktop,
  "24px",
  "touchTargetMinDesktop must preserve compact 24px desktop target"
);
assert.equal(standard.spatial.touchPaddingCompact, "4px");
assert.equal(standard.spatial.touchPaddingCoarse, "10px");

// Cross-check against sibling Ktheme repo when present
if (fs.existsSync(kthemeTokensPath)) {
  const kthemeTokens = JSON.parse(fs.readFileSync(kthemeTokensPath, "utf8"));
  assert.ok(kthemeTokens.spatial, "Ktheme tokens.json must define spatial");
  for (const key of [
    "touchTargetMinMobile",
    "touchTargetMinDesktop",
    "touchPaddingCompact",
    "touchPaddingCoarse",
  ]) {
    assert.equal(
      standard.spatial[key],
      kthemeTokens.spatial[key],
      `spatial.v1.json.${key} must match Ktheme tokens.json`
    );
  }
}

if (fs.existsSync(kthemeSchemaPath)) {
  const schema = JSON.parse(fs.readFileSync(kthemeSchemaPath, "utf8"));
  const spatialProps =
    schema.properties &&
    schema.properties.spatial &&
    schema.properties.spatial.properties;
  assert.ok(
    spatialProps,
    "Ktheme theme.schema.json must define properties.spatial.properties"
  );
  for (const key of Object.keys(standard.spatial)) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(spatialProps, key),
      `Spatial token '${key}' is not declared in Ktheme theme.schema.json`
    );
  }
}

// Verify CF.SPATIAL and CF.resolve() emit expected CSS custom properties
assert.deepEqual(CF.SPATIAL, standard.spatial);
const resolved = CF.resolve(
  { layout: "compose", palette: "navy", effect: "flat", motion: "off" },
  { reduced: true }
);
assert.equal(
  resolved.vars["--touch-target-min-mobile"],
  standard.spatial.touchTargetMinMobile
);
assert.equal(
  resolved.vars["--touch-target-min-desktop"],
  standard.spatial.touchTargetMinDesktop
);
assert.equal(
  resolved.vars["--touch-padding-compact"],
  standard.spatial.touchPaddingCompact
);
assert.equal(
  resolved.vars["--touch-padding-coarse"],
  standard.spatial.touchPaddingCoarse
);

// Verify per-theme spatial override normalization
const custom = CF.resolve(
  {
    layout: "compose",
    palette: "navy",
    effect: "flat",
    spatial: { touchTargetMinMobile: 48, touchPaddingCompact: "6px" },
  },
  { reduced: true }
);
assert.equal(custom.vars["--touch-target-min-mobile"], "48px");
assert.equal(custom.vars["--touch-target-min-desktop"], "24px");
assert.equal(custom.vars["--touch-padding-compact"], "6px");

// Verify cf-ui.css binds segmented buttons and switches to spatial CSS vars for coarse pointers
const css = fs.readFileSync(cssPath, "utf8");
assert.ok(
  /@media\s*\(pointer:\s*coarse\)\s*\{[\s\S]*?\.cf-seg\s*>\s*button[\s\S]*?var\(--touch-target-min-mobile/.test(
    css
  ),
  "cf-ui.css must bind .cf-seg > button min-height to --touch-target-min-mobile under @media (pointer: coarse)"
);
assert.ok(
  /@media\s*\(pointer:\s*coarse\)\s*\{[\s\S]*?\.cf-switch[\s\S]*?min-width:\s*var\(--touch-target-min-mobile/.test(
    css
  ),
  "cf-ui.css must bind .cf-switch min-width to --touch-target-min-mobile under @media (pointer: coarse)"
);
assert.ok(
  /@media\s*\(pointer:\s*coarse\)\s*\{[\s\S]*?\.cf-switch[\s\S]*?min-height:\s*var\(--touch-target-min-mobile/.test(
    css
  ),
  "cf-ui.css must bind .cf-switch min-height to --touch-target-min-mobile under @media (pointer: coarse)"
);

console.log(
  "SUCCESS: spatial interaction tokens, CSS variables, and coarse-pointer bindings are consistent with Ktheme."
);
