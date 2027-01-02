const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
// Dependency-free smoke tests for the static UI. Browser interaction is checked separately.
function setup(file){
 const source=fs.readFileSync(file,'utf8'),script=source.match(/<script>([\s\S]*?)<\/script>/)[1];
 const stripped=source.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
 const top={tag:'root',attrs:{},text:'',children:[]},stack=[top];
 const voids=new Set(['meta','link','img','input','br','hr','source','area','wbr','base','col','embed','param','track']);
 for(const tok of stripped.match(/<!--[\s\S]*?-->|<![^>]*>|<\/?[a-z][^>]*>|[^<]+/gi)||[]){
  if(tok.startsWith('<!'))continue;
  if(tok.startsWith('</')){let tag=tok.match(/^<\/([\w-]+)/)[1].toLowerCase();for(let i=stack.length-1;i>0;i--)if(stack[i].tag===tag){stack.length=i;break}continue}
  if(tok.startsWith('<')){
   let m=tok.match(/^<([\w-]+)([\s\S]*?)>$/),tag=m[1].toLowerCase(),attrs={};
   for(let x of m[2].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))attrs[x[1]]=x[2]??x[3]??x[4]??'';
   let el={tag,attrs,text:'',children:[]};stack.at(-1).children.push(el);
   // The markup uses HTML's optional </option> in its datalist only.
   if(!voids.has(tag)&&!tok.endsWith('/>'))stack.push(el);
  }else stack.at(-1).text+=tok;
 }

 class Element{
  constructor(tag,attrs={},text=''){this.tagName=tag.toUpperCase();this.attrs={...attrs};this.childNodes=[];this.style={display:''};this._text=text;this.value=attrs.value||'';this.hidden='hidden' in attrs;this.open='open' in attrs;this.listeners={};this.classList={add:(x)=>{let a=new Set(this.className.split(/\s+/).filter(Boolean));a.add(x);this.className=[...a].join(' ')},remove:x=>{this.className=this.className.split(/\s+/).filter(y=>y!==x).join(' ')},toggle:(x,on)=>{if(on)this.classList.add(x);else this.classList.remove(x)}}}
  get children(){return this.childNodes}
  get firstChild(){return this.childNodes[0]}
  get className(){return this.attrs.class||''}set className(s){this.attrs.class=s}
  get textContent(){return this._text+this.children.map(x=>x.textContent).join('')}set textContent(s){this._text=String(s);this.childNodes=[]}
  get offsetWidth(){return 100}
  setAttribute(k,v){this.attrs[k]=String(v)}getAttribute(k){return this.attrs[k]??null}
  appendChild(e){this.childNodes.push(e);e.parentElement=this;return e}
  addEventListener(n,f){(this.listeners[n]??=[]).push(f)}
  dispatch(n){const ev={preventDefault(){},key:'Enter'};this['on'+n]?.call(this,ev);for(const f of this.listeners[n]||[])f.call(this,ev)}
  click(){this.dispatch('click')}
  scrollIntoView(){}
  matches(sel){
   let m=sel.match(/^[a-z]+/i);if(m&&this.tagName!==m[0].toUpperCase())return false;
   m=sel.match(/#([\w-]+)/);if(m&&this.attrs.id!==m[1])return false;
   for(m of sel.matchAll(/\.([\w-]+)/g))if(!this.className.split(/\s+/).includes(m[1]))return false;
   for(m of sel.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g))if(!(m[1] in this.attrs)||(m[2]!==undefined&&this.attrs[m[1]]!==m[2]))return false;
   return true;
  }
  closest(s){for(let e=this;e;e=e.parentElement)if(e.matches(s))return e;return null}
  querySelectorAll(sel){
   const all=[];function walk(e){for(const c of e.children){all.push(c);walk(c)}}walk(this);
   return all.filter(e=>sel.split(',').some(branch=>{
     const tokens=branch.trim().split(/\s+/);let i=tokens.length-1;if(!e.matches(tokens[i]))return false;
     while(i>0){i--;if(tokens[i]==='>'){if(--i<0)return false;e=e.parentElement;if(!e||!e.matches(tokens[i]))return false}else{let p=e.parentElement;while(p&&!p.matches(tokens[i]))p=p.parentElement;if(!p)return false;e=p}}return true;
   }));
  }
  querySelector(s){return this.querySelectorAll(s)[0]||null}
 }
 function hydrate(j){let e=new Element(j.tag,j.attrs,j.text);j.children.forEach(c=>e.appendChild(hydrate(c)));return e}
 const root=hydrate(top);let storage={};
 root.getElementById=id=>root.querySelector('#'+id);root.createElement=tag=>new Element(tag);
 const confirmState={answer:true,messages:[]};
 const ctx=vm.createContext({document:root,window:{scrollTo(){},confirm(message){confirmState.messages.push(message);return confirmState.answer}},localStorage:{getItem(k){return storage[k]},setItem(k,v){storage[k]=v}},MutationObserver:class{observe(){}},console,setTimeout(){},navigator:{clipboard:{writeText:async()=>{}}}});
 const run=s=>vm.runInContext(s,ctx);run(script);return {root,run,$:id=>root.getElementById(id),confirmState}
}
const {root,run,$,confirmState}=setup(process.argv[2]||'index_brand_20261225_stability.html');
const eq=assert.equal;
function check(name,fn){fn();console.log("PASS",name)}
function select(id,value){$(id).value=value;$(id).dispatch('change')}
function keys(){return root.querySelectorAll('#example-list [data-k]').map(e=>e.getAttribute('data-k'))}
function chooseFirst(){root.querySelector('#example-list [data-k]').click()}
check('initial screen and fixed grade',()=>{eq($('home-screen').hidden,false);eq($('work-screen').hidden,true);eq($('live-dock').hidden,true);eq(run('GRADE'),5);eq($('grade-select').value,'5')});
check('all 2068 items reachable exactly once via catalog',()=>{
 const r=JSON.parse(run('JSON.stringify(Object.values(CATALOG).flatMap(ps=>ps.flatMap(p=>p.sections.flatMap(s=>s.refs.map(r=>r.key)))))'));
 eq(r.length,2068);eq(new Set(r).size,2068);
});
check('grade availability matches original data for all 6 grades',()=>{
 for(let n=1;n<=6;n++){
 const x=JSON.parse(run('JSON.stringify(Object.keys(CATALOG).flatMap(k=>filteredCatalog(k,'+n+').flatMap(p=>p.sections.flatMap(s=>s.refs.map(r=>r.key)))).sort())'));
 const y=JSON.parse(run('JSON.stringify(DATA.flatMap((g,gi)=>gradeAllowed(g,'+n+')?g.items.map((it,ii)=>gi+"-"+ii):[]).sort())'));
 assert.deepEqual(x,y);
 }
});
check('one visible category and identical navigation for both tabs',()=>{
 $('open-pro-mode').click();eq($('work-screen').hidden,false);eq($('live-dock').hidden,false);
 eq($('category-select').value,'学習面');eq($('tab-learning').getAttribute('aria-pressed'),'true');
 eq($('example-list').children.length,5);
 $('tab-life').click();eq($('category-select').value,'生活面');eq($('tab-life').getAttribute('aria-pressed'),'true');
 eq($('example-list').children.length,5);$('tab-learning').click();
});
check('selection persists and can be removed from any category',()=>{
 chooseFirst();let k=keys()[0];eq(run('!!sel['+JSON.stringify(k)+']'),true);let first=$('result').textContent;assert(first.length>5);
 $('tab-life').click();chooseFirst();eq(run('selectedRefs().length'),2);assert($('result').textContent.includes(first.slice(0,12)));
 assert($('selected-summary').textContent.includes('2件'));
 $('selected-list').children[0].children[1].click();eq(run('selectedRefs().length'),1);
 $('tab-learning').click();eq(root.querySelector('#example-list [data-k]').getAttribute('aria-pressed'),'false');
 $('clear').click();eq(run('selectedRefs().length'),0);eq($('result').textContent,'');
});
check('event names unique and 3 generic legacy examples merged into correct groups',()=>{
 $('tab-life').click();select('category-select','行事・特別活動');
 let opts=$('primary-select').children.map(o=>o.value);
 eq(new Set(opts).size,opts.length);eq(opts.filter(x=>x==='運動会').length,1);assert(!opts.includes('校外学習'));assert(!opts.includes('委員会・代表委員'));
 select('primary-select','運動会');eq($('secondary-select').value,'全体の姿');eq(keys()[0],'87-0');chooseFirst();assert($('result').textContent.includes('運動会'));
 select('primary-select','遠足・校外学習');eq(keys()[0],'87-1');
 select('primary-select','委員会・クラブ活動');eq(keys()[0],'87-2');
});
check('event pagination exposes all eight choices without a dead reroll button',()=>{
 select('primary-select','運動会');select('secondary-select','練習');eq(keys().length,5);
 let first=keys();eq($('catalog-pages').children[0].disabled,true);$('catalog-pages').children[2].click();eq(keys().length,3);eq($('catalog-pages').children[2].disabled,true);
 eq(new Set(first.concat(keys())).size,8);$('catalog-pages').children[0].click();assert.deepEqual(keys(),first);
});
check('unit and textbook filtering does not offer empty choices',()=>{
 $('tab-learning').click();select('category-select','国語');let opts=$('primary-select').children.map(o=>o.value);
 assert(opts.some(x=>x.includes('東京書籍')));assert(opts.some(x=>x.includes('光村図書')));
 select('primary-select',opts.find(x=>x.includes('光村図書')));
 // Every unit option has a real result, and a single-unit group has hidden subselector
 for(let o of $('secondary-select').children){select('secondary-select',o.value);assert(keys().length>0)}
 select('category-select','体育');select('grade-select','1');assert(!$('primary-select').children.some(o=>o.value==='保健'));
 select('grade-select','5');assert($('primary-select').children.some(o=>o.value==='保健'));
});
check('switch grade removes only incompatible selections',()=>{
 $('clear').click();select('category-select','国語');let p=$('primary-select').children.find(o=>o.value.includes('東京書籍'));select('primary-select',p.value);chooseFirst();
 let k=keys()[0];assert(run('!!sel['+JSON.stringify(k)+']'));
 $('tab-life').click();chooseFirst();eq(run('selectedRefs().length'),2);select('grade-select','1');eq(run('selectedRefs().length'),1);eq(run('!!sel['+JSON.stringify(k)+']'),false);
});
check('search shows each result once, pages beyond first five work',()=>{
 $('work-back').click();$('open-search-mode').click();eq($('search-screen').hidden,false);
 $('mode-search-word').value='運動会';$('mode-search-run').click();eq($('mode-search-list').children.length,5);
 let first=$('mode-search-list').children[0].textContent;assert(!$('search-pages').hidden);$('search-pages').children[2].click();assert($('mode-search-list').children[0].textContent!==first);
 $('mode-search-list').children[0].children[2].click();eq($('work-screen').hidden,false);eq($('tab-life').getAttribute('aria-pressed'),'true');eq($('category-select').value,'行事・特別活動');eq($('primary-select').value,'運動会');assert(run('selectedRefs().length')>=2);
 assert(root.querySelectorAll('#example-list [data-k]').some(b=>b.getAttribute('aria-pressed')==='true'));
 $('work-back').click();eq($('search-screen').hidden,false);assert($('mode-search-list').children[0].textContent.includes('選択済み'));
});
check('no result and blank search show no pagination',()=>{
 $('mode-search-word').value='不存在zzzzzz';$('mode-search-run').click();eq($('mode-search-list').children.length,0);eq($('search-pages').hidden,true);
 $('mode-search-word').value='';$('mode-search-run').click();eq($('mode-search-list').children.length,0);
});
check('search grade matches and correct catalog selection',()=>{
 $('mode-search-word').value='算数 ２年生';$('mode-search-run').click();assert(run('modeSearchResults.length')>0);$('mode-search-list').children[0].children[2].click();eq(run('GRADE'),2);eq($('grade-select').value,'2');eq($('category-select').value,'算数');assert(root.querySelectorAll('#example-list [data-k]').some(b=>b.getAttribute('aria-pressed')==='true'));
});
check('settings are functional and both tones available',()=>{
 $('clear').click();$('tab-life').click();chooseFirst();let a=$('result').textContent;select('tone-select','b');assert($('result').textContent!==a);select('tone-select','a');select('good-select','1');assert(run('goodSel===1'));select('close-select','0');eq(run('closeSel'),0);$('target').value='100';$('target').dispatch('input');select('length-select','all');eq(run('lengthMode'),'all');assert($('result').textContent.length>0);
});
check('episode, save and exact manual-draft restore',()=>{
 $('episode').value='友達に図を示して説明していました。';$('episode').dispatch('input');assert($('result').textContent.includes('友達に図を示して'));
 $('result').textContent='手動で編集した所見です。';$('result').dispatch('input');$('dlabel').value='テスト';$('dsave').click();$('clear').click();eq($('result').textContent,'');
 run('dapply(dload()[0])');eq($('result').textContent,'手動で編集した所見です。');eq($('live-dock-text').textContent,'手動で編集した所見です。');assert(run('selectedRefs().length')>0);
});
check('empty actions disabled, reset and no-result controls have feedback',()=>{
 $('clear').click();for(let id of ['copy','para','checkdup','dsave'])eq($(id).disabled,true);
 $('episode').value='具体的な姿を書きました。';$('episode').dispatch('input');eq($('copy').disabled,false);$('para').click();assert($('tool-status').textContent.includes('変更しません'));$('checkdup').click();assert($('dupresult').textContent.length>0);
});
check('all static action buttons and active selectors have handlers',()=>{
 for(const el of root.querySelectorAll('button[id]')) assert(typeof el.onclick==='function'||(el.listeners.click||[]).length,el.getAttribute('id'));
 for(const id of ['grade-select','category-select','primary-select','secondary-select','tone-select','good-select','close-select','length-select'])assert.equal(typeof $(id).onchange,'function',id);
});
check('manual draft remains intact if automatic wording is requested',()=>{
 $('result').textContent='先生が書いた文章です。';$('result').dispatch('input');$('para').click();eq($('result').textContent,'先生が書いた文章です。');assert($('tool-status').textContent.includes('保護'));
});
check('manual draft stays frozen across all generation inputs and catalog changes',()=>{
 const manual=$('result').textContent;confirmState.messages.length=0;confirmState.answer=false;
 for(const [id,value] of [['tone-select','b'],['good-select','0'],['close-select','1'],['length-select','all']])select(id,value);
 for(const [id,value] of [['unit','運輸と貿易'],['kw','地図'],['target','200'],['episode','友達と資料を読み比べていました。']]){
  $(id).value=value;$(id).dispatch('input');eq($('result').textContent,manual);
 }
 $('tab-learning').click();chooseFirst();eq($('result').textContent,manual);eq(run('selectedRefs().length'),1);
 $('selected-list').children[0].children[1].click();eq(run('selectedRefs().length'),0);eq($('result').textContent,manual);
 eq(confirmState.messages.length,0);eq($('live-dock-text').textContent,manual);assert($('live-count').textContent.includes('保護中'));
 assert($('manual-status').textContent.includes('反映されません'));assert($('context-note').textContent.includes('保護中'));assert($('epnote').textContent.includes('保護中'));eq($('regenerate').hidden,false);
});
check('explicit regeneration asks once; cancel preserves draft and acceptance applies settings',()=>{
 const manual=$('result').textContent;confirmState.messages.length=0;
 $('regenerate').click();eq(confirmState.messages.length,1);eq($('result').textContent,manual);eq($('regenerate').hidden,false);
 assert($('context-note').textContent.includes('保護中'));
 confirmState.answer=true;$('regenerate').click();eq(confirmState.messages.length,2);assert($('result').textContent.includes('友達と資料を読み比べて'));assert($('result').textContent!==manual);eq(run('manualEdited'),false);eq($('regenerate').hidden,true);
 eq($('manual-status').textContent,'');assert(!$('live-count').textContent.includes('保護中'));
});
check('regenerating identical text does not interrupt or prompt',()=>{
 const original=$('result').textContent;$('result').dispatch('input');confirmState.messages.length=0;confirmState.answer=false;
 $('regenerate').click();eq(confirmState.messages.length,0);eq($('result').textContent,original);eq(run('manualEdited'),false);
});
check('search additions also preserve the manually edited text without a prompt',()=>{
 $('result').textContent='検索から追加しても本文を残します。';$('result').dispatch('input');
 $('work-back').click();if($('search-screen').hidden===true)$('open-search-mode').click();
 $('mode-search-word').value='運動会';$('mode-search-run').click();confirmState.messages.length=0;
 $('mode-search-list').children[0].children[2].click();eq($('result').textContent,'検索から追加しても本文を残します。');
 assert(run('selectedRefs().length')>0);eq(confirmState.messages.length,0);eq($('regenerate').hidden,false);
});
check('cancelled restore and reset preserve both the protected text and selected settings',()=>{
 const before=run('JSON.stringify(sel)'),manual=$('result').textContent;confirmState.messages.length=0;
 run('dapply(dload()[0])');eq(confirmState.messages.length,1);eq($('result').textContent,manual);eq(run('JSON.stringify(sel)'),before);
 $('clear').click();eq(confirmState.messages.length,2);eq($('result').textContent,manual);eq(run('JSON.stringify(sel)'),before);
 confirmState.answer=true;run('dapply(dload()[0])');eq($('result').textContent,'手動で編集した所見です。');eq($('regenerate').hidden,false);
 select('tone-select','b');eq($('result').textContent,'手動で編集した所見です。');
 $('clear').click();eq($('result').textContent,'');eq($('regenerate').hidden,true);eq(run('manualEdited'),false);
});
check('empty manual edits are not silently regenerated; explicit regeneration remains available',()=>{
 $('episode').value='具体的な姿を書きました。';$('episode').dispatch('input');$('result').textContent='';$('result').dispatch('input');
 $('episode').value='友達を支えていました。';$('episode').dispatch('input');eq($('result').textContent,'');eq($('copy').disabled,true);eq($('regenerate').hidden,false);
 $('regenerate').click();assert($('result').textContent.includes('友達を支えて'));eq($('copy').disabled,false);
});

