// Пересчёт ориентиров в карточке «Сон в будни и выходные». Требуется Node.js 18+.
// node nhanes-sleep.mjs [путь-к-SLQ_J.xpt]
// Кодбук: https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/SLQ_J.htm
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const url = 'https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/SLQ_J.xpt';
const expectedHash = '5486e1c51d56a959c94106d131a11b2e58bdec8ff30917ad7748917c6fa09f3a';

async function download() {
  const response = await fetch(url);
  if (!response.ok) throw new Error('CDC: HTTP ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}

const xpt = process.argv[2] ? await readFile(process.argv[2]) : await download();
if (createHash('sha256').update(xpt).digest('hex') !== expectedHash) {
  throw new Error('Файл отличается от исходного SLQ_J.xpt. Проверьте цикл NHANES и кодбук.');
}

// Формат SAS XPORT v5. Контрольная сумма фиксирует версию и схему файла.
// По NAMESTR для SLQ_J ширина строки 76 байт, SLD012 начинается с 18, SLD013 с 36.
const firstObservation = 2320;
const rowSize = 76;
const observations = Math.floor((xpt.length - firstObservation) / rowSize);

function sasNumber(offset) {
  // В XPORT здесь восемь байт IBM hexadecimal floating point. Точка кодирует пропуск.
  if (xpt[offset] === 0x2e && xpt.subarray(offset + 1, offset + 8).every(b => b === 0)) return NaN;
  let fraction = 0;
  for (let i = 7; i >= 1; i--) fraction = (fraction + xpt[offset + i]) / 256;
  const exponent = (xpt[offset] & 127) - 64;
  const sign = xpt[offset] & 128 ? -1 : 1;
  return sign * fraction * 16 ** exponent;
}

function exactHours(hours) {
  // В исследовании 2 и 14 обозначают интервалы с открытым краем.
  return hours >= 3 && hours <= 13.5;
}

let participants = 0;
let weekdaySumHours = 0;
let weekendSumHours = 0;
for (let i = 0; i < observations; i++) {
  const row = firstObservation + rowSize * i;
  const weekday = sasNumber(row + 18);
  const weekend = sasNumber(row + 36);
  if (!exactHours(weekday) || !exactHours(weekend)) continue;
  participants++;
  weekdaySumHours += weekday;
  weekendSumHours += weekend;
}

console.log(JSON.stringify({
  source: url, observations, participants, excluded: observations - participants,
  weekdaySumHours, weekendSumHours,
  weekdayMeanHours: weekdaySumHours / participants,
  weekendMeanHours: weekendSumHours / participants
}, null, 2));
