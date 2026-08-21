import { readFileSync, writeFileSync } from 'node:fs';
import { checkJsonLines, fixNewlinesInStrings } from './jsonmode.ts';

const VERSION = '0.1.0';

type CliOptions = {
  files: string[];
  fixNewlines: boolean;
  json: boolean;
  quiet: boolean;
  help: boolean;
  version: boolean;
};

const USAGE = [
  'Usage: jmode [options] <file.jsonl | ->',
  '',
  'Check one strict JSON value per line and report the first offending byte.',
  '',
  'Options:',
  '  --fix-newlines  escape raw newlines inside JSON strings, then check',
  '  --json          print machine-readable results',
  '  --quiet, -q     suppress success lines',
  '  --help, -h      print this help',
  '  --version, -v   print version',
].join(String.fromCharCode(10));

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    files: [],
    fixNewlines: false,
    json: false,
    quiet: false,
    help: false,
    version: false,
  };
  for (const arg of argv) {
    if (arg === '--fix-newlines') options.fixNewlines = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--quiet' || arg === '-q') options.quiet = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--version' || arg === '-v') options.version = true;
    else if (arg.startsWith('-') && arg !== '-') throw new Error('unknown option ' + arg);
    else options.files.push(arg);
  }
  return options;
}

function readSource(file: string): string {
  if (file === '-') return readFileSync(0, 'utf8');
  return readFileSync(file, 'utf8');
}

function reportJson(file: string, result: ReturnType<typeof checkJsonLines>): void {
  const payload = {
    file,
    ok: result.ok,
    checked: result.checked,
    failures: result.failures.map((item) => ({
      line: item.line,
      byteOffset: item.result.byteOffset,
      column: item.result.column,
      message: item.result.message,
    })),
  };
  console.log(JSON.stringify(payload));
}

function reportText(file: string, result: ReturnType<typeof checkJsonLines>, quiet: boolean): void {
  if (result.ok) {
    if (!quiet) console.log(file + ': ' + result.checked + ' JSON line(s) ok');
    return;
  }
  const first = result.first;
  if (first) {
    console.error(
      file +
        ':' +
        first.line +
        ':' +
        first.result.column +
        ' byte ' +
        first.result.byteOffset +
        ': ' +
        first.result.message,
    );
  }
}

function run(argv: string[]): number {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error((error as Error).message);
    return 2;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  if (options.version) {
    console.log(VERSION);
    return 0;
  }
  const files = options.files.length > 0 ? options.files : ['-'];
  let exitCode = 0;
  for (const file of files) {
    let source: string;
    try {
      source = readSource(file);
    } catch (error) {
      console.error(file + ': ' + (error as Error).message);
      exitCode = 2;
      continue;
    }
    if (options.fixNewlines) {
      const fixed = fixNewlinesInStrings(source);
      if (fixed.changed > 0) {
        if (file === '-') {
          process.stdout.write(fixed.text);
        } else {
          writeFileSync(file, fixed.text);
        }
        if (!options.quiet && !options.json) {
          console.error(file + ': escaped ' + fixed.changed + ' raw newline(s)');
        }
      }
      source = fixed.text;
    }
    const result = checkJsonLines(source);
    if (options.json) reportJson(file, result);
    else reportText(file, result, options.quiet);
    if (!result.ok) exitCode = 1;
  }
  return exitCode;
}

process.exitCode = run(process.argv.slice(2));
