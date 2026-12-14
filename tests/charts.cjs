
const {strict: a} = require('node:assert');
const fs = require('node:fs'), vm = require('node:vm');
const src=fs.readFileSync((process.argv[2] || require('node:path').join(__dirname,'..','Cure.html')),'utf8').replace(/\r\n/g,'\n');
const block=(first,last)=> src.slice(src.indexOf(first),src.indexOf(last, src.indexOf(first)));
const env=vm.createContext({console});
vm.runInContext(`${block('const hm=h=>','const days=()=>')} \n ${block('function chartTicks(', '/* ---------- состояние')} \n const dates = Array.from({length:7},(_,i)=> new Date(2025,0,5+i)); const days=()=>dates; const fmtD=d=>d.toLocaleDateString('ru-RU'); const DN=['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];`,env);
function evaluate(val, key='pulse') {
  env.values=val;
  return vm.runInContext(`M.${key}.v=values;({chart:chart('${key}'),spark:spark(values)})`,env);
}
function marks(svg){return [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map(match=>[+match[1], +match[2]]);}
const pulse=evaluate([85,null,105,null,null,null,null]);
a.equal(marks(pulse.chart).length,2);
a.ok(marks(pulse.chart)[1][1] < marks(pulse.chart)[0][1]);
a.match(pulse.chart, /d="M[\d.]+ [\d.]+ M[\d.]+ [\d.]+"/);
a.match(pulse.chart, /нет записи/);
a.match(pulse.chart, /85 уд\/мин/);
a.match(pulse.spark, /d="M[\d.]+ [\d.]+ M[\d.]+ [\d.]+"/);
for(const [metric, bounds] of Object.entries({pulse:[30,220],sleep:[0, 23.99],steps:[0,100000],water:[0,10]})){
 for(const value of bounds){
   for(const count of [1,7]){
     const values=Array.from({length:7},(_,i)=> i<count?value:null);
     const {chart,spark}=evaluate(values,metric);
     a.equal(marks(chart).length,count);
     a.equal(marks(spark).length,count);
     a.doesNotMatch(chart,/NaN|Infinity|undefined/);
     a.doesNotMatch(spark,/NaN|Infinity|undefined/);
     for(const [,cy] of marks(chart)) a.ok(12<=cy&&cy<=151);
   }
 }
 const empty=evaluate(Array(7).fill(null),metric);
 a.match(empty.chart,/нет измерений/);a.equal(empty.spark,'');
}
const mixed=evaluate([null,70,80,null,85,83,null]);
a.match(mixed.chart, /d="M[\d.]+ [\d.]+ L[\d.]+ [\d.]+ M[\d.]+ [\d.]+ L[\d.]+ [\d.]+"/);
a.equal(vm.runInContext('hm(7.999)',env),'8 ч 0 мин');
a.match(vm.runInContext('M.sleep.ins([6,8,9])',env),/2 из 3/);
console.log('PASS: 4 metrics; dynamic pulse example; gaps and adjacent segments; zero, flat, single and missing values; screen-reader summary; observed sleep denominator.');
