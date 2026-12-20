import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const data = require('../mobile/src/data/laozi.json');
const source = require('../mobile/src/data/laozi-text.json');
const model = require('../mobile/src/model.js');
test('老子81章完整接入目录、搜索、独立进度及末章阅读', () => {
  assert.equal(data.lessons.length, 260);
  assert.equal(source.chapters.length, 81);
  assert.equal(model.getChapterOutline('laozi').length, 81);
  assert.equal(model.demoBooks.at(-1).group, '道家');
  assert.equal(model.getPositionIndex('laozi', {}), model.getBookStartIndex('laozi'));
  assert.equal(model.getBookProgress(['laozi-1', 'laozi-1-2', 'laozi-1-3'], 'laozi'), 1);
  assert.ok(model.searchLessons('上善若水').some(r => r.lessonId === 'laozi-8'));
  assert.match(model.getLessonSourceNote(data.lessons[0]), /优先保留书中可识别注音/);
  assert.match(data.lessons.at(-1).text, /为而不争。$/u);
});
test('扫描版本特有原文保留，小黑底说明与图注不进入正文', () => {
  assert.match(data.lessons.filter(l => l.chapter === source.chapters[1].chapter).map(l => l.text).join(''), /万物作而弗始/);
  assert.match(data.lessons.find(l => l.id === 'laozi-9').text, /揣而棁之/);
  assert.match(data.lessons.filter(l => l.chapter === source.chapters[23].chapter).map(l => l.text).join(''), /馀食赘行/);
  assert.match(data.lessons.filter(l => l.chapter === source.chapters[72].chapter).map(l => l.text).join(''), /繟然而善谋/);
  for (const lesson of data.lessons) {
    assert.doesNotMatch(lesson.text, /知智|见现|希稀|注释|第六章一|[@®①-⑳]/u);
    assert.equal(lesson.pinyinUnits.length, [...lesson.text].length);
    assert.equal(lesson.pinyinOrigins.length, [...lesson.text].length);
    assert.ok(lesson.sourcePdfPages.every(p => p >= 15 && p <= 117));
  }
});
test('注音保留来源区分，缺失补注且发布数据可重复生成', () => {
  const origins = data.lessons.flatMap(l => l.pinyinOrigins);
  assert.ok(origins.includes('pdf'));
  assert.ok(origins.includes('generated'));
  const row = data.lessons.find(l => l.id === 'laozi-9');
  assert.equal(row.pinyinUnits[[...row.text].indexOf('棁')], 'ruì');
  execFileSync(process.execPath, ['mobile/scripts/build-laozi.mjs', '--check']);
});

 test('每日一句保留全章原文、逐字注音及旧编号，新增云端编号仅追加', () => {
  const ids = require('../mobile/src/data/reading-ids.json');
  for (const [i, chapter] of source.chapters.entries()) {
    const parts = data.lessons.filter(l => l.chapter === chapter.chapter);
    assert.equal(parts[0].id, `laozi-${i + 1}`);
    // Source uses traditional variants; compare after the same conversion.
    const OpenCC = require('../mobile/node_modules/opencc-js');
    const simplify = OpenCC.Converter({ from: 'tw', to: 'cn' });
    assert.equal(parts.map(l => l.text).join(''), chapter.rows.map(r => simplify(r.text)).join(''));
    assert.ok(parts.every(l => ids.includes(l.id)));
  }
  assert.deepEqual(data.lessons.slice(0,4).map(l => l.text), [
    '道可道，非常道。名可名，非常名。', '无名，天地之始；有名，万物之母。',
    '故常无，欲以观其妙；常有，欲以观其徼。', '此两者，同出而异名，同谓之玄。玄之又玄，众妙之门。'
  ]);
  assert.equal(new Set(data.lessons.map(l => l.id)).size, data.lessons.length);
 });

test('阅读页短则保留旧编号、正文、注音及 PDF 页码', () => {
  const rows = model.demoLessons.filter(l => l.bookId === 'laozi');
  const ids = require('../mobile/src/data/reading-ids.json');
  const byOriginal = Map.groupBy(rows, row => row.splitFrom);
  assert.equal(rows.length, 408);
  assert.deepEqual(rows.slice(0, 3).map(row => row.text), [
    '道可道，非常道。', '名可名，非常名。', '无名，天地之始；有名，万物之母。'
  ]);
  for (const original of data.lessons) {
    const parts = byOriginal.get(original.id);
    assert.equal(parts[0].id, original.id);
    assert.equal(parts.map(row => row.text).join(''), original.text);
    assert.equal(parts.map(row => row.traditionalText).join(''), original.traditionalText);
    assert.deepEqual(parts.flatMap(row => row.pinyinUnits), original.pinyinUnits);
    assert.deepEqual(parts.flatMap(row => row.pinyinOrigins), original.pinyinOrigins);
    for (const row of parts) {
      assert.deepEqual(row.sourcePdfPages, original.sourcePdfPages);
      assert.ok(ids.includes(row.id));
      assert.ok([...row.text].length <= 63);
    }
  }
});
