// One local-calendar implementation is shared by the UI and profile metrics.
const { localDateKey: key, localDateFromKey: fromKey, addLocalDays: addDays, mondayKey } = window.HabitMetrics;
const STORAGE_KEY = 'habit-planner-v2';
const VERSION = 4;
// Never change STORAGE_KEY. v2 and v3 records are migrated in place with a raw rollback.
const ROLLBACK_KEY = `${STORAGE_KEY}-rollback`;
const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
// Stable avatar IDs are persisted; the old emoji field remains as a compatibility
// fallback for older exports and existing saved profiles. Only local image paths.
const ILLUSTRATED_AVATARS = [
  { id: 'frog-artist', label: 'Frog artist', fallback: '🐸', src: 'assets/avatars/frog-artist.png' },
  { id: 'pastel-cat', label: 'Pastel cat', fallback: '🐱', src: 'assets/avatars/pastel-cat.png' },
  { id: 'friendly-fox', label: 'Friendly fox', fallback: '🦊', src: 'assets/avatars/friendly-fox.png' },
  { id: 'little-ghost', label: 'Little ghost', fallback: '👻', src: 'assets/avatars/little-ghost.png' },
];
const CLASSIC_AVATARS = [
  { id: 'legacy-sprout', label: 'Sprout', fallback: '🌱' },
  { id: 'legacy-sun', label: 'Sun', fallback: '🌞' },
  { id: 'legacy-frog', label: 'Frog emoji', fallback: '🐸' },
  { id: 'legacy-flower', label: 'Flower', fallback: '🌼' },
  { id: 'legacy-butterfly', label: 'Butterfly', fallback: '🦋' },
  { id: 'legacy-strawberry', label: 'Strawberry', fallback: '🍓' },
];
const AVATAR_CATALOG = [...ILLUSTRATED_AVATARS, ...CLASSIC_AVATARS];
const AVATAR_BY_ID = new Map(AVATAR_CATALOG.map((avatar) => [avatar.id, avatar]));
const LEGACY_ID_BY_EMOJI = new Map(CLASSIC_AVATARS.map((avatar) => [avatar.fallback, avatar.id]));
// Habit artwork is a local SVG sprite and a stable optional ID, never an
// external icon-font dependency. Older habits can infer an icon by name.
const HABIT_ICONS = [
  { id: 'walk', label: 'Walking', match: /walk|run|hike|steps|cardio/i },
  { id: 'workout', label: 'Workout', match: /gym|workout|lift|strength|exercise|train/i },
  { id: 'book', label: 'Reading and language', match: /read|spanish|korean|language|learn|study|book/i },
  { id: 'paint', label: 'Art and creativity', match: /paint|draw|sketch|art|creative/i },
  { id: 'water', label: 'Water', match: /water|hydrate|drink/i },
  { id: 'leaf', label: 'Mindfulness', match: /meditat|breath|yoga|mindful|relax/i },
  { id: 'moon', label: 'Sleep', match: /sleep|bed|rest|night/i },
  { id: 'pencil', label: 'Journaling', match: /journal|write|plan|reflect/i },
];
const HABIT_ICON_IDS = new Set(HABIT_ICONS.map((icon) => icon.id));
function inferredHabitIcon(name = '') { return HABIT_ICONS.find((icon) => icon.match.test(name))?.id || 'leaf'; }
function habitIconId(habit) { return HABIT_ICON_IDS.has(habit.icon) ? habit.icon : inferredHabitIcon(habit.name); }
function habitIconMarkup(iconId) {
  const id = HABIT_ICON_IDS.has(iconId) ? iconId : 'leaf';
  return `<svg class="habit-illustration" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><use href="assets/habit-icons.svg#${id}"></use></svg>`;
}
function progressHeartMarkup(filled) {
  return `<svg class="manage-heart heart${filled ? ' heart--done' : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 21S2.8 15.6 2.2 10.2C1.5 4.1 7.6 2.5 12 7c4.4-4.5 10.5-2.9 9.8 3.2C21.2 15.6 12 21 12 21Z"/></svg>`;
}
function habitGoalLabel(habit) { return habit.goalType === 'daily' ? 'Every day · 7× per week' : `${habit.goalAmount}× per week`; }

const DEFAULT_AVATAR_ID = 'frog-artist';
const DEFAULT_TAGLINE = 'Growing one good day at a time.';
function normalizeAvatarProfile(profile) {
  const previousEmoji = typeof profile.avatar === 'string' ? profile.avatar : '';
  const avatarId = AVATAR_BY_ID.has(profile.avatarId) ? profile.avatarId
    : LEGACY_ID_BY_EMOJI.get(previousEmoji) || (previousEmoji.trim() ? 'legacy-custom' : DEFAULT_AVATAR_ID);
  const chosen = AVATAR_BY_ID.get(avatarId);
  return { ...profile, avatarId, avatar: chosen ? chosen.fallback : previousEmoji };
}
function selectedAvatar(profile) {
  return AVATAR_BY_ID.get(profile.avatarId) || {
    id: 'legacy-custom', label: 'Previous avatar', fallback: profile.avatar || '🌱',
  };
}
// IDs never change: existing v2-v4 profile.theme values and exported backups
// continue to select the same setting. Only display names and artwork evolve.
const THEMES = [
  { id: 'berry', label: 'Sakura', description: 'Cherry blossom sunset', browserColor: '#F8BBD8' },
  { id: 'mint', label: 'Meadow', description: 'Sunny flowered hills', browserColor: '#DCEFCF' },
  { id: 'sky', label: 'Dreamland', description: 'Moonlight and stars', browserColor: '#302951' },
];
function themeById(id) { return THEMES.find((theme) => theme.id === id) || THEMES[0]; }
// Theme changes are presentation-only. A focused theme button is never replaced.
function applyTheme(id) {
  const theme = themeById(id);
  document.documentElement.dataset.theme = theme.id; // Body, dialogs, toast and future screens.
  els.app.dataset.theme = theme.id;                   // Existing styling/tests depend on this.
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.browserColor);
  return theme;
}
function syncThemeChoices() {
  els.themeOptions.querySelectorAll('[data-theme-choice]').forEach((button) => {
    const theme = themeById(button.dataset.themeChoice);
    const selected = theme.id === state.profile.theme;
    button.classList.toggle('theme-choice--selected', selected);
    button.setAttribute('aria-pressed', String(selected));
    button.setAttribute('aria-label', `${theme.label} theme${selected ? ', selected' : ''}: ${theme.description}`);
  });
}
function chooseTheme(id) {
  if (!THEMES.some((theme) => theme.id === id) || storageIssue) return;
  state.profile.theme = id;
  if (!saveState()) return;
  const theme = applyTheme(id);
  syncThemeChoices();
  $('themeSelectionStatus').textContent = `${theme.label} theme selected and saved.`;
}

const $ = (id) => document.getElementById(id);
const els = {
  app: document.querySelector('.app-shell'), pageTitle: $('pageTitle'), headerHeartCount: $('headerHeartCount'),
  todayHabits: $('todayHabits'), todayEmpty: $('todayEmpty'), todayCelebration: $('todayCelebration'), celebrationText: $('celebrationText'), saveToast: $('saveToast'),
  todayGreeting: $('todayGreeting'), todayDate: $('todayDate'), todayProgressCount: $('todayProgressCount'), todayProgressMessage: $('todayProgressMessage'), todayProgressFill: $('todayProgressFill'), todayMissionText: $('todayMissionText'), todayMissionState: $('todayMissionState'), weekJumpToToday: $('weekJumpToToday'),
  weekHeading: $('weekHeading'), weekSummary: $('weekSummary'), weekGrid: $('weekGrid'), missionInput: $('missionInput'), missionReflection: $('missionReflection'), saveMission: $('saveMission'), toggleMissionCompletion: $('toggleMissionCompletion'), weekMissionStatus: $('weekMissionStatus'), weekMissionRange: $('weekMissionRange'),
  profileName: $('profileName'), profileTagline: $('profileTagline'), profileTaglineDisplay: $('profileTaglineDisplay'), profileAvatar: $('profileAvatar'), profileSummary: $('profileSummary'), profileTotalHearts: $('profileTotalHearts'), profileDailyStreak: $('profileDailyStreak'), profileWeeksTracked: $('profileWeeksTracked'), profileGoalsMethod: $('profileGoalsMethod'), profileCompletedGoals: $('profileCompletedGoals'), profileMission: $('profileMission'), profileMissionLink: $('profileMissionLink'), profileMissionRange: $('profileMissionRange'), profileMissionStatus: $('profileMissionStatus'), avatarOptions: $('avatarOptions'), legacyAvatarOptions: $('legacyAvatarOptions'), legacyAvatars: $('legacyAvatars'), avatarSelectionStatus: $('avatarSelectionStatus'), themeOptions: $('themeOptions'), manageHabits: $('manageHabits'), missionHistory: $('missionHistory'),
  achievementsPreview: $('achievementsPreview'), achievementsPreviewCount: $('achievementsPreviewCount'), achievementsGrid: $('achievementsGrid'), achievementsCount: $('achievementsCount'), achievementToast: $('achievementToast'),
  monthlyCalendar: $('monthlyCalendar'), monthlyCalendarHeading: $('monthlyCalendarHeading'), monthlyTotalHearts: $('monthlyTotalHearts'), monthlyActiveDays: $('monthlyActiveDays'), monthlyCompletedGoals: $('monthlyCompletedGoals'), monthlyLegacyNote: $('monthlyLegacyNote'), monthlyDayDialog: $('monthlyDayDialog'), monthlyDayTitle: $('monthlyDayTitle'), monthlyDaySummary: $('monthlyDaySummary'), monthlyDayHabits: $('monthlyDayHabits'),
  progressTotalHearts: $('progressTotalHearts'), progressCurrentStreak: $('progressCurrentStreak'), progressLongestStreak: $('progressLongestStreak'), progressWeeksTracked: $('progressWeeksTracked'), progressGoalsCompleted: $('progressGoalsCompleted'), progressLegacyNote: $('progressLegacyNote'), progressCalendar: $('progressCalendar'), progressMonthLabel: $('progressMonthLabel'), progressPrevMonth: $('progressPrevMonth'), progressNextMonth: $('progressNextMonth'), progressHabits: $('progressHabits'), progressChart: $('progressChart'), progressChartPeak: $('progressChartPeak'), progressChartRange: $('progressChartRange'), progressChartTable: $('progressChartTable'), progressOlderWeeks: $('progressOlderWeeks'), progressNewerWeeks: $('progressNewerWeeks'),
  habitDialog: $('habitDialog'), habitManagerDialog: $('habitManagerDialog'), habitManagerList: $('habitManagerList'), habitForm: $('habitForm'), habitDialogTitle: $('habitDialogTitle'), habitName: $('habitName'), habitDescription: $('habitDescription'), habitGoalType: $('habitGoalType'), habitGoalAmount: $('habitGoalAmount'), goalAmountField: $('goalAmountField'), habitIconOptions: $('habitIconOptions'), habitIconStatus: $('habitIconStatus'), habitPause: $('habitPause'), habitPermanentlyDelete: $('habitPermanentlyDelete'), habitDelete: $('habitDelete'), exportBackup: $('exportBackup'), importBackup: $('importBackup')
};

