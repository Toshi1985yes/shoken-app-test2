/* Run from the repository root: node tests/quality.test.cjs
 * Dependency-free unit/regression tests for the local draft composer.
 * This does not replace real browser/accessibility testing. */
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const file=process.argv[2]||'index_brand_20261225_stability.html';
const html=fs.readFileSync(file,'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const table=js.slice(js.indexOf('function S('),js.indexOf('var sel={}'));
const engine=js.slice(js.indexOf('// Draft composition is deterministic'),js.indexOf('function upd(){'));
const duplicates=js.slice(js.indexOf('// Surface possible repetition'),js.indexOf('document.getElementById("checkdup").addEventListener'));
assert(table&&engine&&duplicates);
function el(){return {value:'',_text:'',hidden:false,children:[],style:{},get textContent(){return this._text+this.children.map(x=>x.textContent).join('')},set textContent(t){this._text=String(t);this.children=[]},setAttribute(){},appendChild(c){this.children.push(c);return c}}}
const ids=Object.create(null);
const document={getElementById(id){return ids[id]??=el()},querySelectorAll(){return []},createElement:el};
const res=el();
const context=vm.createContext({document,res,console,upd(){}});
const run=code=>vm.runInContext(code,context);
run(table);
run(`var sel={},goodSel=null,closeSel=null,tone="a",SUBJ=[];
DATA.forEach(function(g,gi){var name=g.g.split(/[：（(]/)[0];var sj=SUBJ.find(function(x){return x.name===name});if(!sj){sj={name:name,units:[],gens:[]};SUBJ.push(sj)}(g.gr?sj.units:sj.gens).push(gi);});`);
const good=js.slice(js.indexOf('var GOOD='),js.indexOf('];',js.indexOf('var GOOD='))+2);
run(good);run(engine);run(duplicates);
const $=document.getElementById.bind(document);
const reset=()=>{run('sel={};goodSel=null;closeSel=null;tone="a";vseed=0;setLengthMode("fit")');for(const id of ['unit','kw','episode','target'])$(id).value='';run('build()')};
const test=(title,f)=>{reset();f();console.log('PASS',title)};
const total=run('DATA.reduce((n,g)=>n+g.items.length,0)');
assert.equal(total,2068);
test('append-only data migration preserves legacy draft positions',()=>{
 const crypto=require('node:crypto');
 const before=run('JSON.stringify(DATA.slice(0,88))');
 assert.equal(crypto.createHash('sha256').update(before).digest('hex'),'6554fb0fdc89a3b144007956f18a0170ad4e9fb9760d76b7005cbf0e370c9df0');
 const newGroups=JSON.parse(run('JSON.stringify(DATA.slice(88))'));
 assert.equal(newGroups.length,46);assert.equal(newGroups.reduce((n,g)=>n+g.items.length,0),222);
 const legacy=new Set(JSON.parse(before).flatMap(g=>g.items).map(it=>it.a.replace(/。$/,'')));
 const seen=new Set();
 for(const g of newGroups){assert(g.original);assert(g.section);for(const it of g.items){assert(!legacy.has(it.a));assert(!seen.has(it.a));seen.add(it.a);assert(it.a.endsWith('いました'));assert(it.b.endsWith('いた'));}}
});
test('new data includes all intended underrepresented categories',()=>{
 const count=run('JSON.stringify(DATA.slice(88).reduce((o,g)=>{var cat=g.g.split("（")[0];o[cat]=(o[cat]||0)+g.items.length;return o},{}))');
 const c=JSON.parse(count);assert.equal(c['体育'],35);assert.equal(c['生活面'],32);assert.equal(c['学習面'],30);assert.equal(c['家庭科'],20);assert.equal(c['図工'],20);assert.equal(c['総合的な学習'],15);assert.equal(c['行事・特別活動'],25);
});
test('all 2,068 examples × 2 tones generate complete nonempty text',()=>{
 const errors=run(`(function(){var errs=[];DATA.forEach(function(g,gi){g.items.forEach(function(it,ii){["a","b"].forEach(function(t){tone=t;sel={};sel[gi+"-"+ii]=true;build();var expected=end(it[t]);if(!res.textContent.includes(expected)||!/[。！？!?]$/.test(res.textContent))errs.push([gi,ii,t,res.textContent]);})})});return errs})()`);
 assert.equal(errors.length,0,JSON.stringify(errors.slice(0,3)));
});
test('repeated subject opening is not duplicated, both observations retained',()=>{
 const result=run(`composeObservations([{text:"算数では、図を使って考えていました。",category:"算数"},{text:"算数では、式の意味を説明していました。",category:"算数"}],"a",0)`);
 assert.equal((result.match(/算数では、/g)||[]).length,1);
 assert(result.includes('図を使って考え'));assert(result.includes('式の意味を説明'));
 assert(result.includes('姿が見られました'));console.log('  example:',result);
});
test('de-aru variants include voiced ending and preserve meaning',()=>{
 const result=run('composeObservations([{text:"理科では、観察に取り組んでいる。",category:"理科"},{text:"理科では、学習に励んでいる。",category:"理科"}],"b",0)');
 assert(result.includes('励んでいる姿が見られる。'));
});
test('unit label alone does not invent conduct',()=>{
 $('unit').value='工業生産を支える運輸と貿易';$('kw').value='東京港、輸入品';run('build()');assert.equal(res.textContent,'');assert($('context-note').textContent.includes('未反映'));
});
test('selected generic observation receives explicit unit and keywords without fabrication',()=>{
 $('unit').value='運輸と貿易';$('kw').value='東京港、輸入品';run('var gi=DATA.findIndex(g=>g.g==="社会科");sel[gi+"-0"]=true;build()');
 assert(res.textContent.startsWith('「運輸と貿易」で東京港や輸入品を扱う学習では、'));assert(res.textContent.includes('地図や統計'));
});
test('unrelated subjects never get the same unit context',()=>{
 $('unit').value='運輸と貿易';run('var gi=DATA.findIndex(g=>g.g==="社会科"),ga=DATA.findIndex(g=>g.g==="算数");sel[gi+"-0"]=true;sel[ga+"-0"]=true;build()');assert(!res.textContent.includes('運輸と貿易'));assert(res.textContent.includes('社会科'));assert(res.textContent.includes('算数'));
});
test('actual personal episode and at least one selected observation survive severe length limit',()=>{
 $('episode').value='友達に図を示して、説明していました。';$('target').value='10';run('var gi=DATA.findIndex(g=>g.g==="算数");sel[gi+"-0"]=true;sel[gi+"-1"]=true;build()');assert(res.textContent.includes('友達に図を示して'));assert(res.textContent.includes('算数'));assert($('quality-note').textContent.includes('省いた選択項目'));assert($('quality-note').textContent.includes('目安を超え'));
});
test('all-content mode restores omitted observations',()=>{
 $('episode').value='友達に図を示して、説明していました。';$('target').value='10';run('var gi=DATA.findIndex(g=>g.g==="算数");sel[gi+"-0"]=true;sel[gi+"-1"]=true;build()');const fitted=res.textContent;run('setLengthMode("all");build()');assert(res.textContent.length>fitted.length);assert(!$('quality-note').textContent.includes('省いた選択項目'));
});
test('episode keeps internal quotation, numeric decimal and each sentence',()=>{
 const r=run('refine("友達に「なぜ？」と聞いた。3.5cmを測っていた。","a")');assert.equal(r.text,'友達に「なぜ？」と聞きました。3.5cmを測っていました。');assert(r.notes[0].includes('2か所'));
});
test('unsupported adjective ending remains grammatical and asks teacher to review',()=>{
 const r=run('refine("楽しいです。","b")');assert.equal(r.text,'楽しいです。');assert(r.notes.join('').includes('確認'));assert.equal(run('refine("楽しかったです。","b").text'),'楽しかった。');assert.equal(run('refine("友達を助けていました。","b").text'),'友達を助けていた。');
});
test('punctuation inside quotations and consecutive punctuation preserved',()=>{
 assert.equal(run('refine("「どうして！？」と聞いた。楽しい！","a").text'),'「どうして！？」と聞きました。楽しい！');
});
test('good trait does not manufacture a class-wide outcome',()=>{
 run('goodSel=0;build()');assert(res.textContent.includes('声をかけていました'));assert(!res.textContent.includes('学級全体'));
});
test('duplicate check detects exact repeated text despite connective and ending variation',()=>{
 res.textContent='図を使って考えていました。また、図を使って考えている姿が見られました。';run('duplicateCheck()');const box=$('dupresult');assert(box.children[1].children.some(x=>x.textContent.includes('1・2文目')));
});
test('similarity checks are non-destructive',()=>{
 res.textContent='観察や実験の結果を分かりやすくノートに整理していました。観察や実験の結果を分かりやすくノートに整理し、説明していました。';const original=res.textContent;run('duplicateCheck()');assert.equal(res.textContent,original);assert($('dupresult').children[1].children.some(x=>x.textContent.includes('似ている候補')));
});
console.log('All quality regression tests passed.');
