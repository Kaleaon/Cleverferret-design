#!/usr/bin/env node
/**
 * Deterministic theme catalog & Ktheme schema v2 JSON exporter for docs/cf-system.js.
 *
 * Usage:
 *   node scripts/generate-theme-catalog.mjs          # write docs/theme-catalog.json and docs/themes/*.json
 *   node scripts/generate-theme-catalog.mjs --check  # verify parity without writing
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

const require = createRequire(import.meta.url);
const CF = require(path.join(repoRoot, "docs/cf-system.js"));

const checkMode = process.argv.includes("--check");
const catalogPath = path.join(repoRoot, "docs/theme-catalog.json");
const themesDir = path.join(repoRoot, "docs/themes");

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/&/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildThemeJson(paletteId) {
  const p = CF.palette(paletteId, { enforce: true });
  const c = p.c;
  const darkMode = !p.light;
  const familyName = p.family || "General";
  const onSecondary = CF.pickInk(
    c.sec,
    [c.bg, c.ink, "#FFFFFF", "#000000"],
    4.5
  );
  const onTertiary = CF.pickInk(
    c.sec2,
    [c.bg, c.ink, "#FFFFFF", "#000000"],
    4.5
  );
  const onError = CF.pickInk(c.err, [c.bg, c.ink, "#FFFFFF", "#000000"], 4.5);
  const errorContainer = CF.mix(c.err, c.bg, 0.7);
  const onErrorContainer = CF.pickInk(
    errorContainer,
    [c.ink, "#FFFFFF", "#000000"],
    4.5
  );

  return {
    schemaVersion: 2,
    metadata: {
      id: `cf-${paletteId.replace(/_/g, "-")}`,
      name: p.name,
      description: `CleverFerret ${p.name} colour pack (${familyName}).`,
      author: "CleverFerret Design System",
      version: CF.version,
      tags: [darkMode ? "dark" : "light", slugify(familyName)],
    },
    darkMode,
    adaptation: {},
    colorScheme: {
      primary: c.pri,
      onPrimary: c.onpri,
      primaryContainer: c.priC,
      onPrimaryContainer: c.onpriC,
      secondary: c.sec,
      onSecondary,
      tertiary: c.sec2,
      onTertiary,
      background: c.bg,
      onBackground: c.ink,
      surface: c.surf,
      onSurface: c.ink,
      surfaceVariant: c.surf2,
      onSurfaceVariant: c.ink2,
      outline: c.outv,
      outlineVariant: c.outv,
      error: c.err,
      onError,
      errorContainer,
      onErrorContainer,
    },
    motion: CF.motionTokenGroup({ palette: paletteId }),
  };
}

function buildCatalog() {
  const paletteIds = Object.keys(CF.PALETTES);
  const layoutIds = Object.keys(CF.LAYOUTS);

  const palettes = paletteIds.map((id) => {
    const p = CF.palette(id, { enforce: true });
    return {
      id,
      themeId: `cf-${id.replace(/_/g, "-")}`,
      name: p.name,
      family: p.family,
      darkMode: !p.light,
      themeFile: `docs/themes/${id}.json`,
      roles: p.c,
    };
  });

  const layouts = layoutIds.map((id) => {
    const l = CF.LAYOUTS[id];
    return {
      id,
      name: l.name,
      nav: l.nav,
      navSpec: l.navSpec,
      fontName: l.fontName,
      card: l.card,
      titleCase: l.tt,
      radii: {
        large: l.rl,
        panel: l.rp,
        tile: l.rt,
        cover: l.rc,
        control: l.rs,
        icon: l.ri,
        artwork: l.ra,
      },
      description: l.desc,
    };
  });

  return {
    version: CF.version,
    counts: {
      palettes: palettes.length,
      layouts: layouts.length,
      effects: Object.keys(CF.EFFECTS).length,
      screens: CF.SCREENS.length,
    },
    families: CF.FAMILIES.map(([name, ids]) => ({ name, palettes: ids })),
    palettes,
    layouts,
  };
}

function main() {
  const paletteIds = Object.keys(CF.PALETTES);
  const layoutIds = Object.keys(CF.LAYOUTS);

  const catalogContent = JSON.stringify(buildCatalog(), null, 2) + "\n";
  const expectedThemes = new Map();
  for (const id of paletteIds) {
    expectedThemes.set(
      `${id}.json`,
      JSON.stringify(buildThemeJson(id), null, 2) + "\n"
    );
  }

  if (!checkMode) {
    fs.mkdirSync(themesDir, { recursive: true });
    fs.writeFileSync(catalogPath, catalogContent, "utf8");

    // Remove stale theme JSON files not in CF.PALETTES
    for (const entry of fs.readdirSync(themesDir)) {
      if (entry.endsWith(".json") && !expectedThemes.has(entry)) {
        fs.unlinkSync(path.join(themesDir, entry));
      }
    }

    for (const [fileName, content] of expectedThemes.entries()) {
      fs.writeFileSync(path.join(themesDir, fileName), content, "utf8");
    }

    console.log(
      `[OK] Exported catalog (${paletteIds.length} palettes, ${layoutIds.length} layouts) to docs/theme-catalog.json and ${expectedThemes.size} theme JSON files to docs/themes/.`
    );
    return;
  }

  // --check mode: verify parity
  const drifts = [];

  if (paletteIds.length === 0) {
    drifts.push("No palettes found in docs/cf-system.js.");
  }
  if (layoutIds.length === 0) {
    drifts.push("No layouts found in docs/cf-system.js.");
  }

  if (!fs.existsSync(catalogPath)) {
    drifts.push("Missing docs/theme-catalog.json");
  } else {
    const existingCatalog = fs.readFileSync(catalogPath, "utf8");
    if (existingCatalog !== catalogContent) {
      drifts.push(
        "docs/theme-catalog.json is out of sync with docs/cf-system.js"
      );
    }
  }

  if (!fs.existsSync(themesDir)) {
    drifts.push("Missing docs/themes/ directory");
  } else {
    const actualFiles = fs
      .readdirSync(themesDir)
      .filter((f) => f.endsWith(".json"))
      .sort();
    const expectedFiles = Array.from(expectedThemes.keys()).sort();

    for (const fileName of expectedFiles) {
      const fullPath = path.join(themesDir, fileName);
      if (!fs.existsSync(fullPath)) {
        drifts.push(`Missing theme JSON: docs/themes/${fileName}`);
      } else {
        const existing = fs.readFileSync(fullPath, "utf8");
        if (existing !== expectedThemes.get(fileName)) {
          drifts.push(
            `docs/themes/${fileName} is out of sync with docs/cf-system.js`
          );
        }
      }
    }

    for (const fileName of actualFiles) {
      if (!expectedThemes.has(fileName)) {
        drifts.push(`Unexpected stale theme JSON: docs/themes/${fileName}`);
      }
    }
  }

  if (drifts.length > 0) {
    console.error(
      `[FAIL] Theme catalog parity check failed (${drifts.length} issue(s)):`
    );
    for (const d of drifts) {
      console.error(`  - ${d}`);
    }
    console.error(
      "Run 'node scripts/generate-theme-catalog.mjs' to regenerate."
    );
    process.exit(1);
  }

  console.log(
    `[OK] Theme catalog parity verified: ${paletteIds.length} palettes, ${layoutIds.length} layouts, ${expectedThemes.size} theme JSON files.`
  );
}

main();
