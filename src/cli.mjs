#!/usr/bin/env node
import { constants, lstatSync, openSync, closeSync, fstatSync, readSync } from 'node:fs';
import { verify, sha256 } from './verify.mjs';
import { normalizeVitest } from './vitest.mjs';
const MAX_BYTES = 32 * 1024 * 1024;
function load(path) {
  // Reject special files before opening; on POSIX also prevent a swapped
  // FIFO from blocking open() and refuse a final-component symbolic link.
  const before = lstatSync(path);
  if (!before.isFile() || before.size > MAX_BYTES) throw new Error('Input must be a regular, non-symlink file of at most 32 MiB');
  const flags = constants.O_RDONLY | (process.platform === 'win32' ? 0 : ((constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0)));
  const fd = openSync(path, flags);
  try {
    const st = fstatSync(fd);
    if (!st.isFile() || st.size > MAX_BYTES || before.dev !== st.dev || before.ino !== st.ino) throw new Error('Input file changed identity or is not a regular file of at most 32 MiB');
    // Read no more than the observed size plus one byte, including during a race.
    const buffer = Buffer.alloc(st.size + 1);
    let n = 0;
    while (n < buffer.length) { const count = readSync(fd, buffer, n, buffer.length - n, null); if (!count) break; n += count; }
    if (n !== st.size) throw new Error('Input size changed while reading');
    const bytes = buffer.subarray(0, n);
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { value: JSON.parse(decoded), digest: sha256(bytes) };
  } finally { closeSync(fd); }
}
const usage = 'Usage: proofci verify --manifest FILE --report FILE --revision FULL_GIT_SHA\n       proofci verify-vitest --manifest FILE --report FILE --revision FULL_GIT_SHA --root ABSOLUTE_ROOT --exit-code N\nExit codes: 0 PASS, 1 policy FAIL, 2 invalid input or usage.';
function main(args) {
  if (args.length === 1 && ['--help','-h'].includes(args[0])) { console.log(usage); return 0; }
  const isVitest=args[0]==='verify-vitest';
  const flags=['--manifest','--report','--revision',...(isVitest?['--root','--exit-code']:[])];
  if ((!isVitest&&args[0]!=='verify') || args.length!==1+2*flags.length) throw new Error(usage);
  const options=new Map();
  for(let i=1;i<args.length;i+=2) {
    const flag=args[i],value=args[i+1];
    if(!flags.includes(flag)||options.has(flag)||!value)throw new Error(usage);
    options.set(flag,value);
  }
  const manifest=load(options.get('--manifest')),report=load(options.get('--report'));
  const revision=options.get('--revision');
  let normalized=report.value, details={};
  if(isVitest) {
    const raw=options.get('--exit-code');
    if(!/^(?:0|[1-9]\d{0,2})$/.test(raw))throw new Error('Supply the actual Vitest exit code (0–255)');
    normalized=normalizeVitest(report.value,{root:options.get('--root'),revision,exitCode:Number(raw)});
    details={reportFormat:'vitest',runnerExitCode:Number(raw),reporterSuccess:report.value.success};
  }
  const result=verify(manifest.value,normalized,revision);
  console.log(JSON.stringify({...result,...details,manifestSha256:manifest.digest,reportSha256:report.digest},null,2));
  return result.verdict==='PASS'?0:1;
}
try { process.exitCode = main(process.argv.slice(2)); }
catch (e) { console.error(JSON.stringify({ version: 1, verdict: 'ERROR', message: e.message })); process.exitCode = 2; }
