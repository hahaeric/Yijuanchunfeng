import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { applyContextualPinyin } from './contextual-pinyin.mjs';
const require = createRequire(import.meta.url);
const { pinyin } = require('pinyin-pro');
const OpenCC = require('opencc-js');
const simplified = OpenCC.Converter({ from: 'tw', to: 'cn' });
const traditional = OpenCC.Converter({ from: 'cn', to: 'tw' });
const source = JSON.parse(fs.readFileSync(new URL('../src/data/laozi-text.json', import.meta.url), 'utf8'));
if (source.chapters.length !== 81) throw new Error('《老子》必须完整收录81章');
const han = c => /\p{Script=Han}/u.test(c);
// Editorial sentence group sizes: keep paired statements, questions/answers and
// conclusions together. Unlisted chapters use complete sentences as units.
const groups = {
  1:[2,1,1,2], 2:[2,2,1,1], 3:[1,1,2,1], 5:[2,2,1],
  6:[2,1], 7:[2,1,2], 8:[2,1,1], 10:[3,3,1], 11:[3,1],
  13:[1,2,2,1], 14:[2,4,2], 15:[2,2,2], 16:[2,3,2],
  17:[1,1,2], 19:[1,2], 20:[2,2,2,2,2,1,1],
  21:[1,3,1,2], 22:[1,2,1,2], 23:[5,2,1],
  25:[2,2,2,1], 26:[1,2,2], 27:[1,2,2], 28:[2,2,2,2],
  29:[3,1,1,1], 30:[2,2,3,1], 31:[1,1,3,2,1],
  32:[2,1,1,1,1], 33:[2,2,2], 35:[2,2], 36:[2,1,1],
  37:[2,3], 38:[1,1,2,1,2,2], 39:[1,1,4,2],
  41:[2,1,1], 42:[2,2,2], 44:[3,1,1], 45:[2,1,2],
  46:[2,2], 47:[2,1], 48:[3,1], 50:[4,3], 51:[2,1,1,2],
  52:[2,2,2], 53:[2,2], 54:[1,1,3], 55:[5,3,1],
  56:[1,1,2], 57:[1,2,1], 58:[1,1,4,1], 59:[2],
  60:[1,2], 61:[2,2,2], 62:[2,2,1,3], 63:[3,2,2],
  64:[3,1,2,2,1], 65:[1,2,3], 66:[1,1,3],
  67:[3,1,1,1,2], 70:[2,2,2], 71:[1,2], 72:[1,2,2],
  73:[2,2,1,1], 74:[2,2], 76:[2,1,2], 77:[2,2,1,1],
  78:[1,1,2], 80:[2,1,2,1,1], 81:[3,1,1]
};
const lessons = source.chapters.flatMap((chapter, index) => {
  const rows = chapter.rows.map(row => {
    const text = simplified(row.text);
    const chars = [...text];
    const auto = pinyin(text, { type: 'array' });
    const units = applyContextualPinyin('laozi', chapter.chapter, text, chars.map((c, i) => han(c) ? auto[i] : ''));
    const origins = chars.map(c => han(c) ? 'generated' : '');
    // Only transfer a complete, character-aligned OCR syllable row. A damaged
    // row must never shift a reading onto a neighbouring character.
    const syllables = row.pinyinOcr.normalize('NFC').trim().split(/\s+/u);
    const indices = chars.flatMap((c, i) => han(c) ? [i] : []);
    if (syllables.length === indices.length && syllables.every(s => /^[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+$/u.test(s))) {
      syllables.forEach((s, i) => {
        if (/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/u.test(s)) {
          units[indices[i]] = s;
          origins[indices[i]] = 'pdf';
        }
      });
    }
    for (const correction of row.verifiedPinyin || []) {
      if (chars[correction.index] !== simplified(correction.character) || !han(correction.character)) throw new Error('人工核对拼音位置发生变化');
      units[correction.index] = correction.pinyin;
      origins[correction.index] = 'pdf';
    }
    if (units.some((s, i) => han(chars[i]) && (!s || /\p{Script=Han}/u.test(s)))) throw new Error(`缺少拼音：${chapter.chapter}`);
    return { text, units, origins };
  });
  const text = rows.map(r => r.text).join('');
  const pinyinUnits = rows.flatMap(r => r.units);
  const traditionalText = traditional(text);
  if ([...text].length !== [...traditionalText].length) throw new Error('简繁字符未对齐');
  const sentences = text.match(/[^。！？]+[。！？][”」]?|[^。！？]+$/gu) || [];
  const sizes = groups[index + 1] || sentences.map(() => 1);
  if (sizes.reduce((a, b) => a + b, 0) !== sentences.length) throw new Error(`拆分未覆盖全章：${index + 1} (${sentences.length})`);
  let sentenceOffset = 0, offset = 0;
  return sizes.map((size, part) => {
    const segment = sentences.slice(sentenceOffset, sentenceOffset += size).join('');
    const start = offset;
    offset += [...segment].length;
    return { id: part === 0 ? `laozi-${index + 1}` : `laozi-${index + 1}-${part + 1}`,
      bookId: 'laozi', book: '老子', chapter: chapter.chapter,
      section: '', unitLabel: `第${part + 1}则`, text: segment,
      traditionalText: [...traditionalText].slice(start, offset).join(''),
      pinyinUnits: pinyinUnits.slice(start, offset),
      pinyinOrigins: rows.flatMap(r => r.origins).slice(start, offset),
      sourcePdfPages: [...new Set(chapter.rows.filter((r, i) => {
        const rowStart = rows.slice(0, i).reduce((n, row) => n + [...row.text].length, 0);
        return rowStart < offset && rowStart + [...rows[i].text].length > start;
      }).map(r => r.page))],
      citation: `《老子·${chapter.chapter}·第${part + 1}则》` };
  });
});
const result = { edition: source.edition, contentRevision: createHash('sha256').update(JSON.stringify({ source, groups, segmentationVersion: 1 })).digest('hex'),
  book: { id: 'laozi', title: '老子', group: '道家', chapterCount: 81, lessonCount: lessons.length,
    editionNote: '依据用户提供的邓启铜注释本《老子·大学·中庸》整理；拼音优先保留可识别且逐字对齐的书中注音，其余自动补注。' }, lessons };
const target = new URL('../src/data/laozi.json', import.meta.url);
const output = JSON.stringify(result, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') !== output) throw new Error('老子数据需要重新生成');
} else fs.writeFileSync(target, output);
