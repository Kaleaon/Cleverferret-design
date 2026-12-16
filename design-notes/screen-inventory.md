# Screen inventory & information architecture

The canonical screen list is `CF.SCREENS` in `docs/cf-system.js`; the landing page's
screen-to-source map is generated from it, and `tests/verify_system.js` checks that every
registered screen exists in the prototype (`docs/app.dc.html`). This document is the readable
copy of that inventory plus the navigation rules around it. If this file and `CF.SCREENS`
disagree, `CF.SCREENS` wins.

## Structure

- 20 screens, 4 groups: **Browse** (7), **Library management** (6), **Play & read** (5),
  **Personalise** (2).
- Five screens are primary tab destinations (`tab: 1` in `CF.SCREENS`): Home, Library,
  Discover, Downloads, Settings — all in Browse. Search and Item detail are pushed screens
  reached from within Browse, not tabs.
- Library management is one flow, not six tools: the cataloguing pipeline
  Scan → Normalize → Match → Repair → File runs through Import inbox → Fix match →
  File repair → Sort rules, with Tag explorer and Calibre plugins as supporting surfaces.
- Play & read screens are chrome-light by principle: content wins in media modes, and the
  player docks in its own row instead of overlaying content.
- Deep links address any screen directly, e.g.
  `app.dc.html?screen=inbox&layout=sweep&palette=lcars&effect=flat`.

## Browse

| ID          | Screen      | Tab | App source (per `CF.SCREENS`)                                                                           |
| ----------- | ----------- | --- | ------------------------------------------------------------------------------------------------------- |
| `home`      | Home        | yes | `ui/modern/home/ModernHomeScreen.kt` · `components/Scaffolding.kt` · `SharedComponents.kt` (MiniPlayer) |
| `library`   | Library     | yes | `ui/modern/library/ModernLibraryScreen.kt` · `domain/Models.kt`                                         |
| `discover`  | Discover    | yes | `ui/modern/discover/ModernDiscoverScreen.kt`                                                            |
| `downloads` | Downloads   | yes | New screen · status tokens from `CFTokens.kt` (`CFStatusColors`)                                        |
| `settings`  | Settings    | yes | `ui/modern/settings/ModernSettingsScreen.kt`                                                            |
| `search`    | Search      | —   | `ui/modern/search/ModernSearchScreen.kt`                                                                |
| `detail`    | Item detail | —   | `ui/modern/detail/ModernDetailScreen.kt`                                                                |

## Library management

| ID         | Screen          | App source (per `CF.SCREENS`)                                                                                                          |
| ---------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `inbox`    | Import inbox    | `ui/modern/imports/ModernImportScreen.kt` · `services/pipeline/*` (cataloguing pipeline) · `organization/DuplicateDetectionService.kt` |
| `match`    | Fix match       | `ui/modern/metadata/ModernMetadataEditorScreen.kt` · `services/metadata/sources/*` · `TVMazeService.kt`                                |
| `repair`   | File repair     | `services/epub/EpubValidationService.kt` · `EpubSplitService.kt` · `EpubMergeService.kt` (new UI)                                      |
| `organize` | Sort rules      | `ui/modern/storage/ModernStorageBrowserScreen.kt` · `services/StorageImportPlanBuilder.kt` (new naming templates)                      |
| `plugins`  | Calibre plugins | `Kaleaon/calibre_plugins` (cores run under Chaquopy with a calibre shim) · `design-notes/calibre-plugins.md`                           |
| `tags`     | Tag explorer    | `ui/modern/tags/ModernTagExplorerScreen.kt` · `services/tagging/UniversalTagManager.kt` · `TagType`                                    |

## Play & read

| ID       | Screen        | App source (per `CF.SCREENS`)                                                          |
| -------- | ------------- | -------------------------------------------------------------------------------------- |
| `player` | Audio player  | `ui/modern/player/ModernAudioPlayerScreen.kt`                                          |
| `queue`  | Queue         | `ui/modern/player/ModernQueueScreen.kt`                                                |
| `reader` | Reader        | `ui/modern/reader/ModernReaderScreen.kt` · app `docs/THEMING.md` (Day / Sepia / Night) |
| `video`  | Video player  | `ui/modern/player/ModernVideoPlayerScreen.kt`                                          |
| `stats`  | Reading stats | `ui/modern/stats/ModernReadingStatsScreen.kt`                                          |

## Personalise

| ID           | Screen       | App source (per `CF.SCREENS`)                                                            |
| ------------ | ------------ | ---------------------------------------------------------------------------------------- |
| `themes`     | Theme Studio | `ui/modern/theme/ModernThemePickerScreen.kt` (extended to layout / colour / effect tabs) |
| `onboarding` | Onboarding   | `ui/modern/onboarding/ModernOnboardingScreen.kt`                                         |

## Media kinds the IA has to hold

From `CATALOG` items and the `AGENTS` metadata-source map in `cf-system.js`: Book, Audiobook,
Comic, Movie, TV, Music, Podcast, Web Fiction, Document. Metadata agents differ per kind
(e.g. Book → Open Library / Google Books / Goodreads / ISFDB; Music → MusicBrainz / Discogs;
TV → TVMaze / TheTVDB), which is why Fix match and the Import inbox are kind-aware rather than
generic forms.

Item status vocabulary (`STATUS` tokens): completed, ongoing, hiatus, cancelled, downloading,
outdated, failed, neutral — always shown as icon + label, never colour alone.

## Navigation rules

- Navigation form is chosen by the layout pack (bar, tabs, rail, LCARS split frame, or
  pivot + app bar); the screen graph above does not change between layouts.
- Compose, Ink Terminal, Aero Glass and Press switch from a bottom bar to a 72px rail at the
  720px prototype width, including on live resize. Rule & Rail keeps a side rail on every
  form factor; Sweep Console keeps its split frame; Metro Tiles keeps pivot + app bar.
- The mini player is part of Home's scaffolding (`SharedComponents.kt` MiniPlayer) and docks
  above the navigation; playback and feedback rows are reserved space in the shared scaffold,
  so they never obscure scrolling content (a retired LCARS deviation — see `CF.LCARS`).
- Settings hosts the personalisation and management entry points used by the prototype's
  side panel flow (theme switching, Calibre plugins at Settings → Calibre plugins per
  `design-notes/calibre-plugins.md`).
