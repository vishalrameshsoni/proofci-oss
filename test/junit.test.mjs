import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeJUnit } from '../src/junit.mjs';
import { verify, sha256 } from '../src/verify.mjs';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const revision='1'.repeat(40);
const opts={revision,exitCode:0};
const pass='<testcase classname="cart" name="add &amp; remove" time="0.0075"/>';
const other='<testcase classname="cart" name="empty" time="0"/>';
const suite=(body=pass+other,attributes='tests="2" failures="0" errors="0" skipped="0"')=>'<testsuite '+attributes+'>'+body+'</testsuite>';
const manifest={version:1,tests:[{id:'["cart","add & remove"]',maxDurationMs:8},{id:'["cart","empty"]'}]};
const norm=(xml,o=opts)=>normalizeJUnit(xml,o);
test('valid XML declaration, entity and millisecond conversion',()=>{const r=norm('<?xml version="1.0" encoding="UTF-8"?>'+suite());assert.equal(r.tests[0].durationMs,7.5);assert.equal(verify(manifest,r,revision).verdict,'PASS');});
test('multiple flat suites reconcile aggregate totals',()=>assert.equal(norm('<testsuites tests="2" failures="0">'+suite(pass,'tests="1"')+suite(other,'tests="1"')+'</testsuites>').tests.length,2));
test('Node-style direct root testcases',()=>assert.equal(norm('<testsuites>'+pass+other+'</testsuites>').tests.length,2));
test('actual runner failure is preserved',()=>assert.equal(norm(suite(),{...opts,exitCode:7}).exitCode,7));
test('same-count wrong identities cannot pass',()=>assert.equal(verify(manifest,norm(suite(pass+other.replace('empty','wrong'))),revision).verdict,'FAIL'));
test('green incomplete report cannot pass',()=>assert.deepEqual(verify(manifest,norm(suite(pass,'tests="1"')),revision).issues.map(x=>x.code),['MISSING_TEST']));
for(const marker of ['failure','error','skipped'])test(marker+' cannot pass',()=>{const r=norm(suite('<testcase classname="cart" name="empty"><'+marker+'/></testcase>','tests="1"'));assert.notEqual(r.tests[0].status,'passed');assert.equal(verify({version:1,tests:[{id:r.tests[0].id}]},r,revision).verdict,'FAIL');});
test('Node todo marker retained',()=>assert.equal(norm(suite('<testcase classname="cart" name="empty"><skipped type="todo"/></testcase>','tests="1"')).tests[0].status,'todo'));
test('multiple failure elements count as one failed test',()=>assert.equal(norm(suite('<testcase classname="cart" name="empty"><failure/><failure/></testcase>','tests="1" failures="1"')).exitCode,1));
test('diagnostic text and properties allowed',()=>assert.equal(norm(suite('<testcase classname="cart" name="empty"><properties><property name="x" value="y"/></properties><system-out><![CDATA[<not-a-tag>]]></system-out></testcase>','tests="1"')).tests.length,1));
test('time budget rejects seconds beyond threshold',()=>assert.equal(verify(manifest,norm(suite(pass.replace('0.0075','0.009')+other)),revision).verdict,'FAIL'));
test('missing time fails when required',()=>assert.equal(verify(manifest,norm(suite(pass.replace(' time="0.0075"','')+other)),revision).issues[0].code,'MISSING_DURATION'));
const invalid={
  'malformed XML':'<testsuite><testcase></testsuite>',
  'unclosed root':'<testsuite>',
  'duplicate attributes':suite('<testcase classname="cart" name="x" name="y"/>','tests="1"'),
  'duplicate identities':suite(pass+pass),
  'missing classname':suite('<testcase name="x"/>','tests="1"'),
  'invalid duration':suite(pass.replace('0.0075','-1'),'tests="1"'),
  'inconsistent counts':suite(pass,'tests="2"'),
  'inconsistent failure count':suite(pass,'tests="1" failures="1"'),
  'conflicting outcomes':suite('<testcase classname="cart" name="x"><failure/><skipped/></testcase>','tests="1"'),
  'unknown status attribute':suite('<testcase classname="cart" name="x" status="failed"/>','tests="1"'),
  'unexplained failure attribute':suite('<testcase classname="cart" name="x" failure="oops"/>','tests="1"'),
  'nested test in diagnostic':suite('<testcase classname="cart" name="x"><system-out><testcase classname="cart" name="hidden"/></system-out></testcase>','tests="1"'),
  'nested suites unsupported':'<testsuite>'+suite()+'</testsuite>',
  'DTD':'<!DOCTYPE testsuite [<!ENTITY x "bad">]>'+suite(),
  'external DTD':'<!DOCTYPE testsuite SYSTEM "file:///not-accessed">'+suite(),
  'undefined entity':suite(pass.replace('&amp;','&unknown;'),'tests="1"'),
  'processing instruction':'<?target value?>'+suite(),
  'wrong namespace':'<testsuite xmlns="urn:not-junit">'+pass+'</testsuite>',
  'too deep':'<testsuites>'+'<testsuite>'.repeat(40)+'</testsuite>'.repeat(40)+'</testsuites>',
  'invalid encoding':'<?xml version="1.0" encoding="ISO-8859-1"?>'+suite(),
  'oversized input':'<testsuite><!--'+'x'.repeat(8*1024*1024)+'--></testsuite>',
  'multiple roots':suite()+suite(),
};
for(const [label,xml] of Object.entries(invalid))test(label+' rejected',()=>assert.throws(()=>norm(xml)));
test('CLI hashes original XML and returns success/failure',()=>{const dir=mkdtempSync(join(tmpdir(),'proofci-junit-'));try{const m=join(dir,'manifest.json'),r=join(dir,'report.xml'),xml=suite();writeFileSync(m,JSON.stringify(manifest));writeFileSync(r,xml);const args=['src/cli.mjs','verify-junit','--manifest',m,'--report',r,'--revision',revision,'--exit-code','0'];const p=spawnSync(process.execPath,args,{encoding:'utf8'});assert.equal(p.status,0,p.stderr);assert.equal(JSON.parse(p.stdout).reportSha256,sha256(Buffer.from(xml)));writeFileSync(r,suite(pass,'tests="1"'));assert.equal(spawnSync(process.execPath,args,{encoding:'utf8'}).status,1);}finally{rmSync(dir,{recursive:true,force:true});}});
