# CleverFerret Design System

The consolidated entry point for designing CleverFerret. It summarises what already exists in
this repo, points at the file that owns each part, and records what is still undecided. Detailed
companions: [design language](design-notes/design-language.md) (principles, patterns, Kotlin
mapping), [screen inventory](design-notes/screen-inventory.md) (every screen and its source),
[roadmap & open questions](design-notes/roadmap-open-questions.md).

## Product purpose

CleverFerret is a media library app that "catalogues like Calibre and files like Plex"
(`README.md`). It manages books, audiobooks, comics, movies, TV, music, podcasts, web fiction
and documents (the media kinds in `docs/cf-system.js`): new media is matched against
metadata sources, repaired reversibly, renamed to a server-ready path and tagged with
provenance. The production app is the Android repo
[Kaleaon/CleverFerret](https://github.com/Kaleaon/CleverFerret); this repo is its design
system: theme tokens, an interactive 20-screen prototype, and the library-management patterns.

## Design principles

From `design-notes/design-language.md` — these govern every decision below:

1. **Three independent layers.** A theme is a layout pack × a colour pack × an effect pack
   (7 × 39 × 8 = 2,184 combinations). A layout never locks a palette; a palette never chooses
   navigation.
2. **Metal is the signature.** Each colour pack has one reference four-stop brush
   (shadow 0, base .45, highlight .85, shimmer 1). UI text and CTA brushes are corrected
   separately so labels stay legible across the gradient. Flat LCARS omits effects; Press uses
   a quiet solid CTA.
3. **Content wins in media modes.** Reader, player and video set their own chrome density. The
   reader canvas never gets pattern, grain or glow; video keeps only progress and the focus
   accent.
4. **Catalogue like Calibre, file like Plex.** New media is matched (confidence-gated),
   repaired (reversibly), renamed to a server-ready path and tagged with provenance.
5. **Accessible by default.** Every pack is corrected to WCAG 2.2 AA against every surface it
   sits on. Status is never shown by colour alone. Motion follows the system. E-Ink and High
   Contrast packs lock the effects that would hurt them.
6. **Honest about references.** A pack that quotes a canon (e.g. Sweep Console / LCARS) lists
   where it deviates and why.

## How this repo fits together

| Piece             | File                             | Role                                                                                                                                                    |
| ----------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tokens & resolver | `docs/cf-system.js`              | Single source of truth (browser + Node). `CF.resolve(theme)` turns `{layout, palette, effect, motion}` into the CSS custom properties the UI kit reads. |
| UI kit            | `docs/cf-ui.css`                 | Component classes shared by the prototype and the spec page; everything reads the resolved custom properties.                                           |
| App prototype     | `docs/app.dc.html`               | 20 navigable screens with real state; deep links such as `app.dc.html?screen=inbox&layout=sweep&palette=lcars&effect=flat`.                             |
| Theme spec        | `docs/theme-system.dc.html`      | Foundations, packs, LCARS conformance, WCAG audit, components, portable theme JSON.                                                                     |
| Landing page      | `docs/index.html`                | Overview, principles, colour packs, screen-to-source map (generated from `CF.SCREENS`, so it cannot drift from the prototype).                          |
| Layout contract   | `docs/standards/layouts.v1.json` | Mirrored Ktheme universal layout standards v1 (see below); parity is hash-pinned in tests.                                                              |

Default theme (`DEFAULT_THEME` in `cf-system.js`): layout `compose`, palette `navy`
(Navy Gold), effect `sheen`, motion `system`.

## Information architecture & navigation

Full detail in [screen-inventory.md](design-notes/screen-inventory.md). Summary:

- **20 screens in 4 groups.** Browse (7): Home, Library, Discover, Downloads, Settings,
  Search, Item detail. Library management (6): Import inbox, Fix match, File repair, Sort
  rules, Calibre plugins, Tag explorer. Play & read (5): Audio player, Queue, Reader, Video
  player, Reading stats. Personalise (2): Theme Studio, Onboarding.
- **Primary destinations** (marked `tab: 1` in `CF.SCREENS`): Home, Library, Discover,
  Downloads, Settings. Search and Item detail are pushed screens, not tabs.
- **Navigation is a layout-pack property**, not an app-wide constant:

| Layout pack   | Phone                                         | Wide (≥720px prototype width) | Character                                   |
| ------------- | --------------------------------------------- | ----------------------------- | ------------------------------------------- |
| Compose       | bottom bar                                    | 72px rail                     | MD3, pill CTAs (default)                    |
| Ink Terminal  | tabs                                          | rail                          | mono, 4px corners, tracked caps             |
| Sweep Console | LCARS split frame (rail segments are the nav) | same frame                    | elbows, segmented rail, Antonio             |
| Metro Tiles   | pivot + app bar                               | pivot + app bar               | zero radius, lowercase pivots, accent tiles |
| Aero Glass    | tabs                                          | rail                          | soft glossy panels                          |
| Rule & Rail   | side rail                                     | side rail                     | hairlines, sharp corners, 0.3em tracking    |
| Press         | tabs                                          | rail                          | editorial serif, quiet rows                 |

- **Playback and feedback never cover content.** The player docks in its own row and toasts
  use one persistent live region (see Patterns in the design language doc); Sweep Console
  gives player/feedback dedicated console rows.
- **Library management is a pipeline**, not a set of unrelated tools:
  Scan → Normalize → Match → Repair → File (`PIPELINE` in `cf-system.js`, mirroring the app's
  `services/pipeline/PipelineStage.kt` plus the repair step). Match confidence gates filing:
  ≥90 files automatically, 60–89 waits for review, <60 is never applied without asking.

## Ktheme is the theme/token authority

Do not invent a competing palette or layout system in this repo. The relationship, as recorded
in `README.md`, `design-notes/sync-log.md` and `design-notes/android-layout-parity.md`:

- **Layout standards.** The seven layouts follow the
  [Ktheme universal layout standards v1](https://github.com/Kaleaon/Ktheme/blob/main/docs/universal-layout-standards.md).
  The published contract is mirrored verbatim at `docs/standards/layouts.v1.json`;
  `tests/verify_layout_contract.js` pins its SHA-256
  (`d4064f99…`) and checks every layout's corner tokens, type family, surface treatment and
  the LCARS frame geometry against it. Source: Ktheme main head
  `0046c2d48a8894af018dd9bfb715da89b29a29ba` (K23, 2026-11-30);
  `layouts.v1.json` itself last changed in K23
  (`0046c2d48a8894af018dd9bfb715da89b29a29ba`, type/motion tokens settled — K21+K22+K23),
  superseding the PR #111 / `e50b86d8…` pin.
- **Theme schema.** `package.json` carries the vendored `@kaleaon/ktheme-schema-cli` 1.0.0
  (`vendor/kaleaon-ktheme-schema-cli-1.0.0.tgz`); `npm run test:schema`
  (`tools/ci-runner.mjs --schema`) runs Ktheme theme-schema validation, and `--catalog`
  would run theme-catalog parity checks — but this repo has no catalog generator script
  (`scripts/generate-theme-catalog.mjs`), so the runner skips that task. Portable themes are exchanged as the three-ID theme JSON
  (`{layout, palette, effect, motion}`) shown on the spec page.
- **Colour roles are MD3-shaped on both sides.** `cf-system.js` stores 13 roles per pack
  (`KEYS`: `bg surf surf2 ink ink2 pri onpri priC onpriC sec sec2 outv err`) and `ROLE_NAMES`
  maps them to the MD3/Ktheme role names: background, surface, surfaceVariant, onSurface,
  onSurfaceVariant, primary, onPrimary, primaryContainer, onPrimaryContainer, secondary,
  tertiary, outlineVariant, error. CleverFerret-only extensions sit on top of those roles,
  never beside them as a rival palette: `--priText` (primary lifted to 4.5:1 for text use),
  status tokens, player tokens, and reader page tints (Day / Sepia / Night).
- **How a Ktheme theme maps into CleverFerret.** Pick the layout ID (one of the seven
  contract IDs: compose, terminal, sweep, tiles, glass, rules, press), the colour pack (one
  of the 39 pack IDs in `PALETTES`, organised in five families: Terminal & Neon, Console &
  Amber, Metal & Jewel, Daylight, Accessibility), and an effect pack (flat, sheen, shimmer,
  neon, glass, architect, grain, prism). `CF.resolve()` then derives every surface, brush and
  token, correcting contrast as it goes. Legacy native names map onto contract IDs:
  `Compose` → `compose`, `Lcars` → `sweep`, `Metro` → `tiles`; unknown IDs default to
  `compose` (per `android-layout-parity.md`).

### Colour packs (39)

Every pack in `PALETTES` (`docs/cf-system.js`), by family, with the
root Ktheme theme it tracks. `PALETTES` itself is the source of truth;
this table is generated from it (queue K13, `k13-cf-catalog.py`;
refreshed for 39 packs by queue D15, `d15-catalog.py`), so a
pack added to the code without a row here means the generator was not
re-run. Counts: 39 packs × 7 layouts × 8 effects = 2,184 combinations.

| Pack                   | Display name           | Family          | Ktheme source                                             |
| ---------------------- | ---------------------- | --------------- | --------------------------------------------------------- |
| `ink`                  | Ink Terminal           | Terminal & Neon | `ink-terminal-modern.json`                                |
| `noir`                 | Neo-Noir Neon          | Terminal & Neon | `neo-noir-neon.json`                                      |
| `metro`                | Windows Phone Metro    | Terminal & Neon | `windows-phone-metro.json`                                |
| `metro_cyan`           | Metro Cyan             | Terminal & Neon | `metro-cyan.json`                                         |
| `metro_magenta`        | Metro Magenta          | Terminal & Neon | PALETTES-table only (mockup-only, X1 — no canonical file) |
| `material_design_dark` | Material Design 3 Dark | Terminal & Neon | `material-design-dark.json`                               |
| `liquid_glass_dark`    | Liquid Glass Dark      | Terminal & Neon | `liquid-glass-dark.json`                                  |
| `metro_zune`           | Metro Zune Orange      | Terminal & Neon | PALETTES-table only (minted file in linkpoint-design; X3) |
| `aurora`               | Aurora Glass Night     | Terminal & Neon | `aurora-glass-night.json`                                 |
| `slatec`               | Slate Cyan             | Terminal & Neon | `slate-cyan.json`                                         |
| `lcars`                | LCARS Amber            | Console & Amber | `lcars.json`                                              |
| `lcars_blue`           | LCARS Okuda Blue       | Console & Amber | PALETTES-table only (mockup-only, X1 — no canonical file) |
| `lcars_tng`            | LCARS — TNG            | Console & Amber | `lcars-tng.json`                                          |
| `amber`                | Midnight Amber         | Console & Amber | `midnight-amber.json`                                     |
| `royalb`               | Royal Bronze           | Console & Amber | `royal-bronze.json`                                       |
| `forest`               | Forest Copper          | Console & Amber | `forest-copper.json`                                      |
| `crimson`              | Obsidian Crimson       | Console & Amber | `obsidian-crimson.json`                                   |
| `stargate_atlantis`    | Stargate Atlantis      | Console & Amber | `stargate-atlantis.json`                                  |
| `stargate_sg1`         | Stargate SG-1          | Console & Amber | `stargate-sg1.json`                                       |
| `navy`                 | Navy Gold              | Metal & Jewel   | `navy-gold.json`                                          |
| `cobalt`               | Linkpoint Cobalt       | Metal & Jewel   | `linkpoint-cobalt.json`                                   |
| `gold`                 | Linkpoint Gold         | Metal & Jewel   | `linkpoint-gold.json`                                     |
| `deco`                 | Art Deco               | Metal & Jewel   | `art-deco.json`                                           |
| `emerald`              | Emerald Silver         | Metal & Jewel   | `emerald-silver.json`                                     |
| `royals`               | Royal Silver           | Metal & Jewel   | `royal-silver.json`                                       |
| `deep`                 | Deep Purple Platinum   | Metal & Jewel   | `deep-purple-platinum.json`                               |
| `charcoal`             | Charcoal Champagne     | Metal & Jewel   | `charcoal-champagne.json`                                 |
| `slateg`               | Slate Gunmetal         | Metal & Jewel   | `slate-gunmetal.json`                                     |
| `rose`                 | Rose Gold              | Metal & Jewel   | `rose-gold.json`                                          |
| `burgundy`             | Burgundy Rose Gold     | Metal & Jewel   | `burgundy-rose-gold.json`                                 |
| `aero`                 | Frutiger Aero          | Daylight        | `frutiger-aero.json`                                      |
| `paper`                | Paper & Ink            | Daylight        | `paper-ink.json`                                          |
| `nouveau`              | Art Nouveau            | Daylight        | `art-nouveau.json`                                        |
| `calm`                 | Calm Clinical          | Daylight        | `calm-clinical.json`                                      |
| `solarpunk`            | Solarpunk Civic        | Daylight        | `solarpunk-civic.json`                                    |
| `material_design`      | Material Design 3      | Daylight        | `material-design.json`                                    |
| `liquid_glass`         | Liquid Glass           | Daylight        | `liquid-glass.json`                                       |
| `eink`                 | E-Ink Monochrome       | Accessibility   | CleverFerret-only (no Ktheme source)                      |
| `contrast`             | High Contrast          | Accessibility   | CleverFerret-only (no Ktheme source)                      |

## Foundations

Values live in `docs/cf-system.js`; Kotlin mirrors are named in `design-language.md`.

### Typography

13 roles (`TYPE`, from `CFTheme.kt` `cfTypography`). Display L 44/52 down to Label S 10/14.
Families are per layout pack (display `dff`, body `ff`, label `lf` slots): e.g. Compose uses
Roboto-family roles, Ink Terminal is JetBrains Mono throughout, Sweep Console pairs Antonio
(display/labels) with Nunito Sans (body), Metro Tiles is Segoe-first (`'Segoe UI', 'Open Sans',
sans-serif`) with lowercase navigation, Press pairs Source Serif 4 with Jost. Media titles keep their own case in every
layout (`contentCase: preserve`); navigation case is a layout property.

### Spacing & shape

- Spacing scale (`SPACE`, from `DesignTokensV1.SPACING_DP`): 0, 4, 8, 12, 16, 20, 24, 32, 40,
  48, 64. 48 is the touch-target step. Layout gutters: LCARS 6, Metro grid 10 (`GUTTERS`).
- Radius core scale (`RADIUS`): s 4, m 8, l 12, xl 16, full 999. Each layout pack overrides
  seven corner tokens (large, panel, tile, cover, control, icon, artwork) — e.g. Ink Terminal
  is 4 everywhere, Metro Tiles and Rule & Rail are 0, Aero Glass runs 8–22.
- LCARS frame geometry (`CF.LCARS.frame`): rail 76, bar 12, gap 4, inner radius 18, arm 48,
  header 64, elbow 48, footer 24; outer sweep ellipse 94 × 30 derived by
  `CF.lcarsGeometry()`. This is the prototype's geometry convention, stated as such — not a
  claim of an official LCARS pixel spec.

### Motion

W3C DTCG motion tokens (`MOTION_TOKENS`, `MOTION`, and `MOTION_EASING_COORDINATES` in `docs/cf-system.js`):

- **Durations (`$type: "duration"`):** fast `100ms` (press feedback, toggles), normal `200ms` (screen enter, sheets, chips), slow `320ms` (large surfaces, onboarding). Loops: shimmer `2800ms`, pulse `2400ms`, skeleton `1400ms` — only under the effect packs that own them.
- **Standard easing coordinates (`$type: "cubicBezier"`):** `linear` `[0, 0, 1, 1]`, `ease` `[0.25, 0.1, 0.25, 1]`, `ease-in` `[0.42, 0, 1, 1]`, `ease-out` `[0, 0, 0.58, 1]`, `ease-in-out` `[0.42, 0, 0.58, 1]`, `emphasized` / `standard` `[0.2, 0, 0, 1]`, `decelerate` `[0.05, 0.7, 0.1, 1]`.
- **Resolved CSS custom properties:** `CF.resolve()` emits individual `--motion-duration-*` (`fast`, `normal`, `slow`, `shimmer`, `pulse`, `skeleton`, `reduced`) and `--motion-easing-*` (`linear`, `ease`, `ease-in`, `ease-out`, `ease-in-out`, `emphasized`, `standard`, `decelerate`, `reduced`) tokens alongside composite `--shim`, `--pulse`, `--enter`, `--skelAnim`, and `--press` variables.
- **Reduced motion & E-Ink clamps:** all motion follows the system setting (`motion: "system"`); `prefers-reduced-motion: reduce` (via both `CF.resolve()` and `@media (prefers-reduced-motion: reduce)` in `docs/cf-ui.css`) clamps active durations to `0ms` and disables enter/shimmer/pulse/press transforms. E-Ink locks `motion: "off"`.
- **AST Exporters:** `scripts/export-motion-assets.mjs` binds Ktheme's `MotionASTTransformer` to emit Jetpack Compose (`MotionTokens` / `KthemeMotion`) and CSS motion assets from the same DTCG definitions.

### Effects

Eight packs (`EFFECTS`) vary six slots — CTA/wordmark brush, surfaces, background, active/
focus treatment, borders, animated layer: Flat, Sheen, Shimmer, Neon, Glass, Architect,
Grain, Prism. Effect never changes layout or palette identity, and accessibility packs lock
the effects that would hurt them.

## Accessibility requirements

Non-negotiables, from `cf-system.js` contrast targets, `cf-ui.css` and the design language:

- **WCAG 2.2 AA contrast targets** (`CONTRAST`): body text 4.5:1, large text 3:1, interactive
  components 3:1, focus indicator 3:1; AAA 7:1 tracked where achievable. The resolver corrects
  every pack against every surface it sits on (background, surface, surfaceVariant), including
  gradient-stop sampling and glass composites; `tests/verify_contrast.js` audits all packs.
- **Targets:** interactive controls are at least 48 × 48 CSS px, including small icon buttons,
  search, naming selectors, plugin toggles and range controls.
- **Labels:** every control has a name. Icon buttons expose their action (the kit styles
  `aria-pressed` states; Sweep rail segments carry text labels inside the segment, bottom-
  right, with a numeric code top-left). Status is **never colour alone** — every status token
  pairs with an icon and a text label (`STATUS`/`SEVERITY`/`CONFIDENCE` all carry icons).
- **Focus:** visible focus via `:focus-visible` (2px outline in `--focus`, 2px offset in the
  kit).
- **Motion:** follows the system; reduced motion turns off animation loops and press scaling.
- **Media modes:** reader canvas is never patterned/grained/glowed; reader pages (Day, Sepia,
  Night) are tinted per pack and contrast-corrected.
- **Honest limits:** the landing page's legacy accessibility scanner reports seven
  non-blocking contrast warnings and does not establish full WCAG conformance; native
  TalkBack, large-text, landscape and device-screenshot review are still outstanding (see
  `android-layout-parity.md`). Do not claim full conformance from the automated suites alone.

## Component inventory

Classes are in `docs/cf-ui.css` (prefix `cf-`); library-management components use the `lm-`
prefix. States listed are the ones the kit or the design language actually defines.

| Component               | Where / class                                                            | States & notes                                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App shell / viewport    | `cf-shell`, `cf-viewport`, `cf-screen`                                   | Screen enter animation (200ms) or none under reduced motion; shell insets/radius are theme vars                                                            |
| Status bar (prototype)  | `cf-statusbar`                                                           | Prototype chrome only                                                                                                                                      |
| Top bar / wordmark      | `cf-topbar` (`.pushed` variant), `cf-appbar-title`, `cf-wordmark`        | Title truncates with ellipsis; letter-spacing is a theme var                                                                                               |
| Bottom bar / rail nav   | nav vars `--navbg` etc.                                                  | Bar → rail at 720px for bar/tabs layouts; active item uses primary tint/glow per effect                                                                    |
| Icon button             | `cf-iconbtn` (`.sm` 40×44)                                               | default, hover (`--hover` wash), `aria-pressed="true"` (primary-text colour), focus-visible; still ≥48px target in shared controls per the refinement plan |
| Card                    | `cf-card` (`.hero`)                                                      | Surface treatment is a layout property (box / lcars / flat / soft / rule / quiet); borders/shadow/backdrop all theme vars                                  |
| Primary CTA             | `cf-cta`                                                                 | One per screen; metal brush or solid per effect; Press = quiet solid, weight 600 vs 900 elsewhere; pulse only with Architect/Prism                         |
| Metal chip / label      | `cf-chip-metal`, `cf-kind`, `cf-metal-text`                              | Uppercase tracked label; text brush separately contrast-corrected                                                                                          |
| Text styles             | `cf-title`, `cf-sub`, `cf-meta`, `cf-group-label`, `cf-ell`, `cf-clamp2` | Kind label uses `--priText`; metadata minimum size is a layout contract value                                                                              |
| Progress track          | `cf-track` (`.thin`), `cf-fill`                                          | Fill = primary; used for item progress and player position                                                                                                 |
| Section header          | pattern (design language)                                                | LCARS packs: cap → title → bar → end cap; others: plain title                                                                                              |
| Tonal action            | `lm-act`                                                                 | Secondary actions that still need weight (inbox rows, library manager)                                                                                     |
| Pipeline strip          | Import inbox                                                             | Scan → Normalize → Match → Repair → File; next stage with work left is highlighted                                                                         |
| Confidence badge        | inbox, Fix match                                                         | ≥90 strong (files automatically), 60–89 needs review, <60 weak/no match; icon + label + status colour, never colour alone                                  |
| Field diff              | Fix match                                                                | One checkbox per field; unticked fields keep their current value                                                                                           |
| Issue switch row        | File repair                                                              | Severity icon, problem, fix, before → after; originals kept 30 days (repairs are reversible)                                                               |
| Path template           | Sort rules                                                               | Path tokens shown as chips; Calibre layout for books, Plex/Jellyfin for video and music                                                                    |
| Hierarchical tag        | Tag explorer, Item detail                                                | `Parent › Child` breadcrumb, count, source icon (You, Auto, Calibre, Plex, Jellyfin)                                                                       |
| Manifest form           | Calibre plugins                                                          | Switch, text, secret, segmented and chips fields replace Qt dialogs; see `design-notes/calibre-plugins.md`                                                 |
| Mini player / player    | player tokens (`CFPlayerControls`)                                       | Docked row, never overlaying content; play button = primary container/on-primary; track/thumb derived from pack roles                                      |
| Reader pages            | Reader screen                                                            | Day / Sepia / Night page themes; canvas exempt from pattern, grain and glow                                                                                |
| Empty / loading / error | `cf-empty`, `cf-skel`                                                    | Skeleton shimmer follows the motion setting; error state uses failed status with a Retry action                                                            |
| Toast / feedback        | one persistent `role="status"` live region                               | Never one live region per toast                                                                                                                            |
| Search & filter strips  | Search, Library                                                          | Horizontally scrollable filter/pivot strips stay scrollable; targets ≥48px                                                                                 |

A worked, self-contained example of the token model applied to a library home screen is in
[`docs/samples/library-home.html`](docs/samples/library-home.html).

## Verification (existing suites)

- `node tests/verify_contrast.js` — WCAG 2.2 AA audit of every colour pack and derived role.
- `node tests/verify_system.js` — every pack/layout/effect combination resolves; every
  registered screen exists in the prototype; inbox/naming/tag/plugin data is consistent.
- `node tests/verify_layout_contract.js` — token/geometry parity with the mirrored Ktheme
  contract (hash-pinned).
- `npm run validate` / `npm run test:layouts` — unified runner incl. browser layout suite
  (all 20 screens × 7 layouts), schema validation and visual snapshots.

Recorded results and their limits are in `design-notes/layout-refinement-plan.md`; this
document does not re-verify them.
