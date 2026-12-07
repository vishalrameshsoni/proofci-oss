import { posix, win32 } from 'node:path';
import { assertRevision } from './verify.mjs';

const obj = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const count = value => Number.isSafeInteger(value) && value >= 0;
const name = value => typeof value === 'string' && value.trim().length > 0;
const statuses = new Map([
  ['passed','passed'], ['failed','failed'], ['skipped','skipped'],
  ['pending','skipped'], ['disabled','skipped'], ['todo','todo'],
]);
function relativeFile(root, file) {
  if (typeof root !== 'string' || !name(file)) throw new Error('Invalid Vitest root or file name');
  const windows = /^[a-z]:[\\/]/i.test(root) || /^\\\\[^\\]/.test(root);
  const path = windows ? win32 : posix;
  if (!path.isAbsolute(root) || !path.isAbsolute(file)) throw new Error('Vitest root and file names must be absolute paths');
  if (windows && !/^(?:[a-z]:[\\/]|\\\\[^\\])/i.test(file)) throw new Error('Vitest file must use an absolute Windows path');
  const rel = path.relative(root,file);
  if (!rel || rel === '..' || rel.startsWith('..'+path.sep) || path.isAbsolute(rel)) throw new Error('Vitest file lies outside supplied root');
  return windows ? rel.replaceAll('\\','/') : rel;
}
function checkCounts(report, observed) {
  for (const [key,value] of Object.entries(observed)) {
    if (!count(report[key]) || report[key] !== value) throw new Error('Vitest count mismatch: '+key);
  }
  const keys = ['numTotalTestSuites','numPassedTestSuites','numFailedTestSuites','numPendingTestSuites'];
  if (!keys.every(key=>count(report[key])) || report.numTotalTestSuites !== report.numPassedTestSuites + report.numFailedTestSuites + report.numPendingTestSuites) throw new Error('Vitest suite totals are inconsistent');
  if (report.numTotalTestSuites < report.testResults.length) throw new Error('Vitest suite count is smaller than file count');
}

/** Single-project Vitest JSON reporter adapter. Never infer a runner exit code from the report. */
export function normalizeVitest(report, {root, revision, exitCode}) {
  assertRevision(revision);
  if (!count(exitCode) || exitCode > 255) throw new Error('Supply the actual runner exit code (0–255)');
  if (!obj(report) || typeof report.success !== 'boolean' || !Array.isArray(report.testResults)) throw new Error('Invalid Vitest JSON report');
  if (report.testResults.length > 100000 || !count(report.numTotalTests) || report.numTotalTests > 100000) throw new Error('Vitest report exceeds supported size or declares an invalid total');
  const tests = [], seenFiles = new Set();
  let passed=0,failed=0,pending=0,todo=0,fileFailed=false;
  for (const file of report.testResults) {
    if (!obj(file) || !['passed','failed'].includes(file.status) || !Array.isArray(file.assertionResults)) throw new Error('Invalid Vitest file result');
    const relative = relativeFile(root,file.name);
    const fileKey = /^[a-z]:[\\/]/i.test(root) || root.startsWith('\\\\') ? relative.toLowerCase() : relative;
    if (seenFiles.has(fileKey)) throw new Error('Duplicate Vitest file result; use separate reports for different projects');
    seenFiles.add(fileKey);
    if (file.status === 'failed' || (typeof file.message === 'string' && file.message.length > 0)) fileFailed=true;
    if (file.assertionResults.length === 0) fileFailed=true;
    for (const assertion of file.assertionResults) {
      if (!obj(assertion) || !name(assertion.title) || !Array.isArray(assertion.ancestorTitles) || !assertion.ancestorTitles.every(x=>typeof x==='string') || !statuses.has(assertion.status)) throw new Error('Invalid Vitest assertion result');
      const ancestors = [...assertion.ancestorTitles];
      // Vitest's implicit file suite is represented by "" or the root-relative file name.
      if (ancestors[0] === '' || ancestors[0] === relative || (typeof ancestors[0]==='string' && ancestors[0].replaceAll('\\','/') === relative)) ancestors.shift();
      if (!ancestors.every(name)) throw new Error('Empty nested suite name is unsupported');
      const status = statuses.get(assertion.status);
      if (status==='passed') passed++;
      else if (status==='failed') failed++;
      else if (status==='todo') todo++;
      else pending++;
      const entry = {id:JSON.stringify([relative,...ancestors,assertion.title]),status};
      if (assertion.duration !== undefined && assertion.duration !== null) {
        if (typeof assertion.duration!=='number' || !Number.isFinite(assertion.duration) || assertion.duration<0) throw new Error('Invalid Vitest test duration');
        entry.durationMs=assertion.duration;
      }
      if (assertion.failureMessages !== undefined && assertion.failureMessages !== null) {
        if (!Array.isArray(assertion.failureMessages) || !assertion.failureMessages.every(x=>typeof x==='string')) throw new Error('Invalid Vitest failure messages');
        if (assertion.failureMessages.length && status==='passed') fileFailed=true;
      }
      tests.push(entry);
      if (tests.length>100000) throw new Error('Vitest report exceeds 100,000 tests');
    }
  }
  checkCounts(report,{numTotalTests:tests.length,numPassedTests:passed,numFailedTests:failed,numPendingTests:pending,numTodoTests:todo});
  const reporterFailed = !report.success || fileFailed || failed>0 || report.numFailedTestSuites>0 || report.numPendingTestSuites>0;
  return {version:1,revision,exitCode:exitCode || (reporterFailed?1:0),tests};
}
