import { spawnSync } from 'node:child_process';
import { mkdtempSync,readFileSync,rmSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { normalizeJUnit } from '../src/junit.mjs';
import { verify } from '../src/verify.mjs';
const revision='1'.repeat(40);
const vitest=process.argv[2]==='vitest';
const dir=mkdtempSync(join(tmpdir(),'proofci-junit-live-'));
const manifest={version:1,tests:(vitest?[['test/fixtures/vitest/cart.case.mjs','cart > adds two items'],['test/fixtures/vitest/cart.case.mjs','cart > empty cart'],['test/fixtures/vitest/tax.case.mjs','calculates tax']]:[['test','empty cart totals zero'],['test','two items sum correctly'],['test','third independent test']]).map(parts=>({id:JSON.stringify(parts)}))};
function collect(label,paths){
  const xmlPath=join(dir,label+'.xml');
  const args=vitest?[resolve('test/fixtures/vitest/node_modules/vitest/vitest.mjs'),'run','--config','test/fixtures/vitest/config.mjs','--reporter=junit','--outputFile',xmlPath,...paths]:['--test','--test-reporter=junit',...paths];
  const p=spawnSync(process.execPath,args,{encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024});
  if(p.error||p.signal||p.status===null)throw Error('Runner did not finish normally');
  const xml=vitest?readFileSync(xmlPath,'utf8'):p.stdout;
  return {status:p.status,report:normalizeJUnit(xml,{revision,exitCode:p.status})};
}
try{
  const complete=collect('full',vitest?['cart.case.mjs','tax.case.mjs']:['examples/cart.test.mjs','test/fixtures/junit/node-extra.case.mjs']);
  assert.equal(complete.status,0);
  assert.equal(verify(manifest,complete.report,revision).verdict,'PASS',JSON.stringify(complete.report.tests));
  const partial=collect('partial',vitest?['cart.case.mjs']:['examples/cart.test.mjs']);
  assert.equal(partial.status,0);
  assert.deepEqual(verify(manifest,partial.report,revision).issues.map(i=>i.code),['MISSING_TEST']);
  console.log((vitest?'Vitest':'Node')+' real JUnit: complete accepted, missing test rejected with zero runner exit.');
  if(vitest){
    const failed=collect('failed',['failure.case.mjs']);
    assert.notEqual(failed.status,0);
    assert.equal(failed.report.tests[0].status,'failed');
    const skipped=collect('skipped',['skips.case.mjs']);
    assert.equal(skipped.status,0);
    assert.ok(skipped.report.tests.some(x=>x.status==='skipped'||x.status==='todo'));
    console.log('Vitest real JUnit: failed and skipped controls passed.');
  }
}finally{rmSync(dir,{recursive:true,force:true});}
