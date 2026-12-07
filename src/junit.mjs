import { parseXml } from '@rgrove/parse-xml';
import { assertRevision } from './verify.mjs';

const MAX_BYTES=8*1024*1024, MAX_DEPTH=32, MAX_TAGS=400000, MAX_TESTS=100000;
const reject = message => { throw new Error(message); };
const decimal=/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
function number(value,label) {
  if(typeof value!=='string'||!decimal.test(value)||!Number.isFinite(Number(value))||Number(value)<0)reject('Invalid JUnit '+label);
  return Number(value);
}
function integer(value,label) {
  if(typeof value!=='string'||!/^[0-9]+$/.test(value)||!Number.isSafeInteger(Number(value)))reject('Invalid JUnit '+label);
  return Number(value);
}
// This is a conservative resource-limit preflight, NOT the XML parser.
// The parser below independently checks XML well-formedness. Bound recursive
// parser nesting before invoking it, and never allow declarations beyond XML.
function preflight(xml){
  if(typeof xml!=='string'||Buffer.byteLength(xml,'utf8')>MAX_BYTES)reject('JUnit XML exceeds 8 MiB or is not text');
  let i=0,depth=0,tags=0;
  while((i=xml.indexOf('<',i))!==-1){
    if(++tags>MAX_TAGS)reject('JUnit markup limit exceeded');
    if(xml.startsWith('<!--',i)||xml.startsWith('<![CDATA[',i)){
      const comment=xml.startsWith('<!--',i), marker=comment?'-->':']]>';
      const end=xml.indexOf(marker,i+(comment?4:9));
      if(end<0)reject('Unclosed XML comment or CDATA');
      i=end+marker.length;continue;
    }
    if(xml.startsWith('<?',i)){
      if(i!==0||!/^<\?xml[ \t\r\n]/.test(xml))reject('XML processing instructions are unsupported');
      const end=xml.indexOf('?>',i+2);
      if(end<0)reject('Unclosed XML declaration');
      i=end+2;continue;
    }
    if(xml.startsWith('<!',i))reject('XML DTDs and declarations are forbidden');
    const closing=xml.startsWith('</',i);
    let quote='',j=i+1;
    for(;j<xml.length;j++){
      const ch=xml[j];
      if(quote){if(ch===quote)quote='';continue;}
      if(ch==='"'||ch==="'"){quote=ch;continue;}
      if(ch==='<')reject('Invalid XML tag');
      if(ch==='>')break;
    }
    if(j===xml.length||quote)reject('Unclosed XML tag');
    if(closing){if(--depth<0)reject('Invalid XML nesting');}
    else if(xml[j-1]!=='/'){if(++depth>MAX_DEPTH)reject('JUnit XML nesting limit exceeded');}
    else if(depth+1>MAX_DEPTH)reject('JUnit XML nesting limit exceeded');
    i=j+1;
  }
  if(depth!==0)reject('Invalid XML nesting');
}
const suiteAttrs=new Set(['name','tests','failures','errors','skipped','disabled','time','timestamp','hostname','id','package','file','assertions']);
const caseAttrs=new Set(['name','classname','file','time','line','assertions','failure']);
const diagnosticAttrs=new Set(['message','type']);
function attrs(node,allowed){
  for(const key of Object.keys(node.attributes))if(!allowed.has(key))reject('Unsupported JUnit attribute: '+key);
  return node.attributes;
}
function children(node,allowText=false){
  const elements=[];
  for(const child of node.children){
    if(child.type==='element')elements.push(child);
    else if(child.type==='text'||child.type==='cdata'){
      if(!allowText&&!/^[ \t\r\n]*$/.test(child.text))reject('Unexpected JUnit text');
    }else if(child.type!=='comment')reject('Unsupported XML node');
  }
  return elements;
}
function leaf(node,allowed){
  attrs(node,allowed);
  if(children(node,true).length)reject('Nested diagnostic markup is unsupported');
}
function metadata(node){
  if(node.name==='system-out'||node.name==='system-err'){
    leaf(node,new Set());return true;
  }
  if(node.name==='properties'){
    attrs(node,new Set());
    for(const child of children(node)){if(child.name!=='property')reject('Unexpected JUnit property');leaf(child,new Set(['name','value']));}
    return true;
  }
  return false;
}
const emptyCounts=()=>({tests:0,failures:0,errors:0,skipped:0});
function checkTotals(a,observed){
  for(const key of Object.keys(observed))if(Object.hasOwn(a,key)&&integer(a[key],key)!==observed[key])reject('JUnit count mismatch: '+key);
  // Different producers disagree about disabled counts. Nonzero disabled
  // evidence is not supported; it can never be accepted as a passing report.
  if(Object.hasOwn(a,'disabled')&&integer(a.disabled,'disabled')!==0)reject('Nonzero disabled count is unsupported');
  if(Object.hasOwn(a,'time'))number(a.time,'suite time');
}
const validName=value=>typeof value==='string'&&value.trim().length>0&&value.length<=4096;
export function normalizeJUnit(xml,{revision,exitCode}){
  assertRevision(revision);
  if(!Number.isInteger(exitCode)||exitCode<0||exitCode>255)reject('Supply the actual runner exit code (0–255)');
  preflight(xml);
  let document;
  try{document=parseXml(xml,{ignoreUndefinedEntities:false,preserveDocumentType:true,preserveXmlDeclaration:true});}catch{reject('Malformed JUnit XML');}
  const root=document.root;
  if(!root||!['testsuites','testsuite'].includes(root.name))reject('Expected a JUnit testsuites or testsuite root');
  for(const node of document.children){
    if(node===root||node.type==='comment')continue;
    if(node.type==='xmldecl'){
      if(node.version!=='1.0'||(node.encoding&&node.encoding.toLowerCase()!=='utf-8'))reject('Only XML 1.0 UTF-8 is supported');
    }else reject('Unsupported XML document node');
  }
  const tests=[],identities=new Set(),total=emptyCounts();
  function testcase(node,local){
    const a=attrs(node,caseAttrs);
    if(!validName(a.classname)||!validName(a.name))reject('Missing or invalid JUnit classname/name');
    const id=JSON.stringify([a.classname,a.name]);
    if(id.length>4096||identities.has(id))reject('Duplicate or oversized JUnit test identity');
    identities.add(id);
    let status='passed',category=null;
    for(const child of children(node)){
      if(metadata(child))continue;
      if(!['failure','error','skipped'].includes(child.name))reject('Unsupported JUnit testcase element: '+child.name);
      leaf(child,diagnosticAttrs);
      if(category!==null&&category!==child.name)reject('Conflicting JUnit testcase outcomes');
      category=child.name;
      status=category==='skipped'?(child.attributes.type==='todo'?'todo':'skipped'):'failed';
    }
    if(Object.hasOwn(a,'failure')&&category!=='failure')reject('JUnit failure attribute without failure element');
    const entry={id,status};
    if(Object.hasOwn(a,'time')){
      const ms=number(a.time,'testcase time')*1000;
      if(!Number.isFinite(ms))reject('JUnit duration overflow');
      entry.durationMs=ms;
    }
    tests.push(entry);
    if(tests.length>MAX_TESTS)reject('JUnit test record limit exceeded');
    local.tests++;
    if(category==='failure')local.failures++;
    if(category==='error')local.errors++;
    if(category==='skipped')local.skipped++;
  }
  function suite(node){
    const a=attrs(node,suiteAttrs),local=emptyCounts();
    for(const child of children(node)){
      if(child.name==='testcase')testcase(child,local);
      else if(!metadata(child))reject('Unsupported or nested JUnit suite element: '+child.name);
    }
    checkTotals(a,local);return local;
  }
  if(root.name==='testsuite')Object.assign(total,suite(root));
  else {
    const a=attrs(root,suiteAttrs);
    for(const child of children(root)){
      if(child.name==='testsuite'){
        const local=suite(child);
        for(const k of Object.keys(total))total[k]+=local[k];
      }else if(child.name==='testcase')testcase(child,total);
      else if(!metadata(child))reject('Unsupported JUnit root element: '+child.name);
    }
    checkTotals(a,total);
  }
  return {version:1,revision,exitCode:exitCode||((total.failures||total.errors)?1:0),tests};
}