let editingHabitId = null;
let selectedHabitIconId = ''; // Empty means an automatic, name-based icon.
let storageIssue = null;
let pendingMigrationBackup = null;
let lastObservedDay = key(new Date());
let lastTodayWeek = mondayKey(new Date());
let state = loadState();
// Navigation is ephemeral UI state; calculated statistics are never persisted.
let monthlyMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12);
let progressMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12);
let progressChartEndWeek = todayWeekKey();

function uid() { return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`; }
function currentDayIndex(date = new Date()) { const day = date.getDay(); return day === 0 ? 6 : day - 1; }
function currentWeekKey() { return state.selectedWeekStart; } // Week-view selection only.
function todayWeekKey(date = new Date()) { return mondayKey(date); } // Always the actual calendar week.
function weekDates(weekKey) { return DAYS.map((_, index) => addDays(fromKey(weekKey), index)); }
function formatRange(weekKey) { const [start, end] = [fromKey(weekKey), addDays(fromKey(weekKey), 6)]; const month = start.toLocaleDateString('en-US', { month: 'short' }); const endMonth = end.toLocaleDateString('en-US', { month: 'short' }); return start.getMonth() === end.getMonth() ? `${month} ${start.getDate()}–${end.getDate()}` : `${month} ${start.getDate()}–${endMonth} ${end.getDate()}`; }
function formatMissionRange(weekKey) {
  const start = fromKey(weekKey), end = addDays(start, 6);
  return `${formatRange(weekKey)}, ${start.getFullYear()}${end.getFullYear() !== start.getFullYear() ? `–${end.getFullYear()}` : ''}`;
}
function missionIsPresent(week) { return Boolean(week.mission.trim()); }

// goalTargets is an explicit, per-week snapshot. Absence means UNKNOWN (legacy
// dates cannot be reconstructed from a habit's current settings).
function blankWeek() { return { completions: {}, goalTargets: {}, mission: '', missionCompleted: false, reflection: '' }; }
function normalizeCompletions(value) {
  const result = Array(7).fill(false);
  if (Array.isArray(value)) value.slice(0, 7).forEach((v, i) => { result[i] = v === true || v === 1 || v === 2; });
  return result;
}
function normalizeHabit(raw = {}, index = 0) {
  const goalType = raw.goalType === 'daily' ? 'daily' : 'weekly';
  return {
    id: raw.id || uid(), name: String(raw.name || 'Untitled habit').trim() || 'Untitled habit',
    description: String(raw.description || ''), icon: HABIT_ICON_IDS.has(raw.icon) ? raw.icon : '', goalType,
    goalAmount: goalType === 'daily' ? 7 : Math.max(1, Math.min(7, Number(raw.goalAmount) || 3)),
    active: raw.active !== false && !raw.archived, archived: raw.archived === true,
    createdAt: raw.createdAt || new Date().toISOString(),
    sortOrder: Number.isFinite(raw.sortOrder) ? raw.sortOrder : index,
  };
}
function goalSnapshot(habit) { return { goalType: habit.goalType, goalAmount: habit.goalType === 'daily' ? 7 : habit.goalAmount }; }
function normalizeWeek(raw = {}) {
  return {
    completions: Object.fromEntries(Object.entries(raw.completions || {}).map(([id, values]) => [id, normalizeCompletions(values)])),
    goalTargets: Object.fromEntries(Object.entries(raw.goalTargets || {}).map(([id, target]) => [id, { goalType: target.goalType, goalAmount: target.goalAmount }])),
    mission: String(raw.mission || raw.note || ''), missionCompleted: !!raw.missionCompleted,
    reflection: String(raw.reflection || ''),
  };
}
function emptyState() {
  return { version: VERSION, selectedWeekStart: mondayKey(new Date()), activeScreen: 'today',
    profile: { name: '', tagline: DEFAULT_TAGLINE, avatarId: DEFAULT_AVATAR_ID, avatar: '🐸', theme: 'berry' }, habits: [], weeks: {}, achievements: {} };
}

function migrate(parsed) {
  if (!isRecord(parsed)) return emptyState();
  const next = emptyState();
  next.selectedWeekStart = parsed.selectedWeekStart || parsed.currentWeekStart || mondayKey(new Date());
  next.activeScreen = ['today', 'week', 'monthly', 'profile', 'missions', 'progress'].includes(parsed.activeScreen) ? parsed.activeScreen : 'today';
  if (isRecord(parsed.profile)) next.profile = { ...next.profile, ...normalizeAvatarProfile(parsed.profile) };
  // Preserve existing custom taglines; older saves get the former display text.
  next.profile.tagline = typeof next.profile.tagline === 'string' ? next.profile.tagline : DEFAULT_TAGLINE;
  next.achievements = window.HabitAchievements.normalizeRecords(parsed.achievements);

  if (parsed.version === 3 || parsed.version === 4) {
    next.habits = parsed.habits.map(normalizeHabit);
    next.weeks = Object.fromEntries(Object.entries(parsed.weeks).map(([k, v]) => [k, normalizeWeek(v)]));
  } else {
    // Old slot data contains hearts, but not reliably the original goal type or
    // weekly target. pointsPerTap was a scoring rule, NOT an exact goal amount.
    const byId = new Map();
    for (const [weekKey, oldWeek] of Object.entries(parsed.weeks)) {
      const week = normalizeWeek(oldWeek);
      for (const slot of (oldWeek.slots || [])) {
        if (!slot.habitId) continue;
        const oldHabit = parsed.habits.find((item) => item.id === slot.habitId) || {};
        if (!byId.has(slot.habitId)) byId.set(slot.habitId, normalizeHabit({ ...oldHabit, id: slot.habitId }, byId.size));
        week.completions[slot.habitId] = normalizeCompletions(slot.cells);
      }
      next.weeks[weekKey] = week;
    }
    for (const habit of parsed.habits) {
      if (!byId.has(habit.id)) byId.set(habit.id, normalizeHabit(habit, byId.size));
    }
    next.habits = [...byId.values()];
  }
  return next;
}
// Validate before any migration, normalization, or replacement. Never interpret an
// unknown future version as an old one; the old migration otherwise drops fields.
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function validDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = fromKey(value);
  return date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === day;
}
function validateStoredData(parsed) {
  if (!isRecord(parsed)) throw new Error('Backup must contain an object.');
  // Early v2 exports may not have a version tag. Only accept those if their
  // legacy slots schema is identifiable, rather than accepting any JSON object.
  const unversionedLegacy = parsed.version == null && Array.isArray(parsed.habits) && isRecord(parsed.weeks) &&
    Object.values(parsed.weeks).some((week) => isRecord(week) && Array.isArray(week.slots));
  const version = unversionedLegacy ? 2 : parsed.version;
  if (![2, 3, VERSION].includes(version)) throw new Error(`Unsupported backup version: ${String(parsed.version ?? 'missing')}.`);
  if (!Array.isArray(parsed.habits) || !isRecord(parsed.weeks)) throw new Error('Backup has invalid habits or weeks.');
  if (parsed.currentWeekStart != null && !validDateKey(parsed.currentWeekStart)) throw new Error('Backup contains an invalid current week.');
  if (parsed.selectedWeekStart != null && !validDateKey(parsed.selectedWeekStart)) throw new Error('Backup contains an invalid selected week.');
  if (parsed.activeScreen != null && !['today', 'week', 'monthly', 'profile', 'missions', 'progress'].includes(parsed.activeScreen)) throw new Error('Backup contains an invalid screen.');
  if (parsed.habits.some((habit) => !isRecord(habit) || (version >= 3 && (typeof habit.id !== 'string' || !habit.id)))) throw new Error('Backup contains an invalid habit.');
  if (version >= 3 && !isRecord(parsed.profile)) throw new Error('Backup is missing its profile.');
  if (parsed.achievements !== undefined) {
    if (!isRecord(parsed.achievements) ||
      Object.entries(parsed.achievements).some(([id, record]) =>
        !window.HabitAchievements.DEFINITIONS.some((badge) => badge.id === id) ||
        !isRecord(record) || !window.HabitAchievements.validDay(record.unlockedOn) ||
        !['earned', 'recognized'].includes(record.kind))) {
      throw new Error('Backup contains invalid achievement records.');
    }
  }
  for (const [weekKey, week] of Object.entries(parsed.weeks)) {
    if (!validDateKey(weekKey) || !isRecord(week)) throw new Error('Backup contains an invalid week record.');
    if (version >= 3) {
      if (!isRecord(week.completions)) throw new Error('Backup has invalid completion records.');
      if (Object.values(week.completions).some((values) => !Array.isArray(values) || values.length !== 7)) throw new Error('Backup contains incomplete completion data.');
      if (week.goalTargets !== undefined && (!isRecord(week.goalTargets) || Object.values(week.goalTargets).some((goal) => !window.HabitMetrics.validTarget(goal)))) throw new Error('Backup contains invalid historical goal targets.');
    } else if (week.slots != null && (!Array.isArray(week.slots) || week.slots.some((slot) => !isRecord(slot) || (slot.cells != null && !Array.isArray(slot.cells))))) {
      throw new Error('Backup contains invalid legacy habit cells.');
    }
  }
  return version;
}
function loadState() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return emptyState();
    const parsed = JSON.parse(raw);
    const version = validateStoredData(parsed);
    if (version !== VERSION) pendingMigrationBackup = raw;
    return migrate(parsed);
  } catch (error) {
    // Work in memory only, and block editing until the owner recovers their data.
    storageIssue = { message: error.message, raw };
    return emptyState();
  }
}
function showStorageIssue() {
  const warning = $('storageWarning');
  if (!warning) return;
  warning.hidden = !storageIssue;
  els.app.inert = !!storageIssue;
  if (storageIssue) {
    $('storageWarningDetail').textContent = `Your saved progress was not changed. ${storageIssue.message}`;
    $('downloadDamagedStorage').hidden = storageIssue.raw === null;
  }
}
function saveState() {
  if (storageIssue) return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    storageIssue = { message: `Storage could not be saved: ${error.message}`, raw: null };
    showStorageIssue();
    return false;
  }
}
// Badge calculations are derived from saved history; only durable unlock
// metadata is persisted. An imported/older history gets recognition dates,
// never invented historical award dates.
function updateAchievements(kind = 'recognized', now = new Date()) {
  if (storageIssue) return [];
  const result = window.HabitAchievements.reconcile(state.weeks, state.achievements, key(now), kind);
  state.achievements = result.records;
  return result.newlyUnlocked;
}
let achievementToastTimer = null;
function celebrateAchievements(ids) {
  if (!ids.length || !els.achievementToast || storageIssue) return;
  const first = window.HabitAchievements.DEFINITIONS.find((badge) => badge.id === ids[0]);
  els.achievementToast.textContent = ids.length === 1 ? `Badge unlocked: ${first.name}! ✨` : `${ids.length} new badges unlocked! ✨`;
  els.achievementToast.hidden = false;
  els.achievementToast.classList.remove('achievement-toast--enter');
  // Restart the modest animation only after a user-triggered award.
  void els.achievementToast.offsetWidth;
  els.achievementToast.classList.add('achievement-toast--enter');
  clearTimeout(achievementToastTimer);
  achievementToastTimer = setTimeout(() => { els.achievementToast.hidden = true; }, 3900);
}
function awardAfterAction() {
  const ids = updateAchievements('earned');
  if (!saveState()) return;
  render();
  celebrateAchievements(ids);
}
function badgeArtwork(id) {
  return `<svg class="achievement-art" viewBox="0 0 80 80" aria-hidden="true" focusable="false"><use href="assets/achievement-badges.svg#${id}"></use></svg>`;
}
function achievementDate(record) {
  if (!record) return '';
  const day = fromKey(record.unlockedOn).toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' });
  return record.kind === 'earned' ? `Unlocked ${day}` : `Recognized ${day} from earlier activity`;
}
function renderAchievementsPreview() {
  const records = state.achievements || {};
  const definitions = window.HabitAchievements.DEFINITIONS;
  const achieved = definitions.filter(badge => records[badge.id]);
  const badges = [...achieved.slice().sort((a,b) => records[b.id].unlockedOn.localeCompare(records[a.id].unlockedOn)),
    ...definitions.filter(badge => !records[badge.id])].slice(0, 4);
  els.achievementsPreviewCount.textContent = `${achieved.length} of ${definitions.length} badges`;
  els.achievementsPreview.innerHTML = badges.map(badge => `<div class="achievement-preview-badge${records[badge.id] ? '' : ' achievement-preview-badge--locked'}" role="listitem" title="${escapeHTML(badge.description)}">${badgeArtwork(badge.id)}<span>${escapeHTML(badge.name)}</span></div>`).join('');
}
function renderAchievements() {
  const definitions = window.HabitAchievements.DEFINITIONS;
  const records = state.achievements || {};
  const unlocked = definitions.filter(badge => !!records[badge.id]).length;
  els.achievementsCount.textContent = `${unlocked} / ${definitions.length} unlocked`;
  els.achievementsGrid.innerHTML = definitions.map((badge) => {
    const record = records[badge.id];
    return `<article class="achievement-item${record ? ' achievement-item--unlocked' : ' achievement-item--locked'}" role="listitem"><div class="achievement-item__badge">${badgeArtwork(badge.id)}</div><div class="achievement-item__copy"><h4>${escapeHTML(badge.name)}</h4><p>${escapeHTML(badge.description)}</p><small>${record ? achievementDate(record) : 'Locked · No rush'}</small></div><span class="achievement-item__state" aria-label="${record ? 'Unlocked' : 'Locked'}">${record ? '✓' : '🔒'}</span></article>`;
  }).join('');
}

function downloadBackupContent(content, filename) {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function weekData(weekKey = currentWeekKey()) {
  if (!state.weeks[weekKey]) state.weeks[weekKey] = blankWeek();
  const week = state.weeks[weekKey];
  for (const habit of activeHabits()) {
    if (!week.completions[habit.id]) week.completions[habit.id] = Array(7).fill(false);
  }
  return week;
}
// Capture goals ONLY for the real current week, never while browsing history.
// Previously recorded targets are not rewritten on migration or navigation.
function ensureCurrentWeekGoals() {
  const week = weekData(todayWeekKey());
  for (const habit of activeHabits()) {
    if (!week.goalTargets[habit.id]) week.goalTargets[habit.id] = goalSnapshot(habit);
  }
}
function recordedTarget(week, habit) { return week.goalTargets?.[habit.id] || null; }
function activeHabits() { return state.habits.filter((h) => h.active).sort((a, b) => a.sortOrder - b.sortOrder); }
function habitProgress(habit, week = weekData()) { const completed = (week.completions[habit.id] || []).filter(Boolean).length; const snapshot = recordedTarget(week, habit); return { completed, target: snapshot?.goalAmount ?? null, complete: !!snapshot && completed >= snapshot.goalAmount }; }
function totalHearts(week = weekData()) { return activeHabits().reduce((sum, habit) => sum + (week.completions[habit.id] || []).filter(Boolean).length, 0); }
function escapeHTML(value) { return String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char])); }
function setScreen(screen) { state.activeScreen = screen; saveState(); render(); }
function toggleCompletion(habitId, dayIndex = currentDayIndex(), weekKey = todayWeekKey()) { if (storageIssue) return; const week = weekData(weekKey); const values = week.completions[habitId]; if (!values || dayIndex < 0 || dayIndex > 6) return; if (weekKey === todayWeekKey()) ensureCurrentWeekGoals(); values[dayIndex] = !values[dayIndex]; awardAfterAction(); }
function renderHeart(done) { return `<span class="heart ${done ? 'heart--done' : ''}" aria-hidden="true">${done ? '♥' : '♡'}</span>`; }

function renderToday(now = new Date()) {
  // Today ALWAYS reads the real local calendar week, independent of Week navigation.
  const week = weekData(todayWeekKey(now));
  const today = currentDayIndex(now);
  const name = state.profile.name.trim();
  const habits = activeHabits();
  const doneCount = habits.filter((habit) => !!week.completions[habit.id]?.[today]).length;
  els.todayGreeting.textContent = name ? `Hi, ${name}!` : 'Hi, friend!';
  els.todayDate.textContent = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  els.todayProgressCount.textContent = `${doneCount} of ${habits.length}`;
  els.todayProgressMessage.textContent = habits.length ? (doneCount === habits.length ? 'You did it! All checked in today.' : 'habit check-ins today') : 'Add a habit to begin';
  const percent = habits.length ? Math.round(doneCount / habits.length * 100) : 0;
  els.todayProgressFill.style.width = `${percent}%`;
  const bar = els.todayProgressFill.parentElement;
  bar.setAttribute('aria-valuenow', String(percent));
  bar.setAttribute('aria-valuetext', `${doneCount} of ${habits.length} habits completed today`);
  const mission = week.mission.trim();
  els.todayMissionText.textContent = mission || 'Pick a little adventure for this week.';
  els.todayMissionState.textContent = mission ? (week.missionCompleted ? '✓ Mission complete' : '✦ Mission in progress') : 'Tap the arrow to set your mission';
  els.todayMissionState.parentElement.parentElement.classList.toggle('today-mission-peek--done', Boolean(mission && week.missionCompleted));
  els.todayHabits.replaceChildren();
  els.todayEmpty.hidden = habits.length > 0;
  habits.forEach((habit) => {
    const progress = habitProgress(habit, week);
    const done = !!week.completions[habit.id]?.[today];
    const goal = progress.target;
    const visibleHearts = goal === null ? 0 : Math.min(goal, 7);
    const weekHearts = Array.from({ length: visibleHearts }, (_, i) => progressHeartMarkup(i < progress.completed)).join('');
    const extra = goal !== null && progress.completed > goal ? `<span class="today-habit-extra">+${progress.completed - goal}</span>` : '';
    const progressText = goal === null ? `${progress.completed} this week · target unknown` : `${progress.completed} / ${goal} this week`;
    const card = document.createElement('article');
    card.className = `habit-card today-habit-card ${done ? 'habit-card--today-done' : ''}`;
    card.innerHTML = `<span class="today-habit-card__icon" aria-hidden="true">${habitIconMarkup(habitIconId(habit))}</span>
      <div class="habit-card__info"><h3 class="habit-card__name">${escapeHTML(habit.name)} ${progress.complete ? '<span class="today-habit-goal-check" title="Weekly goal reached" aria-label="Weekly goal reached">✓</span>' : ''}</h3>
      <p class="habit-card__meta">${escapeHTML(habit.description || habitGoalLabel(habit))}</p>
      <div class="today-habit-card__weekly" aria-label="${escapeHTML(progressText)}"><span class="today-habit-hearts" aria-hidden="true">${weekHearts}${extra}</span><small>${escapeHTML(progressText)}</small></div></div>
      <button type="button" class="complete-button ${done ? 'complete-button--done' : ''}" data-complete="${escapeHTML(habit.id)}" aria-pressed="${done}" aria-label="${done ? 'Undo today’s check-in for' : 'Check in to'} ${escapeHTML(habit.name)}"><span aria-hidden="true">${done ? '♥' : '♡'}</span><strong>${done ? 'Done!' : 'Check in'}</strong></button>`;
    els.todayHabits.appendChild(card);
  });
  const allDone = habits.length > 0 && doneCount === habits.length;
  els.todayCelebration.hidden = !allDone;
  els.celebrationText.textContent = name ? `Every little heart counts, ${name}!` : 'You did it today!';
}
function renderWeek() {
  const selected = currentWeekKey();
  const week = weekData(selected);
  els.weekHeading.textContent = formatRange(selected);
  els.weekJumpToToday.hidden = selected === todayWeekKey();
  els.missionInput.value = week.mission;
  els.missionReflection.value = week.reflection;
  els.weekMissionRange.textContent = formatMissionRange(selected);
  const exists = missionIsPresent(week);
  els.weekMissionStatus.textContent = exists ? (week.missionCompleted ? '✓ Mission complete — what a lovely achievement!' : '✦ Your mission is in progress') : '✦ Add a mission to begin your adventure';
  els.weekMissionStatus.classList.toggle('mission-status--completed', exists && week.missionCompleted);
  els.toggleMissionCompletion.disabled = !exists;
  els.toggleMissionCompletion.setAttribute('aria-pressed', String(exists && week.missionCompleted));
  els.toggleMissionCompletion.textContent = exists && week.missionCompleted ? '↶ Mark incomplete' : '✓ Mark complete';
  // Weekly headline includes archived/deleted history, like Profile and Monthly.
  // The per-goal progress figure below deliberately uses only visible active habits.
  const hearts = window.HabitMetrics.countTotalHearts({ [selected]: week });
  const activeHearts = totalHearts(week);
  const habits = activeHabits();
  const targets = habits.map((habit) => recordedTarget(week, habit));
  const allKnown = targets.every(Boolean);
  const goals = targets.reduce((sum, goal) => sum + (goal?.goalAmount || 0), 0);
  const goalWins = habits.reduce((sum, habit) => sum + (habitProgress(habit, week).complete ? 1 : 0), 0);
  els.weekSummary.innerHTML = `<div class="week-summary__hearts"><span aria-hidden="true">♥</span><div><strong>${hearts}</strong><small>Hearts recorded</small></div></div>
    <div class="week-summary__goals"><span aria-hidden="true">★</span><div><b>${goalWins} / ${habits.length}</b><small>Active goals reached</small></div></div>
    <p>${!habits.length ? (hearts ? 'Historical hearts preserved · Restore or add a habit to resume' : 'Create a habit to begin') : allKnown ? `${activeHearts} / ${goals} active goal actions · Keep growing!` : 'Historical goal targets unavailable for some habits'}</p>`;
  els.weekGrid.replaceChildren();
  const grid = els.weekGrid;
  const corner = document.createElement('div'); corner.className = 'week-grid__corner'; corner.textContent = 'HABITS'; grid.appendChild(corner);
  const dates = weekDates(selected);
  const realToday = key(new Date());
  DAYS.forEach((day, i) => {
    const header = document.createElement('div');
    const isToday = key(dates[i]) === realToday;
    header.className = `week-grid__day ${isToday ? 'week-grid__day--today' : ''}`;
    header.innerHTML = `<strong>${day}</strong><small>${dates[i].getDate()}</small>${isToday ? '<span class="week-grid__today-pill">Today</span>' : ''}`;
    header.setAttribute('aria-label', `${dates[i].toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}${isToday ? ', today' : ''}`);
    if (isToday) header.setAttribute('aria-current', 'date');
    grid.appendChild(header);
  });
  habits.forEach((habit) => {
    const progress = habitProgress(habit, week);
    const label = document.createElement('div');
    label.className = `week-grid__habit ${progress.complete ? 'week-grid__habit--complete' : ''}`;
    label.innerHTML = `<span class="week-grid__habit-symbol" aria-hidden="true">${habitIconMarkup(habitIconId(habit))}</span><span class="week-grid__habit-copy"><strong>${escapeHTML(habit.name)}</strong><small>${progress.completed} / ${progress.target ?? '—'}${progress.complete ? ' ✓' : ''}</small></span>`;
    grid.appendChild(label);
    DAYS.forEach((_, dayIndex) => {
      const done = !!week.completions[habit.id]?.[dayIndex];
      const isToday = key(dates[dayIndex]) === realToday;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `week-cell ${done ? 'week-cell--done' : ''} ${isToday ? 'week-cell--today' : ''}`;
      cell.setAttribute('aria-label', `${habit.name}, ${dates[dayIndex].toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}, ${done ? 'complete, press to undo' : 'incomplete, press to check in'}`);
      cell.setAttribute('aria-pressed', String(done));
      cell.innerHTML = progressHeartMarkup(done);
      cell.addEventListener('click', () => {
        const keepFocus = document.activeElement === cell;
        toggleCompletion(habit.id, dayIndex, selected);
        if (keepFocus) {
          const index = habits.findIndex((item) => item.id === habit.id) * 7 + dayIndex;
          els.weekGrid.querySelectorAll('.week-cell')[index]?.focus({ preventScroll: true });
        }
      });
      grid.appendChild(cell);
    });
  });
}
// Image failures are handled per element. A missing optional portrait must not
// leave the header blank or prevent the classic avatar picker from working.
function avatarMedia(avatar) {
  const media = document.createElement('span');
  media.className = `avatar-media ${avatar.src ? '' : 'avatar-media--emoji'}`;
  const fallback = document.createElement('span');
  fallback.className = 'avatar-media__fallback';
  fallback.textContent = avatar.fallback;
  fallback.setAttribute('aria-hidden', 'true');
  if (avatar.src) {
    const image = document.createElement('img');
    image.className = 'avatar-media__img';
    image.alt = '';
    image.decoding = 'async';
    image.addEventListener('error', () => media.classList.add('avatar-media--failed'), { once: true });
    image.src = avatar.src;
    media.appendChild(image);
  }
  media.appendChild(fallback);
  return media;
}
function avatarButton(avatar, selectedId) {
  const selected = selectedId === avatar.id;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `avatar-choice ${selected ? 'avatar-choice--selected' : ''}`;
  button.dataset.avatarId = avatar.id;
  button.setAttribute('aria-label', `${avatar.label} avatar${selected ? ', selected' : ''}`);
  button.setAttribute('aria-pressed', String(selected));
  button.appendChild(avatarMedia(avatar));
  const check = document.createElement('span');
  check.className = 'avatar-choice__check';
  check.textContent = '✓';
  check.setAttribute('aria-hidden', 'true');
  button.appendChild(check);
  const name = document.createElement('span');
  name.className = 'avatar-choice__name';
  name.textContent = avatar.label;
  name.setAttribute('aria-hidden', 'true');
  button.appendChild(name);
  return button;
}
function renderHeaderAvatar() {
  const avatar = selectedAvatar(state.profile);
  els.profileAvatar.replaceChildren(avatarMedia(avatar));
  els.profileAvatar.setAttribute('role', 'img');
  els.profileAvatar.setAttribute('aria-label', `${avatar.label} avatar`);
}
function updateAvatarSelection() {
  const chosen = selectedAvatar(state.profile);
  document.querySelectorAll('[data-avatar-id]').forEach((button) => {
    const option = AVATAR_BY_ID.get(button.dataset.avatarId) || chosen;
    const isSelected = button.dataset.avatarId === chosen.id;
    button.classList.toggle('avatar-choice--selected', isSelected);
    button.setAttribute('aria-pressed', String(isSelected));
    button.setAttribute('aria-label', `${option.label} avatar${isSelected ? ', selected' : ''}`);
  });
  renderHeaderAvatar();
}
function chooseAvatar(id) {
  const avatar = AVATAR_BY_ID.get(id) || (id === 'legacy-custom' && state.profile.avatarId === id ? selectedAvatar(state.profile) : null);
  if (!avatar) return;
  state.profile.avatarId = avatar.id;
  state.profile.avatar = avatar.fallback; // Compatibility with pre-Step-05 clients.
  saveState();
  updateAvatarSelection(); // Do not replace focused buttons on selection.
  els.avatarSelectionStatus.textContent = `${avatar.label} avatar selected and saved.`;
}
function renderProfile() {
  const profile = state.profile;
  els.profileName.value = profile.name;
  els.profileTagline.value = profile.tagline;
  els.profileTaglineDisplay.textContent = profile.tagline;
  renderHeaderAvatar();
  els.profileSummary.textContent = profile.name ? `A gentle place for ${profile.name}'s habits.` : 'Make this tracker feel like yours.';
  els.avatarOptions.replaceChildren(...ILLUSTRATED_AVATARS.map((avatar) => avatarButton(avatar, profile.avatarId)));
  const classic = selectedAvatar(profile).id === 'legacy-custom'
    ? [...CLASSIC_AVATARS, selectedAvatar(profile)] : CLASSIC_AVATARS;
  els.legacyAvatarOptions.replaceChildren(...classic.map((avatar) => avatarButton(avatar, profile.avatarId)));
  // Reveal the preserved selection on first open, without subsequently
  // overriding the user's choice to collapse the classic picker.
  if (!els.legacyAvatars.dataset.initialized) {
    els.legacyAvatars.open = profile.avatarId.startsWith('legacy-');
    els.legacyAvatars.dataset.initialized = 'true';
  }
  els.themeOptions.innerHTML = THEMES.map((theme) => `<button type="button" class="theme-choice" data-theme-choice="${theme.id}" aria-pressed="false"><span class="theme-choice__scene" aria-hidden="true"><span class="theme-choice__check">✓</span></span><span class="theme-choice__name">${theme.label}</span><span class="theme-choice__sub">${theme.description}</span></button>`).join('');
  syncThemeChoices();
  els.manageHabits.replaceChildren();
  const habits = state.habits.slice().sort((a, b) => a.sortOrder - b.sortOrder);
  if (!habits.length) els.manageHabits.innerHTML = '<p class="subtle empty-inline">No habits yet. Add your first one above.</p>';
  const week = weekData(todayWeekKey());
  habits.forEach((habit, index) => {
    const row = document.createElement('article');
    const progress = habitProgress(habit, week);
    const target = progress.target ?? (habit.goalType === 'daily' ? 7 : habit.goalAmount);
    const completed = progress.completed;
    const finished = completed >= target;
    const status = habit.archived ? 'Archived' : !habit.active ? 'Paused' : finished ? 'Goal reached' : '';
    row.className = `manage-row${habit.archived ? ' manage-row--archived' : !habit.active ? ' manage-row--paused' : finished ? ' manage-row--complete' : ''}`;
    // Progress hearts are purely illustrative. Only the Week and Today views
    // can change a completion. More than target completions remain visible as
    // their REAL number and continue contributing to lifetime hearts.
    const hearts = Array.from({ length: target }, (_, i) => progressHeartMarkup(i < completed)).join('');
    const extra = Math.max(0, completed - target);
    row.innerHTML = `<button type="button" class="manage-row__open" data-edit="${escapeHTML(habit.id)}" aria-label="Edit ${escapeHTML(habit.name)}. ${completed} of ${target} this week${status ? `. ${status}` : ''}.">
        <span class="habit-icon-tile habit-icon-tile--${habitIconId(habit)}">${habitIconMarkup(habitIconId(habit))}</span>
        <span class="manage-row__main"><strong>${escapeHTML(habit.name)}</strong><small>${habitGoalLabel(habit)}</small>${status ? `<span class="manage-row__status">${status}</span>` : ''}</span>
        <span class="manage-row__progress"><span class="manage-row__hearts" aria-hidden="true">${hearts}</span><span class="manage-row__count">${completed} / ${target}${extra ? `<span class="manage-row__extra"> +${extra} extra</span>` : ''}</span></span>
        <span class="manage-row__chevron" aria-hidden="true">›</span>
      </button>
      <details class="manage-row__tools"><summary aria-label="${habit.archived ? 'Reorder or restore' : !habit.active ? 'Reorder or resume' : 'Reorder or pause'} ${escapeHTML(habit.name)}">Manage order and status <span aria-hidden="true">⌄</span></summary>
        <div class="manage-actions" role="group" aria-label="${escapeHTML(habit.name)} management">
          <button type="button" class="manage-action" data-move="${escapeHTML(habit.id)}" data-direction="-1" ${index === 0 ? 'disabled' : ''} aria-label="Move ${escapeHTML(habit.name)} up">↑ <span>Up</span></button>
          <button type="button" class="manage-action" data-move="${escapeHTML(habit.id)}" data-direction="1" ${index === habits.length - 1 ? 'disabled' : ''} aria-label="Move ${escapeHTML(habit.name)} down">↓ <span>Down</span></button>
          ${habit.archived ? `<button type="button" class="manage-action manage-action--restore" data-restore="${escapeHTML(habit.id)}">Restore</button>` : habit.active ? `<button type="button" class="manage-action" data-pause="${escapeHTML(habit.id)}">Pause</button>` : `<button type="button" class="manage-action manage-action--restore" data-restore="${escapeHTML(habit.id)}">Resume</button>`}
        </div>
      </details>`;
    els.manageHabits.appendChild(row);
  });

}
function renderProfileV3() {
  renderProfile();
  const profile = state.profile;
  const metrics = window.HabitMetrics.calculateProfileMetrics(state.habits, state.weeks, new Date());
  els.profileSummary.textContent = profile.name.trim() || 'Habit friend';
  els.profileTotalHearts.textContent = metrics.totalHearts;
  els.profileDailyStreak.textContent = metrics.dailyStreak;
  els.profileWeeksTracked.textContent = metrics.weeksTracked;
  els.profileCompletedGoals.textContent = metrics.completedGoals;
  els.profileGoalsMethod.hidden = metrics.unknownTargetWeeks === 0;
  renderAchievementsPreview();
  const week = weekData(todayWeekKey());
  const mission = week.mission.trim();
  els.profileMission.textContent = mission || 'Give this week one little adventure to look forward to.';
  els.profileMissionRange.textContent = formatMissionRange(todayWeekKey());
  els.profileMissionStatus.textContent = mission ? (week.missionCompleted ? '✓ Mission complete!' : '✦ In progress') : '✦ Your story starts here';
  els.profileMissionStatus.classList.toggle('mission-status--completed', !!mission && week.missionCompleted);
  els.profileMission.parentElement.parentElement.classList.toggle('mission-world-card--complete', !!mission && week.missionCompleted);
}

