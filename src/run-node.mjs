#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { writeFileSync, statSync, realpathSync } from 'node:fs';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { assertRevision } from './verify.mjs';
function main(args) {
  if (args[0] !== '--revision' || args[2] !== '--out' || args[4] !== '--' || args.length < 6 || !args[3]) throw new Error('Usage: node src/run-node.mjs --revision FULL_GIT_SHA --out NEW_REPORT.json -- TEST_FILE [TEST_FILE ...]');
  const revision = assertRevision(args[1]);
  const root = realpathSync(process.cwd());
  const inside = rel => !!rel && !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+sep);
  const files = args.slice(5).map(file=>{
    const absolute = resolve(file);
    if (file.startsWith('-') || !inside(relative(process.cwd(), absolute))) throw new Error('Supply explicit test files under the current project root');
    const physical = realpathSync(absolute);
    if (!inside(relative(root, physical)) || !statSync(physical).isFile()) throw new Error('Test file resolves outside project root or is not a regular file');
    return physical;
  });
  const reporter = new URL('./node-reporter.mjs', import.meta.url).href;
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // Allow an independent test run inside an integration test.
  const child = spawnSync(process.execPath, ['--test', '--test-reporter', reporter, '--', ...files], { env, encoding:'utf8', maxBuffer:32*1024*1024, timeout:600000, windowsHide:true });
  if (child.error || child.signal || child.status === null) throw new Error('Test runner did not finish normally; no report written');
  let raw;
  try { raw = JSON.parse(child.stdout); } catch { throw new Error('Test reporter failed or emitted invalid JSON; no report written'); }
  if (!raw || !Array.isArray(raw.tests) || typeof raw.success !== 'boolean' || (child.status === 0 && !raw.success)) throw new Error('Inconsistent test-runner output; no report written');
  const result = {version:1, revision, exitCode:child.status, tests:raw.tests};
  writeFileSync(args[3], JSON.stringify(result,null,2)+'\n', {flag:'wx'});
  console.log(JSON.stringify({written:args[3], count:result.tests.length, exitCode:result.exitCode}));
  return child.status;
}
try { process.exitCode=main(process.argv.slice(2)); } catch(e) { console.error(JSON.stringify({verdict:'ERROR',message:e.message})); process.exitCode=2; }
