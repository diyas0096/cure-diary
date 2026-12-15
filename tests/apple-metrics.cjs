const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const win = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'apple-metrics.js'), 'utf8'), {window: win});
const metrics = win.CureAppleMetrics;
const dayKey = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');
const stamp = (date, time, offset = '+0500') => date + ' ' + time + ':00 ' + offset;
const step = 'HKQuantityTypeIdentifierStepCount';
const rest = 'HKQuantityTypeIdentifierRestingHeartRate';
const water = 'HKQuantityTypeIdentifierDietaryWater';
const sleep = 'HKCategoryTypeIdentifierSleepAnalysis';
function sample(type, value, unit, startDate, endDate = startDate, sourceName = 'Watch') {
  return {type, value: String(value), unit, startDate, endDate, sourceName};
}
function stage(state, start, end) { return sample(sleep, 'HKCategoryValueSleepAnalysis' + state, '', start, end); }
function aggregate(records) {
  const instance = metrics.create();
  records.forEach(row => instance.add(row));
  const {rows, skippedRecords} = instance.finish();
  return {days: Object.fromEntries(Array.from(rows, ({date, ...values}) => [dayKey(date), values])), skippedRecords};
}

const day = '2024-02-29';
const at = time => stamp(day, time);
const morning = at('08:00');
const steps = [
  sample(step, 700, 'count', morning, at('09:00'), 'iPhone'),
  sample(step, 40, 'count', morning, at('08:05'), 'Watch A'),
  sample(step, 100, 'count', at('08:05'), at('08:15'), 'Watch A'),
  sample(step, 40, 'count', morning, at('08:05'), 'Watch A'), // repeated non-adjacent sample
  sample(step, 120, 'count', at('08:10'), at('08:40'), 'Watch B'),
  sample(step, 4000, 'count', morning, at('09:00'), 'Manual entry')
];
const extra = [
  sample(water, 250, 'mL', morning), sample(water, 0.25, 'L', morning),
  sample(water, 0.5, 'L', at('12:00')), sample(water, 10, 'fl_oz_us', at('14:00')),
  sample(rest, 60, 'count/min', morning), sample(rest, 80, 'count/min', at('20:00')),
  sample(rest, 60, 'count/min', morning),
  sample('HKQuantityTypeIdentifierHeartRate', 130, 'count/min', morning)
];
const expected = {steps: 140, pulse: 70, water: 1.05};
assert.deepEqual(aggregate([...steps, ...extra]).days, {'2024-2-29': expected});
assert.deepEqual(aggregate([...steps].reverse()).days, {'2024-2-29': {steps: 140}});
assert.equal(aggregate(steps).skippedRecords, 0);

const late = stamp('2023-12-31', '22:00'), beforeMidnight = stamp('2023-12-31', '23:40');
const jan = t => stamp('2024-01-01', t);
const nights = [
  stage('InBed', late, jan('08:00')), stage('Awake', beforeMidnight, jan('00:10')),
  stage('AsleepCore', late, beforeMidnight), stage('AsleepREM', jan('00:10'), jan('04:10')),
  stage('AsleepDeep', jan('04:10'), jan('06:40')),
  stage('Asleep', jan('00:30'), jan('06:40')), // overlapping secondary source
  stage('AsleepUnspecified', jan('13:00'), jan('13:30')) // nap, same waking date
];
// 1h40m + 4h + 2h30m + 30m, without the gap at midnight.
assert.deepEqual(aggregate(nights).days, {'2024-1-1': {sleep: 8.67}});
assert.deepEqual(aggregate([...nights].reverse()).days, {'2024-1-1': {sleep: 8.67}});
assert.deepEqual(aggregate([stage('InBed', late, jan('08:00'))]).days, {});

const spring = stage('Asleep', stamp('2024-03-31','01:00','+0100'), stamp('2024-03-31','04:00','+0200'));
const autumn = stage('Asleep', stamp('2024-10-27','01:00','+0200'), stamp('2024-10-27','04:00','+0100'));
const pacific = stamp('2024-01-01','00:01','+1400');
const pacificEnd = stamp('2024-01-01','10:01','+1400');
assert.deepEqual(aggregate([spring, autumn, sample(rest,71,'bpm',pacific), stage('Asleep',pacific,pacificEnd)]).days,
  {'2024-1-1': {pulse:71,sleep:10}, '2024-3-31': {sleep:2}, '2024-10-27': {sleep:4}});

const unknown = [
  sample(rest, 300, 'count/min', morning), sample(water,-1,'L',morning),
  sample(water,10,'oz',morning), sample(step,11,'count',stamp('2023-02-29','10:00')),
  sample(water,1,'L',stamp('2024-01-01','24:00')), stage('Asleep',jan('10:00'),jan('07:00')),
  sample(step,'ten','count',morning), sample(rest,65,'count/min',stamp('2024-01-01','00:00','+0169'))
];
assert.deepEqual(aggregate(unknown), {days:{},skippedRecords:unknown.length});
assert.deepEqual(aggregate([sample(step,0,'count',morning),sample(water,0,'mL',morning)]).days, {'2024-2-29':{steps:0,water:0}});
const badDay = [sample(water,7,'L',morning),sample(water,8,'L',at('09:15')), sample(rest,65,'count/min',morning)];
assert.deepEqual(aggregate(badDay), {days:{'2024-2-29':{pulse:65}},skippedRecords:1});
console.log('PASS Apple Health daily metrics: source priority, duplicates, units, sleep stages/overlap, wake date, DST, calendar validation and limits.');