function renderPastMissions() {
  const present = Object.entries(state.weeks)
    .filter(([weekKey, week]) => weekKey < todayWeekKey() && (week.mission.trim() || week.reflection.trim() || week.missionCompleted))
    .sort(([a], [b]) => b.localeCompare(a));
  const list = els.missionHistory;
  list.replaceChildren();
  if (!present.length) {
    list.innerHTML = '<div class="past-missions-empty"><span aria-hidden="true">✿</span><strong>Your scrapbook is waiting</strong><p>When a week ends, its mission and reflections will appear here.</p></div>';
    return;
  }
  for (const [weekKey, week] of present) {
    const article = document.createElement('article');
    article.className = `past-mission-card${week.missionCompleted ? ' past-mission-card--complete' : ''}`;
    const heading = document.createElement('h3'); heading.textContent = week.mission || 'Untitled mission';
    const range = document.createElement('p'); range.className = 'past-mission-card__date'; range.textContent = formatMissionRange(weekKey);
    const status = document.createElement('p'); status.className = 'mission-status';
    status.textContent = week.missionCompleted ? '✓ Completed' : '✦ Not marked complete';
    if (week.missionCompleted) status.classList.add('mission-status--completed');
    article.append(range, status, heading);
    if (week.reflection.trim()) {
      const reflection = document.createElement('p'); reflection.className = 'past-mission-card__reflection';
      const label = document.createElement('strong'); label.textContent = 'My reflection';
      const content = document.createElement('span'); content.textContent = week.reflection;
      reflection.append(label, content); article.appendChild(reflection);
    }
    const edit = document.createElement('button'); edit.className = 'past-mission-card__edit secondary';
    edit.type = 'button'; edit.textContent = 'View or edit this week ›';
    edit.dataset.openMissionWeek = weekKey;
    edit.setAttribute('aria-label', `View or edit mission for ${formatMissionRange(weekKey)}`);
    article.appendChild(edit);
    list.appendChild(article);
  }
}
// Step 09: all progress displays are projections of saved weeks, not writable counters.
// The Monthly screen is a read-only view: no user data is written by paging
// or opening dates. Its month cursor is independent of Week and Today.
function renderMonthly(now = new Date()) {
  const metrics = window.HabitMetrics;
  const year = monthlyMonth.getFullYear(), month = monthlyMonth.getMonth() + 1;
  const grid = metrics.calendarMonthGrid(state.weeks, year, month);
  const summary = metrics.monthlySummary(state.weeks, year, month);
  els.monthlyCalendarHeading.textContent = monthlyMonth.toLocaleDateString('en-US', {month:'long', year:'numeric'});
  els.monthlyTotalHearts.textContent = summary.totalHearts;
  els.monthlyActiveDays.textContent = summary.activeDays;
  els.monthlyCompletedGoals.textContent = summary.completedGoals;
  els.monthlyLegacyNote.hidden = summary.unknownTargetWeeks === 0;
  els.monthlyCalendar.replaceChildren();
  for (const weekday of ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']) {
    const heading = document.createElement('span');
    heading.className = 'monthly-calendar__weekday'; heading.textContent = weekday;
    els.monthlyCalendar.append(heading);
  }
  const formatter = new Intl.DateTimeFormat('en-US', {weekday:'long',month:'long',day:'numeric',year:'numeric'});
  for (const day of grid.cells) {
    const button = document.createElement('button');
    button.type = 'button';
    const intensity = day.count === 0 ? 0 : Math.min(3, day.count);
    button.className = `monthly-day monthly-level--${intensity}${day.inMonth ? '' : ' monthly-day--outside'}${day.date === key(now) ? ' monthly-day--today' : ''}`;
    button.dataset.date = day.date;
    const label = `${formatter.format(fromKey(day.date))}: ${day.count} ${day.count === 1 ? 'heart' : 'hearts'} recorded`;
    button.setAttribute('aria-label', `${label}. View completed habits.`);
    if (day.date === key(now)) button.setAttribute('aria-current', 'date');
    button.innerHTML = `<span class="monthly-day__number" aria-hidden="true">${day.day}</span><span class="monthly-day__hearts" aria-hidden="true">${day.count ? `♥ ${day.count}` : '♡ 0'}</span>`;
    els.monthlyCalendar.append(button);
  }
}
function changeMonthlyMonth(amount) {
  monthlyMonth = new Date(monthlyMonth.getFullYear(), monthlyMonth.getMonth() + amount, 1, 12);
  renderMonthly();
}
function openMonthlyDay(dateKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || key(fromKey(dateKey)) !== dateKey) return;
  const items = window.HabitMetrics.dateHabitCompletions(state.weeks, dateKey);
  const date = fromKey(dateKey);
  els.monthlyDayTitle.textContent = date.toLocaleDateString('en-US', {weekday:'long', month:'long', day:'numeric', year:'numeric'});
  els.monthlyDaySummary.textContent = `${items.length} ${items.length === 1 ? 'heart' : 'hearts'} earned`;
  els.monthlyDayHabits.replaceChildren();
  if (!items.length) {
    const empty = document.createElement('li');
    empty.className = 'monthly-day-card__empty';
    empty.textContent = 'No check-ins recorded for this date. A fresh page in your story!';
    els.monthlyDayHabits.append(empty);
  }
  for (const item of items) {
    const habit = state.habits.find((candidate) => candidate.id === item.habitId);
    const li = document.createElement('li');
    li.className = 'monthly-day-card__habit';
    const icon = document.createElement('span');
    icon.className = `habit-icon-tile habit-icon-tile--${habit ? habitIconId(habit) : 'leaf'}`;
    icon.innerHTML = habitIconMarkup(habit ? habitIconId(habit) : 'leaf');
    icon.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.textContent = habit ? habit.name : 'Previously deleted habit';
    const heart = document.createElement('strong');
    heart.textContent = '♥ 1'; heart.setAttribute('aria-label','1 recorded heart');
    li.append(icon,name,heart);
    if (habit?.archived) {
      const status = document.createElement('small'); status.textContent = 'Archived'; li.append(status);
    }
    els.monthlyDayHabits.append(li);
  }
  els.monthlyDayDialog.showModal();
}

