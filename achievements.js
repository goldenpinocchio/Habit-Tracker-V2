/* Pure, dependency-free achievement rules. Historical recognition dates are not
 * backdated: old data has dates of actions, not timestamps of badge awards. */
(function exposeAchievements(root, factory) {
  const metrics = root && root.HabitMetrics ? root.HabitMetrics :
    typeof module === 'object' && module.exports ? require('./metrics.js') : null;
  const api = factory(metrics);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HabitAchievements = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function createAchievements(metrics) {
  if (!metrics) throw new Error('HabitMetrics must be available before achievements.js');
  const DEFINITIONS = Object.freeze([
    { id:'first-step', name:'First Step', description:'Complete your first habit action.' },
    { id:'little-sprout', name:'Little Sprout', description:'Earn 10 lifetime hearts.' },
    { id:'growing-strong', name:'Growing Strong', description:'Earn 50 lifetime hearts.' },
    { id:'heart-collector', name:'Heart Collector', description:'Earn 100 lifetime hearts.' },
    { id:'heart-garden', name:'Heart Garden', description:'Earn 500 lifetime hearts.' },
    { id:'three-day-spark', name:'Three-Day Spark', description:'Record activity on three consecutive calendar days.' },
    { id:'one-week-wonder', name:'One-Week Wonder', description:'Record activity on seven consecutive calendar days.' },
    { id:'goal-getter', name:'Goal Getter', description:'Reach a verified weekly habit goal.' },
    { id:'consistency-star', name:'Consistency Star', description:'Reach a verified weekly habit goal in four consecutive weeks.' },
    { id:'mission-explorer', name:'Mission Explorer', description:'Mark your first weekly mission complete.' },
  ]);
  const knownIds = new Set(DEFINITIONS.map(item => item.id));
  function validDay(day) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    const date = metrics.localDateFromKey(day);
    return metrics.localDateKey(date) === day;
  }
  function normalizeRecords(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([id, record]) =>
      knownIds.has(id) && record && typeof record === 'object' && !Array.isArray(record) &&
      validDay(record.unlockedOn) && ['earned', 'recognized'].includes(record.kind)
    ).map(([id, record]) => [id, {unlockedOn:record.unlockedOn, kind:record.kind}]));
  }
  // A week's verified goal is independent of today's habit settings and is
  // still valid when the habit has since been archived or permanently removed.
  function verifiedGoalWeeks(weeks = {}) {
    const dates = [];
    for (const [weekKey, week] of Object.entries(weeks)) {
      if (!validDay(weekKey) || metrics.mondayKey(metrics.localDateFromKey(weekKey)) !== weekKey) continue;
      const goals = week?.goalTargets || {};
      if (Object.entries(goals).some(([habitId, target]) =>
        metrics.validTarget(target) && metrics.completionCount(week?.completions?.[habitId]) >= target.goalAmount)) dates.push(weekKey);
    }
    return dates.sort();
  }
  function longestGoalWeekRun(weeks = {}) {
    let longest = 0, length = 0, previous = null;
    for (const weekKey of verifiedGoalWeeks(weeks)) {
      length = previous && metrics.localDateKey(metrics.addLocalDays(metrics.localDateFromKey(previous), 7)) === weekKey ? length + 1 : 1;
      longest = Math.max(longest, length);
      previous = weekKey;
    }
    return longest;
  }
  function eligibleIds(weeks = {}) {
    const hearts = metrics.countTotalHearts(weeks);
    const longestDaily = metrics.calculateLongestStreak(weeks);
    const goalWeeks = verifiedGoalWeeks(weeks);
    const missionComplete = Object.values(weeks).some(week =>
      week?.missionCompleted === true && typeof week?.mission === 'string' && week.mission.trim().length > 0);
    return new Set([
      hearts >= 1 && 'first-step', hearts >= 10 && 'little-sprout',
      hearts >= 50 && 'growing-strong', hearts >= 100 && 'heart-collector',
      hearts >= 500 && 'heart-garden', longestDaily >= 3 && 'three-day-spark',
      longestDaily >= 7 && 'one-week-wonder', goalWeeks.length >= 1 && 'goal-getter',
      longestGoalWeekRun(weeks) >= 4 && 'consistency-star', missionComplete && 'mission-explorer',
    ].filter(Boolean));
  }
  // Existing records are durable even if a completion is later undone.
  // Use kind='recognized' on migration/import and 'earned' for live actions.
  function reconcile(weeks, existing, today, kind = 'recognized') {
    if (!validDay(today) || !['earned','recognized'].includes(kind)) throw new TypeError('A valid recognition date and kind are required');
    const records = normalizeRecords(existing);
    const newlyUnlocked = [];
    const eligible = eligibleIds(weeks);
    for (const badge of DEFINITIONS) {
      if (eligible.has(badge.id) && !records[badge.id]) {
        records[badge.id] = {unlockedOn:today, kind};
        newlyUnlocked.push(badge.id);
      }
    }
    return {records, newlyUnlocked};
  }
  return {DEFINITIONS, normalizeRecords, verifiedGoalWeeks, longestGoalWeekRun, eligibleIds, reconcile, validDay};
}));
