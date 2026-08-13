export type JsonFailure = {
  ok: false;
  index: number;
  byteOffset: number;
  line: number;
  column: number;
  message: string;
};

export type JsonSuccess = {
  ok: true;
  index: number;
  byteOffset: number;
  line: number;
  column: number;
  message: string;
};

export type CheckResult = JsonSuccess | JsonFailure;

export type LineFailure = {
  line: number;
  result: JsonFailure;
};

export type JsonLinesResult = {
  ok: boolean;
  checked: number;
  failures: LineFailure[];
  first: LineFailure | null;
};

export type FixResult = {
  text: string;
  changed: number;
};

class JsonSyntaxError extends Error {
  index: number;

  constructor(message: string, index: number) {
    super(message);
    this.name = 'JsonSyntaxError';
    this.index = index;
  }
}

type Cursor = {
  text: string;
  index: number;
};

const WHITESPACE = new Set([32, 9, 13, 10]);

function skipWhitespace(cursor: Cursor): void {
  while (cursor.index < cursor.text.length) {
    if (!WHITESPACE.has(cursor.text.charCodeAt(cursor.index))) return;
    cursor.index += 1;
  }
}

function fail(cursor: Cursor, message: string): never {
  throw new JsonSyntaxError(message, cursor.index);
}

function parseLiteral(cursor: Cursor, expected: string): void {
  if (!cursor.text.startsWith(expected, cursor.index)) {
    fail(cursor, 'expected ' + expected);
  }
  cursor.index += expected.length;
}

function parseString(cursor: Cursor): void {
  cursor.index += 1;
  while (cursor.index < cursor.text.length) {
    const ch = cursor.text[cursor.index];
    const code = ch.charCodeAt(0);
    if (code === 34) {
      cursor.index += 1;
      return;
    }
    if (code === 92) {
      cursor.index += 1;
      if (cursor.index >= cursor.text.length) fail(cursor, 'unterminated escape');
      const escape = cursor.text[cursor.index];
      const escapeCode = escape.charCodeAt(0);
      if (
        escapeCode === 34 ||
        escapeCode === 92 ||
        escapeCode === 47 ||
        (escapeCode >= 98 && escapeCode <= 102) ||
        escapeCode === 110 ||
        escapeCode === 114 ||
        escapeCode === 116
      ) {
        cursor.index += 1;
        continue;
      }
      if (escape === 'u') {
        const hex = cursor.text.slice(cursor.index + 1, cursor.index + 5);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail(cursor, 'invalid unicode escape');
        cursor.index += 5;
        continue;
      }
      fail(cursor, 'invalid escape ' + JSON.stringify(escape));
    }
    if (code < 0x20) {
      fail(cursor, 'unescaped control character in string');
    }
    cursor.index += 1;
  }
  fail(cursor, 'unterminated string');
}

function parseNumber(cursor: Cursor): void {
  const rest = cursor.text.slice(cursor.index);
  const match = /^-?(?:0|[1-9][0-9]*)(?:[.][0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(rest);
  if (!match) fail(cursor, 'invalid number');
  cursor.index += match[0].length;
}

function parseArray(cursor: Cursor): void {
  cursor.index += 1;
  skipWhitespace(cursor);
  if (cursor.text[cursor.index] === ']') {
    cursor.index += 1;
    return;
  }
  while (true) {
    parseValue(cursor);
    skipWhitespace(cursor);
    const ch = cursor.text[cursor.index];
    if (ch === ']') {
      cursor.index += 1;
      return;
    }
    if (ch !== ',') fail(cursor, 'expected comma or closing bracket');
    cursor.index += 1;
  }
}

function parseObject(cursor: Cursor): void {
  cursor.index += 1;
  skipWhitespace(cursor);
  if (cursor.text[cursor.index] === '}') {
    cursor.index += 1;
    return;
  }
  while (true) {
    skipWhitespace(cursor);
    if (cursor.text.charCodeAt(cursor.index) !== 34) fail(cursor, 'expected object key');
    parseString(cursor);
    skipWhitespace(cursor);
    if (cursor.text[cursor.index] !== ':') fail(cursor, 'expected colon');
    cursor.index += 1;
    parseValue(cursor);
    skipWhitespace(cursor);
    const ch = cursor.text[cursor.index];
    if (ch === '}') {
      cursor.index += 1;
      return;
    }
    if (ch !== ',') fail(cursor, 'expected comma or closing brace');
    cursor.index += 1;
  }
}

function parseValue(cursor: Cursor): void {
  skipWhitespace(cursor);
  if (cursor.index >= cursor.text.length) fail(cursor, 'expected value');
  const ch = cursor.text[cursor.index];
  if (ch === '{') {
    parseObject(cursor);
    return;
  }
  if (ch === '[') {
    parseArray(cursor);
    return;
  }
  if (ch.charCodeAt(0) === 34) {
    parseString(cursor);
    return;
  }
  if (ch === '-' || (ch >= '0' && ch <= '9')) {
    parseNumber(cursor);
    return;
  }
  if (ch === 't') {
    parseLiteral(cursor, 'true');
    return;
  }
  if (ch === 'f') {
    parseLiteral(cursor, 'false');
    return;
  }
  if (ch === 'n') {
    parseLiteral(cursor, 'null');
    return;
  }
  fail(cursor, 'unexpected character ' + JSON.stringify(ch));
}

function positionAt(text: string, index: number): { line: number; column: number; byteOffset: number } {
  const before = text.slice(0, index);
  const lastNewline = before.lastIndexOf(String.fromCharCode(10));
  return {
    line: before.split(String.fromCharCode(10)).length,
    column: index - lastNewline,
    byteOffset: Buffer.byteLength(before, 'utf8'),
  };
}

function failureAt(text: string, index: number, message: string): JsonFailure {
  const position = positionAt(text, index);
  return { ok: false, index, ...position, message };
}

export function checkJsonText(text: string): CheckResult {
  const cursor: Cursor = { text, index: 0 };
  try {
    parseValue(cursor);
    skipWhitespace(cursor);
    if (cursor.index !== text.length) fail(cursor, 'unexpected trailing content');
    return { ok: true, index: cursor.index, ...positionAt(text, cursor.index), message: 'ok' };
  } catch (error) {
    if (error instanceof JsonSyntaxError) return failureAt(text, error.index, error.message);
    throw error;
  }
}

export function checkJsonLines(source: string): JsonLinesResult {
  const lines = source.split(String.fromCharCode(10));
  const failures: LineFailure[] = [];
  let checked = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '') continue;
    checked += 1;
    const result = checkJsonText(line);
    if (!result.ok) failures.push({ line: i + 1, result });
  }
  return { ok: failures.length === 0, checked, failures, first: failures[0] ?? null };
}

export function fixNewlinesInStrings(source: string): FixResult {
  const backslash = String.fromCharCode(92);
  let out = '';
  let inString = false;
  let escaped = false;
  let changed = 0;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const code = ch.charCodeAt(0);
    if (!inString) {
      out += ch;
      if (code === 34) inString = true;
      continue;
    }
    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }
    if (code === 92) {
      out += ch;
      escaped = true;
      continue;
    }
    if (code === 34) {
      out += ch;
      inString = false;
      continue;
    }
    if (code === 10) {
      out += backslash + 'n';
      changed += 1;
      continue;
    }
    if (code === 13) {
      out += backslash + 'r';
      changed += 1;
      continue;
    }
    out += ch;
  }
  return { text: out, changed };
}
