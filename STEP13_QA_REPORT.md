# Step 13 — Release QA and deployment readiness

**Candidate:** Weekly Habit Tracker Step 13, based on Step 12 commit `afecf77`.  
**Architecture:** Static HTML, CSS, vanilla JavaScript, localStorage, scoped service worker.  
**Persistent storage:** `habit-planner-v2`, schema version `4` — unchanged.  
**Cache:** `weekly-habit-tracker-cache-v68` (was `v67`).  
**Scope:** Source archive and deployment ZIP only; **not deployed to the live GitHub Pages site**.

## Final redesign summary

Four-tab Today / Week / Monthly / Profile navigation; read-only Progress and Achievements views; separate Past Missions view; three coordinated original illustrated themes; character avatars; habit-management rows and accessible reordering; per-week missions, completion and reflections; durable milestone badges; historical metrics and backup/recovery flows. No backend, extra XP/currency system, UI framework, or network-dependent runtime assets.

## Actual fixes in this phase

1. **Editable Profile tagline** — the previously static tagline is now an input with immediate header feedback and persistence. Older v2–v4 profiles without it display the original tagline; existing arbitrary string values are not truncated during migration. Backups preserve it.
2. **Correct Week hearts label/data** — “Hearts recorded” now includes completions from active, paused, archived, and permanently removed habit records. The goal-progress fraction and “Active goals reached” are explicitly limited to active habits shown in the grid. This prevents a historical week from showing zero recorded hearts merely because its habit was archived.
3. **Long greeting wrapping** — added safe line-breaking for long display names in the Today hero. A 390px screenshot originally showed text intruding into the mascot; re-rendered screenshots confirm that the text wraps within its allotted grid column.
4. **Readability/accessibility** — long Profile names and taglines wrap within the identity panel. Touch navigation, keyboard focus and reduced-motion behavior are covered by QA tests.
5. **PWA update preparation** — bumped cache `v67` → `v68`, `app.js?v=18` → `v19`, `phase3-profile.css?v=8` → `v9`, and `today-week.css?v=1` → `v2`. Matched the new URL strings in the service-worker precache and tests. All remaining CSS, JS and original artwork paths stay relative to the repository subpath.
6. **Documentation/test coverage** — replaced outdated Step-era README references with current architecture, storage/migration contract, actual backup instructions, device verification, and release test commands. Added `tests/final_qa.py` and `tests/release_assets.py`.

No user data was cleared or modified. Tests use isolated synthetic storage only. No unused asset or CSS file was deleted without verification; the old `phase2-today.css` was already unlinked and excluded from the release.

## Functional/data QA matrix

| Area | Actual verification |
| --- | --- |
| Habits | Browser tests exercise create/edit, pause/resume, archive/restore, explicit permanent removal and keyboard reordering |
| Daily check-ins | Browser tests exercise immediate complete/undo, refresh persistence and focus retention |
| Week navigation | Monday-based selection separated from Today; previous/next, historical corrections and goals checked |
| Historical integrity | Node metrics tests and browser migration/backup tests; archived hearts remain visible and counted |
| Profiles | Name/avatar/theme existing regression coverage; **new tagline migration/edit/import/reload tests** |
| Missions | Week-isolated edit, complete/undo, saved reflection, historical view, backup round-trip and old backup migration |
| Monthly/Progress | Date details, month/chart paging, archived data, totals and read-only behavior covered |
| Badges | Ten threshold rules, recognizing historical activity, durable one-time unlocks and backup persistence tested |
| Date logic | Local key, leap days, DST, Sunday/Monday boundaries, crossing midnight and current-week independence in metrics/browser tests |
| Backups | Validated v2/v3/v4 import, export, confirmation, rollback and corrupt-storage recovery paths exercised in existing tests |
| Definition accuracy | New test checks displayed Profile metrics against pure metric functions; Week recorded hearts now includes archived history |

### Responsive and visual QA

