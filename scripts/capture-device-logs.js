const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const navOnly = process.argv.includes('--nav');
const perfOnly = process.argv.includes('--perf');
const summaryOnly = process.argv.includes('--summary');

function keepLine(line) {
  if (summaryOnly) return line.includes('[WIEZ-PERF][SUMMARY]') || line.includes('[WIEZ-STUDIO]') || line.includes('AndroidRuntime');
  if (perfOnly) return line.includes('[WIEZ-PERF]');
  if (navOnly) return line.includes('[NAV_PERF]') || line.includes('[WIEZ-PERF]');
  return true;
}

const filterLabel = summaryOnly
  ? '[WIEZ-PERF][SUMMARY] flow summaries'
  : perfOnly
    ? '[WIEZ-PERF] T0–T10 timeline'
    : navOnly
      ? '[NAV_PERF] + [WIEZ-PERF] timing lines'
      : 'JS warnings/errors + crashes';

const devices = spawnSync('adb', ['devices'], { encoding: 'utf8', shell: process.platform === 'win32' });
if (devices.error || devices.status !== 0) {
  console.error('adb was not found on PATH. Install Android platform-tools, or add C:\\Android\\platform-tools to PATH.');
  process.exit(1);
}
const rows = devices.stdout
  .split(/\r?\n/)
  .slice(1)
  .map((line) => line.trim())
  .filter(Boolean);
if (rows.length === 0) {
  console.error('No phone detected. Enable USB debugging (see the top of this file) and reconnect the cable.');
  process.exit(1);
}
if (rows.every((row) => row.endsWith('unauthorized'))) {
  console.error('Phone detected but unauthorized. Unlock it and accept the "Allow USB debugging?" prompt.');
  process.exit(1);
}

const outDir = path.resolve(__dirname, '..', '..', '.runtime-logs');
fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const kindPrefix = summaryOnly ? 'summary-' : perfOnly ? 'perf-' : navOnly ? 'nav-' : '';
const outFile = path.join(outDir, `device-${kindPrefix}${stamp}.log`);
const out = fs.createWriteStream(outFile);

console.log(`Streaming ${filterLabel} — saving to ${outFile}`);
console.log('Reproduce the issue on the phone, then press Ctrl+C.\n');

spawnSync('adb', ['logcat', '-c'], { shell: process.platform === 'win32' });

const logcat = spawn(
  'adb',
  ['logcat', '-v', 'time', 'ReactNativeJS:V', 'ReactNative:W', 'AndroidRuntime:E', '*:S'],
  { shell: process.platform === 'win32' },
);

let pending = '';
logcat.stdout.on('data', (chunk) => {
  pending += chunk.toString('utf8');
  const lines = pending.split(/\r?\n/);
  pending = lines.pop() ?? '';
  for (const line of lines) {
    if (!keepLine(line)) continue;
    out.write(`${line}\n`);
    process.stdout.write(`${line}\n`);
  }
});
logcat.stderr.on('data', (chunk) => process.stderr.write(chunk));

const stop = () => {
  logcat.kill();
  out.end(() => {
    console.log(`\nSaved: ${outFile}`);
    process.exit(0);
  });
};
process.on('SIGINT', stop);
logcat.on('exit', stop);
