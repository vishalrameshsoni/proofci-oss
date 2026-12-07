import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
const dir=mkdtempSync(join(tmpdir(),'proofci-pack-'));
const npm=process.env.npm_execpath;
assert.ok(npm,'Invoke through npm run pack:check');
function command(args){const p=spawnSync(process.execPath,args,{encoding:'utf8',timeout:120000});assert.equal(p.status,0,p.stderr||String(p.error));return p.stdout;}
try{
  const [pack]=JSON.parse(command([npm,'pack','--json','--ignore-scripts','--pack-destination',dir]));
  const required=['package.json','src/cli.mjs','src/verify.mjs','src/vitest.mjs','src/junit.mjs','LICENSE','README.md','SECURITY.md','CHANGELOG.md'];
  for(const name of required)assert.ok(pack.files.some(f=>f.path===name),'Missing '+name);
  for(const f of pack.files)assert.ok(required.includes(f.path)||f.path.startsWith('src/'),'Unexpected package file: '+f.path);
  // Resolve registry metadata only to create the consumer lock; no install
  // or scripts are allowed before its exact dependency integrity is checked.
  command([npm,'install','--package-lock-only','--ignore-scripts','--no-audit','--no-fund','--prefix',dir,join(dir,pack.filename)]);
  const reviewed=JSON.parse(readFileSync('package-lock.json','utf8')).packages['node_modules/@rgrove/parse-xml'];
  const consumer=JSON.parse(readFileSync(join(dir,'package-lock.json'),'utf8'));
  const entries=Object.entries(consumer.packages).filter(([p])=>p==='node_modules/@rgrove/parse-xml'||p.endsWith('/node_modules/@rgrove/parse-xml'));
  assert.equal(entries.length,1,'Expected exactly one XML parser');
  assert.equal(entries[0][1].version,reviewed.version);
  assert.equal(entries[0][1].integrity,reviewed.integrity);
  assert.equal(entries[0][1].resolved,reviewed.resolved);
  command([npm,'ci','--offline','--ignore-scripts','--no-audit','--no-fund','--prefix',dir]);
  const installed=join(dir,'node_modules',pack.name,'src','cli.mjs');
  const out=JSON.parse(command([installed,'verify','--manifest','examples/manifest.json','--report','examples/passing.json','--revision','1'.repeat(40)]));
  assert.equal(out.verdict,'PASS');
  const xml=JSON.parse(command([installed,'verify-junit','--manifest','examples/junit-manifest.json','--report','examples/junit.xml','--revision','1'.repeat(40),'--exit-code','0']));
  assert.equal(xml.verdict,'PASS');
  console.log('Package tarball contents, checked dependency integrity, locked offline install and installed JUnit CLI passed.');
}finally{rmSync(dir,{recursive:true,force:true});}