function renderProgress(now = new Date()) {
  const metrics = window.HabitMetrics;
  const summary = metrics.calculateProfileMetrics(state.habits, state.weeks, now);
  els.progressTotalHearts.textContent = summary.totalHearts;
  els.progressCurrentStreak.textContent = summary.dailyStreak;
  els.progressLongestStreak.textContent = summary.longestStreak;
  els.progressWeeksTracked.textContent = summary.weeksTracked;
  els.progressGoalsCompleted.textContent = summary.completedGoals;
  els.progressLegacyNote.hidden = summary.unknownTargetWeeks === 0;
  renderAchievements();

  const activity = metrics.monthlyActivity(state.weeks, progressMonth.getFullYear(), progressMonth.getMonth() + 1);
  els.progressMonthLabel.textContent = progressMonth.toLocaleDateString('en-US', {month: 'long', year: 'numeric'});
  els.progressNextMonth.disabled = (activity.year > now.getFullYear() ||
    (activity.year === now.getFullYear() && activity.month >= now.getMonth() + 1));
  const cells = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day => `<span class="progress-calendar__weekday" aria-hidden="true">${day}</span>`);
  for (let i = 0; i < activity.offset; i++) cells.push('<span class="progress-calendar__spacer" aria-hidden="true"></span>');
  const dateFormatter = new Intl.DateTimeFormat('en-US', {month: 'long', day: 'numeric', year: 'numeric'});
  for (const day of activity.days) {
    const label = dateFormatter.format(fromKey(day.date));
    const level = day.count === 0 ? 0 : Math.min(day.count, 3);
    cells.push(`<span class="progress-calendar__day progress-level--${level}${day.date === key(now) ? ' progress-calendar__day--today' : ''}" role="img" aria-label="${label}: ${day.count} ${day.count === 1 ? 'completion' : 'completions'}"><span aria-hidden="true">${day.day}</span></span>`);
  }
  els.progressCalendar.innerHTML = cells.join('');

  const knownIds = new Set(state.habits.map(habit => habit.id));
  const missingIds = new Set();
  for (const week of Object.values(state.weeks)) {
    for (const id of Object.keys(week.completions || {})) if (!knownIds.has(id)) missingIds.add(id);
  }
  const habits = [...state.habits.slice().sort((a, b) => a.sortOrder - b.sortOrder),
    ...[...missingIds].sort().map((id) => ({id, name: 'Previously deleted habit', archived: true, deleted: true}))];
  els.progressHabits.replaceChildren();
  if (!habits.length) els.progressHabits.innerHTML = '<p class="progress-empty">Your habit story starts with your first check-in. 🌱</p>';
  for (const habit of habits) {
    const stats = metrics.habitProgressStats(habit.id, state.weeks, todayWeekKey(now));
    const article = document.createElement('article');
    article.className = 'progress-habit';
    const status = habit.deleted ? 'Historical record' : habit.archived ? 'Archived' : !habit.active ? 'Paused' : 'Active';
    const heading = document.createElement('div'); heading.className = 'progress-habit__heading';
    const icon = document.createElement('span'); icon.className = `habit-icon-tile habit-icon-tile--${habit.deleted ? 'leaf' : habitIconId(habit)}`;
    icon.innerHTML = habitIconMarkup(habit.deleted ? 'leaf' : habitIconId(habit)); icon.setAttribute('aria-hidden', 'true');
    const label = document.createElement('div'); label.className = 'progress-habit__name';
    const name = document.createElement('h4'); name.textContent = habit.name;
    const detail = document.createElement('span'); detail.className = 'progress-habit__status'; detail.textContent = status;
    label.append(name, detail); heading.append(icon, label); article.append(heading);
    const summaryRow = document.createElement('div'); summaryRow.className = 'progress-habit__facts';
    const total = document.createElement('span'); total.innerHTML = `<strong>${stats.totalCompletions}</strong><small>Total hearts</small>`;
    const reached = document.createElement('span'); reached.innerHTML = `<strong>${stats.reachedWeeks}</strong><small>Goal weeks reached${stats.knownTargetWeeks ? ` / ${stats.knownTargetWeeks} known` : ''}</small>`;
    const historical = document.createElement('span'); historical.innerHTML = `<strong>${stats.historicalGoalPercent === null ? '—' : `${stats.historicalGoalPercent}%`}</strong><small>Historical target attainment</small>`;
    summaryRow.append(total, reached, historical); article.append(summaryRow);
    const progress = document.createElement('div'); progress.className = 'progress-habit__current';
    const value = stats.currentTarget === null ? 'No verified current-week target' : `${stats.currentCompletions} / ${stats.currentTarget} this week (${stats.currentPercent}%)`;
    const title = document.createElement('p'); title.textContent = value;
    progress.append(title);
    if (stats.currentTarget !== null) {
      const meter = document.createElement('progress'); meter.max = stats.currentTarget; meter.value = Math.min(stats.currentCompletions, stats.currentTarget);
      meter.setAttribute('aria-label', `${habit.name}: ${stats.currentCompletions} of ${stats.currentTarget} this week`);
      progress.append(meter);
      if (stats.currentCompletions > stats.currentTarget) {
        const extra = document.createElement('small'); extra.textContent = `${stats.currentCompletions - stats.currentTarget} extra completions counted in lifetime hearts`; progress.append(extra);
      }
    }
    article.append(progress);
    if (stats.unknownTargetWeeks) {
      const note = document.createElement('p'); note.className = 'progress-method-note';
      note.textContent = `${stats.unknownTargetWeeks} older active ${stats.unknownTargetWeeks === 1 ? 'week has' : 'weeks have'} an unknown original target; no goal success is assumed.`;
      article.append(note);
    }
    els.progressHabits.append(article);
  }

  const series = metrics.weeklyHeartsSeries(state.weeks, progressChartEndWeek, 8);
  const lastWeek = todayWeekKey(now);
  els.progressNewerWeeks.disabled = progressChartEndWeek >= lastWeek;
  els.progressChartRange.textContent = `${formatRange(series[0].week)} – ${formatRange(series[7].week)}`;
  const peak = Math.max(1, ...series.map(entry => entry.hearts));
  els.progressChartPeak.textContent = Math.max(...series.map(entry => entry.hearts));
  els.progressChart.replaceChildren();
  els.progressChartTable.replaceChildren();
  for (const item of series) {
    const range = formatRange(item.week);
    const li = document.createElement('li'); li.className = 'progress-bar-chart__item';
    li.setAttribute('aria-label', `${range}: ${item.hearts} hearts`);
    li.innerHTML = `<span class="progress-bar-chart__number" aria-hidden="true">${item.hearts}</span><span class="progress-bar-chart__track" aria-hidden="true"><span class="progress-bar-chart__fill" style="height: ${Math.max(0, (100 * item.hearts) / peak)}%"></span></span><span class="progress-bar-chart__label" aria-hidden="true">${fromKey(item.week).toLocaleDateString('en-US', {month: 'short', day: 'numeric'})}</span>`;
    els.progressChart.append(li);
    const tr = document.createElement('tr'); const th = document.createElement('th'); th.scope = 'row'; th.textContent = range;
    const td = document.createElement('td'); td.textContent = item.hearts; tr.append(th, td); els.progressChartTable.append(tr);
  }
}
function changeProgressMonth(amount) {
  progressMonth = new Date(progressMonth.getFullYear(), progressMonth.getMonth() + amount, 1, 12);
  renderProgress();
}
function changeProgressChart(amount) {
  const candidate = mondayKey(addDays(fromKey(progressChartEndWeek), amount * 7));
  progressChartEndWeek = candidate > todayWeekKey() ? todayWeekKey() : candidate;
  renderProgress();
}

