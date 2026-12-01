/* Local-calendar helpers and pure habit metrics. No dependencies or browser storage. */
(function exposeProfileMetrics(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HabitMetrics = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function createProfileMetrics() {
  function localDateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  // Noon avoids time zones where a DST change happens close to local midnight.
  // setDate uses calendar arithmetic, not 24-hour / millisecond arithmetic.
  function localDateFromKey(value) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day, 12);
  }

  function addLocalDays(date, amount) {
    const result = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    result.setDate(result.getDate() + amount);
    return result;
  }

  function mondayKey(date) {
    const weekday = date.getDay() || 7;
    return localDateKey(addLocalDays(date, 1 - weekday));
  }

  function completionCount(values) {
    return Array.isArray(values) ? values.filter((done) => done === true || done === 1 || done === 2).length : 0;
  }

  function countTotalHearts(weeks = {}) {
    return Object.values(weeks).reduce((total, week) => total +
      Object.values(week?.completions || {}).reduce((sum, values) => sum + completionCount(values), 0), 0);
  }

  // A tracked week must contain at least one recorded habit completion.
  // Empty weeks created by navigation or saved missions alone are not activity.
  function countWeeksTracked(weeks = {}) {
    return Object.values(weeks).reduce((total, week) => total +
      (Object.values(week?.completions || {}).some((values) => completionCount(values) > 0) ? 1 : 0), 0);
  }

  function validTarget(target) {
    return target && typeof target === 'object' && !Array.isArray(target) &&
      (target.goalType === 'daily' || target.goalType === 'weekly') &&
      Number.isInteger(target.goalAmount) && target.goalAmount >= 1 && target.goalAmount <= 7 &&
      (target.goalType !== 'daily' || target.goalAmount === 7);
  }

  // Only recorded historical target snapshots can support a completed-goal
  // claim. Existing v2/v3 weeks without them are UNKNOWN, not zero-target weeks.
  // The habits argument is retained for compatibility with callers/tests.
  function countCompletedGoals(habits = [], weeks = {}) {
    return Object.values(weeks).reduce((total, week) => {
      return total + Object.entries(week?.goalTargets || {}).reduce((sum, [id, target]) => {
        if (!validTarget(target)) return sum;
        return sum + (completionCount(week?.completions?.[id]) >= target.goalAmount ? 1 : 0);
      }, 0);
    }, 0);
  }

  // A legacy week may have hearts but no saved goal target for that habit.
  // Count these weeks separately so the UI can disclose that confirmed goal
  // completions may understate historical achievements.
  function countWeeksWithUnknownTargets(weeks = {}) {
    return Object.values(weeks).reduce((total, week) => total + (
      Object.entries(week?.completions || {}).some(([id, values]) =>
        completionCount(values) > 0 && !validTarget(week?.goalTargets?.[id])) ? 1 : 0
    ), 0);
  }

  function completedDateKeys(weeks = {}) {
    const dates = new Set();
    Object.entries(weeks).forEach(([weekKey, week]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(weekKey)) return;
      const monday = localDateFromKey(weekKey);
      Object.values(week?.completions || {}).forEach((values) => {
        if (!Array.isArray(values)) return;
        values.slice(0, 7).forEach((done, index) => {
          if (done) dates.add(localDateKey(addLocalDays(monday, index)));
        });
      });
    });
    return dates;
  }

  function calculateDailyStreak(weeks = {}, now = new Date()) {
    const completedDates = completedDateKeys(weeks);
    let cursor = addLocalDays(now, 0);
    if (!completedDates.has(localDateKey(cursor))) cursor = addLocalDays(cursor, -1);
    if (!completedDates.has(localDateKey(cursor))) return 0;
    let streak = 0;
    while (completedDates.has(localDateKey(cursor))) {
      streak += 1;
      cursor = addLocalDays(cursor, -1);
    }
    return streak;
  }

  // All dashboard computations are pure and derived from the per-week records.
  // Completion records survive archiving and permanent removal of a habit.
  function dailyCompletionCounts(weeks = {}) {
    const counts = {};
    Object.entries(weeks).forEach(([weekKey, week]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(weekKey)) return;
      const monday = localDateFromKey(weekKey);
      if (localDateKey(monday) !== weekKey) return;
      for (const values of Object.values(week?.completions || {})) {
        if (!Array.isArray(values)) continue;
        values.slice(0, 7).forEach((done, i) => {
          if (done === true || done === 1 || done === 2) {
            const day = localDateKey(addLocalDays(monday, i));
            counts[day] = (counts[day] || 0) + 1;
          }
        });
      }
    });
    return counts;
  }

  function calculateLongestStreak(weeks = {}) {
    const dates = Object.keys(dailyCompletionCounts(weeks)).sort();
    let longest = 0;
    let current = 0;
    let previous = null;
    for (const date of dates) {
      current = previous && localDateKey(addLocalDays(localDateFromKey(previous), 1)) === date ? current + 1 : 1;
      longest = Math.max(longest, current);
      previous = date;
    }
    return longest;
  }

  // month is 1–12; weekday offset is Monday-first (Mon=0, Sun=6).
  function monthlyActivity(weeks = {}, year, month) {
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
      throw new RangeError('Valid year and month (1–12) required.');
    }
    const counts = dailyCompletionCounts(weeks);
    const first = new Date(year, month - 1, 1, 12);
    const daysInMonth = new Date(year, month, 0, 12).getDate();
    const days = Array.from({length: daysInMonth}, (_, i) => {
      const date = localDateKey(new Date(year, month - 1, i + 1, 12));
      return {date, day: i + 1, count: counts[date] || 0};
    });
    return {year, month, offset: (first.getDay() + 6) % 7,
      days, maxCount: days.reduce((max, day) => Math.max(max, day.count), 0)};
  }

  // The full month grid is always six Monday-start rows. Adjacent-month
  // dates are real calendar dates, not filler values, so their hearts remain
  // accurate even when a week crosses a month boundary.
  function calendarMonthGrid(weeks = {}, year, month) {
    const activity = monthlyActivity(weeks, year, month);
    const first = new Date(year, month - 1, 1, 12);
    const start = addLocalDays(first, -activity.offset);
    const counts = dailyCompletionCounts(weeks);
    return {
      ...activity,
      cells: Array.from({length: 42}, (_, index) => {
        const date = addLocalDays(start, index);
        const dateKey = localDateKey(date);
        return {date: dateKey, day: date.getDate(), count: counts[dateKey] || 0,
          inMonth: date.getFullYear() === year && date.getMonth() + 1 === month};
      }),
    };
  }

  // Weekly goals are attributed to the month in which that Monday-start week
  // BEGINS. A week therefore belongs to exactly one month's summary.
  // Only explicit historical target snapshots may prove that a goal was met.
  function monthlySummary(weeks = {}, year, month) {
    const activity = monthlyActivity(weeks, year, month);
    const totalHearts = activity.days.reduce((sum, day) => sum + day.count, 0);
    const activeDays = activity.days.filter((day) => day.count > 0).length;
    const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`;
    const monthWeeks = Object.fromEntries(Object.entries(weeks).filter(([weekKey]) =>
      weekKey.startsWith(monthPrefix) && /^\d{4}-\d{2}-\d{2}$/.test(weekKey) &&
      mondayKey(localDateFromKey(weekKey)) === weekKey));
    return {totalHearts, activeDays, completedGoals: countCompletedGoals([], monthWeeks),
      unknownTargetWeeks: countWeeksWithUnknownTargets(monthWeeks)};
  }

  // Read-only detail for a single local date, including archived/removed IDs.
  // The UI resolves names from known habit definitions; no completion is added.
  function dateHabitCompletions(weeks = {}, dateKey) {
    if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return [];
    const date = localDateFromKey(dateKey);
    if (localDateKey(date) !== dateKey) return [];
    const week = weeks[mondayKey(date)];
    const index = (date.getDay() + 6) % 7;
    return Object.entries(week?.completions || {})
      .filter(([, values]) => Array.isArray(values) && [true, 1, 2].includes(values[index]))
      .map(([id]) => ({habitId:id, count:1}));
  }

  // Eight consecutive Monday-start weeks, oldest to newest. Never fill with demo values.
  function weeklyHeartsSeries(weeks = {}, endWeek, length = 8) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endWeek)) throw new TypeError('A calendar week key is required.');
    if (!Number.isInteger(length) || length < 1 || length > 52) throw new RangeError('Length must be 1–52 weeks.');
    const monday = localDateFromKey(endWeek);
    if (mondayKey(monday) !== endWeek) throw new RangeError('End week must start on Monday.');
    return Array.from({length}, (_, i) => {
      const week = mondayKey(addLocalDays(monday, 7 * (i - length + 1)));
      const hearts = Object.values(weeks[week]?.completions || {}).reduce((sum, values) => sum + completionCount(values), 0);
      return {week, hearts};
    });
  }

  function habitProgressStats(habitId, weeks = {}, currentWeek = mondayKey(new Date())) {
    let totalCompletions = 0;
    let reachedWeeks = 0;
    let knownTargetWeeks = 0;
    let unknownTargetWeeks = 0;
    let earnedTowardKnownGoals = 0;
    let totalKnownTargets = 0;
    for (const week of Object.values(weeks)) {
      const completed = completionCount(week?.completions?.[habitId]);
      totalCompletions += completed;
      const target = week?.goalTargets?.[habitId];
      if (validTarget(target)) {
        knownTargetWeeks++;
        totalKnownTargets += target.goalAmount;
        earnedTowardKnownGoals += Math.min(completed, target.goalAmount);
        if (completed >= target.goalAmount) reachedWeeks++;
      } else if (completed > 0) unknownTargetWeeks++;
    }
    const current = weeks[currentWeek];
    const currentCompletions = completionCount(current?.completions?.[habitId]);
    const goal = current?.goalTargets?.[habitId];
    const currentTarget = validTarget(goal) ? goal.goalAmount : null;
    return {totalCompletions, reachedWeeks, knownTargetWeeks, unknownTargetWeeks,
      historicalGoalPercent: totalKnownTargets ? Math.round(100 * earnedTowardKnownGoals / totalKnownTargets) : null,
      currentCompletions, currentTarget,
      currentPercent: currentTarget === null ? null : Math.round(100 * currentCompletions / currentTarget)};
  }

  function calculateProfileMetrics(habits = [], weeks = {}, now = new Date()) {
    return {
      totalHearts: countTotalHearts(weeks),
      dailyStreak: calculateDailyStreak(weeks, now),
      longestStreak: calculateLongestStreak(weeks),
      weeksTracked: countWeeksTracked(weeks),
      completedGoals: countCompletedGoals(habits, weeks),
      unknownTargetWeeks: countWeeksWithUnknownTargets(weeks),
    };
  }

  return {
    localDateKey, localDateFromKey, addLocalDays, mondayKey,
    calculateProfileMetrics, countTotalHearts, countCompletedGoals,
    countWeeksTracked, countWeeksWithUnknownTargets,
    calculateDailyStreak, calculateLongestStreak, dailyCompletionCounts, monthlyActivity,
    weeklyHeartsSeries, habitProgressStats, validTarget, completionCount,
    calendarMonthGrid, monthlySummary, dateHabitCompletions,
  };
}));
