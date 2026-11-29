import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../mobile/App.js', import.meta.url), 'utf8');
test('bottom navigation shows only today, library and account', () => {
  const navigation = source.split('<View style={styles.tabBar}>')[1].split('].map')[0];
  assert.deepEqual([...navigation.matchAll(/id: "([^"]+)"/g)].map(match => match[1]), ['today', 'library', 'account']);
});
test('old bookshelf screen falls back to today while saved content is retained', () => {
  assert.ok(source.includes('setScreen(["today", "library"].includes(saved.screen) ? saved.screen : "today")'));
  assert.ok(source.includes('setFavorites(Array.isArray(saved.favorites) ? saved.favorites : [])'));
  assert.ok(source.includes('setNotes(saved.notes && typeof saved.notes === "object" ? saved.notes : {})'));
});
