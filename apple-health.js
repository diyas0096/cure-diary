(() => {
  'use strict';

  const chunkBytes = 512 * 1024;
  const maxTagChars = 8 * 1024 * 1024;
  const fields = new Set(['type', 'startDate', 'endDate', 'unit', 'value', 'sourceName', 'device']);
  const names = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"};
  const malformed = () => new Error('Не удалось прочитать XML до конца. Выберите целый основной XML из распакованной выгрузки Apple «Здоровье».');

  function decode(value) {
    if (!value.includes('&')) return value;
    return value.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (token, code) => {
      if (Object.hasOwn(names, code)) return names[code];
      if (!code.startsWith('#')) return token;
      const number = code[1] === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      if (number > 0x10ffff || number <= 0 || (number >= 0xd800 && number <= 0xdfff)) throw malformed();
      return String.fromCodePoint(number);
    });
  }

  function wrongRoot(name) {
    const local = name.split(':').pop().toLowerCase();
    if (local === 'clinicaldocument') return new Error('Это клиническая сводка export_cda.xml. В этой же папке выберите другой XML с основными данными «Здоровья».');
    if (local === 'gpx') return new Error('GPX содержит маршрут тренировки. Вернитесь на уровень выше и выберите основной XML выгрузки «Здоровья».');
    return new Error('В этом XML нет раздела HealthData. Выберите основной XML выгрузки Apple «Здоровье». Его имя может выглядеть необычно после распаковки.');
  }

  // Skipping quoted values matters for Apple device strings, which can contain angle brackets.
  function endOfTag(input, start) {
    const special = /['"<>]/g;
    special.lastIndex = start;
    for (let hit; (hit = special.exec(input));) {
      if (hit[0] === '>') return hit.index;
      if (hit[0] === '<') throw malformed();
      const close = input.indexOf(hit[0], special.lastIndex);
      if (close < 0) return -1;
      special.lastIndex = close + 1;
    }
    return -1;
  }

  // Apple's document type includes an internal DTD. Skip it without loading any external resource.
  function endOfDoctype(input, start) {
    let depth = 0;
    for (let i = start; i < input.length; i++) {
      const c = input[i];
      if (c === '"' || c === "'") {
        i = input.indexOf(c, i + 1);
        if (i < 0) return -1;
      } else if (input.startsWith('<!--', i)) {
        i = input.indexOf('-->', i + 4);
        if (i < 0) return -1;
        i += 2;
      } else if (c === '[') depth++;
      else if (c === ']') depth--;
      else if (c === '>' && depth === 0) return i;
      if (depth < 0) throw malformed();
    }
    return -1;
  }

  // Only direct HealthData/Record entries feed the diary. Correlations can repeat a Record.
  function scanner(metrics, supportedTypes) {
    let carry = '', terminator = '', seenRoot = false, seenDoctype = false;
    const stack = [];
    const namePattern = /[A-Za-z_:][A-Za-z0-9_.:-]*/y;
    const attribute = /\s+([A-Za-z_:][A-Za-z0-9_:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;

    function addRecord(tag) {
      const values = Object.create(null);
      let pos = 'Record'.length;
      attribute.lastIndex = pos;
      for (let match; (match = attribute.exec(tag));) {
        pos = attribute.lastIndex;
        const key = match[1];
        if (!fields.has(key)) continue;
        if (Object.hasOwn(values, key)) throw malformed();
        values[key] = decode(match[2] ?? match[3]);
        if (key === 'type' && !supportedTypes.has(values.type)) return;
      }
      if (!/^\s*\/?$/.test(tag.slice(pos))) throw malformed();
      if (supportedTypes.has(values.type)) metrics.add(values);
    }

    function element(input, at, end) {
      const closing = input[at + 1] === '/';
      namePattern.lastIndex = at + (closing ? 2 : 1);
      const match = namePattern.exec(input);
      if (!match || !/[\s/>]/.test(input[namePattern.lastIndex])) throw malformed();
      const name = match[0];
      if (closing) {
        if (input.slice(namePattern.lastIndex, end).trim() || stack.pop() !== name) throw malformed();
        return;
      }
      if (!stack.length) {
        if (seenRoot) throw malformed();
        if (name !== 'HealthData') throw wrongRoot(name);
        seenRoot = true;
      } else if (stack.length === 1 && name === 'Record') {
        addRecord(input.slice(at + 1, end));
      }
      if (input[end - 1] !== '/') {
        if (stack.length >= 256) throw malformed();
        stack.push(name);
      }
    }

    function keep(input, at) {
      carry = input.slice(at);
      if (carry.length > maxTagChars) throw new Error('Один из XML-тегов слишком велик для чтения. Проверьте, что выбран основной файл Apple «Здоровье».');
    }

    return {
      write(text) {
        const input = carry + text;
        carry = '';
        let pos = 0;
        while (pos < input.length) {
          if (terminator) {
            const end = input.indexOf(terminator, pos);
            if (end < 0) {
              carry = input.slice(Math.max(pos, input.length - terminator.length + 1));
              return;
            }
            pos = end + terminator.length;
            terminator = '';
            continue;
          }
          const at = input.indexOf('<', pos);
          if (!stack.length && /\S/.test(input.slice(pos, at < 0 ? input.length : at))) throw malformed();
          if (at < 0) return;
          if (input.startsWith('<!--', at)) {
            terminator = '-->'; pos = at + 4; continue;
          }
          if (input.startsWith('<?', at)) {
            terminator = '?>'; pos = at + 2; continue;
          }
          if (input.startsWith('<![CDATA[', at)) {
            if (!stack.length) throw malformed();
            terminator = ']]>'; pos = at + 9; continue;
          }
          const doctype = input.startsWith('<!DOCTYPE', at);
          if (doctype && (seenRoot || seenDoctype)) throw malformed();
          if (!doctype && input[at + 1] === '!') {
            const rest = input.slice(at, at + 9);
            if (['<!--', '<![CDATA[', '<!DOCTYPE'].some(marker => marker.startsWith(rest))) {
              keep(input, at); return;
            }
            throw malformed();
          }
          const end = doctype ? endOfDoctype(input, at + 9) : endOfTag(input, at + 1);
          if (end < 0) { keep(input, at); return; }
          if (doctype) seenDoctype = true;
          else element(input, at, end);
          pos = end + 1;
        }
      },
      finish() {
        if (!seenRoot || stack.length || carry || terminator) throw malformed();
        return metrics.finish();
      }
    };
  }

  function checkAbort(signal) {
    if (signal?.aborted) throw new DOMException('Чтение отменено.', 'AbortError');
  }

  async function read(file, {signal, onProgress} = {}) {
    checkAbort(signal);
    if (!file?.size) throw new Error('Выбран пустой файл.');
    const parser = scanner(window.CureAppleMetrics.create(), window.CureAppleMetrics.types);
    let decoder, progress = -1, lastYield = performance.now();
    function report(pct) {
      if (pct !== progress) { progress = pct; onProgress?.(pct); }
    }
    report(0);
    for (let start = 0; start < file.size; start += chunkBytes) {
      checkAbort(signal);
      const end = Math.min(start + chunkBytes, file.size);
      const bytes = new Uint8Array(await file.slice(start, end).arrayBuffer());
      checkAbort(signal);
      if (!decoder) {
        if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new Error('Распакуйте ZIP и выберите внутри основной XML выгрузки «Здоровья».');
        const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' :
          bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
        decoder = new TextDecoder(encoding, {fatal: true});
      }
      let part;
      try { part = decoder.decode(bytes, {stream: end < file.size}); }
      catch { throw malformed(); }
      parser.write(part);
      report(Math.min(99, Math.floor(end * 100 / file.size)));
      if (performance.now() - lastYield >= 24) {
        await new Promise(resolve => setTimeout(resolve, 0));
        lastYield = performance.now();
      }
    }
    checkAbort(signal);
    const result = parser.finish();
    report(100);
    return result;
  }

  window.CureAppleHealth = {read};
})();
