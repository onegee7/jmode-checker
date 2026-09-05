import test from 'node:test';
import assert from 'node:assert/strict';
import { checkJsonLines, checkJsonText, fixNewlinesInStrings } from '../src/jsonmode.ts';

test('accepts nested strict json', () => {
  const result = checkJsonText('{"a":[1,true,null],"b":"x"}');
  assert.equal(result.ok, true);
});

test('reports trailing comma index', () => {
  const result = checkJsonText('{"a":1,}');
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.index, 7);
    assert.equal(result.message, 'expected object key');
  }
});

test('reports raw newline inside string', () => {
  const result = checkJsonText('{"a":"one\ntwo"}');
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.index, 9);
    assert.equal(result.message, 'unescaped control character in string');
  }
});

test('fixes newlines inside strings only', () => {
  const source = '{"a":"one\ntwo"}\n{"b":2}\n';
  const fixed = fixNewlinesInStrings(source);
  assert.equal(fixed.changed, 1);
  assert.equal(checkJsonLines(fixed.text).ok, true);
  assert.equal(checkJsonLines(fixed.text).checked, 2);
});

test('tracks JSONL line numbers', () => {
  const result = checkJsonLines('{"a":1}\n\n{"b":2}\n');
  assert.equal(result.ok, true);
  assert.equal(result.checked, 2);
});

test('reports first bad line', () => {
  const result = checkJsonLines('{"a":1}\n{"b":2,}\n');
  assert.equal(result.ok, false);
  assert.equal(result.first?.line, 2);
});
