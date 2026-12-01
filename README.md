# Weekly Habit Tracker — Sakura release

A lightweight, mobile-first, offline-capable progressive web app (PWA), built with **vanilla HTML, CSS, and JavaScript**. It stores habit data locally in the browser, without accounts, a backend, subscriptions, analytics SDKs, or network-loaded fonts.

## Features

- **Today** — friendly themed greeting, today's date, goal hearts, one-tap habit completion/undo, today's count, and this week's mission preview. It always tracks the **actual local calendar day**, regardless of the week being browsed elsewhere.
- **Week** — Monday-start, seven-day interactive habit grid; historical edits; current-day highlight; active-goal progress; distinct week selection; weekly mission edit, complete/undo, and reflection. The total “Hearts recorded” includes archived historical completions; active-goal counts cover visible active habits.
- **Monthly** — Monday-start date grid with per-day heart counts, activity intensity, month navigation, read-only day details, and accurate monthly totals. Historical, archived, and removed-habit completions remain counted.
- **Profile** — saved display name and **editable tagline**, four locally illustrated avatar portraits plus preserved classic emoji selections, themed art, collection preview, lifetime statistics, Manage Habits, and access to Progress and Past Missions.
- **Manage Habits** — create/edit (including optional illustrated icons and weekly goals), pause/resume, reorder with keyboard-accessible controls, archive/restore, and explicitly confirmed permanent removal of the *habit definition*. The removal action **does not delete historical completions or goals**.
- **Progress** — total hearts, current/longest activity streaks, active weeks, verified weekly goals, monthly activity heatmap, habit-specific statistics, and a navigable eight-week hearts chart.
- **Achievements** — ten milestone badges, durable unlock records, historical recognition dates rather than fabricated past dates, and reduced-motion friendly feedback.
- **Missions** — per-week mission text, manual completion and reversal, optional reflection, and a Past Missions history view.
- **Themes** — Sakura (`berry`), Meadow (`mint`), Dreamland (`sky`), all using original locally stored SVG artwork and token-based colors.
- **Data** — local JSON backup export/import, validation, confirmation, rollback copy, and recovery of corrupt/incompatible storage without silently discarding user data.

## Running and deploying

Serve the project directory via HTTP; opening `index.html` using `file://` does not provide normal service-worker behavior.

```bash
python3 -m http.server 4173
```

Visit `http://localhost:4173/`. To simulate GitHub Pages project hosting, place this directory at `<server-root>/weekly-habit-tracker/` and open `/weekly-habit-tracker/`.

### GitHub Pages release checklist

1. **In your existing live tracker**, go to **Profile → Backup & restore → Export backup**, and save the resulting JSON file somewhere safe outside the browser/device.
2. Commit and publish **all contents of this repository** to the configured GitHub Pages source. The app is deployed at the repository root; do not publish the ZIP itself, change the deployment URL, or omit the `assets/`, `icons/`, stylesheet, script, manifest, or service-worker files. If you use a `docs/` Pages source instead, copy the repository contents into that configured directory.
3. Confirm the HTTPS page loads at `https://<account>.github.io/<repository>/` (or your configured custom domain/path) and the developer-console network view has no missing local files.
4. Reload **online** to allow the new service worker (`weekly-habit-tracker-cache-v68`) to install/activate. Confirm the new tagline field appears and existing data remains present. An already-open tab may need a reload after an update.
5. In the installed PWA, **after a successful online first load**, disconnect the device from the network, fully close and relaunch the app, then check Today, Week, Monthly, Profile, icons, theme artwork, badges, and saved check-ins. Reconnect afterwards.
6. If old visuals persist after the update, reload online and inspect the active service worker and cache; **do not clear site data, uninstall the PWA, or delete localStorage** to force an update. Instead export/verify a backup and diagnose the deployment/cache first.

Because data is stored per browser **origin and context**, the source archive/deployment ZIP never contains your personal habit progress. A second device or different site origin starts with independent data until a backup is imported.

## Architecture

