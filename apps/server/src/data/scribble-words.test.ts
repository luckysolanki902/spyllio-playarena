import assert from 'node:assert/strict';
import test from 'node:test';
import { getWordChoices, SCRIBBLE_WORDS } from './scribble-words';

test('Scribble prompts are distinct short words', () => {
  assert.ok(SCRIBBLE_WORDS.length >= 10000);
  assert.equal(new Set(SCRIBBLE_WORDS).size, SCRIBBLE_WORDS.length);
  for (const word of SCRIBBLE_WORDS) {
    assert.match(word, /^[a-z]{3,12}$/);
    assert.doesNotMatch(word, /nudism|vivisect|vomit|dissection|porn|^urine$|feces|abortion|bloodshed|murder|diarrhea/);
  }
});

test('three different prompts per round with no repeats in a match', () => {
  const seen = new Set<string>();
  for (let round = 1; round <= 6; round++) {
    assert.equal(getWordChoices(3, seen).length, 3);
    assert.equal(seen.size, round * 3);
  }
});
