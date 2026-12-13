/* global __dirname */
// Prints generateSeedInspections(count, seed, new Date(nowMs)) as JSON.
// Run with a TZ env var to generate in a specific time zone, since TZ can't
// be changed reliably inside a running Jest process:
//   TZ=America/Los_Angeles node test/seedInTz.cjs <nowMs> <count> <seed>
const fs = require('fs');
const Module = require('module');
const path = require('path');
const ts = require('typescript');

const srcDir = path.resolve(__dirname, '..', 'src');

const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  const mapped = request.startsWith('@/') ? path.join(srcDir, request.slice(2)) : request;
  return resolveFilename.call(this, mapped, ...rest);
};

require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  module._compile(outputText, filename);
};

const [nowMs, count, seed] = process.argv.slice(2).map(Number);
const { generateSeedInspections } = require(path.join(srcDir, 'data', 'seed.ts'));
process.stdout.write(JSON.stringify(generateSeedInspections(count, seed, new Date(nowMs))));
