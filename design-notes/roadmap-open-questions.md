# Implementation roadmap & open questions

Everything here is grounded in the existing notes (`sync-log.md`, `design-language.md`,
`android-layout-parity.md`, `layout-refinement-plan.md`, `README.md`). Items are phrased as
the owning document phrases them; nothing here invents a decision that hasn't been made.

## Roadmap — moving the design system into the app

From "Moving this into the app" in `design-language.md`, in order:

1. **Settle the palette drift, then generate.** Six of the ten colour packs present in both
   repos have different primary/background pairs (table in `sync-log.md`). Pick one set as
   canonical and generate the other from it — `cf-system.js` already exports everything a
   generator would need (`CFTokens.kt` palettes from `cf-system.js`, or the reverse).
2. **Replace the app theme model with the three-ID theme JSON.** Replace `CleverFerretTheme`
   (22 enums), `MediaThemes` and `CFLayout` with the `{layout, palette, effect, motion}` JSON
   shown on the spec page, so design and app name the same themes the same way.
3. **Add the derived token sets to `CFTokens`.** `priText`, status tokens and player tokens
   exist in the design system and in the app's `CFStatusColors`/`CFPlayerControls`; land them
   as one defined set rather than per-screen derivations.
4. **Build the library-management screens on the existing services.** Import inbox, Fix
   match, File repair and Sort rules are designed on top of the app's pipeline, metadata,
   epub and storage services (sources listed in `screen-inventory.md`); Calibre plugins run
   their cores under Chaquopy behind a manifest UI (see `calibre-plugins.md`).

Native layout adoption, from `android-layout-parity.md`:

5. **Land the prepared native branch.** Production adoption is prepared in CleverFerret's
   `codex/universal-layout-standards` branch: layout persisted independently of palette/dark
   mode in `SettingsRepository`, supplied by `MainViewModel`, consumed by the live theme and
   the modern component theme, with legacy IDs mapped (`Compose` → `compose`, `Lcars` →
   `sweep`, `Metro` → `tiles`, unknown → `compose`).
6. **Finish native verification.** Still outstanding per `android-layout-parity.md`: the full
   Android build/test pass (was blocked on dependency downloads returning HTTP 503), native
   device/emulator screenshots, large text, TalkBack, landscape and rendered-contrast review
   before claiming full visual/accessibility parity. The native glass fallback keeps text
   surfaces opaque; real backdrop blur needs a new composition audit.

Repo housekeeping:

7. **Enable GitHub Pages (one-time, admin).** Set Settings → Pages → Source to "GitHub
   Actions" so `.github/workflows/pages.yml` can publish `docs/` (steps in `README.md`).

## Open questions

1. **Which palette set is canonical?** The spec uses linkpoint-design values; the app's
   `CFTokens.kt` uses Ktheme JSON values; only the metal brushes match. This blocks roadmap
   step 1 and therefore the generator. (Owner: `sync-log.md` drift table.)
2. **What exactly does the Ktheme theme-schema dependency cover?** This repo vendors
   `@kaleaon/ktheme-schema-cli` 1.0.0 and runs it via `npm run test:schema`, and the layout
   contract is pinned to Ktheme main head `0046c2d48` (2026-11-30; file last
   changed in K23, `0046c2d48`). The clone's docs do not record a
   Ktheme PR #134 or state which CleverFerret artifacts the canonical theme schema validates
   (packs? portable theme JSON? catalog parity?). Needs a note here once confirmed against
   Ktheme, so the schema's authority boundary is written down next to the layout contract's.
3. **Native palette/effect equivalence.** The native registry retains 22 palettes; the prototype has 39 packs and 8 effect packs. Layout parity does not imply palette/effect
   equivalence (`android-layout-parity.md`). Which packs/effects are in scope for native, and
   do the seventeen prototype-only packs stay web-only?
4. **TV scope.** The 2026-09-26 spec build included TV previews (`sync-log.md` history); the
   current 20-screen prototype and the parity doc address phone and wide/tablet only. Is TV
   still a target form factor?
5. **Disabled-state tokens.** The UI kit defines default, hover, pressed and focus states,
   but no disabled treatment for CTAs, icon buttons or form controls was found in `cf-ui.css`
   or the design language. Define one before the native build needs it.
6. **Document ownership.** `DESIGN_SYSTEM.md` (repo root) now consolidates the system;
   `design-notes/design-language.md` remains the detailed companion. Confirm that split, or
   fold one into the other, so future edits land in one place.
7. **Glass beyond the fallback.** The glass audit models the configured wash/opacity
   endpoints and 180% saturation; it is not a proof for arbitrary images behind translucent
   content (`layout-refinement-plan.md`). If native or web glass ships over user media, the
   audit needs to be redone for that case.
