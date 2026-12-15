/* Convert the selected Apple Health records into the daily units used by Cure. */
(() => {
  'use strict';

  const stepType = 'HKQuantityTypeIdentifierStepCount';
  const pulseType = 'HKQuantityTypeIdentifierRestingHeartRate';
  const sleepType = 'HKCategoryTypeIdentifierSleepAnalysis';
  const waterType = 'HKQuantityTypeIdentifierDietaryWater';
  const types = new Set([stepType, pulseType, sleepType, waterType]);
  const asleep = new Set(['Asleep', 'AsleepUnspecified', 'AsleepCore', 'AsleepDeep', 'AsleepREM']
    .map(value => 'HKCategoryValueSleepAnalysis' + value));
  const daySeconds = 86400;
  const nightBreak = 2 * 3600;
  const litresPerUnit = new Map([
    ['l', 1], ['ml', 0.001], ['fl_oz_us', 0.0295735295625], ['fl oz (us)', 0.0295735295625]
  ]);

  // Keep the recorded calendar date even when the browser is in another timezone.
  // Epoch seconds account for offset changes during overnight sleep.
  function stamp(text) {
    const match = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)(?:\.\d+)?\s*(Z|([+-])(\d\d):?(\d\d))$/.exec(text);
    if (!match) return null;
    const [, year, month, day, hour, minute, second, zone, sign, zoneHours, zoneMinutes] = match;
    if (+year < 2000 || +month < 1 || +month > 12 || +day < 1 || +day > 31 ||
        +hour > 23 || +minute > 59 || +second > 59) return null;
    const midnight = Date.UTC(+year, +month - 1, +day);
    if (new Date(midnight).getUTCDate() !== +day) return null;
    const offset = zone === 'Z' ? 0 : (+zoneHours * 60 + +zoneMinutes) * (sign === '-' ? -1 : 1);
    if (+zoneMinutes > 59 || Math.abs(offset) > 14 * 60) return null;
    const dayKey = text.slice(0, 10);
    return {dayKey, midnight: midnight / 1000,
      epoch: midnight / 1000 + +hour * 3600 + +minute * 60 + +second - offset * 60};
  }

  function sourceRank(name, device) {
    const description = name + ' ' + (device || '');
    if (/apple\s*watch|watch\d+[,\d]|(?:^|\s)watch\b|часы\s*apple/i.test(description)) return 2;
    if (/iphone/i.test(description)) return 1;
    return 0;
  }

  // Most files contain long runs of adjoining sleep stages. Fold them as they arrive,
  // including out-of-order samples, so memory tracks genuinely separate sleep spans.
  function addSleepInterval(intervals, next) {
    let low = 0, high = intervals.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (intervals[middle].end < next.start) low = middle + 1;
      else high = middle;
    }
    let after = low;
    while (after < intervals.length && intervals[after].start <= next.end) {
      const previous = intervals[after++];
      next.start = Math.min(next.start, previous.start);
      if (previous.end > next.end) {
        next.end = previous.end;
        next.wakeDay = previous.wakeDay;
      }
    }
    intervals.splice(low, after - low, next);
  }

  function create() {
    const days = new Map();
    const sleepBuckets = new Map();
    const now = Math.floor(Date.now() / 1000);
    let skippedRecords = 0;

    function dayTotals(key) {
      if (!days.has(key)) days.set(key, {});
      return days.get(key);
    }

    function addSteps(day, record, start, end, value) {
      const name = record.sourceName || '';
      const rank = sourceRank(name, record.device);
      if (!day.steps || rank > day.steps.rank) day.steps = {rank, sources: new Map()};
      if (rank < day.steps.rank) return;
      const sources = day.steps.sources;
      if (!sources.has(name)) sources.set(name, {sum: 0, seen: new Set()});
      const source = sources.get(name);
      // A numeric key stores (start second, duration, count) exactly below 2^53.
      // Avoid retaining a date string or an object for each of millions of samples.
      const secondWithinWindow = start.epoch - start.midnight + 14 * 3600;
      const key = (secondWithinWindow * (daySeconds + 1) + end.epoch - start.epoch) * 100001 + value;
      if (!source.seen.has(key)) {
        source.seen.add(key);
        source.sum += value;
      }
    }

    function add(record) {
      if (!types.has(record.type)) return;
      if (record.type === sleepType && !asleep.has(record.value)) return;
      const start = stamp(record.startDate);
      const end = record.endDate ? stamp(record.endDate) : start;
      if (!start || !end || end.epoch < start.epoch || end.epoch - start.epoch > daySeconds || start.epoch > now) {
        skippedRecords++;
        return;
      }
      if (record.type === sleepType) {
        if (start.epoch === end.epoch || end.epoch > now) { skippedRecords++; return; }
        const bucket = Math.floor(start.epoch / daySeconds);
        if (!sleepBuckets.has(bucket)) sleepBuckets.set(bucket, []);
        addSleepInterval(sleepBuckets.get(bucket), {start: start.epoch, end: end.epoch, wakeDay: end.dayKey});
        return;
      }

      if (typeof record.value !== 'string' || !record.value.trim()) { skippedRecords++; return; }
      const value = Number(record.value);
      if (!Number.isFinite(value) || value < 0) { skippedRecords++; return; }
      const unit = (record.unit || '').toLowerCase();
      if (record.type === stepType) {
        if (unit !== 'count' || !Number.isInteger(value) || value > 100000) { skippedRecords++; return; }
        addSteps(dayTotals(start.dayKey), record, start, end, value);
        return;
      }

      const pulse = record.type === pulseType;
      const amount = pulse ? value : value * litresPerUnit.get(unit);
      if (pulse && (!['count/min', 'bpm'].includes(unit) || amount < 30 || amount > 220) ||
          !pulse && (!Number.isFinite(amount) || amount > 10)) { skippedRecords++; return; }
      const day = dayTotals(start.dayKey);
      const key = pulse ? 'pulse' : 'water';
      const series = day[key] ??= {sum: 0, seen: new Set()};
      const identity = [start.epoch, end.epoch, amount].join('/');
      if (!series.seen.has(identity)) {
        series.sum += amount;
        series.seen.add(identity);
      }
    }

    function finish() {
      let session = null;
      function recordNight() {
        if (session) {
          const day = dayTotals(session.wakeDay);
          day.sleep = (day.sleep || 0) + session.seconds;
        }
      }
      for (const bucket of [...sleepBuckets.keys()].sort((a,b) => a - b)) {
        for (const interval of sleepBuckets.get(bucket)) {
          if (!session || interval.start - session.end > nightBreak ||
              interval.start >= session.end && interval.end - session.start > daySeconds) {
            recordNight();
            session = {...interval, seconds: interval.end - interval.start};
          } else if (interval.end > session.end) {
            // Count only actual sleep. Awake gaps can connect stages into the same night.
            session.seconds += interval.end - Math.max(session.end, interval.start);
            session.end = interval.end;
            session.wakeDay = interval.wakeDay;
          }
        }
      }
      recordNight();
      sleepBuckets.clear();

      const rows = [];
      for (const key of [...days.keys()].sort()) {
        const day = days.get(key);
        const [year, month, date] = key.split('-').map(Number);
        const row = {date: new Date(year, month - 1, date)};
        if (day.steps) {
          // Pick one device per day to avoid counting simultaneous watch/phone steps twice.
          // Within the same device class use the greatest daily total.
          let best = 0;
          for (const source of day.steps.sources.values()) best = Math.max(best, source.sum);
          if (best <= 100000) row.steps = best;
          else skippedRecords++;
        }
        if (day.pulse) row.pulse = Math.round(day.pulse.sum / day.pulse.seen.size);
        if (day.water && day.water.sum <= 10 + 1e-9) row.water = Math.round(day.water.sum * 100) / 100;
        else if (day.water) skippedRecords++;
        if (day.sleep > 0 && day.sleep <= daySeconds) row.sleep = Math.round(day.sleep / 3600 * 100) / 100;
        else if (day.sleep) skippedRecords++;
        if (Object.keys(row).length > 1) rows.push(row);
      }
      days.clear();
      return {rows, skippedRecords};
    }

    return {add, finish};
  }

  window.CureAppleMetrics = {types, create};
})();