| File | Responsibility |
| --- | --- |
| `index.html` | Semantic screen, navigation, form, dialog and live-status structure |
| `app.js` | State normalization/migrations, localStorage, rendering, event handling, backup flows |
| `metrics.js` | Pure local-calendar, streak, goal, heatmap, monthly and chart calculations |
| `achievements.js` | Pure badge eligibility, historical recognition and unlock reconciliation |
| `design-tokens.css` | Three theme palettes, semantic CSS variables and shared scales |
| `components.css` | Buttons, cards, lists, selectors, modals, navigation, focus and states |
| `styles.css` | Base layout/Week grid sizing and responsive safeguards |
| `phase3-profile.css` | Profile layout, stats, avatars and theme selector |
| `mission.css`, `progress.css`, `achievements.css`, `monthly.css`, `today-week.css` | Scoped screen components |
| `assets/`, `icons/` | Local SVG/PNG themed scenes, character art, badges and install icons |
| `manifest.json` | Installable PWA metadata and icon paths |
| `service-worker.js` | App-scoped install/activation, required-asset precache, offline navigation fallback and cache-version cleanup |
| `tests/` | Independent browser, metrics, UI, offline-cache and release QA tests (not deployed) |

The `phase2-today.css` file from early prototypes is **not linked or required**. Its useful patterns were incorporated into `today-week.css`; it is intentionally not restored to avoid conflicting CSS.

## Local data contract

- **Storage key**: `habit-planner-v2` — do not rename.
- **Saved version**: `4` — the additive `profile.tagline` field does not require a new version or a destructive migration.
- **Other keys**: `habit-planner-v2-rollback` retains the **raw previous value** before a validated import or legacy migration. This is a *single previous copy*, not a permanent automatic backup.

The main object has `version`, `selectedWeekStart`, `activeScreen`, `profile`, `habits`, `weeks`, and `achievements`:

- `profile`: `name`, `tagline` (optional on older saves), `avatarId`, compatibility `avatar` emoji, and `theme` (`berry`/`mint`/`sky`). Older saves without `tagline` display the existing default line.
- `habits[]`: stable `id`, name, description, optional `icon`, weekly/daily goal fields, `active`/`archived`, created timestamp, order.
- `weeks[YYYY-MM-DD]`: Monday-keyed per-habit seven-boolean completion arrays; **per-week `goalTargets` snapshots**, plus `mission`, `missionCompleted` and `reflection`.
- `achievements`: durable unlocked badge IDs with `unlockedOn` and `kind` (`earned` or `recognized`).

**History rules:** Archived or permanently removed habits keep recorded historical completions. Historical target values are used only when the original snapshot was recorded. Legacy v2/v3 records often lack exact weekly goal settings; those targets remain **unknown** rather than being inferred from current habit goals. Hence lifetime hearts/weeks are verifiable while “completed weekly goals” may be an undercount of very old activity. Award recognition dates for old completed milestones are not represented as original earned dates.

**Calendar rules:** Dates use local `YYYY-MM-DD` values and noon-based calendar-day arithmetic to handle DST and Monday/Sunday boundaries. The selected Week tab is independent of Today; the app rechecks the real day/week on focus, resume, page visibility and a 30-second foreground timer.

## Backups and safe recovery

**Export**: Profile → Backup & restore → **Export backup**. It downloads a JSON file containing the user's local profile, habits, completions, missions, history and achievement unlocks.

**Import**: Profile → Backup & restore → **Import backup**. The app validates data version/shape (including old v2/v3 exports), previews counts and requests confirmation. On acceptance, it saves an exact previous raw copy in `habit-planner-v2-rollback` before replacing the main data. The **Restore previous backup** button uses that one-level copy. Keep a separate downloaded file before significant changes.

**Corrupt local data**: Editing is disabled and the app offers a raw-data download and a known-good import. Invalid bytes are not replaced by a clean empty tracker automatically.

## Testing

Tests use only developer-side Node.js and Python/Playwright + Chromium; they are **not included in the deployed PWA**.

```bash
node --test tests/*.test.cjs
python3 -m unittest discover -s tests -p '*.py' -v
node --check app.js
node --check metrics.js
node --check achievements.js
node --check service-worker.js
```

The `tests/final_qa.py` suite covers editable tagline/migration/import, six viewport sizes (320, 375, 390, 430, 768 and 1280px) in all three themes and all four tabs, long labels, focus, reduced motion, metrics, and archived-heart totals. Other suites cover historic backups, streaks, goals, missions, achievements, avatars, reordering, and month boundaries.

**Test limitation:** The real HTTP/Chromium service-worker offline smoke test is intentionally skipped if the execution environment returns `net::ERR_BLOCKED_BY_ADMINISTRATOR` for localhost. JS cache simulator tests can pass without proving a real installed-PWA cold launch. That final verification must be performed on an unrestricted browser or the deployed site/device.

See `STEP13_QA_REPORT.md` for the release QA matrix, test outcomes, unresolved items and deployment decision.
