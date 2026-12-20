const shortPassageBooks = new Set(['liji', 'laozi', 'daxue', 'mengzi', 'shangshu', 'chunqiu']);

const longPassageBooks = new Set(['zhouyi', 'lunyu', 'zhongyong']);

function splitShortPassages(lessons, formatPinyin) {
  const counts = new Map();
  return lessons.flatMap(lesson => {
    const splitWholeBook = shortPassageBooks.has(lesson.bookId);
    if (!splitWholeBook && !longPassageBooks.has(lesson.bookId)) return [lesson];
    const text = [...lesson.text];
    if (!splitWholeBook && text.length <= 100) return [lesson];
    const traditional = [...lesson.traditionalText];
    let ends = [];
    let start = 0;
    let secondary = 0;
    let quoteDepth = 0;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if ('「『“‘'.includes(char)) quoteDepth++;
      if ('」』”’'.includes(char)) quoteDepth = Math.max(0, quoteDepth - 1);
      if (/[；：，、]/u.test(char) && i + 1 - start >= 24) secondary = i + 1;
      if (i - start >= 62 && secondary > start) {
        ends.push(secondary);
        start = secondary;
        secondary = 0;
      }
      if (!/[。！？]/u.test(char)) continue;
      while (i + 1 < text.length && /[。！？」』”’）]/u.test(text[i + 1])) {
        i++;
        if ('」』”’'.includes(text[i])) quoteDepth = Math.max(0, quoteDepth - 1);
      }
      const length = i + 1 - start;
      if ((quoteDepth > 0 && length < 32) || (char === '？' && length < 16 && i + 1 < text.length)) continue;
      ends.push(i + 1);
      start = i + 1;
      secondary = 0;
    }
    if (start < text.length) ends.push(text.length);
    if (!splitWholeBook) {
      const grouped = [];
      let groupStart = 0;
      let previous = 0;
      for (const end of ends) {
        if (previous > groupStart && end - groupStart > 75) {
          grouped.push(previous);
          groupStart = previous;
        }
        previous = end;
      }
      grouped.push(text.length);
      ends = grouped;
    }
    // Keep the paragraph's stable ID on its first passage.
    start = 0;
    return ends.map((end, index) => {
      const chapterKey = lesson.bookId + ":" + lesson.chapter;
      const number = (counts.get(chapterKey) || 0) + 1;
      counts.set(chapterKey, number);
      const passage = text.slice(start, end).join('');
      const pinyinUnits = lesson.pinyinUnits.slice(start, end);
      const part = {
        ...lesson,
        id: index === 0 ? lesson.id : lesson.id + '-part-' + (index + 1),
        splitFrom: lesson.id,
        splitSourceText: lesson.text,
        splitStart: start,
        splitEnd: end,
        text: passage,
        traditionalText: traditional.slice(start, end).join(''),
        pinyinUnits,
        ...(lesson.dialogueRanges ? {
          dialogueRanges: lesson.dialogueRanges
            .filter(range => range.end > start && range.start < end)
            .map(range => ({ start: Math.max(range.start, start) - start, end: Math.min(range.end, end) - start }))
        } : {}),
        ...(lesson.pinyinOrigins ? { pinyinOrigins: lesson.pinyinOrigins.slice(start, end) } : {}),
        pinyin: formatPinyin(passage, pinyinUnits),
        unitLabel: lesson.bookId === 'liji' || lesson.bookId === 'laozi'
          ? '第' + number + '则'
          : ends.length > 1 ? lesson.unitLabel + '（' + (index + 1) + '）' : lesson.unitLabel,
        citation: lesson.bookId === 'liji' || lesson.bookId === 'laozi'
          ? '《' + lesson.book + '·' + lesson.chapter + '·第' + number + '则》'
          : lesson.citation
      };
      start = end;
      return part;
    });
  });
}

module.exports = { splitShortPassages };
