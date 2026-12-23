const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(filename) {
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'require', source)(module, module.exports, (request) => {
    if (request.endsWith('/notificationGrouping.js')) return load(path.resolve(path.dirname(filename), request.replace(/\.js$/, '.ts')));
    return require(request);
  });
  return module.exports;
}
load(path.resolve(__dirname, '../test/notificationGrouping.test.ts'));
