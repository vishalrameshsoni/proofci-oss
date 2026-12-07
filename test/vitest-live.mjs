import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { normalizeVitest } from '../src/vitest.mjs';
import { verify } from '../src/verify.mjs';
const revision='1'.repeat(40),root=process.cwd();
const manifest=JSON.parse(readFileSync('test/fixtures/vitest/manifest.json','utf8'));
const dir=mkdtempSync(join(tmpdir(),'proofci-live-'));
function run(label,files){
  const output=join(dir,label+'.json');
  const proc=spawnSync(process.execPath,[resolve('test/fixtures/vitest/node_modules/vitest/vitest.mjs'),'run','--config','test/fixtures/vitest/config.mjs','--reporter=json','--outputFile',output,...files],{encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024});
  if(proc.error||proc.signal||proc.status===null)throw Error('Vitest failed to terminate normally');
  let raw;try{raw=JSON.parse(readFileSync(output,'utf8'));}catch{throw Error('No valid '+label+' report: '+proc.stderr+' '+proc.stdout);}
  const normalized=normalizeVitest(raw,{root,revision,exitCode:proc.status});
  console.log(label+': runner exit '+proc.status+', tests '+normalized.tests.length);
  return {status:proc.status,normalized,output};
}
try {
  const complete=run('complete',['cart.case.mjs','tax.case.mjs']);
  assert.equal(complete.status,0);
  assert.equal(complete.normalized.tests.length,3);
  assert.equal(verify(manifest,complete.normalized,revision).verdict,'PASS');
  const incomplete=run('missing-file',['cart.case.mjs']);
  assert.equal(incomplete.status,0);
  assert.equal(incomplete.normalized.tests.length,2);
  assert.deepEqual(verify(manifest,incomplete.normalized,revision).issues.map(x=>x.code),['MISSING_TEST']);
  const failed=run('failure',['failure.case.mjs']);
  assert.notEqual(failed.status,0);
  assert.equal(failed.normalized.tests[0].status,'failed');
  const skipped=run('skipped',['skips.case.mjs']);
  assert.equal(skipped.status,0);
  assert.equal(skipped.normalized.tests.length,3);
  assert.deepEqual(skipped.normalized.tests.map(x=>x.status).sort(),['passed','skipped','todo']);
  const known={version:1,tests:skipped.normalized.tests.map(({id})=>({id}))};
  assert.equal(verify(known,skipped.normalized,revision).verdict,'FAIL');
  const cli=(report,exitCode)=>spawnSync(process.execPath,['src/cli.mjs','verify-vitest','--manifest','test/fixtures/vitest/manifest.json','--report',report,'--revision',revision,'--root',root,'--exit-code',String(exitCode)],{encoding:'utf8'});
  assert.equal(cli(complete.output,complete.status).status,0);
  assert.equal(cli(incomplete.output,incomplete.status).status,1);
  console.log('Live Vitest integration: complete, omitted file, failure and skipped/todo controls passed.');
}finally{rmSync(dir,{recursive:true,force:true});}