function render() { const now = new Date(); document.querySelectorAll('.screen').forEach((screen) => { screen.hidden = screen.id !== `screen${state.activeScreen[0].toUpperCase()}${state.activeScreen.slice(1)}`; }); document.querySelectorAll('.nav-item').forEach((button) => { const active = button.dataset.screen === (['missions', 'progress'].includes(state.activeScreen) ? 'profile' : state.activeScreen); button.classList.toggle('nav-item--active', active); if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current'); }); els.pageTitle.textContent = state.activeScreen === 'today' ? now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : state.activeScreen === 'missions' ? 'Past Missions' : state.activeScreen === 'progress' ? 'My Progress' : state.activeScreen[0].toUpperCase() + state.activeScreen.slice(1); const today = currentDayIndex(now); const todayWeek = weekData(todayWeekKey(now)); const todayHabits = activeHabits(); const todayDone = todayHabits.filter((habit) => todayWeek.completions[habit.id][today]).length; els.headerHeartCount.innerHTML = `♥ ${todayDone} / ${todayHabits.length}`; els.headerHeartCount.setAttribute('aria-label', `${todayDone} of ${todayHabits.length} habits completed today`); const theme = themeById(state.profile.theme); state.profile.theme = theme.id; applyTheme(theme.id); renderToday(now); renderWeek(); renderProfileV3(); renderPastMissions(); if (state.activeScreen === 'progress') renderProgress(now); if (state.activeScreen === 'monthly') renderMonthly(now); }

function renderHabitManager() {
  const habits = state.habits.slice().sort((a, b) => a.sortOrder - b.sortOrder);
  if (!habits.length) {
    els.habitManagerList.innerHTML = '<p class="subtle empty-inline">No habits yet. Add your first one below.</p>';
    return;
  }
  els.habitManagerList.innerHTML = habits.map((habit, index) => `<div class="habit-manager-row ${habit.active ? '' : 'habit-manager-row--paused'}"><span class="habit-icon-tile habit-icon-tile--${habitIconId(habit)}">${habitIconMarkup(habitIconId(habit))}</span><div class="habit-manager-copy"><strong>${escapeHTML(habit.name)}</strong><small>${habitGoalLabel(habit)}${habit.archived ? ' · Archived' : habit.active ? '' : ' · Paused'}</small></div><div class="habit-manager-actions"><button type="button" data-manager-edit="${habit.id}">Edit</button>${!habit.active ? `<button type="button" data-restore="${habit.id}">${habit.archived ? 'Restore' : 'Resume'}</button>` : `<button type="button" data-manager-pause="${habit.id}">Pause</button>`}<button type="button" data-manager-move="${habit.id}" data-direction="-1" ${index === 0 ? 'disabled' : ''} aria-label="Move ${escapeHTML(habit.name)} up">↑</button><button type="button" data-manager-move="${habit.id}" data-direction="1" ${index === habits.length - 1 ? 'disabled' : ''} aria-label="Move ${escapeHTML(habit.name)} down">↓</button></div></div>`).join('');
}
function openHabitManager() { renderHabitManager(); els.habitManagerDialog.showModal(); }
function openHabitDialog(habit = null) {
  editingHabitId = habit?.id || null;
  els.habitDialogTitle.textContent = habit ? 'Edit Habit' : 'Create Habit';
  // Set both value and defaultValue so the current habit name is visible
  // even when the installed PWA is restoring a cached form state.
  const name = habit?.name || '';
  const description = habit?.description || '';
  els.habitName.value = name;
  els.habitName.defaultValue = name;
  els.habitDescription.value = description;
  els.habitDescription.defaultValue = description;
  els.habitGoalType.value = habit?.goalType || 'daily';
  els.habitGoalAmount.value = habit?.goalAmount || 3;
  selectedHabitIconId = habit?.icon || '';
  renderHabitIconChoices();
  els.habitDelete.hidden = !habit || habit.archived;
  els.habitPause.hidden = !habit || habit.archived;
  els.habitPause.textContent = habit?.active ? 'Pause habit' : 'Resume habit';
  els.habitPermanentlyDelete.hidden = !habit?.archived;
  updateGoalField();
  els.habitDialog.showModal();
  setTimeout(() => { els.habitName.focus(); els.habitName.select(); }, 30);
}
function renderHabitIconChoices() {
  const chosen = selectedHabitIconId || inferredHabitIcon(els.habitName.value);
  els.habitIconOptions.innerHTML = HABIT_ICONS.map((icon) => `<button type="button" class="habit-icon-choice${icon.id === chosen ? ' habit-icon-choice--selected' : ''}" data-habit-icon="${icon.id}" aria-pressed="${icon.id === chosen}" aria-label="${icon.label} icon${icon.id === chosen ? ', selected' : ''}"><span class="habit-icon-tile habit-icon-tile--${icon.id}">${habitIconMarkup(icon.id)}</span><small>${icon.label}</small></button>`).join('');
  els.habitIconStatus.textContent = `${HABIT_ICONS.find((icon) => icon.id === chosen)?.label || 'Mindfulness'} icon${selectedHabitIconId ? ' selected' : ' suggested automatically'}.`;
}
function updateGoalField() { const daily = els.habitGoalType.value === 'daily'; els.goalAmountField.hidden = daily; if (daily) els.habitGoalAmount.value = 7; }
function saveHabit(event) {
  event.preventDefault();
  const name = els.habitName.value.trim();
  if (!name || storageIssue) return;
  const old = editingHabitId ? state.habits.find((h) => h.id === editingHabitId) : null;
  const habit = normalizeHabit({ ...old, id: old?.id || uid(), name,
    description: els.habitDescription.value.trim(), icon: selectedHabitIconId,
    goalType: els.habitGoalType.value,
    goalAmount: els.habitGoalType.value === 'daily' ? 7 : Number(els.habitGoalAmount.value) || 3,
    active: old?.active !== false, archived: old?.archived === true,
    sortOrder: old?.sortOrder ?? state.habits.length });
  if (old) Object.assign(old, habit); else state.habits.push(habit);
  const week = weekData(todayWeekKey());
  if (habit.active) week.goalTargets[habit.id] = goalSnapshot(habit);
  if (!saveState()) return;
  els.habitDialog.close(); editingHabitId = null; render();
}
// Archive is the default removal: all historical completions and recorded
// target snapshots remain keyed by the same permanent habit ID.
function deleteHabit() {
  if (!editingHabitId || storageIssue) return;
  const habit = state.habits.find((h) => h.id === editingHabitId);
  if (!habit || !confirm(`Archive “${habit.name}”?\n\nIt will leave your active routine and can be restored. All past hearts and goals will remain.`)) return;
  habit.active = false; habit.archived = true;
  if (!saveState()) return;
  els.habitDialog.close(); editingHabitId = null; render();
}
function pauseHabit(id) {
  if (storageIssue) return;
  const habit = state.habits.find((h) => h.id === id);
  if (!habit || habit.archived || !habit.active) return;
  habit.active = false; // A pause is distinct from an archive.
  if (!saveState()) return;
  render();
}
function toggleHabitPauseFromDialog() {
  const habit = state.habits.find((h) => h.id === editingHabitId);
  if (!habit || habit.archived) return;
  if (habit.active) pauseHabit(habit.id); else restoreHabit(habit.id);
  els.habitDialog.close(); editingHabitId = null;
}
function restoreHabit(id) {
  if (storageIssue) return;
  const habit = state.habits.find((h) => h.id === id);
  if (!habit) return;
  habit.active = true; habit.archived = false;
  weekData(todayWeekKey()).goalTargets[habit.id] = goalSnapshot(habit);
  if (saveState()) render();
}
// Explicitly permanent: remove the habit's editable definition, NOT its
// historical completion/goal records. User cannot restore the name, icon,
// routine settings, or position, but lifetime stats remain accurate.
function permanentlyDeleteHabit() {
  const habit = state.habits.find((h) => h.id === editingHabitId);
  if (!habit?.archived || storageIssue) return;
  if (!confirm(`Permanently remove “${habit.name}” from your habit list?\n\nThis CANNOT be undone. Its saved name, icon and settings will be removed, and it cannot be restored. Past hearts and weekly goal records remain in your statistics. Export a backup first if you want a restorable copy.`)) return;
  state.habits = state.habits.filter((h) => h.id !== habit.id);
  if (!saveState()) return;
  els.habitDialog.close(); editingHabitId = null; render();
}

function moveHabit(id, direction) { const habits = state.habits.slice().sort((a, b) => a.sortOrder - b.sortOrder); const index = habits.findIndex((h) => h.id === id); const target = index + direction; if (index < 0 || target < 0 || target >= habits.length) return; [habits[index], habits[target]] = [habits[target], habits[index]]; habits.forEach((h, i) => { h.sortOrder = i; }); saveState(); render(); }
let saveToastTimer = null;
function showSaveToast() {
  clearTimeout(saveToastTimer);
  els.saveMission.classList.remove('text-button--saved');
  els.saveMission.textContent = 'Saved!';
  requestAnimationFrame(() => els.saveMission.classList.add('text-button--saved'));
  els.saveToast.classList.add('save-toast--visible');
  els.saveToast.setAttribute('aria-hidden', 'false');
  saveToastTimer = setTimeout(() => {
    els.saveToast.classList.remove('save-toast--visible');
    els.saveToast.setAttribute('aria-hidden', 'true');
    els.saveMission.classList.remove('text-button--saved');
    els.saveMission.textContent = 'Save mission';
  }, 1600);
}
function saveMissionFields(week) {
  const nextMission = els.missionInput.value.trim();
  // Clearing a mission unchecks it; the reflection is retained. This is a
  // deliberate edit, never a side effect of habit completion.
  if (!nextMission && week.mission && week.missionCompleted && !confirm('Clear this completed mission? The completion mark will be removed, but your reflection will stay.')) return false;
  week.mission = nextMission;
  week.reflection = els.missionReflection.value.trim();
  if (!nextMission) week.missionCompleted = false;
  return true;
}
function saveMission() {
  if (storageIssue) return;
  const week = weekData(currentWeekKey());
  if (!saveMissionFields(week) || !saveState()) return;
  render(); showSaveToast();
}
function toggleMissionCompletion() {
  if (storageIssue) return;
  const week = weekData(currentWeekKey());
  const proposed = els.missionInput.value.trim();
  if (!proposed) return; // No imaginary completed mission.
  if (!saveMissionFields(week)) return;
  week.missionCompleted = !week.missionCompleted;
  awardAfterAction();
}
function exportBackup() { if (!storageIssue) downloadBackupContent(JSON.stringify(state, null, 2), `habit-tracker-v2-${key(new Date())}.json`); }
async function restorePreviousBackup() {
  const previous = localStorage.getItem(ROLLBACK_KEY);
  if (previous === null) { alert('There is no previous backup saved on this device.'); return false; }
  try { return await importBackup({ text: async () => previous }); }
  catch (error) { alert(`The previous backup cannot be restored safely: ${error.message}`); return false; }
}

async function importBackup(file) {
  if (!file) return false;
  const parsed = JSON.parse(await file.text());
  validateStoredData(parsed);
  const incoming = migrate(parsed);
  const hearts = window.HabitMetrics.countTotalHearts(incoming.weeks);
  const message = `Import backup with ${incoming.habits.length} habits, ${Object.keys(incoming.weeks).length} recorded weeks, and ${hearts} hearts?\n\nThis replaces the tracker on this device. A raw copy of the current data will be saved under ${ROLLBACK_KEY} first.`;
  if (!confirm(message)) return false;
  // Preserve *exactly* what was present before replacing the primary key.
  const oldRaw = localStorage.getItem(STORAGE_KEY);
  if (oldRaw !== null) localStorage.setItem(ROLLBACK_KEY, oldRaw);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(incoming));
  state = incoming;
  clearTimeout(achievementToastTimer);
  els.achievementToast.hidden = true;
  lastObservedDay = key(new Date());
  lastTodayWeek = todayWeekKey();
  storageIssue = null;
  ensureCurrentWeekGoals();
  updateAchievements('recognized'); // Import recognizes prior milestones without backdating them.
  saveState();
  showStorageIssue();
  render();
  return true;
}


els.todayHabits.addEventListener('click', (event) => {
  const button = event.target.closest('[data-complete]');
  if (!button) return;
  const habitId = button.dataset.complete;
  const keepFocus = document.activeElement === button;
  const now = new Date();
  toggleCompletion(habitId, currentDayIndex(now), todayWeekKey(now));
  // Replacing the row after an immediate check-in must not strand keyboard users.
  if (keepFocus) [...els.todayHabits.querySelectorAll('[data-complete]')]
    .find((candidate) => candidate.dataset.complete === habitId)?.focus({ preventScroll: true });
});
els.saveMission.addEventListener('click', saveMission); els.toggleMissionCompletion.addEventListener('click', toggleMissionCompletion); els.missionInput.addEventListener('input', () => { els.toggleMissionCompletion.disabled = !els.missionInput.value.trim(); }); els.profileMissionLink.addEventListener('click', () => { state.selectedWeekStart = todayWeekKey(); setScreen('week'); }); els.missionHistory.addEventListener('click', (event) => { const button = event.target.closest('[data-open-mission-week]'); if (!button) return; state.selectedWeekStart = button.dataset.openMissionWeek; setScreen('week'); }); els.habitForm.addEventListener('submit', saveHabit); els.habitGoalType.addEventListener('change', updateGoalField); els.habitDelete.addEventListener('click', deleteHabit); els.habitPause.addEventListener('click', toggleHabitPauseFromDialog); els.habitPermanentlyDelete.addEventListener('click', permanentlyDeleteHabit); els.habitName.addEventListener('input', () => { if (!selectedHabitIconId) renderHabitIconChoices(); }); els.habitIconOptions.addEventListener('click', (event) => { const button = event.target.closest('[data-habit-icon]'); if (!button) return; selectedHabitIconId = button.dataset.habitIcon; renderHabitIconChoices(); const selected = [...els.habitIconOptions.querySelectorAll('button')].find((b) => b.dataset.habitIcon === selectedHabitIconId); selected?.focus(); }); els.profileName.addEventListener('input', () => { state.profile.name = els.profileName.value; els.profileSummary.textContent = state.profile.name.trim() || 'Habit friend'; saveState(); });
els.profileTagline.addEventListener('input', () => { state.profile.tagline = els.profileTagline.value.slice(0, 90); els.profileTaglineDisplay.textContent = state.profile.tagline; saveState(); });
[els.avatarOptions, els.legacyAvatarOptions].forEach((container) => container.addEventListener('click', (event) => {
  const button = event.target.closest('[data-avatar-id]');
  if (button) chooseAvatar(button.dataset.avatarId);
})); els.themeOptions.addEventListener('click', (event) => { const button = event.target.closest('[data-theme-choice]'); if (button) chooseTheme(button.dataset.themeChoice); }); els.manageHabits.addEventListener('click', (event) => {
  const edit = event.target.closest('[data-edit]');
  const move = event.target.closest('[data-move]');
  const restore = event.target.closest('[data-restore]');
  const pause = event.target.closest('[data-pause]');
  if (edit) openHabitDialog(state.habits.find((h) => h.id === edit.dataset.edit));
  else if (move) {
    const id = move.dataset.move, direction = Number(move.dataset.direction);
    moveHabit(id, direction);
    const next = [...els.manageHabits.querySelectorAll('[data-move]')].find((b) => b.dataset.move === id && Number(b.dataset.direction) === direction);
    if (next) { next.closest('details').open = true; next.focus(); }
  } else if (restore) restoreHabit(restore.dataset.restore);
  else if (pause) pauseHabit(pause.dataset.pause);
});
els.habitManagerList.addEventListener('click', (event) => {
  const edit = event.target.closest('[data-manager-edit]');
  const move = event.target.closest('[data-manager-move]');
  const restore = event.target.closest('[data-restore]');
  const pause = event.target.closest('[data-manager-pause]');
  if (edit) { els.habitManagerDialog.close(); openHabitDialog(state.habits.find((h) => h.id === edit.dataset.managerEdit)); }
  else if (move) {
    const id = move.dataset.managerMove, direction = Number(move.dataset.direction);
    moveHabit(id, direction); renderHabitManager();
    [...els.habitManagerList.querySelectorAll('[data-manager-move]')].find((b) => b.dataset.managerMove === id && Number(b.dataset.direction) === direction)?.focus();
  } else if (restore) { restoreHabit(restore.dataset.restore); renderHabitManager(); }
  else if (pause) { pauseHabit(pause.dataset.managerPause); renderHabitManager(); }
});
els.exportBackup.addEventListener('click', exportBackup); $('restoreRollback').addEventListener('click', restorePreviousBackup); els.importBackup.addEventListener('change', () => importBackup(els.importBackup.files[0]).catch((error) => alert(`Could not import backup: ${error.message}`)).finally(() => { els.importBackup.value = ''; }));
$('todayMissionOpen').addEventListener('click', () => { state.selectedWeekStart = todayWeekKey(); setScreen('week'); });
$('weekJumpToToday').addEventListener('click', () => { state.selectedWeekStart = todayWeekKey(); saveState(); render(); });
document.querySelectorAll('[data-screen]').forEach((button) => button.addEventListener('click', () => setScreen(button.dataset.screen))); document.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('click', () => { const action = button.dataset.action; if (action === 'add-habit') openHabitDialog(); if (action === 'open-habit-manager') openHabitManager(); if (action === 'manager-add') { els.habitManagerDialog.close(); openHabitDialog(); } if (action === 'close-modal') els.habitDialog.close(); if (action === 'close-manager') els.habitManagerDialog.close(); if (action === 'open-past-missions') setScreen('missions'); if (action === 'open-progress') setScreen('progress'); if (action === 'open-achievements') { setScreen('progress'); $('achievementsSection').scrollIntoView({behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'}); } if (action === 'close-progress') setScreen('profile'); if (action === 'close-past-missions') setScreen('profile'); if (action === 'prev-week' || action === 'next-week') { state.selectedWeekStart = key(addDays(fromKey(state.selectedWeekStart), action === 'prev-week' ? -7 : 7)); saveState(); render(); } }));
$('monthlyPrev').addEventListener('click', () => changeMonthlyMonth(-1));
$('monthlyNext').addEventListener('click', () => changeMonthlyMonth(1));
els.monthlyCalendar.addEventListener('click', (event) => { const day = event.target.closest('button[data-date]'); if (day) openMonthlyDay(day.dataset.date); });
$('monthlyDayClose').addEventListener('click', () => els.monthlyDayDialog.close());
$('monthlyDayDone').addEventListener('click', () => els.monthlyDayDialog.close());
$('progressPrevMonth').addEventListener('click', () => changeProgressMonth(-1));
$('progressNextMonth').addEventListener('click', () => { if (!$('progressNextMonth').disabled) changeProgressMonth(1); });
$('progressOlderWeeks').addEventListener('click', () => changeProgressChart(-8));
$('progressNewerWeeks').addEventListener('click', () => { if (!$('progressNewerWeeks').disabled) changeProgressChart(8); });
els.habitDialog.addEventListener('click', (event) => { if (event.target === els.habitDialog) els.habitDialog.close(); }); els.habitManagerDialog.addEventListener('click', (event) => { if (event.target === els.habitManagerDialog) els.habitManagerDialog.close(); });
// Retain a byte-for-byte rollback before automatic v2 to v3 migration.
if (pendingMigrationBackup !== null && !storageIssue) {
  try { localStorage.setItem(ROLLBACK_KEY, pendingMigrationBackup); }
  catch (error) { storageIssue = { message: `Could not preserve original v2 data: ${error.message}`, raw: pendingMigrationBackup }; }
}
// The Week tab persists its own selected week. Only a Week tab that was
// following the current calendar week (while inactive) advances automatically.
if (!storageIssue && state.activeScreen !== 'week' && state.selectedWeekStart !== todayWeekKey()) {
  // Legacy behavior followed the current week outside Week; keep a deliberate
  // older selection if one was already chosen. Do not rewrite history.
  if (!state.weeks[state.selectedWeekStart] || state.selectedWeekStart === lastTodayWeek) {
    state.selectedWeekStart = todayWeekKey();
  }
}
if (!storageIssue) { ensureCurrentWeekGoals(); updateAchievements('recognized'); saveState(); }
render();
showStorageIssue();
$('downloadDamagedStorage').addEventListener('click', () => {
  if (storageIssue?.raw != null) downloadBackupContent(storageIssue.raw, `habit-tracker-raw-recovery-${key(new Date())}.txt`);
});
$('recoveryImport').addEventListener('change', (event) => importBackup(event.target.files[0]).catch((error) => alert(`Could not import backup: ${error.message}`)).finally(() => { event.target.value = ''; }));

// Check both local day and local week: the prior implementation only reacted
// to Mondays and failed to refresh Today on Tuesdays-Sundays after midnight.
function syncCalendar() {
  const now = new Date();
  const day = key(now);
  const thisWeek = mondayKey(now);
  if (day === lastObservedDay && thisWeek === lastTodayWeek) return;
  const previousWeek = lastTodayWeek;
  const previousDay = lastObservedDay;
  // Follow the real calendar on month rollover only when the user was
  // viewing the then-current month; never override historical month browsing.
  if (previousDay.slice(0, 7) !== day.slice(0, 7) &&
      `${monthlyMonth.getFullYear()}-${String(monthlyMonth.getMonth() + 1).padStart(2, '0')}` === previousDay.slice(0, 7)) {
    monthlyMonth = new Date(now.getFullYear(), now.getMonth(), 1, 12);
  }
  lastObservedDay = day;
  lastTodayWeek = thisWeek;
  if (storageIssue) return;
  if (thisWeek !== previousWeek && state.activeScreen !== 'week' && state.selectedWeekStart === previousWeek) {
    state.selectedWeekStart = thisWeek;
  }
  ensureCurrentWeekGoals();
  saveState();
  render();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncCalendar(); });
window.addEventListener('focus', syncCalendar);
window.addEventListener('pageshow', syncCalendar); // BFCache / installed PWA resume
// An app left in the foreground must also update without user interaction.
setInterval(syncCalendar, 30000);
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));