- **Six viewport widths:** 320, 375, 390, 430, 768 and 1280 px.
- **Three themes:** Sakura (`berry`), Meadow (`mint`), Dreamland (`sky`).
- **Four primary screens:** Today, Week, Monthly, Profile. The new automated QA loop covers **72 theme × width × screen combinations** and verifies no *page-level* horizontal scrolling, a visible four-tab navigation, and minimum 44px nav targets.
- **Long text:** exercised 30-character display names and 50-character habit names, plus actual text bounding and navigation-button overlap checks. Long greeting overflow was found and fixed during visual screenshot review.
- **Screenshots generated and visually reviewed:** Profile 320px, Today 390px Meadow, Week 390px Dreamland, Monthly 430px Sakura, Profile 1280px Dreamland. Note: preview rendering uses locally embedded synthetic imagery/records, not live device data.
- **Intentional exception:** the Week's seven-day grid horizontally scrolls *inside its panel* at narrow widths; the page as a whole should not scroll horizontally.
- **Accessibility checks:** keyboard activation/focus return, Escape closing modal, accessible names/pressed states in older suites, reduced-motion CSS, themed contrast tokens and activity represented by text as well as color. Actual assistive-technology narration was **not** tested on iOS VoiceOver/TalkBack.

### Automated evidence

- Node `node --test tests/*.test.cjs`: **39 tests passed**.
- Syntax `node --check` on `app.js`, `metrics.js`, `achievements.js`, `service-worker.js`: **4 passed**.
- `tests/release_assets.py`: **2 static checks passed**, verifying HTML asset paths and exact source/precache versions, theme and avatar file presence, relative GitHub Pages paths, manifest/icon formats and dimensions.
- `tests/final_qa.py`: **9 browser QA tests passed**, covering the tagline, old records, backup import, 72 responsive combinations, labels, keyboard behavior, metrics/history and archived Week hearts.
- Full consolidated Python browser suite: see the final run log result recorded in the release verification section below. Includes a real HTTP offline PWA test that **skips** when localhost is administrator-blocked; a skip is not a pass.

## PWA and deployment checks

**Verified in source/tests:** every referenced local runtime asset is present; versioned HTML stylesheet and JavaScript URLs match service-worker precache URLs; valid PNG icon dimensions; relative paths work for GitHub Pages subdirectories; cache cleanup is scoped to this app; old cache names are excluded; new cache version is configured; offline navigation fallback is simulated; optional missing avatar assets do not block install.

**Not verified here:** a first-load install followed by *actual offline navigation/relaunch on an installed PWA*; a service-worker upgrade running in a real device/browser; a live GitHub Pages publish; an iOS Safari/VoiceOver or Android TalkBack run. The local Chromium attempt returned `net::ERR_BLOCKED_BY_ADMINISTRATOR` for localhost; the offline test correctly reports a skip.

### Release gate

**Ready for staging / GitHub Pages upload after a real-user JSON export.** Treat production acceptance as **conditional** on a successful online update, offline cold launch, and existing-data check on the actual installed device. Do not clear localStorage or uninstall to diagnose a stale update.

1. Export and retain a JSON backup from the currently installed/live version.
2. Publish the contents of the deploy ZIP under the existing GitHub Pages path, preserving all relative assets.
3. Open/refresh online, confirm cache v68 activation and the new tagline field, and verify saved name, habits, missions, hearts and badges.
4. Disconnect from the network; close and relaunch the installed PWA; check each tab, theme artwork and local data. Reconnect.
5. Test keyboard/VoiceOver on real mobile hardware as feasible. Record any device-specific gaps before calling release fully verified.

## Known limitations

- Old v2/v3 history may lack authoritative original weekly goal targets; confirmed-goal totals deliberately exclude unknown cases.
- Permanently removed habit definitions cannot be reconstructed from statistics alone, although their completion records remain.
- One-level rollback is not a replacement for exported, retained JSON files.
- Real installed-PWA updates and screen-reader behavior are not confirmed by isolated Chromium tests.
- The actual live site's localStorage is unavailable from these source files and was never accessed.

## Final verification results (executed)

**Release browser run:** `python -m unittest discover -s tests -p '*.py' -v` completed with **134 tests run; 133 passed, 1 skipped, 0 failures and 0 errors**. The one skip was the actual localhost-backed service-worker offline test (`ERR_BLOCKED_BY_ADMINISTRATOR`). This run included the **9 new final-QA tests** and the final long-greeting CSS correction. `tests/release_assets.py` was also run separately after the consolidated run and passed **2/2**.

**Release Node run:** `node --test tests/*.test.cjs`: **39/39 passed**.  
**Syntax:** `node --check` for the four JavaScript runtime files: **4/4 passed**.  
**Manual visual review:** generated five release screenshots, inspected Today (Meadow), Week (Dreamland), Monthly (Sakura), Profile mobile (Sakura), and Profile desktop (Dreamland), and corrected the long Today greeting overflow identified in the first capture.
