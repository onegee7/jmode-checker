# jmode-checker

Strict JSONL checker for model output batches. It validates one JSON value per line and reports the first offending byte with line and column. Use `--fix-newlines` to escape raw newlines inside JSON strings before checking.

## Quick start

```sh
npm test
node --experimental-strip-types src/cli.ts out.jsonl
```

Typical batch:

```json
{"id":"p1","answer":"ok"}
{"id":"p2","answer":"line one
line two"}
```

The second line fails because the string contains an unescaped newline. Run:

```sh
node --experimental-strip-types src/cli.ts out.jsonl --fix-newlines
```

The file is rewritten with `\n` escapes and then checked again.

## Flags

| Flag | Default | Behavior |
| --- | --- | --- |
| `--fix-newlines` | off | Escape raw newline and carriage-return characters inside JSON strings, then write the file back when it changes. |
| `--json` | off | Print one machine-readable result object per file. |
| `--quiet`, `-q` | off | Suppress success lines. Errors still go to stderr. |
| `--help`, `-h` | off | Print usage and exit 0. |
| `--version`, `-v` | off | Print version and exit 0. |
| `-` | stdin | Read a JSONL stream from standard input. |

Exit codes: `0` all checked lines are strict JSON, `1` at least one line is invalid, `2` usage or file read error.

## Output

Human output names the first failure only:

```text
out.jsonl:2:24 byte 41: unescaped control character in string
```

`--json` emits:

```json
{"file":"out.jsonl","ok":false,"checked":2,"failures":[{"line":2,"byteOffset":41,"column":24,"message":"unescaped control character in string"}]}
```

Byte offsets are UTF-8 bytes, so they match byte-oriented tooling. Columns count JavaScript string code units from the start of the line.

## How it works

The scanner is a small recursive-descent JSON parser in `src/jsonmode.ts`. It does not call `JSON.parse` for validation because the CLI needs the exact failure index. The parser accepts standard JSON values, rejects trailing commas, and stops at the first bad token.

## Development

```sh
npm run check
npm test
```

Tests use the Node test runner and cover valid values, trailing commas, control characters, JSONL line numbers, and newline repair.
