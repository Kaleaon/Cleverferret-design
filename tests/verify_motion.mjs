#!/usr/bin/env node
/**
 * Verification tests for DTCG motion token schema, MotionASTTransformer bindings,
 * Jetpack Compose & CSS asset generation, and E-Ink / reduced-motion parity.
 *
 * Run: node tests/verify_motion.mjs
 */

import assert from "node:assert/strict";
import {
  buildMotionAST,
  exportComposeMotion,
  exportCssMotion,
  exportMotionAssets,
} from "../scripts/export-motion-assets.mjs";

// 1. Standard Navy palette full-motion AST & exports
const navy = exportMotionAssets({ palette: "navy", effect: "prism" });
assert.equal(navy.motionOn, true);
assert.equal(navy.motionGroup.duration.$type, "duration");
assert.equal(navy.motionGroup.duration.$value, "200ms");
assert.equal(navy.motionGroup.easing.$type, "cubicBezier");
assert.deepEqual(navy.motionGroup.easing.$value, [0.05, 0.7, 0.1, 1.0]);
assert.equal(navy.motionGroup.reducedMotion.duration.$type, "duration");
assert.equal(navy.motionGroup.reducedMotion.duration.$value, "0ms");
assert.deepEqual(
  navy.motionGroup.reducedMotion.easing.$value,
  [0.0, 0.0, 1.0, 1.0]
);

// CSS custom properties output
assert.match(navy.css, /--ktheme-motion-duration:\s*200ms;/);
assert.match(
  navy.css,
  /--ktheme-motion-easing:\s*cubic-bezier\(0\.05, 0\.7, 0\.1, 1\);/
);
assert.match(navy.css, /--motion-duration-fast:\s*100ms;/);
assert.match(navy.css, /--motion-duration-normal:\s*200ms;/);
assert.match(navy.css, /--motion-duration-slow:\s*320ms;/);
assert.match(
  navy.css,
  /--motion-easing-emphasized:\s*cubic-bezier\(0\.2, 0, 0, 1\);/
);
assert.match(navy.css, /@media \(prefers-reduced-motion: reduce\)/);
assert.match(navy.css, /--motion-duration-normal:\s*0ms;/);
assert.match(navy.css, /--pulse:\s*none;/);

// Jetpack Compose Kotlin output
assert.match(
  navy.compose,
  /import androidx\.compose\.animation\.core\.CubicBezierEasing/
);
assert.match(navy.compose, /object MotionTokens \{/);
assert.match(navy.compose, /const val FastDurationMillis: Int = 100/);
assert.match(navy.compose, /const val NormalDurationMillis: Int = 200/);
assert.match(navy.compose, /const val SlowDurationMillis: Int = 320/);
assert.match(navy.compose, /const val DurationMillis: Int = 200/);
assert.match(navy.compose, /const val ReducedDurationMillis: Int = 0/);
assert.match(
  navy.compose,
  /val EnterEasing: Easing = CubicBezierEasing\(0\.05f, 0\.7f, 0\.1f, 1\.0f\)/
);
assert.match(
  navy.compose,
  /val EmphasizedEasing: Easing = CubicBezierEasing\(0\.2f, 0\.0f, 0\.0f, 1\.0f\)/
);
assert.match(navy.compose, /object KthemeMotion \{/);
assert.match(navy.compose, /val durationMillis = 200/);
assert.match(navy.compose, /val reducedDurationMillis = 0/);

// Balanced braces check for generated Kotlin snippet
const openBraces = (navy.compose.match(/\{/g) || []).length;
const closeBraces = (navy.compose.match(/\}/g) || []).length;
assert.equal(openBraces, closeBraces, "Generated Kotlin has unbalanced braces");

// 2. E-Ink palette clamps motion to 0ms in both CSS and Compose
const einkAst = buildMotionAST({ palette: "eink", motion: "on" });
assert.equal(einkAst.motionOn, false);
assert.equal(einkAst.motionGroup.duration.$value, "0ms");
const einkCompose = exportComposeMotion({ palette: "eink", motion: "on" });
assert.match(einkCompose, /const val DurationMillis: Int = 0/);
assert.match(einkCompose, /const val FastDurationMillis: Int = 0/);
const einkCss = exportCssMotion({ palette: "eink", motion: "on" });
assert.match(einkCss, /--ktheme-motion-duration:\s*0ms;/);
assert.match(einkCss, /--motion-duration-normal:\s*0ms;/);

console.log(
  "SUCCESS: DTCG motion token schema, MotionASTTransformer CSS/Compose exports, and E-Ink/reduced-motion parity verified."
);
