// Run with --large to exercise a 610+ MiB export while using synthetic records only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {performance} = require('node:perf_hooks');

const type = 'HKQuantityTypeIdentifierRestingHeartRate';
const window = {
  CureAppleMetrics: {
    types: new Set([type]),
    create() {
      const records = [];
      return {add(record) { records.push(record); }, finish() { return {rows: records}; }};
    }
  }
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'apple-health.js'), 'utf8'), {
  window, setTimeout, DOMException, TextDecoder, performance
});
const {read} = window.CureAppleHealth;
const rec = '<Record type="' + type + '" value="62" ignored="skip" sourceName="Часы &amp; браслет 🌙" device=\'case > x\'/>';
const documentType = '<!DOCTYPE HealthData [ <!-- ]> ignored --> <!ELEMENT HealthData (Record*)> <!ATTLIST Record type CDATA #REQUIRED> ]>';
const contents = '<?xml version="1.0" encoding="utf-8"?>\n' + documentType + '\n<HealthData>' +
  '<!--' + rec + '--><![CDATA[' + rec + ']]><?ignored value?>' +
  '<Correlation>' + rec + '</Correlation><Record type="unrelated"><MetadataEntry key="test" value="x > y"/></Record>' +
  rec + '</HealthData>';
const file = (parts) => new Blob(parts, {type:'application/xml'});
const chunkBytes = 512 * 1024;

async function checkReader() {
  const check = async (input) => {
    const {rows} = await read(input);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].value, '62');
    assert.equal(rows[0].sourceName, 'Часы & браслет 🌙');
    assert.equal(rows[0].device, 'case > x');
    assert.equal(rows[0].ignored, undefined);
  };
  await check(file([contents]));
  await check(file([new Uint8Array([0xff,0xfe]), Buffer.from(contents, 'utf16le')]));
  // Offset real parser chunk boundaries into tag names, delimiters, attributes and UTF-8 characters.
  const bytes = Buffer.from(contents);
  for (const text of ['<?xml', '<!DOCTYPE', ']>', '<!--<Record', '<![CDATA[', ']]>', '?>', '🌙','</HealthData>']) {
    const index = bytes.indexOf(Buffer.from(text));
    if (index < 0) continue;
    for (let delta = 0; delta <= Buffer.byteLength(text); delta++) {
      const length = chunkBytes-index-delta;
      await check(file([' '.repeat(length),bytes]));
    }
  }
  for (const [xml, pattern] of [
    ['<ClinicalDocument/>',/export_cda/],['<cda:ClinicalDocument xmlns:cda="urn:example"/>',/export_cda/],
    ['<gpx/>', /GPX/], ['<random/>', /HealthData/], ['PK\x03\x04',/ZIP/], ['', /пустой/],
    ['<HealthData>'+rec,/XML/], ['<HealthData/>'+rec,/XML/], ['<HealthData>'+rec+'</Wrong>',/XML/],
    ['<HealthData><!-- missing close',/XML/], ['<HealthData><![CDATA[missing close',/XML/],
    ['<HealthData><Record type="'+type+'" value="bad></HealthData>',/XML/],
    ['not xml<HealthData/>',/XML/], ['<HealthData/> trailing garbage',/XML/]
  ]) { await assert.rejects(read(file([xml])),pattern); }
  assert.equal((await read(file(['<HealthData/>']))).rows.length,0);
  const co = new AbortController();
  const cancelled = read(file(['<HealthData>', ' '.repeat(chunkBytes*2),'</HealthData>']),{
    signal:co.signal, onProgress(pct){ if (pct>0) co.abort(); }
  });
  await assert.rejects(cancelled,{name:'AbortError'});
  console.log('PASS Apple XML streaming, boundaries, Unicode, mixed quotes, nested duplicates, DTD/comments, wrong files, truncation, cancellation');
}

async function checkLarge() {
  const unknown = '<Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Synthetic" unit="count/min" value="70" startDate="2024-11-11 10:00:00 +0500"/>\n';
  const block = new Blob([unknown.repeat(Math.ceil(1024 * 1024/unknown.length))]);
  const input = file(['<HealthData>\n', ...Array(610).fill(block), rec, '</HealthData>']);
  const progress = [], began = performance.now();
  const {rows} = await read(input, {onProgress: p=>progress.push(p)});
  assert.equal(rows.length,1);
  assert.equal(progress[0],0);
  assert.equal(progress.at(-1),100);
  assert(progress.every((p,i)=>!i||p>progress[i-1]));
  console.log('PASS synthetic large export:',input.size,'bytes,',Math.round(performance.now()-began),'ms');
}
checkReader().then(()=>process.argv.includes('--large')?checkLarge():undefined)
  .catch(error=>{console.error(error);process.exitCode=1;});