// Storage tests use only synthetic draft data, never real student information.
const savedKey='shoken_drafts_v1';
function storedRaw(){return run('localStorage.getItem(DKEY)')}
function setRaw(raw){run('localStorage.setItem(DKEY,'+JSON.stringify(raw)+')')}
function fixture(n){
 const sample=JSON.parse(storedRaw())[0];
 return Array.from({length:n},(_,i)=>({...sample,label:'テスト'+i,text:'保存済み文章'+i+'。',time:'2026/12/29 00:00:'+i}));
}
check('100th save succeeds; 101st is refused without changing any saved draft or current work',()=>{
 eq(run('DKEY'),savedKey);
 assert($('dcount').textContent.includes('1 / 100件'));
 const original=fixture(99);setRaw(JSON.stringify(original));run('drender()');
 eq($('dlist').children.length,99);assert($('dcount').textContent.includes('99 / 100件'));
 $('result').textContent='100件目の文章です。';$('result').dispatch('input');$('dsave').click();
 const full=storedRaw(),drafts=JSON.parse(full);
 eq(drafts.length,100);eq(drafts[0].text,'100件目の文章です。');assert.deepEqual(drafts.slice(1),original);
 assert($('dcount').textContent.includes('100 / 100件'));assert($('dcount').textContent.includes('上限'));
 $('result').textContent='101件目の編集中の文章です。';$('result').dispatch('input');$('dlabel').value='新しいメモ';$('dsave').click();
 eq(storedRaw(),full);eq($('result').textContent,'101件目の編集中の文章です。');eq($('dlabel').value,'新しいメモ');
 eq($('dlist').children.length,100);assert($('dmsg').textContent.includes('新規保存できません'));assert($('dmsg').textContent.includes('既存の下書きは削除されません'));
});
check('pre-existing over-limit data is retained exactly, never truncated',()=>{
 const past=JSON.stringify(fixture(102));setRaw(past);run('drender()');$('dsave').click();
 eq(storedRaw(),past);eq($('dlist').children.length,102);assert($('dcount').textContent.includes('102 / 100件'));
});
check('stale deletion after a storage change is refused and list refreshes',()=>{
 const orig=fixture(100);setRaw(JSON.stringify(orig));run('drender()');
 const stale=$('dlist').children[0].children[3];
 orig.unshift({...orig[0],label:'別タブの追加',text:'別タブの文章。'});orig.pop();
 const changed=JSON.stringify(orig);setRaw(changed);
 confirmState.answer=true;stale.click();
 eq(storedRaw(),changed);assert($('dmsg').textContent.includes('保存内容が変更されました'));assert($('dlist').children[0].textContent.includes('別タブの追加'));
});
check('deletion requires confirmation, deletes only selected draft, then allows a new save',()=>{
 const before=storedRaw(),original=JSON.parse(before),current=$('result').textContent;
 confirmState.messages.length=0;confirmState.answer=false;$('dlist').children[2].children[3].click();
 eq(storedRaw(),before);eq(confirmState.messages.length,1);
 confirmState.answer=true;$('dlist').children[2].children[3].click();
 const expected=original.filter((_,i)=>i!==2);
 assert.deepEqual(JSON.parse(storedRaw()),expected);eq($('result').textContent,current);assert($('dcount').textContent.includes('99 / 100件'));
 assert($('dmsg').textContent.includes('選択した下書きを削除'));
 $('dsave').click();const after=JSON.parse(storedRaw());eq(after.length,100);eq(after[0].text,current);assert.deepEqual(after.slice(1),expected);
});
check('invalid JSON, non-array and unreadable draft data are not overwritten',()=>{
 const valid=storedRaw(),manual=$('result').textContent;
 for(const invalid of ['', '{broken', '{}', 'null', '[null]', '[{"text":42}]']){
  setRaw(invalid);run('drender()');eq($('dlist').children.length,0);assert($('dlist').textContent.includes('停止'));
  $('dsave').click();eq(storedRaw(),invalid);eq($('result').textContent,manual);assert($('dmsg').textContent.includes('新規保存しませんでした'));
 }
 setRaw(valid);run('drender()');
 const stale=$('dlist').children[0].children[3];
 run('var readBefore=localStorage.getItem;localStorage.getItem=function(){throw new Error("blocked read")}');
 try{stale.click();assert($('dmsg').textContent.includes('削除しませんでした'));$('dsave').click();assert($('dmsg').textContent.includes('新規保存しませんでした'))}
 finally{run('localStorage.getItem=readBefore;drender()')}
 eq(storedRaw(),valid);eq($('result').textContent,manual);
});
check('storage write failure preserves old drafts, current input and reports save/delete failure',()=>{
 const old=JSON.stringify(fixture(99));setRaw(old);run('drender()');
 const current=$('result').textContent;
 run('var writeBefore=localStorage.setItem;localStorage.setItem=function(){throw new Error("QuotaExceededError")}');
 try{
  $('dsave').click();eq(storedRaw(),old);eq($('result').textContent,current);assert($('dmsg').textContent.includes('保存できませんでした'));assert($('dcount').textContent.includes('99 / 100件'));
  confirmState.answer=true;$('dlist').children[0].children[3].click();eq(storedRaw(),old);assert($('dmsg').textContent.includes('削除できませんでした'));eq($('dlist').children.length,99);
 }finally{run('localStorage.setItem=writeBefore')}
});
// Restoring another draft must guard generated text as well as direct edits.
check('cancelled restore preserves generated text, preview, selections, settings and saved data',()=>{
 const ui=setup(process.argv[2]||'index_brand_20261225_stability.html'),$=ui.$,run=ui.run,cf=ui.confirmState;
 $('open-pro-mode').click();
 ui.root.querySelector('#example-list [data-k]').click();
 $('dlabel').value='保存した下書き';$('dsave').click();
 $('clear').click();$('tab-life').click();ui.root.querySelector('#example-list [data-k]').click();
 $('tone-select').value='b';$('tone-select').dispatch('change');
 for(const [id,value] of [['episode','友達に声をかけていました。'],['unit','学習の記録'],['kw','資料'],['target','200']]){
  $(id).value=value;$(id).dispatch('input');
 }
 $('dlabel').value='編集中のメモ';
 const snapshot=()=>JSON.stringify({
  state:run('JSON.stringify({sel,goodSel,closeSel,tone,GRADE,TBS,vseed,lengthMode,manualEdited,modeMemory,activeMode,activeCategory,chosenPrimary,chosenSecondary,catalogPage})'),
  inputs:['unit','kw','target','episode','dlabel','grade-select','tone-select','length-select','category-select','primary-select','secondary-select'].map(id=>$(id).value),
  text:['result','live-dock-text','live-count','selected-summary','dmsg'].map(id=>$(id).textContent),
  storage:run('localStorage.getItem(DKEY)')
 });
 eq(run('manualEdited'),false);assert($('result').textContent.length>0);
 assert($('result').textContent!==run('dload()[0].text'));
 const before=snapshot();cf.messages.length=0;cf.answer=false;
 $('dlist').children[0].children[2].click();eq(cf.messages.length,1);eq(snapshot(),before);
 cf.answer=true;$('dlist').children[0].children[2].click();
 eq(cf.messages.length,2);eq($('result').textContent,run('dload()[0].text'));eq($('live-dock-text').textContent,$('result').textContent);eq(run('manualEdited'),true);
});
check('identical generated text and a blank new draft restore without unnecessary confirmation',()=>{
 const ui=setup(process.argv[2]||'index_brand_20261225_stability.html'),$=ui.$,run=ui.run,cf=ui.confirmState;
 $('open-pro-mode').click();ui.root.querySelector('#example-list [data-k]').click();$('dsave').click();
 const saved=$('result').textContent;eq(run('manualEdited'),false);
 cf.messages.length=0;cf.answer=false;$('dlist').children[0].children[2].click();
 eq(cf.messages.length,0);eq($('result').textContent,saved);eq(run('manualEdited'),true);
 cf.answer=true;$('clear').click();eq($('result').textContent,'');eq(run('manualEdited'),false);
 cf.messages.length=0;cf.answer=false;$('dlist').children[0].children[2].click();
 eq(cf.messages.length,0);eq($('result').textContent,saved);
});
check('legacy draft without saved text prompts before replacing generated text',()=>{
 const ui=setup(process.argv[2]||'index_brand_20261225_stability.html'),$=ui.$,run=ui.run,cf=ui.confirmState;
 $('open-pro-mode').click();ui.root.querySelector('#example-list [data-k]').click();$('dsave').click();
 run('var old=dload()[0];delete old.text;dstore([old]);drender()');
 $('episode').value='工夫して取り組んでいました。';$('episode').dispatch('input');
 const before=$('result').textContent,selection=run('JSON.stringify(sel)');
 eq(run('manualEdited'),false);cf.answer=false;cf.messages.length=0;
 $('dlist').children[0].children[2].click();
 eq(cf.messages.length,1);eq($('result').textContent,before);eq(run('JSON.stringify(sel)'),selection);eq($('episode').value,'工夫して取り組んでいました。');
 cf.answer=true;$('dlist').children[0].children[2].click();
 eq(cf.messages.length,2);eq($('episode').value,'');assert($('result').textContent!==before);
});
check('explicitly emptied manual text still requires confirmation before restore',()=>{
 const ui=setup(process.argv[2]||'index_brand_20261225_stability.html'),$=ui.$,run=ui.run,cf=ui.confirmState;
 $('open-pro-mode').click();ui.root.querySelector('#example-list [data-k]').click();$('dsave').click();
 $('result').textContent='';$('result').dispatch('input');eq(run('manualEdited'),true);
 cf.answer=false;cf.messages.length=0;$('dlist').children[0].children[2].click();
 eq(cf.messages.length,1);eq($('result').textContent,'');eq(run('manualEdited'),true);
});
console.log('ALL UI CHECKS PASSED');
