export function originalPassages(lessons) {
  return Array.from(Map.groupBy(lessons, lesson => lesson.splitFrom || lesson.id).values(), parts => ({
    ...parts[0],
    text: parts.map(part => part.text).join(''),
    traditionalText: parts.map(part => part.traditionalText).join(''),
    pinyinUnits: parts.flatMap(part => part.pinyinUnits)
  }));
}
