import { relative, sep, isAbsolute } from 'node:path';
import { realpathSync } from 'node:fs';
// Node.js 22 reporter protocol. Do not silently accept incomplete event streams.
export default async function* reporter(source) {
  const root = realpathSync(process.cwd());
  const stacks = new Map(), tests = [];
  let summary;
  for await (const {type,data} of source) {
    if (type === 'test:summary' && data.file === undefined) {
      if (summary) throw new Error('Duplicate global summary');
      summary = data;
    }
    if (!['test:start','test:pass','test:fail'].includes(type)) continue;
    if (typeof data.file !== 'string' || !isAbsolute(data.file) || !Number.isSafeInteger(data.nesting) || data.nesting < 0 || typeof data.name !== 'string') throw new Error('Unsupported Node test event');
    const file = relative(root, data.file).split(sep).join('/');
    if (!file || file === '..' || file.startsWith('../') || isAbsolute(file)) throw new Error('Test event file outside project root');
    let stack = stacks.get(file);
    if (!stack) { stack = []; stacks.set(file, stack); }
    if (type === 'test:start') {
      if (data.nesting !== stack.length) throw new Error('Unsupported test nesting');
      stack.push(data.name);
      continue;
    }
    if (stack.length !== data.nesting + 1 || stack.at(-1) !== data.name) throw new Error('Test result without matching start');
    const id = JSON.stringify([file, ...stack]);
    stack.pop();
    if (data.details?.type === 'suite') continue;
    if (data.details?.type !== 'test') throw new Error('Unknown terminal test type');
    const status = data.skip ? 'skipped' : data.todo ? 'todo' : type === 'test:pass' ? 'passed' : 'failed';
    const durationMs = data.details.duration_ms;
    if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0) throw new Error('Missing or invalid Node test duration');
    tests.push({id,status,durationMs});
    if (tests.length > 100000) throw new Error('Too many tests');
  }
  if (!summary || typeof summary.success !== 'boolean' || summary.counts?.tests !== tests.length || [...stacks.values()].some(x=>x.length)) throw new Error('Node report is incomplete or inconsistent');
  yield JSON.stringify({ tests, success:summary.success }) + '\n';
}
