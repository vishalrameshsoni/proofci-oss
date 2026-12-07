import { mkdtempSync, rmSync } from 'node:fs';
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
  const required=['package.json','src/cli.mjs','src/verify.mjs','src/vitest.mjs','LICENSE','README.md','SECURITY.md','CHANGELOG.md'];
  for(const name of required)assert.ok(pack.files.some(f=>f.path===name),'Missing '+name);
  for(const f of pack.files)assert.ok(required.includes(f.path)||f.path.startsWith('src/'),'Unexpected package file: '+f.path);
  command([npm,'install','--offline','--ignore-scripts','--no-audit','--no-fund','--prefix',dir,join(dir,pack.filename)]);
  const installed=join(dir,'node_modules',pack.name,'src','cli.mjs');
  const out=JSON.parse(command([installed,'verify','--manifest','examples/manifest.json','--report','examples/passing.json','--revision','1'.repeat(40)]));
  assert.equal(out.verdict,'PASS');
  console.log('Package tarball contents and isolated local install passed.');
}finally{rmSync(dir,{recursive:true,force:true});}
