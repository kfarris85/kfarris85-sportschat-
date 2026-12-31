import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

const base=new URL('https://kfarris85.github.io/kfarris85-sportschat-/');
const {version}=JSON.parse(readFileSync('package.json','utf8'));

function checkRelease(read,publicCheck=false){
 const visited=new Set();
 function visit(url){
  assert.ok(url.href.startsWith(base.href),'Unexpected asset origin or path');
  if(visited.has(url.href))return;
  visited.add(url.href);
  const path=url.pathname.slice(base.pathname.length)||'index.html';
  const file=read(path);
  if(publicCheck){
   const deployed=execFileSync('curl',['--fail','--silent','--show-error','--max-time','30',url.href]);
   assert.ok(file.equals(deployed),'Deployment mismatch at '+url.href);
  }
  const source=file.toString();
  if(path==='index.html'){
   assert.ok(source.includes('<footer>SportsChat v'+version+' ·'),'Footer version mismatch');
   for(const entry of ['src/app.js','src/style.css']){
    const ref=entry+'?v='+version;
    assert.ok(source.includes('"'+ref+'"'),'Missing release reference for '+entry);
    visit(new URL(ref,url));
   }
  }else if(path.endsWith('.js')){
   for(const [,ref] of source.matchAll(/\bfrom\s*['"](\.\.?\/[^'"]+)['"]/g)){
    const dependency=new URL(ref,url);
    if(dependency.searchParams.has('v'))
     assert.equal(dependency.searchParams.get('v'),version,'Stale module '+ref);
    visit(dependency);
   }
  }
 }
 visit(base);
 return visited.size;
}

test('release footer, entry points and imported assets agree',()=>{
 const count=checkRelease(readFileSync,process.env.VERIFY_SPORTSCHAT_PAGES==='1');
 assert.ok(count>=3);
 console.log('Checked',count,'release files for',version);
});

test('reject stale nested imports and footer versions',()=>{
 for(const path of ['src/history-view.js','index.html']){
  const read=file=>file===path?readFileSync(file,'utf8').replaceAll(version,'0.0.0'):readFileSync(file);
  assert.throws(()=>checkRelease(read),/Stale module|Footer version/);
 }
});
