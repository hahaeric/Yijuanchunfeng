function splitLiji(lessons, formatPinyin) {
  const counts = new Map();
  return lessons.flatMap(lesson => {
    if (lesson.bookId !== 'liji') return [lesson];
    const text = [...lesson.text];
    const traditional = [...lesson.traditionalText];
    const ends = [];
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
    // Keep the paragraph's stable ID on its first passage.
    start = 0;
    return ends.map((end, index) => {
      const number = (counts.get(lesson.chapter) || 0) + 1;
      counts.set(lesson.chapter, number);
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
        pinyin: formatPinyin(passage, pinyinUnits),
        unitLabel: '第' + number + '则',
        citation: '《礼记·' + lesson.chapter + '·第' + number + '则》'
      };
      start = end;
      return part;
    });
  });
}

module.exports = { splitLiji };
