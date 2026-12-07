import { createHash } from 'node:crypto';

const REVISION = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const STATUSES = new Set(['passed', 'failed', 'skipped', 'todo', 'cancelled']);
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const identifier = x => typeof x === 'string' && x.length > 0 && x.length <= 4096 && x === x.trim() && !/[\u0000-\u001f\u007f]/u.test(x);
const duration = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export function assertRevision(value) {
  if (typeof value !== 'string' || !REVISION.test(value)) throw new Error('Expected a full lowercase Git object ID (40 or 64 hexadecimal characters)');
  return value;
}
function envelope(value, label) {
  if (!object(value) || value.version !== 1 || !Array.isArray(value.tests)) throw new Error(`${label} must have version: 1 and a tests array`);
  if (value.tests.length > 100000) throw new Error(`${label} exceeds 100,000 test entries`);
}
export function verify(manifest, report, expectedRevision) {
  assertRevision(expectedRevision);
  envelope(manifest, 'Manifest'); envelope(report, 'Report');
  if (manifest.tests.length === 0) throw new Error('Manifest must declare at least one test');
  if (!Number.isInteger(report.exitCode) || report.exitCode < 0 || report.exitCode > 255) throw new Error('Report exitCode must be an integer between 0 and 255');
  assertRevision(report.revision);
  const expected = new Map(), actual = new Map(), issues = [];
  const issue = (code, id, details = {}) => issues.push({ code, ...(id === undefined ? {} : { id }), ...details });
  for (const entry of manifest.tests) {
    if (!object(entry) || !identifier(entry.id)) throw new Error('Manifest contains an invalid test ID');
    if (Object.hasOwn(entry, 'maxDurationMs') && (!duration(entry.maxDurationMs) || entry.maxDurationMs === 0)) throw new Error(`Invalid duration limit for ${JSON.stringify(entry.id)}`);
    if (expected.has(entry.id)) throw new Error(`Duplicate manifest ID: ${JSON.stringify(entry.id)}`);
    expected.set(entry.id, entry);
  }
  if (report.revision !== expectedRevision) issue('REVISION_MISMATCH', undefined, { expected: expectedRevision, actual: report.revision });
  if (report.exitCode !== 0) issue('RUNNER_FAILED', undefined, { exitCode: report.exitCode });
  if (report.tests.length === 0) issue('EMPTY_REPORT');
  for (const entry of report.tests) {
    if (!object(entry) || !identifier(entry.id) || !STATUSES.has(entry.status)) throw new Error('Report contains an invalid test ID or status');
    if (Object.hasOwn(entry, 'durationMs') && !duration(entry.durationMs)) throw new Error(`Invalid reported duration for ${JSON.stringify(entry.id)}`);
    if (actual.has(entry.id)) issue('DUPLICATE_RESULT', entry.id);
    else actual.set(entry.id, entry);
    if (!expected.has(entry.id)) issue('UNEXPECTED_TEST', entry.id);
    if (entry.status !== 'passed') issue('TEST_NOT_PASSED', entry.id, { status: entry.status });
    const limit = expected.get(entry.id)?.maxDurationMs;
    if (limit !== undefined) {
      if (!Object.hasOwn(entry, 'durationMs')) issue('MISSING_DURATION', entry.id);
      else if (entry.durationMs > limit) issue('DURATION_EXCEEDED', entry.id, { limitMs: limit, actualMs: entry.durationMs });
    }
  }
  for (const id of expected.keys()) if (!actual.has(id)) issue('MISSING_TEST', id);
  return { version: 1, verdict: issues.length ? 'FAIL' : 'PASS', revision: expectedRevision, expectedCount: expected.size, reportedCount: report.tests.length, uniqueReportedCount: actual.size, issues };
}
