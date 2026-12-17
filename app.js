'use strict';
let simDate='',liveSnapshot=null;const LIVE_KEY='study-design-v1',TEST_KEY='study-design-test-v1';
const $=id=>document.getElementById(id), esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), uid=()=>Math.random().toString(36).slice(2)+Date.now().toString(36), day=d=>{let x=new Date(d+'T12:00:00');return x}, fmt=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`, today=()=>simDate||fmt(new Date()), add=(d,n)=>{let x=day(d);x.setDate(x.getDate()+n);return fmt(x)}, week=d=>add(d,-((day(d).getDay()+6)%7)), diff=(a,b)=>Math.round((day(b)-day(a))/86400000), num=(x,min=0)=>Math.max(min,Math.floor(Number(x)||0));
const defaults=()=>({version:1,projects:[],tasks:[],weeks:{},scores:[],months:{},settings:{weekly:'22:00',monthly:'22:00',daily:'23:00'},weekSettings:{}});let S;try{S=JSON.parse(localStorage.getItem('study-design-v1'))||defaults()}catch{S=defaults()}let page='home', selected='', date=today();
function save(){try{localStorage.setItem(simDate?TEST_KEY:LIVE_KEY,JSON.stringify(simDate?{date:simDate,state:S}:S));showSaved()}catch(e){alert('저장 실패: 백업을 내려받으세요.')}}function go(p){rememberScroll();page=p;render(true)}function btn(t,js,cl=''){return `<button class="${cl}" onclick="${js}">${esc(t)}</button>`}function field(l,id,v='',type='text',extra=''){return `<label>${l}<input id="${id}" type="${type}" value="${esc(v)}" ${extra}></label>`}function sel(l,id,vals,v){return `<label>${l}<select id="${id}">${vals.map(x=>`<option value="${esc(x[0])}" ${String(x[0])===String(v)?'selected':''}>${esc(x[1])}</option>`).join('')}</select></label>`}function val(id){return $(id).value}function modal(title,html,fn){$('dlg').innerHTML=`<h2 tabindex="-1" autofocus class="dialog-title">${esc(title)}</h2><form id="mf">${html}<div class="row" style="margin-top:15px"><button class="primary" type="submit">저장</button><button type="button" onclick="closeDialog()">취소</button></div></form>`;$('mf').onsubmit=e=>{e.preventDefault();if(fn()!==false){closeDialog();save();render()}};showDialog()}function proj(){return S.projects.find(p=>p.id===selected)}function typ(p,id){return p.types.find(t=>t.id===id)}function book(p,id){return p.books.find(b=>b.id===id)}
// Allocation mode and unit registry. Old projects retain their previous scheduling
// until the user explicitly saves a new allocation mode.
const unitsOf=p=>[...new Set([...(p?.units||[]),...(p?.types||[]).map(t=>t.unit)].map(x=>String(x).trim()).filter(Boolean))];
const modeOf=p=>p.allocationMode==='su'&&unitsOf(p).length>=2?'su':p.allocationMode==='fixed'&&unitsOf(p).length>=2?'fixed':'direct';
const modeText=p=>modeOf(p)==='su'?'SU 배정':modeOf(p)==='fixed'?'단위별 고정량':unitsOf(p).length>=2?'기존 직접 배정 (설정에서 선택 가능)':'직접 배정';
const coef=t=>[.6,.8,1,1.2,1.5].includes(Number(t.burden))?Number(t.burden):1;
const suLimit=p=>Number(p.dailySU)>0?Number(p.dailySU):p.minutes/10;
const suPer=t=>t.minutes/10*coef(t);
const fixedLimit=(p,u)=>Math.max(0,num(p.fixedTargets?.[u]??0));
const numberText=x=>Number(x.toFixed(2)).toLocaleString('ko-KR');
let unitDraft=null;
function editProject(id){
  let p=S.projects.find(x=>x.id===id);
  unitDraft={units:unitsOf(p),mode:p?.allocationMode||'',targets:Object.fromEntries(unitsOf(p).map(u=>[u,p?.fixedTargets?.[u]??Math.max(1,(p?.types||[]).filter(t=>t.unit===u).reduce((a,t)=>a+t.max,0))])),su:p?.dailySU??(p?.minutes||120)/10,used:new Set((p?.types||[]).map(t=>t.unit))};
  modal('프로젝트 설정',`<div class="grid">${field('프로그램 명칭','pn',p?.name||'','text','required')}${field('시작일','ps',p?.start||today(),'date','required')}${field('종료일','pe',p?.end||add(today(),365),'date','required')}${field('색상','pc',p?.color||'#527db5','color')}${field('하루 학습 가능 시간(분)','pm',p?.minutes||120,'number','min="1" required')}</div><fieldset><legend>학습 단위</legend><div class="row"><div class="grow"><input id="newUnit" placeholder="예: 문항, 지문, 강, 페이지" maxlength="24" aria-label="새 학습 단위"></div><button type="button" onclick="addUnit()">＋ 추가</button></div><div id="unitRows"></div><div id="unitMode"></div></fieldset>`,()=>{
    collectUnits();
    if(!val('pn').trim()||val('ps')>val('pe')||diff(val('ps'),val('pe'))>3653)return alert('명칭 및 기간을 확인하세요. 한 프로그램은 최대 10년까지 설정할 수 있습니다.'),false;
    if(p&&p.blocks.some(b=>b.start<val('ps')||b.end>val('pe')))return alert('가이드라인 블록이 새 기간 밖에 있습니다. 먼저 블록을 조정하세요.'),false;
    if(p&&S.tasks.some(t=>t.project===p.id&&!t.cancelled&&(t.date<val('ps')||t.date>val('pe'))))return alert('기존 배정 기록이 새 기간 밖에 있습니다. 기존 기록 보호를 위해 기간을 유지해 주세요.'),false;
    if(!unitDraft.units.length)return alert('학습 단위를 하나 이상 추가하세요.'),false;
    if(unitDraft.units.length>=2&&!['su','fixed'].includes(unitDraft.mode))return alert('SU 사용 여부를 선택하세요.'),false;
    let mode=unitDraft.units.length===1?'direct':unitDraft.mode;
    if(mode==='fixed'&&unitDraft.units.some(u=>!Number.isInteger(Number(unitDraft.targets[u]))||Number(unitDraft.targets[u])<1))return alert('단위별 일일 목표량을 1 이상의 정수로 입력하세요.'),false;
    if(mode==='su'&&!(Number(unitDraft.su)>0))return alert('일일 SU 한도를 입력하세요.'),false;
    let o={name:val('pn').trim(),start:val('ps'),end:val('pe'),color:val('pc'),minutes:num(val('pm'),1),units:[...unitDraft.units],allocationMode:mode,fixedTargets:Object.fromEntries(unitDraft.units.map(u=>[u,Math.max(1,num(unitDraft.targets[u],1))])),dailySU:Number(unitDraft.su)||12};
    if(p)Object.assign(p,o);else{p={id:uid(),types:[],books:[],blocks:[],notes:[],palette:structuredClone(paletteDefaults),notesMigrated:true,...o};S.projects.push(p)}
    selected=p.id;page=id?'basic':'project';
  });
  $('newUnit').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addUnit()}});
  renderUnits();
}
function collectUnits(){
  const chosen=document.querySelector('input[name="allocationMode"]:checked');
  if(chosen)unitDraft.mode=chosen.value;
  if($('dailySU'))unitDraft.su=val('dailySU');
  unitDraft.units.forEach((u,i)=>{if($('unitGoal'+i))unitDraft.targets[u]=val('unitGoal'+i)});
}
function addUnit(){
  let name=val('newUnit').trim();
  if(!name)return;
  if(unitDraft.units.includes(name))return alert('이미 등록된 단위입니다.');
  collectUnits();
  unitDraft.units.push(name);Object.defineProperty(unitDraft.targets,name,{value:1,writable:true,enumerable:true,configurable:true});
  if(unitDraft.units.length===2)unitDraft.mode='';
  $('newUnit').value='';renderUnits();
}
function removeUnit(i){
  collectUnits();let u=unitDraft.units[i];
  if(unitDraft.used.has(u))return alert('트랙에서 사용 중인 단위는 삭제할 수 없습니다.');
  unitDraft.units.splice(i,1);if(unitDraft.units.length<2)unitDraft.mode='';renderUnits();
}
function chooseMode(v){collectUnits();unitDraft.mode=v;renderUnits()}
function renderUnits(){
  let d=unitDraft;
  $('unitRows').innerHTML=d.units.map((u,i)=>`<div class="row unit-row"><b class="grow">${esc(u)}</b>${d.used.has(u)?'<span class="muted">트랙 연결됨</span>':`<button type="button" onclick="removeUnit(${i})" aria-label="단위 삭제">×</button>`}</div>`).join('')||'<p class="muted">학습 단위를 추가하세요.</p>';
  $('unitMode').innerHTML=d.units.length<2?(d.units.length?'<p class="muted">단일 학습 단위 · 기존 직접 배정 방식</p>':''):`<div class="unit-alert" role="status"><b>SU를 사용하시겠습니까?</b><p class="muted">학습 단위가 2개 이상입니다. SU를 쓰면 각 활동의 시간과 부담을 공통 단위로 환산합니다.</p><label class="choice"><input type="radio" name="allocationMode" value="su" ${d.mode==='su'?'checked':''} onchange="chooseMode('su')"> 사용 · SU 기반 배정</label><label class="choice"><input type="radio" name="allocationMode" value="fixed" ${d.mode==='fixed'?'checked':''} onchange="chooseMode('fixed')"> 사용하지 않음 · 단위별 고정량</label></div>${d.mode==='su'?field('일일 최대 SU','dailySU',d.su,'number','min="0.1" step="0.1" required')+'<p class="muted">1 SU = 보통 부담의 10분. 시간 한도도 함께 적용됩니다.</p>':d.mode==='fixed'?'<div class="grid">'+d.units.map((u,i)=>field(esc(u)+' · 하루 목표량','unitGoal'+i,d.targets[u]??1,'number','min="1" step="1" required')).join('')+'</div><p class="muted">같은 단위의 여러 트랙이 이 목표량을 공유합니다. 교재·요일·시간 제한으로 부족할 수 있습니다.</p>':''}`;
}
function editType(id){
  let p=proj(),t=typ(p,id),units=unitsOf(p);
  if(!units.length)return alert('기본 정보에서 학습 단위를 먼저 등록하세요.');
  modal('교재 유형 / 트랙',`<div class="grid">${field('유형명','tn',t?.name||'','text','required')}${sel('학습 단위','tu',units.map(u=>[u,u]),t?.unit||units[0])}${field('대표 교재명','tr',t?.representative||'')}${field('대표 분량','tv',t?.volume||100,'number','min="1" required')}${field('예상 권수','tc',t?.count??1,'number','min="0" required')}${field('기본 회독','tt',t?.repeat||1,'number','min="1" required')}${field('일일 최대량','tm',t?.max||20,'number','min="1" required')}${field('단위당 예상 분','ti',t?.minutes||5,'number','min="0.1" step="0.1" required')}${modeOf(p)==='su'?sel('학습 부담 계수','tf',[[.6,'매우 낮음 · 0.6'],[.8,'낮음 · 0.8'],[1,'보통 · 1.0'],[1.2,'높음 · 1.2'],[1.5,'매우 높음 · 1.5']],coef(t||{})):''}</div>${modeOf(p)==='su'?'<p class="muted" id="suPreview"></p>':''}`,()=>{
    if(t&&t.unit!==val('tu')&&p.books.some(b=>b.type===t.id))return alert('교재가 연결된 트랙의 단위는 변경할 수 없습니다.'),false;
    let o={name:val('tn'),unit:val('tu'),representative:val('tr'),volume:num(val('tv'),1),count:num(val('tc')),repeat:num(val('tt'),1),max:num(val('tm'),1),minutes:Math.max(.1,Number(val('ti'))),burden:$('tf')?Number(val('tf')):coef(t||{})};
    if(t)Object.assign(t,o);else p.types.push({id:uid(),...o})
  });
  if($('suPreview')){let update=()=>{$('suPreview').textContent='단위당 '+numberText(Math.max(0,Number(val('ti'))||0)/10*Number(val('tf')))+' SU'};$('ti').oninput=update;$('tf').onchange=update;update()}
}
const weekdays=['일','월','화','수','목','금','토']; const bookDays=b=>b?.days??[1,2,3,4,5,6]; const dayText=b=>bookDays(b).map(d=>weekdays[d]).join(' · ');
function editBook(id,tid){let p=proj(),b=book(p,id);if(!p.types.length)return alert('먼저 교재 유형을 등록하세요.');modal('교재 등록',`<div class="grid">${field('교재명','bn',b?.name||'','text','required')}${sel('유형','bt',p.types.map(t=>[t.id,t.name]),b?.type||tid)}${sel('상태','bs',[['ready','보유 중'],['planned','구매 예정'],['unreleased','미출간']],b?.status||'ready')}${field('실제 분량 (미확정은 0)','bv',b?.volume??0,'number','min="0" required')}${field('회독 (0이면 유형 기본값)','br',b?.repeat??0,'number','min="0"')}${sel('난이도','bd',[[0,'미확정'],[1,'하'],[2,'중'],[3,'중상'],[4,'상'],[5,'최상']],b?.difficulty??0)}${sel('우선순위','bp',[[1,'필수'],[2,'권장'],[3,'선택']],b?.priority||2)}${field('사용 가능일','ba',b?.available||'','date')}${field('정보 출처 URL','bu',b?.source||'','url')}${field('확인일','bc',b?.checked||'','date')}</div><fieldset><legend>정규 배정 요일</legend><div class="daypick">${[1,2,3,4,5,6].map(d=>`<label><input type="checkbox" id="bd${d}" ${bookDays(b).includes(d)?'checked':''}>${weekdays[d]}</label>`).join('')}</div><p class="muted">일요일은 보충 학습 전용입니다. 확정된 주간 목표는 유지됩니다.</p></fieldset>`,()=>{let days=[1,2,3,4,5,6].filter(d=>$('bd'+d).checked);if(!days.length)return alert('요일을 하나 이상 선택하세요.'),false;let o={days,name:val('bn'),type:val('bt'),status:val('bs'),volume:num(val('bv')),repeat:num(val('br')),difficulty:num(val('bd')),priority:num(val('bp')),available:val('ba'),source:val('bu'),checked:val('bc')};if(b&&S.tasks.some(x=>x.book===b.id)&&(b.type!==o.type||b.volume!==o.volume||b.repeat!==o.repeat))return alert('배정 기록이 있는 교재의 유형·분량·회독은 변경할 수 없습니다.'),false;if(b&&b.status!==o.status&&S.tasks.some(x=>x.book===b.id&&!x.done&&!x.cancelled&&S.weeks[week(x.date)]&&!S.weeks[week(x.date)].closed))return alert('확정 주간에 포함된 교재의 상태 변경은 월간 피드백에서 예약하세요.'),false;if(b)Object.assign(b,o);else p.books.push({id:uid(),excluded:false,...o})})}
function target(p,b){return b.volume*(b.repeat||typ(p,b.type)?.repeat||1)}function assigned(b){return S.tasks.filter(t=>t.book===b.id&&!t.cancelled).reduce((a,t)=>a+t.qty,0)}function completed(b){return S.tasks.filter(t=>t.book===b.id&&t.done&&!t.cancelled).reduce((a,t)=>a+t.qty,0)}function active(p,t,d){return p.blocks.filter(b=>b.type===t.id&&b.start<=d&&b.end>=d).sort((a,b)=>b.start.localeCompare(a.start)||p.blocks.indexOf(b)-p.blocks.indexOf(a))[0]}
// One daily ledger shared by all tracks. SU and minutes are separate limits.
function ledger(p,dt){
  const config=effective(p,week(dt)),mode=modeOf(p),counts=new Map(),unitCounts=new Map();let time=0,su=0;
  const cost=(t,q,task)=>({time:task?.estimatedMinutes??q*t.minutes,su:task?.estimatedSU??q*suPer(t)});
  function use(t,q,c){time+=c.time;su+=c.su;counts.set(t.id,(counts.get(t.id)||0)+q);unitCounts.set(t.unit,(unitCounts.get(t.unit)||0)+q)}
  function cap(t,g,catchup=false){
    const limit=Math.min(t.max,config.tracks?.[t.id]??t.max); const max=catchup?limit:(!limit||!g.density?0:Math.max(1,Math.floor(limit*g.density/100)));
    return Math.max(0,Math.min(max-(counts.get(t.id)||0),mode==='fixed'&&!catchup?(config.fixed?.[t.unit]??fixedLimit(p,t.unit))-(unitCounts.get(t.unit)||0):Infinity));
  }
  function fits(t,q,g,task,catchup=false){let c=cost(t,q,task);return q<=cap(t,g,catchup)&&time+c.time<=config.minutes+1e-7&&(mode!=='su'||su+c.su<=config.su+1e-7)}
  function apply(t,q,task){let c=cost(t,q,task);use(t,q,c);return {estimatedMinutes:c.time,estimatedSU:mode==='su'?c.su:null,unitSnapshot:t.unit}}
  for(let task of S.tasks.filter(x=>x.project===p.id&&x.date===dt&&!x.cancelled)){let t=typ(p,task.type);if(t)use(t,task.qty,cost(t,task.qty,task))}
  return {mode,cap,fits,apply,counts};
}
function eligibleBook(b,g,dt,catchup=false){return b&&!b.excluded&&b.status==='ready'&&b.volume>0&&(catchup||bookDays(b).includes(day(dt).getDay()))&&(!b.available||b.available<=dt)&&(!g.difficulty||b.difficulty===g.difficulty)}
function directPace(p,t,dt,g){
 let bs=p.books.filter(b=>b.type===t.id&&!b.excluded),expected=Math.max(t.volume*t.count*t.repeat,bs.reduce((a,b)=>a+target(p,b),0)),remaining=Math.max(0,expected-bs.reduce((a,b)=>a+assigned(b),0));
 let weight=0;for(let d=dt;d<=p.end;d=add(d,1)){if(day(d).getDay()===0)continue;let block=active(p,t,d);if(block&&block.density&&(!bs.length||bs.some(b=>bookDays(b).includes(day(d).getDay()))))weight+=block.density/100;}
 return weight>0?Math.max(1,Math.ceil(remaining/weight*g.density/100)):0
}
function plan(w){
  if(S.weeks[w])return alert('이미 확정된 주간 목표입니다.');
  if(w>week(today())&&(day(today()).getDay()!==0||w!==add(week(today()),7)))return alert('다음 주 계획은 일요일부터 확정할 수 있습니다.');
  if(w>week(today())&&S.weeks[week(today())]&&!S.weeks[week(today())].closed)return alert('이번 주 피드백을 먼저 마감하세요.');
  if(w<week(today()))return alert('지난 주에는 새 과제를 확정하지 않습니다.');
  for(const prior of Object.keys(S.weeks).filter(k=>k<w&&!S.weeks[k].closed))closeWeek(prior,false);
  applyPending(w);
  let created=[];
  for(let p of S.projects.filter(p=>!p.archived)){
    let old=S.tasks.filter(t=>t.project===p.id&&!t.done&&!t.cancelled&&t.date<w).sort((a,b)=>a.date.localeCompare(b.date));
    // Track/book allocation counters avoid overlapping question ranges across passes.
    let allocated=new Map(p.books.map(b=>[b.id,assigned(b)])),occupied=new Map(p.books.map(b=>[b.id,new Set()]));
    for(let x of S.tasks.filter(x=>x.project===p.id&&!x.cancelled)){let b=book(p,x.book),set=occupied.get(x.book);if(!b||!set)continue;for(let q=x.from;q<=x.to;q++)set.add((x.pass-1)*b.volume+q-1)}
    for(let d=0;d<6;d++){
      let dt=add(w,d);if(dt<p.start||dt>p.end||dt<today())continue;
      let L=ledger(p,dt);
      let lanes=p.types.map(t=>({t,g:active(p,t,dt)})).filter(x=>x.g);
      for(let task of [...old]){
        let lane=lanes.find(x=>x.t.id===task.type);
        if(!lane||!eligibleBook(book(p,task.book),lane.g,dt))continue;
        if(!L.fits(lane.t,task.qty,lane.g,task)){
          const total=task.qty,portion=q=>({...task,qty:q,estimatedMinutes:task.estimatedMinutes==null?null:task.estimatedMinutes*q/total,estimatedSU:task.estimatedSU==null?null:task.estimatedSU*q/total});
          let lo=0,hi=total;while(lo<hi){let q=Math.ceil((lo+hi)/2);if(L.fits(lane.t,q,lane.g,portion(q)))lo=q;else hi=q-1}
          if(!lo)continue;
          const rest={...portion(total-lo),id:uid(),from:task.from+lo,done:false,feedback:null,completedOn:null};
          Object.assign(task,portion(lo),{to:task.from+lo-1});S.tasks.push(rest);old.push(rest);
        }
        let snapshot=L.apply(lane.t,task.qty,task);
        // Preserve existing estimates; legacy unfinished tasks acquire estimates on reallocation.
        task.estimatedMinutes??=snapshot.estimatedMinutes;
        if(task.estimatedSU==null&&snapshot.estimatedSU!=null)task.estimatedSU=snapshot.estimatedSU;
        task.unitSnapshot??=snapshot.unitSnapshot;
        task.date=dt;task.carried=true;task.feedback=null;created.push(task.id);old=old.filter(x=>x.id!==task.id);
      }
      let newTasks=new Map(),pace=new Map(lanes.map(({t,g})=>[t.id,L.mode==='direct'?directPace(p,t,dt,g):Infinity]));
      function allocate(lane){
        let {t,g}=lane;
        if(!L.fits(t,1,g))return false;
        if(L.mode==='direct'&&(L.counts.get(t.id)||0)>=pace.get(t.id))return false;
        let b=p.books.filter(b=>b.type===t.id&&eligibleBook(b,g,dt)&&!old.some(x=>x.book===b.id)&&(allocated.get(b.id)||0)<target(p,b)).sort((a,b)=>a.priority-b.priority)[0];
        if(!b)return false;
        let used=occupied.get(b.id),n=0;while(used.has(n))n++;if(n>=target(p,b))return false;used.add(n);let pass=Math.floor(n/b.volume)+1,from=n%b.volume+1;
        let key=b.id+':'+pass,task=newTasks.get(key);
        let snap=L.apply(t,1);
        if(task&&task.to===from-1){task.to=from;task.qty++;task.estimatedMinutes+=snap.estimatedMinutes;if(snap.estimatedSU!=null)task.estimatedSU+=snap.estimatedSU;}
        else{task={id:uid(),project:p.id,type:t.id,book:b.id,date:dt,original:dt,qty:1,pass,from,to:from,done:false,...snap};S.tasks.push(task);newTasks.set(key,task);created.push(task.id)}
        allocated.set(b.id,(allocated.get(b.id)||0)+1);return true;
      }
      // Existing direct mode keeps track order. Mixed modes rotate through tracks
      // so an early track cannot consume the whole shared budget by default.
      if(L.mode==='direct'){for(let lane of lanes)while(allocate(lane)){}}
      else{
        const offset=lanes.length?d%lanes.length:0;
        lanes=[...lanes.slice(offset),...lanes.slice(0,offset)];
        let more=true;while(more){more=false;for(let lane of lanes)if(allocate(lane))more=true;}
      }
    }
  }
  S.weeks[w]={createdAt:today(),closed:false,ids:created,goals:created.map(id=>{let t=S.tasks.find(x=>x.id===id),p=S.projects.find(x=>x.id===t.project);return snapshot(p,t)})};save();render()
}
function taskText(p,t){
  let unit=t.unitSnapshot??typ(p,t.type)?.unit??'';
  return `${book(p,t.book)?.name||'교재'} · ${t.pass}회독 · ${t.from}–${t.to} (${t.qty}${unit})${t.estimatedSU==null?'':' · '+numberText(t.estimatedSU)+' SU'}`
}
function sunday(d){
  if(day(d).getDay()!==0||d>today()||S.weeks[week(d)]?.closed)return;
  let w=week(d),ledgers=new Map();
  for(let task of S.tasks.filter(t=>t.date>=w&&t.date<d&&!t.done&&!t.cancelled)){
    let p=S.projects.find(x=>x.id===task.project),t=p&&typ(p,task.type),b=p&&book(p,task.book),g=t&&active(p,t,d);
    if(!p||!g||!g.density||d<p.start||d>p.end||!eligibleBook(b,g,d,true))continue;
    let L=ledgers.get(p.id)||ledger(p,d);ledgers.set(p.id,L);
    if(!L.fits(t,task.qty,g,task,true))continue;
    let snap=L.apply(t,task.qty,task);task.estimatedMinutes??=snap.estimatedMinutes;if(task.estimatedSU==null&&snap.estimatedSU!=null)task.estimatedSU=snap.estimatedSU;task.unitSnapshot??=snap.unitSnapshot;
    task.date=d;task.carried=true;
  }
  save();
}
function dailySummary(p,d){
  let tasks=S.tasks.filter(x=>x.project===p.id&&x.date===d&&!x.cancelled),mode=modeOf(p);
  if(!tasks.length&&!(mode==='fixed'&&S.weeks[week(d)]&&day(d).getDay()!==0))return '';
  let suTasks=tasks.filter(t=>t.estimatedSU!=null);
  let planned=suTasks.reduce((a,t)=>a+t.estimatedSU,0),done=suTasks.filter(t=>t.done).reduce((a,t)=>a+t.estimatedSU,0);
  let time=tasks.reduce((a,t)=>a+(t.estimatedMinutes??t.qty*(typ(p,t.type)?.minutes||0)),0);
  let fixed=mode==='fixed'&&day(d).getDay()!==0?unitsOf(p).map(u=>{let n=tasks.filter(t=>(t.unitSnapshot??typ(p,t.type)?.unit)===u).reduce((a,t)=>a+t.qty,0);return `${esc(u)} ${n}/${(effective(p,week(d)).fixed[u]??fixedLimit(p,u))}`}).join(' · '):'';
  return `<div class="task muted">예상 ${numberText(time)}분${suTasks.length?' · '+numberText(done)+' / '+numberText(planned)+' SU 완료':''}${fixed?'<br>고정량 배정 (주간 설정 기준): '+fixed:''}</div>`;
}
function toggle(id,v){let t=S.tasks.find(x=>x.id===id);if(!canFeedback(t))return; t.done=v;t.completedOn=v?today():null;t.feedback=null;save();render()}
function move(id,n){let i=S.projects.findIndex(p=>p.id===id),j=i+n;if(j>=0&&j<S.projects.length){[S.projects[i],S.projects[j]]=[S.projects[j],S.projects[i]];save();render()}}
function score(p,id){let old=S.scores.find(s=>s.id===id);modal('모의고사 기록',`${field('시험지 명칭','sn',old?.name||'','text','required')}${field('점수','ss',old?.score??'','number','min="0" max="100" required')}${field('시험일','sd',old?.date||date,'date',`max="${today()}" required`)}${field('잔여 시간 (분, 선택)','st',old?.time??'','number','min="0"')}${field('취약 영역 / 특이사항','sw',old?.weak||'')}`,()=>{let o={project:p,date:val('sd'),name:val('sn').trim(),score:Number(val('ss')),time:val('st'),weak:val('sw')};if(!o.name||o.date>today())return alert('시험지명과 시험일을 확인하세요.'),false;if(old)Object.assign(old,o);else S.scores.push({id:uid(),...o})})}
function exportData(){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(simDate?{...S,testData:true}:S,null,2)],{type:'application/json'}));a.download=(simDate?'study-test-backup-':'study-backup-')+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}function importData(e){let f=e.target.files[0];if(!f)return;f.text().then(s=>{let x=JSON.parse(s);if(!validBackup(x))throw Error('형식');if(!simDate&&x.testData)return alert('시범 운영 백업은 시범 모드에서만 복원할 수 있습니다.');if(confirm('현재 데이터를 백업 파일로 교체할까요?')){S=x;migrate();save();go('home')}}).catch(()=>alert('백업 형식 오류'))}

// v0.3.0: immutable weekly targets, actual completion dates and controlled adjustments.
const paletteDefaults=[{id:'steady',name:'정규 학습',color:'#347e70',density:100,difficulty:0,duration:28},{id:'repeat',name:'반복 학습',color:'#5476bd',density:75,difficulty:0,duration:28},{id:'intense',name:'집중 학습',color:'#b67745',density:100,difficulty:0,duration:14},{id:'light',name:'부담 완화',color:'#8373aa',density:50,difficulty:0,duration:14}];
function snapshot(p,t){return {taskId:t.id,project:p.name,projectId:p.id,type:t.type,book:t.book,text:taskText(p,t),qty:t.qty,unit:t.unitSnapshot??typ(p,t.type)?.unit??'',su:t.estimatedSU??null,minutes:t.estimatedMinutes??null,scheduledDate:t.date}}
function migrate(){
 S.weekSettings??={};S.pending??=[];S.templates??=[];S.settings.daily??='23:00';
 for(const p of S.projects){p.notes??=[];p.archived??=false;if(!p.notesMigrated){if(p.goal)p.notes.push({id:uid(),title:'연간 목표',text:p.goal,ai:true});if(p.principle)p.notes.push({id:uid(),title:'학습 기조',text:p.principle,ai:true});p.notesMigrated=true;}p.palette??=structuredClone(paletteDefaults);p.blocks.forEach(b=>{b.name??='학습';b.color??=p.color;});}
 for(const [w,g] of Object.entries(S.weeks)){g.ids??=[];g.goals=(g.goals||[]).map((x,i)=>{if(x.taskId)return x;let t=S.tasks.find(t=>t.id===g.ids[i]),p=t&&S.projects.find(p=>p.id===t.project);return p?{...snapshot(p,t),...x,scheduledDate:t.original??t.date}:x});g.closed??=false;}
 for(const [m,v] of Object.entries(S.months))if(v===true)S.months[m]={closed:true,legacy:true};
}
function effective(p,w){let conf;for(const k of Object.keys(S.weekSettings).sort())if(k<=w&&S.weekSettings[k][p.id])conf=S.weekSettings[k][p.id];return {minutes:Math.min(p.minutes,conf?.minutes??p.minutes),su:Math.min(suLimit(p),conf?.su??suLimit(p)),tracks:conf?.tracks??{},fixed:conf?.fixed??{}}}
function isDoneIn(t,w){return !!(t?.done&&t.completedOn&&t.completedOn>=w&&t.completedOn<=add(w,6))}
function weekRows(w,pid){let g=S.weeks[w];if(!g)return [];if(g.closed&&g.results)return g.results.filter(r=>!pid||r.projectId===pid);return (g.goals||[]).filter(r=>!pid||r.projectId===pid).map(r=>({...r,done:isDoneIn(S.tasks.find(t=>t.id===r.taskId),w),feedback:S.tasks.find(t=>t.id===r.taskId)?.feedback??null}))}
function weekStats(w,pid,tid){let rows=weekRows(w,pid).filter(r=>!tid||r.type===tid),done=rows.filter(r=>r.done);return {n:rows.length,d:done.length,pct:rows.length?Math.round(done.length/rows.length*100):null,su:rows.reduce((a,r)=>a+(r.su||0),0),doneSU:done.reduce((a,r)=>a+(r.su||0),0),rows}}
function closeWeek(w,ask=true){
 let g=S.weeks[w];if(!g||g.closed)return false;if(w===week(today())&&day(today()).getDay()!==0)return alert('주간 마감은 일요일부터 가능합니다.'),false;if(w>week(today()))return false;
 if(ask&&!confirm('이 주의 완료 기록 및 달성률을 확정할까요? 마감 이후 완료는 이 주에 반영되지 않습니다.'))return false;
 g.results=weekRows(w).map(r=>({...r}));g.closed=true;g.closedOn=today();save();return true
}
function canFeedback(t){if(!t||t.cancelled)return false;if(t.date>today())return alert('미래 과제에는 피드백을 기록할 수 없습니다.'),false;if(week(t.date)!==week(today())||S.weeks[week(t.date)]?.closed)return alert('마감되었거나 지난 주의 과제입니다. 이월 후 완료할 수 있습니다.'),false;return true}
const feedbackOptions=[['ahead','완료 · 시간이 많이 남음',true],['normal','완료 · 시간이 적당함',true],['tight','완료 · 시간이 촉박했음',true],['near','미완료 · 완료에 근접',false],['partial','미완료 · 일부 수행',false],['none','미완료 · 시작하지 못함',false]];
function taskFeedback(id){let t=S.tasks.find(x=>x.id===id);if(!canFeedback(t))return;modal('일일 피드백',feedbackOptions.map(([k,l])=>`<label class="choice"><input type="radio" name="tfb" value="${k}" ${(t.feedback===k||!t.feedback&&k===(t.done?'normal':'partial'))?'checked':''}>${l}</label>`).join(''),()=>{let v=document.querySelector('[name=tfb]:checked')?.value;if(!v)return false;t.feedback=v;t.done=feedbackOptions.find(x=>x[0]===v)[2];t.completedOn=t.done?today():null})}
function nextSettings(pid,w){let p=S.projects.find(x=>x.id===pid),next=add(w,7);if(S.weeks[next])return alert('다음 주가 이미 확정되었습니다.');if(w!==week(today())||day(today()).getDay()!==0)return alert('다음 주 조정은 이번 주 일요일에 가능합니다.');let c=effective(p,next),g=S.weeks[w];if(!g)return alert('먼저 이번 주 목표를 확정하세요.');
 let prev=g.surveys?.[pid]||{};modal('다음 주 학습량 · '+p.name,`<p class="muted">다음 주 (${next})부터 적용됩니다. 기본 정보의 시간 및 트랙별 최대량을 넘지 않습니다.</p><div class="grid">${field('하루 예상 시간 (분)','wm',c.minutes,'number',`min="1" max="${p.minutes}" required`)}${modeOf(p)==='su'?field('하루 SU 한도','ws',c.su,'number',`min="0.1" max="${suLimit(p)}" step="0.1" required`):''}${modeOf(p)==='fixed'?unitsOf(p).map((u,i)=>field(esc(u)+' 일일량','wf'+i,c.fixed[u]??fixedLimit(p,u),'number',`min="0" max="${fixedLimit(p,u)}" required`)).join(''):''}${p.types.map((t,i)=>field(esc(t.name)+' 일일 상한','wt'+i,Math.min(t.max,c.tracks[t.id]??t.max),'number',`min="0" max="${t.max}" required`)).join('')}</div>${modeOf(p)==='su'?'<fieldset><legend>이번 주 체감 부담 (선택)</legend>'+p.types.map((t,i)=>sel(esc(t.name),'wb'+i,[['','응답하지 않음'],[1,'매우 낮음'],[2,'낮음'],[3,'적당함'],[4,'높음'],[5,'매우 높음']],prev[t.id]??'')).join('')+'<p class="muted">월간 계수 보정에 활용합니다.</p></fieldset>':''}`,()=>{S.weekSettings[next]??={};S.weekSettings[next][pid]={minutes:num(val('wm'),1),su:$('ws')?Number(val('ws')):c.su,tracks:Object.fromEntries(p.types.map((t,i)=>[t.id,num(val('wt'+i))])),fixed:modeOf(p)==='fixed'?Object.fromEntries(unitsOf(p).map((u,i)=>[u,num(val('wf'+i))])):{}};if(modeOf(p)==='su'){g.surveys??={};g.surveys[pid]=Object.fromEntries(p.types.map((t,i)=>[t.id,Number(val('wb'+i))]).filter(([,v])=>v));}})
}
function queueBook(pid,bid,action){let p=S.projects.find(p=>p.id===pid),b=book(p,bid);if(action==='import'){modal('교재 반입 · '+b.name,`<p class="muted">실제 교재를 확보한 뒤 정보를 확인하세요. 다음 미확정 주간부터 사용합니다.</p>${field('확인된 분량','iv',b.volume||'','number','min="1" required')}${field('사용 가능일','ia',b.available||today(),'date','required')}${field('정보 출처 URL (선택)','is',b.source||'','url')}`,()=>{if(S.tasks.some(t=>t.book===bid)&&Number(val('iv'))!==b.volume)return alert('배정 이력이 있는 교재의 분량은 변경할 수 없습니다.'),false;setPending(pid,bid,action,{volume:num(val('iv'),1),available:val('ia'),source:val('is'),checked:today()})});return}if(action==='keep'){S.pending=S.pending.filter(x=>x.bid!==bid);save();render();return}if(confirm('다음 미확정 주간부터 '+b.name+'을 제외할까요? 완료 기록은 보존됩니다.')){setPending(pid,bid,action);save();render()}}
function setPending(pid,bid,action,data={}){S.pending=S.pending.filter(x=>x.bid!==bid);S.pending.push({pid,bid,action,data,after:week(today())})}
function applyPending(w){for(const x of [...S.pending]){if(w<=x.after)continue;let p=S.projects.find(p=>p.id===x.pid),b=p&&book(p,x.bid);if(!b)continue;if(x.action==='exclude'){b.excluded=true;for(const t of S.tasks.filter(t=>t.book===b.id&&!t.done&&t.date<w))t.cancelled=true}else{Object.assign(b,x.data,{status:'ready',excluded:false});}S.pending=S.pending.filter(y=>y!==x)}}
function monthAdjust(m){
 if(S.months[m]?.closed)return alert('이미 마감된 월입니다.');if(m>today().slice(0,7)||(m===today().slice(0,7)&&add(today(),1).slice(0,7)===m))return alert('월간 마감은 해당 월 마지막 날부터 가능합니다.');
 let changes=[];for(const p of S.projects.filter(p=>modeOf(p)==='su'))for(const t of p.types){let ratings=[],rows=[];for(const [w,g] of Object.entries(S.weeks)){if(!g.closed||add(w,6).slice(0,7)!==m)continue;let rating=g.surveys?.[p.id]?.[t.id];let r=weekRows(w,p.id).filter(x=>x.type===t.id);if(rating&&r.length){ratings.push(rating);rows.push(...r)}}if(ratings.length<2)continue;let rate=rows.filter(r=>r.done).length/rows.length,ladder=[.6,.8,1,1.2,1.5],i=ladder.indexOf(coef(t)),j=i;if(ratings.filter(r=>r>=4).length>=2&&ratings.every(r=>r>=3)&&(rate<.95||rows.filter(r=>r.feedback==='tight').length/rows.length>=.3))j=Math.min(4,i+1);if(ratings.filter(r=>r<=2).length>=2&&ratings.every(r=>r<=3)&&rate>=.95)j=Math.max(0,i-1);if(i!==j)changes.push({pid:p.id,tid:t.id,name:p.name+' · '+t.name,old:coef(t),next:ladder[j]})}
 modal('월간 피드백 마감',`<p>예약한 교재 반입·제외는 다음 미확정 주간에 적용됩니다.</p><h3>SU 계수 자동 보정</h3>${changes.map(x=>`<div class="task">${esc(x.name)} · ${x.old} → ${x.next}</div>`).join('')||'<p class="muted">일관된 설문 및 완료 기록이 충분하지 않아 계수를 유지합니다.</p>'}<p class="muted">마감된 주간의 계수와 목표는 변경하지 않습니다. 한 달에 최대 한 단계 보정합니다.</p>`,()=>{for(const x of changes)typ(S.projects.find(p=>p.id===x.pid),x.tid).burden=x.next;S.months[m]={closed:true,changes,closedOn:today()}})
}
function editNote(id){let p=proj(),n=p.notes.find(n=>n.id===id);modal('노트',field('제목','nt',n?.title||'','text','required')+`<label>내용<textarea id="nc" rows="10">${esc(n?.text||'')}</textarea></label><label class="choice"><input type="checkbox" id="na" ${n?.ai?'checked':''}> 추후 AI 분석에 사용할 수 있는 노트</label>`,()=>{let o={title:val('nt'),text:val('nc'),ai:$('na').checked};if(n)Object.assign(n,o);else p.notes.push({id:uid(),...o})})}
function delNote(id){if(confirm('이 노트를 삭제할까요?')){proj().notes=proj().notes.filter(n=>n.id!==id);save();render()}}
let zoom=4, history=[], redo=[], picked=null,selectedBlock=null,cursorDate=null,selectedTrack=null,snapEnabled=true;
function timelineChange(fn){history.push(structuredClone(proj().blocks));if(history.length>80)history.shift();redo=[];fn();save();render()}
function historyMove(back){let src=back?history:redo,dst=back?redo:history;if(!src.length)return;dst.push(structuredClone(proj().blocks));proj().blocks=src.pop();save();render()}
function openTimeline(){history=[];redo=[];picked=null;selectedBlock=null;selectedTrack=null;cursorDate=proj().start;zoom=4;go('timeline')}
function editPalette(id){let p=proj(),a=p.palette.find(x=>x.id===id);modal('범용 블록',`<div class="grid">${field('명칭','an',a?.name||'','text','required')}${field('기본 기간 (일)','al',a?.duration||28,'number','min="1" required')}${field('밀도 %','ad',a?.density??100,'number','min="0" max="100" required')}${sel('목표 난이도','af',[[0,'제한 없음'],[1,'하'],[2,'중'],[3,'중상'],[4,'상'],[5,'최상']],a?.difficulty||0)}</div>`,()=>{let o={name:val('an'),color:'#777777',duration:num(val('al'),1),density:num(val('ad')),difficulty:num(val('af'))};if(a)Object.assign(a,o);else p.palette.push({id:uid(),...o})})}
function editBlock(id,tid,template,start){let p=proj(),b=p.blocks.find(x=>x.id===id),a=p.palette.find(x=>x.id===template),s=b?.start||start||p.start,e=b?.end||(a?add(s,Math.min(a.duration-1,diff(s,p.end))):p.end);if(!p.types.length)return alert('교재 유형을 먼저 추가하세요.');modal('가이드라인 블록',`<div class="grid">${field('블록명','gn',b?.name||a?.name||'학습','text','required')}${sel('트랙','gt',p.types.map(t=>[t.id,t.name]),b?.type||tid||p.types[0].id)}${field('시작','gs',s,'date','required')}${field('종료','ge',e,'date','required')}${field('밀도 %','gd',b?.density??a?.density??100,'number','min="0" max="100" required')}${sel('목표 난이도','gf',[[0,'제한 없음'],[1,'하'],[2,'중'],[3,'중상'],[4,'상'],[5,'최상']],b?.difficulty??a?.difficulty??0)}</div>${field('메모','gm',b?.memo||'')}`,()=>{let o={type:val('gt'),name:val('gn'),start:val('gs'),end:val('ge'),density:num(val('gd')),difficulty:num(val('gf')),color:'#777777',memo:val('gm')};if(o.start>o.end||o.start<p.start||o.end>p.end)return alert('프로그램 기간 내 날짜를 지정하세요.'),false;history.push(structuredClone(p.blocks));redo=[];if(b)Object.assign(b,o);else p.blocks.push({id:uid(),...o});picked=null;selectedBlock=b?.id||null})}
function cloneBlock(id){let b=proj().blocks.find(x=>x.id===id);if(!b)return;closeDialog();let n={...b,id:uid()};timelineChange(()=>{proj().blocks.push(n);selectedBlock=n.id;selectedTrack=n.type;cursorDate=n.start})}
function deleteBlock(id){if(!confirm('블록을 삭제할까요?'))return;closeDialog();timelineChange(()=>{proj().blocks=proj().blocks.filter(b=>b.id!==id);if(selectedBlock===id)selectedBlock=null})}
const paths={home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-8h6v8"/>',folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10H3z"/><path d="M8 12h8m-8 4h5"/>',check:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 12 3 3 5-6"/>',feedback:'<path d="M4 20V10m6 10V4m6 16v-7m5 7H2"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="m12 2 2 3 4-1 1 4 3 2v4l-3 2-1 4-4-1-2 3-2-3-4 1-1-4-3-2v-4l3-2 1-4 4 1z"/>',plus:'<path d="M12 5v14M5 12h14"/>',note:'<path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/>',tracks:'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',timeline:'<path d="M3 5h18M3 20h18"/><rect x="4" y="8" width="9" height="4" rx="1"/><rect x="10" y="14" width="10" height="4" rx="1"/>',book:'<path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1zM12 5v15"/>',back:'<path d="m14 6-6 6 6 6"/>',edit:'<path d="m4 20 4-1 12-12-4-4L4 15zM14 5l4 4"/>'};
function icon(n){return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[n]||paths.folder)+'</svg>'}
function ib(i,t,js,cl=''){return `<button class="ib ${cl}" onclick="${js}">${icon(i)}<span>${esc(t)}</span></button>`}
function safeColor(s){return /^#[0-9a-f]{6}$/i.test(s||'')?s:'#347e70'}
function title(label,back='project'){return `<div class="row page-title">${ib('back','뒤로',`go('${back}')`)}<h2 class="grow">${esc(label)}</h2></div>`}
function tile(i,n,js){return `<button class="tile" onclick="${js}">${icon(i)}<b>${esc(n)}</b></button>`}
function templateMenu(){let p=proj();modal('트랙 템플릿',`<p class="muted">교재 유형과 배정 설정만 복제합니다. 교재·노트·블록·기록은 포함하지 않습니다.</p>${field('현재 트랙을 저장할 템플릿명','tplName',p.name+' 트랙')}<button type="button" onclick="saveTemplate()">현재 트랙 저장</button><fieldset><legend>저장된 템플릿</legend>${S.templates.map(t=>`<div class="row task"><span class="grow">${esc(t.name)}</span><button type="button" onclick="applyTemplate('${t.id}')">불러오기</button><button type="button" onclick="removeTemplate('${t.id}')">삭제</button></div>`).join('')||'<p class="muted">없음</p>'}</fieldset>`,()=>true)}
function saveTemplate(){let p=proj(),name=val('tplName').trim();if(!name||!p.types.length)return alert('템플릿 이름과 트랙을 입력하세요.');S.templates.push({id:uid(),name,types:structuredClone(p.types)});save();closeDialog();render()}
function applyTemplate(id){let p=proj(),t=S.templates.find(t=>t.id===id);if(t.types.some(t=>!unitsOf(p).includes(t.unit)))return alert('템플릿에 필요한 학습 단위를 기본 정보에 먼저 등록하세요.');if(!confirm('기존 트랙은 유지하고 동일 명칭·단위가 없는 트랙만 추가할까요?'))return;for(const tr of t.types)if(!p.types.some(x=>x.name===tr.name&&x.unit===tr.unit))p.types.push({...tr,id:uid()});save();closeDialog();render()}
function removeTemplate(id){if(!confirm('템플릿을 삭제할까요?'))return;S.templates=S.templates.filter(t=>t.id!==id);save();closeDialog();render()}
function unitProgress(rows){let units=[...new Set(rows.map(r=>r.unit).filter(Boolean))];return units.map(u=>{let rs=rows.filter(r=>r.unit===u),n=rs.reduce((s,r)=>s+(r.qty||0),0),d=rs.filter(r=>r.done).reduce((s,r)=>s+(r.qty||0),0);return esc(u)+' '+d+' / '+n}).join(' · ')}
function statHTML(st){return `<div class="row"><b class="grow">주간 목표 달성률</b><strong>${st.pct==null?'—':st.pct+'%'}</strong></div><progress max="100" value="${st.pct??0}"></progress><p class="muted">${st.d} / ${st.n} 확정 과제 완료${st.su?' · '+numberText(st.doneSU)+' / '+numberText(st.su)+' SU':''}</p>${unitProgress(st.rows)?'<p class="muted">'+unitProgress(st.rows)+'</p>':''}`}
function showWeek(pid){let w=week(date),g=S.weeks[w],st=weekStats(w,pid);$('dlg').innerHTML=`<h2>주간 목표 ${w}</h2>${g?statHTML(st)+st.rows.map(r=>`<div class="task">${r.done?'✓ ':'○ '}${esc(r.project)} · ${esc(r.scheduledDate||'')}<br>${esc(r.text)}</div>`).join(''):'<p>미확정</p>'}<div class="row"><button onclick="window.print()">인쇄 / PDF</button><button onclick="closeDialog()">닫기</button></div>`;showDialog()}
function feedbackHTML(){let w=week(date),m=date.slice(0,7),g=S.weeks[w],next=add(w,7),cur=week(today()),sundayNow=day(today()).getDay()===0;return `<h2>피드백</h2><div class="row">${field('기준일','dd',date,'date')}<span class="muted">주간 ${w} ~ ${add(w,6)}</span></div><section><div class="row heading"><h3 class="grow">주간 결산</h3><span class="muted">${!g?'미확정':g.closed?'마감됨':'확정 목표'}</span></div>${statHTML(weekStats(w))}${ib('check','확정 목표 보기','showWeek()')} ${g&&!g.closed&&(w<cur||w===cur&&sundayNow)?ib('check','주간 마감',`if(closeWeek('${w}'))render()`,'primary'):''}</section>${S.projects.filter(p=>!p.archived||weekRows(w,p.id).length).map(p=>{let st=weekStats(w,p.id),scores=S.scores.filter(s=>s.project===p.id&&s.date<=date).sort((a,b)=>a.date.localeCompare(b.date)),avg=a=>a.length?(a.reduce((s,x)=>s+x.score,0)/a.length).toFixed(1):'—';return `<section class="subject-section" style="--subject:${safeColor(p.color)}"><div class="row heading"><h3 class="grow">${esc(p.name)}</h3>${g&&w===cur&&sundayNow&&!S.weeks[next]?ib('tracks','다음 주 조정',`nextSettings('${p.id}','${w}')`):''}</div>${statHTML(st)}${p.types.map(t=>{let s=weekStats(w,p.id,t.id);return `<div class="row"><span class="grow">${esc(t.name)}</span><span class="muted">${s.d}/${s.n} 과제${modeOf(p)==='su'?' · 계수 '+coef(t):''}</span></div>`}).join('')}<div class="row heading"><h3 class="grow">모의고사 분석</h3>${ib('plus','점수 입력',`score('${p.id}')`)}</div><p>최근 4회 평균 ${avg(scores.slice(-4))} · 직전 4회 ${avg(scores.slice(-8,-4))}</p><div class="scroll"><table><tr><th>날짜</th><th>시험지</th><th>점수</th><th>잔여분</th><th>메모</th></tr>${scores.map(s=>`<tr data-kind="score" data-id="${s.id}" data-pid="${p.id}" tabindex="0"><td>${esc(s.date)}</td><td>${esc(s.name)}</td><td>${s.score}</td><td>${esc(s.time)}</td><td>${esc(s.weak)}</td></tr>`).join('')}</table></div>${scoreGraph(scores)}<p class="muted">시험 난이도 차이는 보정하지 않습니다. 점수만으로 학습량을 자동 조정하지 않습니다.</p></section>`}).join('')}<section><h3>다음 주 확정</h3><p class="muted">일요일 결산 후 다음 주의 목표를 확정합니다. 미완료 과제는 가능한 범위에서 우선 재배정합니다.</p>${S.weeks[next]?'다음 주 확정됨':w===cur&&sundayNow?ib('check','다음 주 계획 확정',`plan('${next}')`,'primary'):''}</section><section><div class="row heading"><h3 class="grow">${esc(m)} 월간 교재 검토</h3>${S.months[m]?.closed?'마감됨':ib('check','월간 마감',`monthAdjust('${m}')`,'primary')}</div><p class="muted">반입·제외는 사용자 결정에 따라 다음 미확정 주에 반영됩니다. 이번 주 목표와 완료 기록은 유지됩니다.</p>${S.projects.map(p=>`<h3>${esc(p.name)}</h3>${p.books.map(b=>{let pending=S.pending.find(x=>x.bid===b.id);return `<div class="task row"><span class="grow"><b>${esc(b.name)}</b><br><span class="muted">${b.excluded?'제외됨':b.status==='ready'?'사용 중':b.status==='unreleased'?'미출간':'구매 예정'} · 잔여 ${Math.max(0,target(p,b)-completed(b))}${pending?' · '+(pending.action==='import'?'반입':'제외')+' 예약':''}</span></span>${pending?btn('예약 취소',`queueBook('${p.id}','${b.id}','keep')`):b.excluded||b.status!=='ready'?btn('반입',`queueBook('${p.id}','${b.id}','import')`):btn('제외',`queueBook('${p.id}','${b.id}','exclude')`)}</div>`}).join('')}`).join('')}</section>`}
function reminder(){if(simDate)return '';let now=new Date(),time=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0'),d=today(),w=week(d),m=d.slice(0,7);if(add(d,1).slice(0,7)!==m&&time>=S.settings.monthly&&!S.months[m]?.closed)return '월간 피드백을 확인하세요.';if(day(d).getDay()===0&&time>=S.settings.weekly&&S.weeks[w]&&!S.weeks[w].closed)return '주간 피드백을 확인하세요.';if(time>=S.settings.daily&&S.tasks.some(t=>t.date===d&&!t.cancelled&&!t.feedback))return '일일 피드백을 확인하세요.';return ''}

// Shared UI and data operations.
let clipboard=null,viewScroll=new Map(),lastView='',filterText='',bookSort='original',showArchived=false,theme='auto';
function showSaved(){const el=$('saveStatus');if(el)el.textContent='저장됨'}
function rememberScroll(){if(typeof window==='undefined')return;viewScroll.set(page+':'+(['project','notes','tracks','timeline','books','records','basic'].includes(page)?selected:''),{y:window.scrollY,x:$('timeline')?.scrollLeft||0,ty:$('timeline')?.scrollTop||0})}
function closeDialog(){let d=$('dlg');if(!d?.open)return;try{if(d.contains(document.activeElement))document.activeElement.blur()}catch{}d.close()}
function showDialog(){let d=$('dlg');if(d.open)closeDialog();let heading=d.querySelector?.('h2');if(heading){heading.tabIndex=-1;heading.setAttribute('autofocus','');}d.showModal();heading?.focus({preventScroll:true})}
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
function validBackup(x){
 if(!x||x.version!==1||!Array.isArray(x.projects)||!Array.isArray(x.tasks)||!Array.isArray(x.scores)||!x.weeks||!x.months||!x.settings)return false;
 const ids=a=>Array.isArray(a)&&a.every(o=>o&&validId(o.id))&&new Set(a.map(o=>o.id)).size===a.length;
 if(!ids(x.projects)||!ids(x.tasks)||!ids(x.scores))return false;
 return x.projects.every(p=>typeof p.name==='string'&&/^\d{4}-\d\d-\d\d$/.test(p.start)&&/^\d{4}-\d\d-\d\d$/.test(p.end)&&p.start<=p.end&&ids(p.types)&&ids(p.books)&&ids(p.blocks)&&(!p.notes||ids(p.notes))&&(!p.palette||ids(p.palette))&&p.types.every(t=>typeof t.unit==='string'&&Number(t.max)>0&&Number(t.minutes)>0)&&p.books.every(b=>p.types.some(t=>t.id===b.type))&&p.blocks.every(b=>p.types.some(t=>t.id===b.type)))&&x.tasks.every(t=>x.projects.some(p=>p.id===t.project)&&Number(t.qty)>0);
}
Object.assign(paths,{copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',trash:'<path d="M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7"/>',archive:'<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v13h14V8M9 13h6"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',up:'<path d="m6 10 6-6 6 6M12 4v16"/>',down:'<path d="m6 14 6 6 6-6M12 4v16"/>',undo:'<path d="m9 5-6 6 6 6M3 11h12a6 6 0 0 1 6 6"/>',redo:'<path d="m15 5 6 6-6 6m6-6H9a6 6 0 0 0-6 6"/>',split:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8 8 13 13M8 16 21 3"/>',move:'<path d="m9 5 3-3 3 3m-3-3v20m-3-3 3 3 3-3M5 9l-3 3 3 3m-3-3h20m-3-3 3 3-3 3"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m14 14 6 6"/>',checkCircle:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',circle:'<circle cx="12" cy="12" r="9"/>',clipboard:'<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M9 12h6m-6 4h6"/>',paste:'<rect x="6" y="6" width="12" height="15" rx="2"/><path d="M9 6V3h6v3M9 12h6m-6 4h6"/>',flask:'<path d="M9 3h6m-5 0v7L4 20h16l-6-10V3M7 15h10"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',magnet:'<path d="M5 4v10a7 7 0 0 0 14 0V4h-5v10a2 2 0 1 1-4 0V4zM5 8h5m4 0h5"/>',calendarDay:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m5 5h3"/>',x:'<path d="m6 6 12 12M18 6 6 18"/>'});
function iconButton(i,js,label,extra=''){return `<button class="icon-btn ${extra}" aria-label="${esc(label)}" title="${esc(label)}" onclick="${js}">${icon(i)}</button>`}
function objAttrs(kind,id,pid=''){return `data-kind="${kind}" data-id="${id}"${pid?` data-pid="${pid}"`:''}`}
function objectFor(kind,id,pid=selected){let p=S.projects.find(p=>p.id===pid)||proj();if(kind==='project')return S.projects.find(p=>p.id===id);if(kind==='score')return S.scores.find(s=>s.id===id);if(!p)return null;return ({note:p.notes,type:p.types,book:p.books,block:p.blocks,palette:p.palette}[kind]||[]).find(x=>x.id===id)}
function objectLabel(o){return o?.name||o?.title||'항목'}
function selectProject(pid){if(pid)selected=pid}
function editObject(kind,id,pid){selectProject(pid);if(kind==='project')editProject(id);else if(kind==='note')editNote(id);else if(kind==='type')editType(id);else if(kind==='book')editBook(id);else if(kind==='palette')editPalette(id);else if(kind==='block')editBlock(id);else if(kind==='score')score(pid,id)}
function cloneProject(source){let p=structuredClone(source),map=new Map();p.id=uid();p.name+=' 복제';p.archived=false;p.notesMigrated=true;for(const t of p.types){let id=uid();map.set(t.id,id);t.id=id}for(const b of p.books){b.id=uid();b.type=map.get(b.type);b.excluded=false}for(const b of p.blocks){b.id=uid();b.type=map.get(b.type)}for(const n of p.notes)n.id=uid();for(const a of p.palette)a.id=uid();return p}
function copyObject(kind,id,pid){let o=objectFor(kind,id,pid);if(!o)return;clipboard={kind,object:structuredClone(o),pid:pid||selected};if(['book','block'].includes(kind))clipboard.track=structuredClone(typ(S.projects.find(p=>p.id===clipboard.pid)||proj(),o.type));closeContext();toast('복사했습니다. 붙여넣기를 선택하세요.');render()}
function duplicateObject(kind,id,pid){const o=objectFor(kind,id,pid);if(!o)return;selectProject(pid);insertObject({kind,object:structuredClone(o),pid:pid||selected,track:['book','block'].includes(kind)?structuredClone(typ(proj(),o.type)):null},true)}
function pasteObject(){if(!clipboard)return toast('복사한 항목이 없습니다.');insertObject(clipboard,false)}
function insertObject(c,duplicate=false){
 const kind=c.kind,o=structuredClone(c.object),p=proj();if(kind==='project'){S.projects.push(cloneProject(o));save();render();toast('프로그램 설정을 복제했습니다. 학습 기록은 복제하지 않습니다.');return}
 if(!p)return alert('붙여넣을 프로그램을 먼저 여세요.');
 o.id=uid();
 if(kind==='note'){o.title+=(duplicate?' 복제':' 복사본');p.notes.push(o)}
 else if(kind==='type'){if(!unitsOf(p).includes(o.unit))return alert('먼저 기본 정보에 해당 학습 단위를 등록하세요.');o.name+=' 복제';p.types.push(o)}
 else if(kind==='book'||kind==='block'){
  let type=(c.pid===p.id&&typ(p,o.type))||p.types.find(t=>t.name===c.track?.name&&t.unit===c.track?.unit);
  if(kind==='block'&&selectedTrack&&typ(p,selectedTrack)&&!duplicate)type=typ(p,selectedTrack);
  if(!type)return alert('같은 유형의 트랙이 필요합니다.');
  o.type=type.id;
  if(kind==='book'){o.name+=' 복제';o.excluded=false;p.books.push(o)}
  else {let duration=diff(o.start,o.end),start=duplicate?o.start:(cursorDate||o.start);start=add(p.start,Math.max(0,Math.min(diff(p.start,p.end),diff(p.start,start))));o.start=start;o.end=add(start,Math.min(duration,diff(start,p.end)));timelineChange(()=>{p.blocks.push(o);selectedBlock=o.id;selectedTrack=o.type;cursorDate=o.start});toast('블록을 추가했습니다.');return}
 }else if(kind==='palette'){o.name+=' 복제';p.palette.push(o)}else return;
 save();render();toast('추가했습니다.')
}
function projectHasRecords(id){return S.tasks.some(t=>t.project===id)||S.scores.some(s=>s.project===id)||Object.values(S.weeks).some(g=>g.goals?.some(x=>x.projectId===id))}
function archiveProject(id){let p=objectFor('project',id);if(!p)return;if(!confirm(p.archived?'프로그램을 다시 사용할까요?':'보관하면 다음 미확정 주부터 신규 과제를 배정하지 않습니다. 현재 확정 과제와 과거 기록은 유지됩니다.'))return;p.archived=!p.archived;save();if(page==='project')go('manage');else render();toast(p.archived?'보관했습니다.':'다시 사용할 수 있습니다.')}
function deleteObject(kind,id,pid){let o=objectFor(kind,id,pid);if(!o)return;selectProject(pid);let p=proj();
 if(kind==='project'){if(projectHasRecords(id)){if(!confirm('학습 기록이 있는 프로그램은 삭제 대신 보관합니다. 계속할까요?'))return;o.archived=true}else{if(!confirm('프로그램과 관련 설정을 삭제할까요?'))return;S.projects=S.projects.filter(x=>x.id!==id);S.pending=S.pending.filter(x=>x.pid!==id)}selected='';page='manage'}
 else if(kind==='block'){deleteBlock(id);return}
 else if(kind==='type'){if(p.books.some(b=>b.type===id)||p.blocks.some(b=>b.type===id)||S.tasks.some(t=>t.project===p.id&&t.type===id))return alert('연결된 교재·블록·학습 기록이 있습니다. 먼저 연결을 해제하거나 유지해 주세요.');if(!confirm('트랙을 삭제할까요?'))return;p.types=p.types.filter(x=>x.id!==id)}
 else if(kind==='book'){if(S.tasks.some(t=>t.book===id)){queueBook(p.id,id,'exclude');return}if(!confirm('등록한 교재를 삭제할까요?'))return;p.books=p.books.filter(x=>x.id!==id);S.pending=S.pending.filter(x=>x.bid!==id)}
 else if(kind==='note'){if(!confirm('노트를 삭제할까요?'))return;p.notes=p.notes.filter(x=>x.id!==id)}
 else if(kind==='palette'){if(!confirm('팔레트에서 제거할까요? 배치된 블록은 유지됩니다.'))return;p.palette=p.palette.filter(x=>x.id!==id);if(picked===id)picked=null}
 else if(kind==='score'){if(!confirm('이 시험 기록을 삭제할까요?'))return;S.scores=S.scores.filter(s=>s.id!==id)}
 save();render();toast('변경 사항을 저장했습니다.')
}
let contextData=null;
function closeContext(){let el=$('contextMenu');if(el)el.hidden=true;let veil=$('contextVeil');if(veil)veil.hidden=true;contextData=null}
function contextAction(action){let c=contextData;if(!c)return;closeContext();let {kind,id,pid}=c;
 if(action==='edit')editObject(kind,id,pid);if(action==='copy')copyObject(kind,id,pid);if(action==='duplicate')duplicateObject(kind,id,pid);if(action==='delete')deleteObject(kind,id,pid);if(action==='archive')archiveProject(id);if(action==='up')move(id,-1);if(action==='down')move(id,1);if(action==='split'){selectedBlock=id;splitDate()};if(action==='exclude')queueBook(pid,id,'exclude')
}
function openContext(kind,id,pid,x,y){
 let o=objectFor(kind,id,pid);if(!o)return;selectProject(pid);if(kind==='block'){selectedBlock=id;selectedTrack=o.type;cursorDate=cursorDate&&cursorDate>=o.start&&cursorDate<=o.end?cursorDate:o.start;refreshBlockSelection()}
 contextData={kind,id,pid:pid||selected};
 const actions=[['edit','edit','수정'],...(['score'].includes(kind)?[]:[['copy','copy','복사'],['duplicate','plus','복제']])];
 if(kind==='project'){actions.push(['up','up','앞으로 이동'],['down','down','뒤로 이동'],['archive','archive',o.archived?'보관 해제':'보관'])}
 if(kind==='block')actions.push(['split','split','선택 날짜에서 분할']);
 if(kind==='book')actions.push(['exclude','archive','제외 예약']);
 actions.push(['delete','trash','삭제']);
 let el=$('contextMenu');el.innerHTML=`<div class="context-name">${esc(objectLabel(o))}</div>`+actions.map(([a,i,n])=>`<button type="button" role="menuitem" onclick="contextAction('${a}')">${icon(i)}<span>${esc(n)}</span></button>`).join('');
 $('contextVeil').hidden=false;el.hidden=false;let r=el.getBoundingClientRect();el.style.left=Math.max(8,Math.min(x-15,(window.innerWidth||innerWidth)-r.width-8))+'px';el.style.top=Math.max(8,Math.min(y+8,(window.innerHeight||innerHeight)-r.height-8))+'px';el.querySelector('button')?.focus({preventScroll:true})
}
function toast(message){const el=$('toast');if(!el)return;el.textContent=message;el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.hidden=true,2200)}
function pasteButton(kinds){return clipboard&&kinds.includes(clipboard.kind)?ib('paste','붙여넣기','pasteObject()'):''}
function searchBox(placeholder){return `<div class="searchbar">${icon('search')}<input id="filterText" type="search" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" value="${esc(filterText)}"></div>`}
function matches(...a){return !filterText.trim()||a.some(x=>String(x??'').toLocaleLowerCase().includes(filterText.trim().toLocaleLowerCase()))}
function showTheme(){if(typeof document==='undefined'||!document.documentElement)return;document.documentElement.dataset.theme=S.settings.theme||'auto'}
function setTheme(v){S.settings.theme=v;showTheme();save();render()}

// Independently editable date timeline. Horizontal scrolling and geometry use the
// same coordinate system, with dates clamped to the programme's actual bounds.
function clampDate(p,d){return d<p.start?p.start:d>p.end?p.end:d}
function zoomTo(z,clientX){let tl=$('timeline');if(!tl)return;let old=zoom,r=tl.getBoundingClientRect(),offset=(clientX??(r.left+r.width/2))-r.left-132,anchor=(tl.scrollLeft+Math.max(0,offset))/old;zoom=Math.max(.9,Math.min(48,z));render();tl=$('timeline');if(tl)tl.scrollLeft=Math.max(0,anchor*zoom-Math.max(0,offset))}
function pickPalette(id){picked=picked===id?null:id;selectedBlock=null;render()}
function placeBlock(tid,template,start){let p=proj(),a=p.palette.find(x=>x.id===template)||paletteDefaults[0];if(!typ(p,tid))return;start=clampDate(p,start);let b={id:uid(),type:tid,name:a.name,start,end:add(start,Math.min(a.duration-1,diff(start,p.end))),density:a.density,difficulty:a.difficulty,color:'#777777',memo:''};timelineChange(()=>{p.blocks.push(b);selectedBlock=b.id;selectedTrack=tid;cursorDate=start;picked=null});toast('블록을 배치했습니다. 길게 눌러 수치를 수정하세요.')}
function laneDate(lane,x){let p=proj();return clampDate(p,add(p.start,Math.floor((x-lane.getBoundingClientRect().left)/zoom)))}
function laneClick(e,tid){let p=proj(),d=laneDate(e.currentTarget,e.clientX);cursorDate=d;selectedTrack=tid;if(picked){placeBlock(tid,picked,d);return}selectedBlock=null;refreshBlockSelection()}
function selectBlock(id){let b=proj().blocks.find(x=>x.id===id);if(!b)return;selectedBlock=id;selectedTrack=b.type;picked=null;cursorDate=b.start;refreshBlockSelection()}
function refreshBlockSelection(){if(typeof document.querySelectorAll!=='function')return;document.querySelectorAll('[data-template]').forEach(n=>n.classList.toggle('chosen',n.dataset.template===picked));document.querySelectorAll('[data-block]').forEach(n=>{n.classList.toggle('selected',n.dataset.block===selectedBlock);n.setAttribute('aria-pressed',String(n.dataset.block===selectedBlock))});let bar=$('timelineTools');if(bar)bar.innerHTML=timelineActions(proj());let c=$('dateCursor');if(c&&cursorDate){c.style.left=diff(proj().start,cursorDate)*zoom+'px';if($('timeline')?.scrollHeight)c.style.height=$('timeline').scrollHeight+'px';}let r=$('cursorLabel');if(r)r.textContent=cursorDate||''}
function chooseCursor(e){let p=proj(),r=e.currentTarget.getBoundingClientRect();cursorDate=clampDate(p,add(p.start,Math.floor((e.clientX-r.left)/zoom)));refreshBlockSelection()}
function chooseCursorDate(d){if(!d)return;cursorDate=clampDate(proj(),d);refreshBlockSelection()}
function snapOffset(p,b,tid,start,edge=null){if(!snapEnabled)return start;let d=diff(p.start,start),best=d,tol=Math.min(7,Math.max(1,Math.ceil(10/zoom))),distance=tol+1;for(let o of p.blocks.filter(x=>x.id!==b?.id&&x.type===tid)){for(let mark of [o.start,add(o.end,1),add(o.start,-1),o.end]){let n=diff(p.start,mark),delta=Math.abs(n-d);if(delta<distance&&delta<=tol){best=n;distance=delta}}}return clampDate(p,add(p.start,best))}
function geometry(b,tid,delta,edge){let p=proj(),s=b.start,e=b.end;if(edge==='start'){s=clampDate(p,add(s,delta));s=snapOffset(p,b,b.type,s,'start');if(s>e)s=e;tid=b.type}else if(edge==='end'){e=clampDate(p,add(e,delta));e=snapOffset(p,b,b.type,e,'end');if(e<s)e=s;tid=b.type}else{let span=diff(s,e);s=snapOffset(p,b,tid,clampDate(p,add(s,delta)));if(add(s,span)>p.end)s=add(p.end,-span);if(s<p.start)s=p.start;e=add(s,span)}return{start:s,end:e,type:tid}}
function moveBlock(id,tid,delta,edge){let b=proj().blocks.find(x=>x.id===id);if(!b)return;let wasSnap=snapEnabled;snapEnabled=false;let o=geometry(b,tid||b.type,delta,edge);snapEnabled=wasSnap;if(o.start===b.start&&o.end===b.end&&o.type===b.type)return;timelineChange(()=>{Object.assign(b,o);selectedBlock=b.id;selectedTrack=b.type;cursorDate=b.start})}
function splitBlock(id=selectedBlock){let p=proj(),b=p.blocks.find(x=>x.id===id);if(!b)return toast('블록을 먼저 선택하세요.');let d=cursorDate;if(!d||d<=b.start||d>b.end)return alert('분할 위치는 블록 시작일 다음 날부터 종료일까지의 날짜를 선택하세요. 날짜 눈금 또는 분할 날짜 입력을 이용하세요.');let next={...b,id:uid(),start:d};timelineChange(()=>{b.end=add(d,-1);p.blocks.push(next);selectedBlock=next.id;selectedTrack=next.type});toast('분할했습니다.')}
function splitDate(){let b=proj().blocks.find(x=>x.id===selectedBlock);if(!b)return;modal('블록 분할',field('분할 후 두 번째 블록 시작일','splitDay',cursorDate>b.start&&cursorDate<=b.end?cursorDate:add(b.start,1),'date','required'),()=>{let d=val('splitDay');if(d<=b.start||d>b.end)return alert('블록 내부의 날짜를 선택하세요.'),false;cursorDate=d;splitBlock(b.id);return true})}
function timelineActions(p){let b=p.blocks.find(x=>x.id===selectedBlock);return b?`<div class="selected-meta"><b>${esc(b.name)}</b><span class="muted">${b.start} – ${b.end} · ${b.density}% · 난이도 ${b.difficulty||'전체'}</span></div><div class="timeline-actions">${ib('split','분할','splitDate()')}${ib('copy','복제',`cloneBlock('${b.id}')`)}${ib('copy','복사',`copyObject('block','${b.id}','${p.id}')`)}${ib('move','하루 앞',`moveBlock('${b.id}','${b.type}',-1)`)}${ib('move','하루 뒤',`moveBlock('${b.id}','${b.type}',1)`)}${ib('trash','삭제',`deleteBlock('${b.id}')`)}</div><p class="muted">수치 변경은 블록을 길게 눌러 수정 메뉴에서 진행합니다.</p>`:'<p class="muted">블록을 선택하면 편집 도구가 표시됩니다.</p>'}
function timelineHTML(p){
 let total=diff(p.start,p.end)+1,width=Math.max(1,total*zoom),ticks=[];
 for(let i=0;i<total;i++){let d=add(p.start,i),dy=day(d).getDay(),isMonth=d.endsWith('-01'),show=i===0||isMonth||(zoom>=10&&dy===1)||(zoom>=30);if(show)ticks.push(`<span class="${isMonth?'major':''}" style="left:${i*zoom}px">${zoom>=30?d.slice(5):isMonth||i===0?d.slice(0,7):d.slice(5)}</span>`)}
 let shown=p.types.map(t=>{let blocks=p.blocks.filter(b=>b.type===t.id).sort((a,b)=>a.start.localeCompare(b.start)),ends=[],items=blocks.map(b=>{let lane=ends.findIndex(d=>d<b.start);if(lane<0)lane=ends.length;ends[lane]=b.end;let left=Math.max(0,diff(p.start,b.start))*zoom,bw=Math.max(12,(diff(b.start,b.end)+1)*zoom);return `<button class="tl-block ${selectedBlock===b.id?'selected':''}" ${objAttrs('block',b.id,p.id)} data-block="${b.id}" aria-pressed="${selectedBlock===b.id}" style="left:${left}px;width:${bw}px;top:${lane*44+5}px;--shade:${b.density}" onclick="event.stopPropagation();selectBlock('${b.id}')" aria-label="${esc(b.name+' '+b.start+' – '+b.end)}"><i data-edge="start"></i><span>${esc(b.name)} · ${b.density}%</span><i data-edge="end"></i></button>`}).join('');return `<div class="tl-row"><div class="tl-label" ${objAttrs('type',t.id,p.id)} tabindex="0"><b>${esc(t.name)}</b><button class="small-add" onclick="placeBlock('${t.id}',picked,cursorDate||'${p.start}')" aria-label="${esc(t.name)} 블록 추가">＋</button></div><div class="tl-lane" data-track="${t.id}" onclick="laneClick(event,'${t.id}')" style="width:${width}px;height:${Math.max(61,ends.length*44+10)}px;--day:${zoom}px">${items}</div></div>`}).join('');
 return `<div class="row timeline-toolbar">${iconButton('undo','historyMove(true)','실행 취소')}${iconButton('redo','historyMove(false)','다시 실행')}<span class="sep"></span><button onclick="zoomTo(zoom/1.5)" aria-label="축소">−</button><b class="muted">${zoom<3?'연간':zoom<10?'월간':zoom<30?'주간':'일간'}</b><button onclick="zoomTo(zoom*1.5)" aria-label="확대">＋</button>${iconButton('magnet','snapEnabled=!snapEnabled;render()','스냅 '+(snapEnabled?'켜짐':'꺼짐'),snapEnabled?'active-tool':'')}<div class="grow"></div>${pasteButton(['block','palette'])}</div>
 <section class="palette-section"><div class="row heading"><h3 class="grow">블록 팔레트</h3>${ib('plus','추가','editPalette()')}</div><div class="palette">${p.palette.map(a=>`<button class="pal ${picked===a.id?'chosen':''}" ${objAttrs('palette',a.id,p.id)} data-template="${a.id}" onclick="pickPalette('${a.id}')">${esc(a.name)}<span class="muted">${a.density}%</span></button>`).join('')}</div><p class="muted">팔레트에서 끌어오거나 선택 후 원하는 날짜를 누르세요.</p></section>
 <section class="timeline-scroll" id="timeline"><div class="timeline-inner" style="width:${width+132}px"><div class="tl-row tl-ruler"><div class="tl-label">기간</div><div class="ruler" style="width:${width}px" onclick="chooseCursor(event)">${ticks.join('')}<div id="dateCursor" class="cursor" style="left:${Math.max(0,diff(p.start,cursorDate||p.start))*zoom}px"></div></div></div>${shown||'<p class="muted" style="padding:16px">교재 유형을 먼저 추가하세요.</p>'}</div></section>
 <div class="row cursor-row"><span class="muted">선택 날짜</span><b id="cursorLabel">${esc(cursorDate||p.start)}</b><input aria-label="선택 날짜" type="date" min="${p.start}" max="${p.end}" value="${cursorDate||p.start}" onchange="chooseCursorDate(this.value)"></div><section id="timelineTools">${timelineActions(p)}</section>
 <details><summary>편집 방법</summary><p>짧게 눌러 선택, 길게 눌러 메뉴, 중앙을 끌어 이동, 양끝을 끌어 기간을 변경합니다. 빈 공간을 끌어 스크롤하고 두 손가락을 벌리거나 모아 확대·축소합니다. 같은 트랙의 중첩은 시작일이 늦은 블록(시작일이 같으면 최근 추가)이 우선되며 다른 트랙은 독립적으로 적용됩니다.</p></details>`
}
function shiftTrackOrder(from,to){let i=S.projects.findIndex(p=>p.id===from),j=S.projects.findIndex(p=>p.id===to);if(i>=0&&j>=0&&i!==j){S.projects.splice(j,0,S.projects.splice(i,1)[0]);save();render()}}

// Pointer-based gesture recognizer. Tap, hold, scroll, drag and pinch are
// distinct states so a normal tap never opens the numeric block form.
function bindDrag(){
 const root=$('app');let gesture=null,pointers=new Map(),pinch=null,holdTimer=0,frame=0,suppressUntil=0;
 const clock=()=>Date.now();
 const clearHold=()=>{clearTimeout(holdTimer);holdTimer=0};
 function removeGhost(g){g?.ghost?.remove();g?.preview?.remove();g?.el?.classList.remove('drag-source','held');g?.target?.classList.remove('drop-target')}
 function cleanup(){clearHold();if(frame)cancelAnimationFrame(frame);frame=0;removeGhost(gesture);gesture=null;pinch=null;pointers.clear()}
 function beginPreview(g){if(g.ghost)return;let ghost=document.createElement('div');ghost.className='drag-ghost';ghost.textContent=g.el?.textContent?.trim().slice(0,70)||'이동';document.body.appendChild(ghost);g.ghost=ghost;g.el?.classList.add('drag-source')}
 function preview(g,x,y){
  beginPreview(g);g.ghost.style.left=x+'px';g.ghost.style.top=(y-34)+'px';
  let hit=document.elementFromPoint(x,y),lane=hit?.closest('[data-track]'),target=hit?.closest('[data-reorder]');
  if(g.kind==='project'){
   if(g.target!==target){g.target?.classList.remove('drop-target');target?.classList.add('drop-target');g.target=target}
  }else if(g.kind==='block'||g.kind==='palette'){
   let p=proj();if(!p)return;let b=g.kind==='block'?p.blocks.find(b=>b.id===g.id):null,sourceLane=b&&document.querySelector(`[data-track="${b.type}"]`);if(g.edge)lane=sourceLane;
   if(!lane){g.preview?.remove();g.preview=null;g.geometry=null;return}
   let local=(x-lane.getBoundingClientRect().left)/zoom,delta=Math.round(local-g.dayAtDown),o;
   if(b)o=geometry(b,lane.dataset.track,delta,g.edge);else{let a=p.palette.find(a=>a.id===g.id);if(!a)return;let start=snapOffset(p,null,lane.dataset.track,clampDate(p,add(p.start,Math.floor(local))));o={start,end:add(start,Math.min(a.duration-1,diff(start,p.end))),type:lane.dataset.track}}
   if(!g.preview||g.preview.parentNode!==lane){g.preview?.remove();g.preview=document.createElement('div');g.preview.className='drag-preview';lane.appendChild(g.preview)}
   g.preview.style.left=diff(p.start,o.start)*zoom+'px';g.preview.style.width=Math.max(12,(diff(o.start,o.end)+1)*zoom)+'px';g.preview.textContent=(b?.name||objectLabel(p.palette.find(a=>a.id===g.id)))+' · '+o.start.slice(5)+'–'+o.end.slice(5);g.ghost.textContent=o.start+' – '+o.end;g.geometry=o;
  }
 }
 function edgeLoop(){if(!gesture||gesture.state!=='drag'){frame=0;return}let g=gesture,tl=$('timeline');if(tl&&(g.kind==='block'||g.kind==='palette')){let r=tl.getBoundingClientRect(),x=g.lastX,y=g.lastY;if(y>=r.top-35&&y<=r.bottom+35){let dx=x>r.right-45?Math.min(18,(x-r.right+45)/2):x<r.left+150?-Math.min(18,(r.left+150-x)/2):0;if(dx){let prev=tl.scrollLeft;tl.scrollLeft+=dx;if(tl.scrollLeft!==prev)preview(g,x,y)}let dy=y>r.bottom-30?12:y<r.top+35?-12:0;if(dy)tl.scrollTop+=dy}}
  else if(g.kind==='project'&&typeof window!=='undefined'){if(g.lastY<60)window.scrollBy(0,-12);if(g.lastY>innerHeight-55)window.scrollBy(0,12);preview(g,g.lastX,g.lastY)}frame=requestAnimationFrame(edgeLoop)
 }
 function pointerDown(e){
  if(e.button!==0&&e.pointerType!=='touch')return;
  if(e.target.closest('#contextMenu'))return;
  let el=e.target.closest('[data-kind]'),tl=e.target.closest('#timeline'),nested=e.target.closest('input,textarea,select,button,a');
  if(nested&&nested!==el&&!nested.matches('[data-block],[data-template],[data-reorder]')){if(!tl||nested.matches('input,textarea,select,a,.small-add'))return}
  if(!el&&!tl)return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,tl:!!tl});
  if(pointers.size===2&&[...pointers.values()].every(p=>p.tl)){
   clearHold();removeGhost(gesture);closeContext();let [a,b]=[...pointers.values()];pinch={dist:Math.hypot(a.x-b.x,a.y-b.y)};gesture=null;suppressUntil=clock()+600;try{root.setPointerCapture(e.pointerId)}catch{}e.preventDefault();return
  }
  if(pointers.size!==1)return;
  let kind=el?.dataset.kind,id=el?.dataset.id,pid=el?.dataset.pid;
  if(kind==='type'&&tl&&!el.dataset.block){/* sticky track label still has context */}
  gesture={el,kind,id,pid,tl:!!tl,edge:e.target.dataset.edge,pointer:e.pointerId,state:'pending',x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,started:clock(),scrollX:tl?.scrollLeft||0,scrollY:tl?.scrollTop||0,winY:window.scrollY||0,tableScroll:el?.closest('.scroll'),tableX:el?.closest('.scroll')?.scrollLeft||0,dayAtDown:0};
  if(kind==='block'){let lane=el.closest('[data-track]');gesture.dayAtDown=(e.clientX-lane.getBoundingClientRect().left)/zoom;}
  if(el)holdTimer=setTimeout(()=>{if(gesture?.state==='pending'){gesture.state='held';el.classList.add('held');if(kind==='block')selectBlock(id);suppressUntil=clock()+600;try{el.setPointerCapture(e.pointerId)}catch{}}},470)
 }
 function motion(e){
  if(pointers.has(e.pointerId))pointers.set(e.pointerId,{...pointers.get(e.pointerId),x:e.clientX,y:e.clientY});
  if(pinch&&pointers.size>=2){e.preventDefault();let [a,b]=[...pointers.values()],dist=Math.hypot(a.x-b.x,a.y-b.y);if(pinch.dist>0&&Math.abs(dist-pinch.dist)>3){zoomTo(zoom*dist/pinch.dist,(a.x+b.x)/2);pinch.dist=dist}return}
  let g=gesture;if(!g||g.pointer!==e.pointerId)return;let dx=e.clientX-g.x,dy=e.clientY-g.y,dist=Math.hypot(dx,dy);g.lastX=e.clientX;g.lastY=e.clientY;if(dist<6&&g.state==='pending'||dist<5&&g.state==='held')return;
  if(g.state==='pending'||g.state==='held'){
   let held=g.state==='held';clearHold();
   if(g.kind==='block'||g.kind==='palette'||g.kind==='project'&&held){g.state='drag';closeContext();try{root.setPointerCapture(e.pointerId)}catch{}beginPreview(g);frame=requestAnimationFrame(edgeLoop)}
   else{g.state='scroll';try{root.setPointerCapture(e.pointerId)}catch{}}
  }
  if(g.state==='drag'){e.preventDefault();preview(g,e.clientX,e.clientY)}
  else if(g.state==='scroll'){e.preventDefault();if(g.tl){let tl=$('timeline');if(tl){tl.scrollLeft=g.scrollX-dx;tl.scrollTop=g.scrollY-dy}}else if(e.pointerType==='touch'){if(g.tableScroll)g.tableScroll.scrollLeft=g.tableX-dx;window.scrollTo(0,g.winY-dy)}}
 }
 function finish(e,cancel=false){
  pointers.delete(e.pointerId);
  if(pinch){if(pointers.size<2){pinch=null;gesture=null;suppressUntil=clock()+450}return}
  let g=gesture;if(!g||g.pointer!==e.pointerId)return;clearHold();if(frame)cancelAnimationFrame(frame);frame=0;gesture=null;
  if(cancel){removeGhost(g);return}
  if(g.state==='held'){suppressUntil=clock()+500;removeGhost(g);openContext(g.kind,g.id,g.pid,e.clientX,e.clientY);return}
  if(g.state==='drag'){suppressUntil=clock()+500;let o=g.geometry,hit=document.elementFromPoint(e.clientX,e.clientY);removeGhost(g);
   if(g.kind==='project'){let to=hit?.closest('[data-reorder]')?.dataset.reorder;if(to)shiftTrackOrder(g.id,to)}
   else if(g.kind==='palette'&&o)placeBlock(o.type,g.id,o.start);
   else if(g.kind==='block'&&o){let b=proj().blocks.find(x=>x.id===g.id);if(b&&(o.start!==b.start||o.end!==b.end||o.type!==b.type))timelineChange(()=>{Object.assign(b,o);selectedBlock=b.id;selectedTrack=b.type;cursorDate=b.start})}
   return
  }
  if(g.state==='scroll'){suppressUntil=clock()+400;removeGhost(g);return}removeGhost(g)
 }
 root.addEventListener('pointerdown',pointerDown,true);
 window.addEventListener('pointermove',motion,{passive:false});window.addEventListener('pointerup',e=>finish(e),true);window.addEventListener('pointercancel',e=>finish(e,true),true);
 root.addEventListener('click',e=>{if(clock()<suppressUntil){e.preventDefault();e.stopImmediatePropagation()}},true);
 root.addEventListener('contextmenu',e=>{let el=e.target.closest('[data-kind]');if(!el)return;e.preventDefault();cleanup();suppressUntil=clock()+450;openContext(el.dataset.kind,el.dataset.id,el.dataset.pid,e.clientX,e.clientY)});
 root.addEventListener('keydown',e=>{let el=e.target.closest('[data-kind]');if(el&&(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10'))){e.preventDefault();let r=el.getBoundingClientRect();openContext(el.dataset.kind,el.dataset.id,el.dataset.pid,r.left+r.width/2,r.top+r.height/2)}});
 window.addEventListener('blur',cleanup);
}

// Broadcast-schedule-inspired daily plan. Dates are selectable, durations are
// estimates rather than scheduled clock times, and confirmed targets stay fixed.
function minutesFor(t){let p=S.projects.find(p=>p.id===t.project);return Number(t.estimatedMinutes??t.qty*(p?typ(p,t.type)?.minutes||0:0))||0}
function durationText(n){n=Math.round(n);return (n>=60?Math.floor(n/60)+'시간 ':'')+(n%60||n<60?n%60+'분':'')}
function changeDay(d){if(!d)return;date=d;render()}
function shiftMonth(n){let d=day(date),m=d.getMonth()+n;d.setDate(1);d.setMonth(m);date=fmt(d);render()}
function scheduleDateBar(){let w=week(date),d=day(date);return `<section class="date-panel"><div class="row month-nav">${iconButton('back','shiftMonth(-1)','이전 달')}<b class="grow">${d.getFullYear()}년 ${d.getMonth()+1}월</b><button class="icon-btn" aria-label="다음 달" onclick="shiftMonth(1)">›</button></div><div class="week-nav"><button class="icon-btn" aria-label="이전 주" onclick="changeDay(add(date,-7))">‹</button><div class="week-grid">${Array.from({length:7},(_,i)=>{let x=add(w,i),active=x===date,todayMark=x===today();return `<button aria-pressed="${active}" class="day-tab ${active?'is-selected':''} ${todayMark?'is-today':''}" onclick="changeDay('${x}')"><span>${weekdays[day(x).getDay()]}</span><b>${day(x).getDate()}</b>${todayMark?'<i></i>':''}</button>`}).join('')}</div><button class="icon-btn" aria-label="다음 주" onclick="changeDay(add(date,7))">›</button></div><div class="row date-controls"><button onclick="changeDay(today())">오늘</button><input aria-label="날짜 직접 선택" type="date" id="dd" value="${date}"><span class="muted">${gStatus(w)}</span></div></section>`}
function gStatus(w){let g=S.weeks[w];return !g?'주간 미확정':g.closed?'주간 마감':'주간 확정'}
function dailyHTML(){let w=week(date),g=S.weeks[w],daily=S.tasks.filter(t=>t.date===date&&!t.cancelled),done=daily.filter(t=>t.done).length,pct=daily.length?Math.round(done/daily.length*100):0,time=daily.reduce((a,t)=>a+minutesFor(t),0),backlog=S.tasks.filter(t=>t.date<date&&!t.done&&!t.cancelled&& !S.projects.find(p=>p.id===t.project)?.archived),canEdit=date<=today()&&w===week(today())&&!g?.closed;
 return `<div class="row heading page-heading"><h2 class="grow">${icon('calendar')}일일 목표</h2>${iconButton('check','showWeek()','전체 주간 목표')}</div>${scheduleDateBar()}
 <section class="daily-overview"><div class="metrics"><div><span class="muted">오늘의 달성률</span><strong>${pct}%</strong><span class="muted">${done}/${daily.length} 과제</span></div><div><span class="muted">예상 학습 시간</span><strong>${durationText(time)}</strong><span class="muted">${durationText(daily.filter(t=>!t.done).reduce((a,t)=>a+minutesFor(t),0))} 남음</span></div></div><progress max="100" value="${pct}"></progress>${!g&&w===week(today())?'<div class="row">'+ib('plus','주간 계획 확정',`plan('${w}')`,'primary')+'</div>':''}${day(date).getDay()===0&&!g?.closed&&date===today()?'<div class="row">'+ib('check','일요일 보충 배정',`sunday('${date}');render()`)+'</div>':''}</section>
 ${S.projects.filter(p=>(!p.archived&&p.start<=date&&p.end>=date)||daily.some(t=>t.project===p.id)).map(p=>{let tasks=daily.filter(t=>t.project===p.id),su=tasks.reduce((a,t)=>a+(t.estimatedSU||0),0),doneSU=tasks.filter(t=>t.done).reduce((a,t)=>a+(t.estimatedSU||0),0),pt=tasks.reduce((a,t)=>a+minutesFor(t),0);return `<section class="schedule-subject subject-section" style="--subject:${safeColor(p.color)}"><div class="schedule-heading"><h3 class="grow drag-title" ${objAttrs('project',p.id,p.id)} data-reorder="${p.id}" tabindex="0">${esc(p.name)}${p.archived?' · 보관':''}</h3><button class="week-link" onclick="showWeek('${p.id}')">주간 목표 ${icon('back')}</button></div>${tasks.length?`<div class="subject-meta">${durationText(pt)} · ${tasks.filter(t=>t.done).length}/${tasks.length} 완료${su?' · '+numberText(doneSU)+'/'+numberText(su)+' SU':''}</div>`:''}${tasks.map(t=>{let b=book(p,t.book),type=typ(p,t.type),unit=t.unitSnapshot||type?.unit||'',label=t.feedback?feedbackOptions.find(x=>x[0]===t.feedback)?.[1]:'';return `<div class="schedule-row ${t.done?'completed':''}"><div class="time-cell"><strong>${numberText(minutesFor(t))}</strong><span>분</span></div><div class="task-detail"><b>${esc(b?.name||'교재')}</b><span>${esc(type?.name||'학습')} · ${t.pass}회독 · ${t.from}–${t.to} (${t.qty}${esc(unit)})${t.estimatedSU!=null?' · '+numberText(t.estimatedSU)+' SU':''}</span>${t.carried?'<span class="carry-tag">이월</span>':''}${label?`<span class="feedback-label">${esc(label)}</span>`:''}</div><label class="task-check" aria-label="${t.done?'완료 취소':'완료'}"><input type="checkbox" aria-label="${esc(b?.name||'과제')} 완료" ${t.done?'checked':''} ${canEdit?'':'disabled'} onchange="toggle('${t.id}',this.checked)"><span>${icon(t.done?'checkCircle':'circle')}</span></label><button class="feedback-btn" ${canEdit?'':'disabled'} onclick="taskFeedback('${t.id}')">${icon('clipboard')}<span>피드백</span></button></div>`}).join('')||'<p class="empty">배정된 과제 없음</p>'}</section>`}).join('')||'<section class="empty">이 날짜에 운영 중인 프로그램이 없습니다.</section>'}
 ${backlog.length?`<section><h3>미완료 이월 대기 <small>${backlog.length}</small></h3><details><summary>이월 과제 보기</summary>${backlog.map(t=>`<div class="record-line"><span class="muted">${t.date}</span><span>${esc(taskText(S.projects.find(p=>p.id===t.project),t))}</span></div>`).join('')}</details></section>`:''}`
}
function scoreGraph(scores){let a=scores.slice(-12);if(!a.length)return '';let pts=a.map((s,i)=>[16+(a.length===1?130:i*268/(a.length-1)),88-Math.max(0,Math.min(100,s.score))*.7]);return `<div class="score-graph"><svg viewBox="0 0 300 110" role="img" aria-label="최근 모의고사 점수 추이"><path d="M16 18H284M16 53H284M16 88H284" stroke="currentColor" opacity=".14" fill="none"/><polyline points="${pts.map(p=>p.join(',')).join(' ')}" stroke="currentColor" stroke-width="2" fill="none"/>${pts.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="3" fill="currentColor"/><text x="${x}" y="${Math.max(11,y-7)}" text-anchor="middle" font-size="9" fill="currentColor">${a[i].score}</text>`).join('')}<text x="16" y="105" font-size="9" fill="currentColor">${esc(a[0].date.slice(5))}</text><text x="284" y="105" text-anchor="end" font-size="9" fill="currentColor">${esc(a.at(-1).date.slice(5))}</text></svg></div>`}
function annualEstimate(p,t){let start=today()>p.start?today():p.start,expected=t.count*t.volume*t.repeat,bs=p.books.filter(b=>b.type===t.id&&!b.excluded),registered=bs.reduce((a,b)=>a+target(p,b),0),planned=Math.max(expected,registered),done=p.books.filter(b=>b.type===t.id).reduce((a,b)=>a+completed(b),0),remaining=Math.max(0,planned-done),capacity=0,days=0;
 for(let d=start;d<=p.end;d=add(d,1)){if(day(d).getDay()===0)continue;let g=active(p,t,d);if(!g||g.density===0)continue;let max=Math.min(t.max,Math.floor(p.minutes/t.minutes));if(modeOf(p)==='su')max=Math.min(max,Math.floor(suLimit(p)/suPer(t)));if(modeOf(p)==='fixed')max=Math.min(max,fixedLimit(p,t.unit));capacity+=max>0?Math.max(1,Math.floor(max*g.density/100)):0;days++}
 return {planned,done,remaining,capacity,days,rate:days?remaining/days:0,unregistered:Math.max(0,planned-registered)}
}
function tracksHTML(p){return `<section><div class="row heading"><h3 class="grow">연간 학습량 / 교재 유형</h3>${ib('plus','유형 추가','editType()')}</div><div class="row">${ib('folder','트랙 템플릿','templateMenu()')}${pasteButton(['type'])}</div><div class="scroll"><table><thead><tr><th>유형</th><th>예상 총량</th><th>등록량</th><th>완료</th><th>일일 최대량</th><th>단위 예상시간</th><th></th></tr></thead><tbody>${p.types.map(t=>{let bs=p.books.filter(b=>b.type===t.id&&!b.excluded);return `<tr ${objAttrs('type',t.id,p.id)} tabindex="0"><td><b>${esc(t.name)}</b></td><td>${t.count*t.volume*t.repeat} ${esc(t.unit)}</td><td>${bs.reduce((a,b)=>a+target(p,b),0)}</td><td>${bs.reduce((a,b)=>a+completed(b),0)}</td><td>${t.max}${modeOf(p)==='su'?' · '+numberText(suPer(t))+' SU':''}</td><td>${t.minutes}분</td><td>${ib('edit','수정',`editType('${t.id}')`)}</td></tr>`}).join('')}</tbody></table></div></section><section><h3>남은 기간 검토</h3><p class="muted">트랙별 독립 상한을 기준으로 계산한 추정치입니다. 과목의 총 시간, 여러 트랙의 경합, 미확보 교재, 요일·난이도 조건은 실제 배정 결과에 영향을 줍니다.</p>${p.types.map(t=>{let e=annualEstimate(p,t);return `<div class="task"><div class="row"><b class="grow">${esc(t.name)}</b><span class="muted">${e.capacity<e.remaining?'용량 부족 가능성':'상한 내'}</span></div><div class="metrics small-metrics"><div><span class="muted">남은 학습량</span><strong>${e.remaining} ${esc(t.unit)}</strong></div><div><span class="muted">남은 정규일</span><strong>${e.days}일</strong></div><div><span class="muted">일평균 필요량</span><strong>${numberText(e.rate)}</strong></div></div><p class="muted">독립 상한 ${e.capacity} · 미등록 예상량 ${e.unregistered}</p></div>`}).join('')||'<p class="muted">트랙을 추가하세요.</p>'}</section>`}
function booksHTML(p){let groups=p.types.map(t=>{let list=p.books.filter(b=>b.type===t.id);if(bookSort==='name')list.sort((a,b)=>a.name.localeCompare(b.name,'ko'));if(bookSort==='priority')list.sort((a,b)=>a.priority-b.priority);return `<section><div class="row heading"><h3 class="grow">${esc(t.name)}</h3>${ib('plus','교재',`editBook(null,'${t.id}')`)}</div>${list.map(b=>`<div class="book-object task" data-filter="${esc(b.name+' '+t.name+' '+b.status)}" ${objAttrs('book',b.id,p.id)} tabindex="0"><div class="row"><b class="grow">${esc(b.name)}</b>${ib('edit','수정',`editBook('${b.id}')`)}</div><p class="muted">${b.excluded?'제외':({ready:'보유',planned:'구매 예정',unreleased:'미출간'}[b.status])} · ${b.volume||'미확정'} ${esc(t.unit)} · 난이도 ${b.difficulty||'미확정'}</p><div class="muted">완료 ${completed(b)} / ${target(p,b)} · ${dayText(b)}</div></div>`).join('')||'<p class="empty">등록된 교재 없음</p>'}</section>`}).join('');return `<div class="row filter-row">${searchBox('교재 검색')}<select aria-label="교재 정렬" onchange="bookSort=this.value;render()"><option value="original" ${bookSort==='original'?'selected':''}>등록순</option><option value="name" ${bookSort==='name'?'selected':''}>이름순</option><option value="priority" ${bookSort==='priority'?'selected':''}>우선순위</option></select>${pasteButton(['book'])}</div><div id="filteredContent">${groups||'<p class="empty">교재 유형을 먼저 추가하세요.</p>'}</div>`}
function recordHTML(p){let rows=Object.keys(S.weeks).sort().filter(w=>weekRows(w,p.id).length),recent=rows.slice(-12);return `<section><h3>누적 학습량</h3>${p.types.map(t=>{let bs=p.books.filter(b=>b.type===t.id),d=bs.reduce((a,b)=>a+completed(b),0),n=bs.filter(b=>!b.excluded).reduce((a,b)=>a+target(p,b),0),pct=n?Math.min(100,Math.round(d/n*100)):0;return `<div class="task"><div class="row"><b class="grow">${esc(t.name)}</b><b>${d} / ${n} ${esc(t.unit)}</b></div><progress max="100" value="${pct}"></progress><p class="muted">완료 기록은 제외 교재까지 보존합니다.</p></div>`}).join('')}</section><section><h3>주간 달성률</h3><div class="week-chart">${recent.map(w=>{let st=weekStats(w,p.id);return `<div class="chart-col"><b>${st.pct??0}%</b><div class="chart-bar"><span style="height:${st.pct??0}%"></span></div><small>${w.slice(5)}</small></div>`}).join('')||'<p class="muted">기록 없음</p>'}</div>${rows.reverse().map(w=>{let s=weekStats(w,p.id);return `<div class="row record-line"><span class="grow">${w} · ${S.weeks[w].closed?'마감':'진행 중'}</span><b>${s.d}/${s.n} · ${s.pct==null?'—':s.pct+'%'}</b></div>`}).join('')}</section><section><h3>모의고사 성적</h3>${scoreGraph(S.scores.filter(s=>s.project===p.id).sort((a,b)=>a.date.localeCompare(b.date)))}${S.scores.filter(s=>s.project===p.id).length?'':'<p class="muted">기록 없음</p>'}</section>`}

// Test environment uses a distinct storage key and never writes live data.
function seedDemo(start){let s=defaults(),end=add(start,100);
 function create(name,color,mode,units,defs){let p={id:uid(),name,color,allocationMode:mode,units,minutes:150,dailySU:12,fixedTargets:{단어:20,지문:3},start,end,types:[],books:[],blocks:[],notes:[{id:uid(),title:'학습 메모',text:'시범 운영 데이터입니다. 직접 수정해 보세요.',ai:false}],notesMigrated:true,palette:structuredClone(paletteDefaults),archived:false};for(let def of defs){let [name,unit,vol,count,max,min,bookName]=def,t={id:uid(),name,unit,volume:vol,count,repeat:1,max,minutes:min,burden:1};p.types.push(t);p.books.push({id:uid(),name:bookName,type:t.id,status:'ready',volume:vol,repeat:1,difficulty:3,priority:1,days:[1,2,3,4,5,6],excluded:false});p.blocks.push({id:uid(),type:t.id,name:'정규 학습',start,end,density:100,difficulty:0,color:'#777777',memo:''})}p.books.push({id:uid(),name:'출시 예정 교재',type:p.types[0].id,status:'unreleased',volume:0,repeat:1,difficulty:0,priority:2,days:[1,2,3,4,5,6],excluded:false});s.projects.push(p)}
 create('국어','#bd6565','direct',['지문'],[['월간지','지문',90,4,8,8,'독서·문학 월간지'],['기출','지문',60,2,5,8,'평가원 기출']]);
 create('영어','#5479bb','fixed',['단어','지문'],[['어휘','단어',600,1,30,1,'어휘 교재'],['독해','지문',120,1,4,8,'독해 교재']]);
 create('통합과학','#69967c','su',['강','문항'],[['강좌','강',40,2,2,40,'개념 완성 강좌'],['문제집','문항',500,1,24,4,'실전 문제집']]);
 return s
}
function defaultTestDate(){let d=fmt(new Date()).slice(0,7)+'-01',w=week(d);return w<d?add(w,7):w}
function enterSimulation(fresh=false,empty=false){if(simDate)return;let existing=null;try{existing=JSON.parse(localStorage.getItem(TEST_KEY)||'null')}catch{};liveSnapshot=structuredClone(S);if(!fresh&&existing&&validBackup(existing.state)&&/^\d{4}-\d\d-\d\d$/.test(existing.date)){simDate=existing.date;S=existing.state}else{simDate=defaultTestDate();S=empty?defaults():seedDemo(simDate)}migrate();selected='';date=simDate;page='daily';viewScroll.clear();filterText='';clipboard=null;showTheme();save();render(true);toast('시범 운영 모드 · 실제 기록에는 영향을 주지 않습니다.')}
function resetSimulation(empty=false){if(!simDate||!confirm('시범 운영 데이터만 초기화할까요? 실제 기록은 유지됩니다.'))return;simDate=defaultTestDate();S=empty?defaults():seedDemo(simDate);migrate();selected='';date=simDate;page='daily';viewScroll.clear();save();render(true)}
function exitSimulation(){if(!simDate)return;save();S=liveSnapshot||JSON.parse(localStorage.getItem(LIVE_KEY)||'null')||defaults();simDate='';liveSnapshot=null;migrate();selected='';date=today();page='settings';viewScroll.clear();filterText='';clipboard=null;showTheme();render(true);toast('실제 학습 데이터로 돌아왔습니다.')}
function setSimDate(d){if(!simDate||!d)return;if(d<simDate){alert('시범 운영 날짜는 앞으로만 변경합니다. 이전 날짜는 일일 목표에서 조회하거나 시범 운영을 초기화하세요.');render();return}simDate=d;date=d;save();render()}
function nextSunday(){let n=6-diff(week(simDate),simDate);setSimDate(add(simDate,n||7))}
function monthEnd(){let x=day(simDate);x.setMonth(x.getMonth()+1,0);let d=fmt(x);if(d===simDate){x.setMonth(x.getMonth()+2,0);d=fmt(x)}setSimDate(d)}
function sampleFeedback(){if(!simDate)return;let w=week(simDate),g=S.weeks[w];if(!g||g.closed)return alert('이번 주 계획을 먼저 확정하세요.');let ts=S.tasks.filter(t=>t.date>=w&&t.date<=simDate&&!t.cancelled);if(!ts.length)return alert('현재까지 배정된 과제가 없습니다.');if(!confirm('시범 운영의 이번 주 과제에 샘플 완료/미완료 피드백을 입력할까요?'))return;ts.forEach((t,i)=>{if(!t.feedback&&!t.done){t.done=i%4!==0;t.feedback=t.done?(i%3===0?'tight':'normal'):'near';t.completedOn=t.done?t.date:null}});if(day(simDate).getDay()===0){g.surveys??={};for(let p of S.projects.filter(p=>modeOf(p)==='su'))g.surveys[p.id]=Object.fromEntries(p.types.map(t=>[t.id,4]))}save();render();toast('샘플 피드백을 저장했습니다.')}
function simulationBar(){return simDate?`<section class="simulation-bar"><div class="row heading"><b class="grow">${icon('flask')} 시범 운영 중 · 실제 데이터와 분리</b>${btn('종료','exitSimulation()')}</div><div class="row sim-controls"><input type="date" aria-label="시범 날짜" value="${simDate}" onchange="setSimDate(this.value)">${btn('+1일',"setSimDate(add(simDate,1))")}${btn('일요일','nextSunday()')}${btn('월말','monthEnd()')}${btn('샘플 피드백','sampleFeedback()')}</div></section>`:''}
function settingsHTML(){return `<h2>백업 / 설정</h2><section><h3>화면 설정</h3><div class="row"><span class="grow">외관</span><select aria-label="화면 테마" onchange="setTheme(this.value)" style="width:auto"><option value="auto" ${!S.settings.theme||S.settings.theme==='auto'?'selected':''}>시스템 설정</option><option value="light" ${S.settings.theme==='light'?'selected':''}>라이트</option><option value="dark" ${S.settings.theme==='dark'?'selected':''}>다크</option></select></div></section>
 <section><h3>데이터 백업</h3><p class="muted">${simDate?'시범 운영 데이터만 저장하거나 복원합니다.':'기존 데이터를 보존하려면 업데이트 전 JSON 파일을 저장하세요.'}</p>${ib('folder','JSON 백업 다운로드','exportData()','primary')}<label>백업 복원<input type="file" accept="application/json,.json" onchange="importData(event)"></label></section>
 <section><h3>시범 운영</h3><p class="muted">가상 날짜와 별도 데이터를 사용해 주간·월간 피드백을 바로 시험합니다. 실제 학습 기록에는 영향을 주지 않습니다.</p><div class="row">${simDate?ib('flask','시범 데이터 초기화','resetSimulation()')+ib('x','시범 운영 종료','exitSimulation()'):ib('flask','시범 운영 시작','enterSimulation()','primary')+btn('빈 데이터로 시작','enterSimulation(true,true)')}</div></section>
 <section><h3>피드백 알림</h3><div class="grid">${['daily','weekly','monthly'].map((k,i)=>field(['일일','주간','월간'][i],'time'+k,S.settings[k],'time')).join('')}</div>${btn('저장',"['daily','weekly','monthly'].forEach(k=>S.settings[k]=val('time'+k));save();render()",'primary')}<p class="muted">앱 실행 중에만 안내합니다. 일요일 주간, 월 마지막 날 월간 알림.</p></section><section><h3>v0.4.0</h3><p class="muted">AI 연동과 앱 종료 중 알림, 기기 간 동기화는 차기 단계입니다.</p></section>`}
function projectCards(){let ps=S.projects.filter(p=>showArchived?p.archived:!p.archived);return `<div class="row heading page-heading"><h2 class="grow">프로그램 관리</h2>${btn(showArchived?'활성 프로그램':'보관함',"showArchived=!showArchived;render()")}</div><div class="row filter-row">${searchBox('프로그램 검색')}${pasteButton(['project'])}</div><div class="tile-grid">${ps.map(p=>`<button class="tile project-tile" ${objAttrs('project',p.id,p.id)} data-reorder="${p.id}" data-filter="${esc(p.name)}" style="--subject:${safeColor(p.color)}" onclick="selected='${p.id}';go('project')" onkeydown="if(event.altKey&&event.key==='ArrowLeft'){event.preventDefault();move('${p.id}',-1)}else if(event.altKey&&event.key==='ArrowRight'){event.preventDefault();move('${p.id}',1)}">${icon('book')}<b>${esc(p.name)}</b></button>`).join('')}${!showArchived?tile('plus','추가','editProject()'):''}</div>${showArchived&&!ps.length?'<p class="empty">보관된 프로그램 없음</p>':''}`}
function notesHTML(p){return title('노트')+`<div class="row filter-row">${searchBox('노트 검색')}${pasteButton(['note'])}</div><div class="tile-grid">${p.notes.map(n=>`<button class="tile note-tile" ${objAttrs('note',n.id,p.id)} data-filter="${esc(n.title+' '+n.text)}" onclick="editNote('${n.id}')">${icon('note')}<b>${esc(n.title)}</b><span>${esc(n.text.slice(0,65))}</span></button>`).join('')}${tile('plus','노트 추가','editNote()')}</div>`}
function applyFilter(){let q=filterText.trim().toLocaleLowerCase();if(typeof document.querySelectorAll!=='function')return;document.querySelectorAll('[data-filter]').forEach(el=>{el.hidden=!!q&&!el.dataset.filter.toLocaleLowerCase().includes(q)})}
function render(routeChange=false){
 let key=page+':'+(['project','notes','tracks','timeline','books','records','basic'].includes(page)?selected:''),changed=key!==lastView;
 let oldScroll=$('timeline')?.scrollLeft||0,oldY=$('timeline')?.scrollTop||0,top=typeof window!=='undefined'?window.scrollY:0;
 if(changed){filterText='';lastView=key}let nav=[['home','홈','home'],['manage','프로그램 관리','folder'],['daily','일일 목표','check'],['feedback','피드백','feedback'],['settings','백업 / 설정','settings']];
 $('nav').innerHTML=nav.filter(([q])=>page!=='home'||!['manage','daily'].includes(q)).map(([q,t,i])=>ib(i,t,`go('${q}')`,page===q?'primary':'')).join('');
 let h='',p=proj();
 if(page==='home'){h=`<div class="home"><div class="home-mark">${icon('home')}</div><h2>홈</h2><div class="home-grid">${tile('folder','프로그램 관리',"go('manage')")}${tile('check','일일 목표',"date=today();go('daily')")}</div></div>`}
 else if(page==='manage')h=projectCards();
 else if(['project','notes','tracks','timeline','books','records','basic'].includes(page)){
  if(!p){page='manage';return render(true)}
  if(page==='project')h=`<div class="project-title subject-section" style="--subject:${safeColor(p.color)}">${title(p.name,'manage')}${p.archived?'<span class="muted">보관됨 · 기록 보존</span>':''}</div><div class="tile-grid">${tile('settings','기본 정보',"go('basic')")}${tile('note','노트',"go('notes')")}${tile('tracks','교재 유형 · 트랙',"go('tracks')")}${tile('timeline','가이드라인','openTimeline()')}${tile('book','교재 저장소',"go('books')")}${tile('feedback','학습 기록',"go('records')")}</div>`;
  if(page==='basic')h=title('기본 정보')+`<section class="subject-section" style="--subject:${safeColor(p.color)}"><h3>${esc(p.name)}</h3><p>${esc(p.start)} ~ ${esc(p.end)}</p><p>${esc(modeText(p))} · ${p.minutes}분/일</p><p>${esc(unitsOf(p).join(' · '))}${modeOf(p)==='su'?' · '+numberText(suLimit(p))+' SU/일':''}</p>${ib('edit','수정',`editProject('${p.id}')`,'primary')}</section>`;
  if(page==='notes')h=notesHTML(p);if(page==='tracks')h=title('교재 유형 · 트랙')+tracksHTML(p);if(page==='timeline')h=title('가이드라인')+timelineHTML(p);if(page==='books')h=title('교재 저장소')+booksHTML(p);if(page==='records')h=title('학습 기록')+recordHTML(p)
 }else if(page==='daily'){if(date===today()&&day(date).getDay()===0)sunday(date);h=dailyHTML()}else if(page==='feedback')h=feedbackHTML();else if(page==='settings')h=settingsHTML();
 let r=simDate?'':reminder();$('app').innerHTML=simulationBar()+(r&&page!=='feedback'?'<div class="notice row"><span class="grow">'+esc(r)+'</span>'+btn('확인',"date=today();go('"+(r.startsWith('일일')?'daily':'feedback')+"')")+'</div>':'')+h;
 if($('dd'))$('dd').onchange=e=>changeDay(e.target.value||today());if($('filterText'))$('filterText').oninput=e=>{filterText=e.target.value;applyFilter()};applyFilter();
 const tl=$('timeline'),remembered=viewScroll.get(key);if(tl){tl.scrollLeft=changed?(remembered?.x||0):oldScroll;tl.scrollTop=changed?(remembered?.ty||0):oldY;let cursor=$('dateCursor');if(cursor&&tl.scrollHeight)cursor.style.height=tl.scrollHeight+'px'}
 if(typeof window!=='undefined'){if(changed)window.scrollTo(0,remembered?.y||0);else window.scrollTo(0,Math.min(top,Math.max(0,document.documentElement.scrollHeight-window.innerHeight)))}
}
migrate();showTheme();save();render();$('buildVersion').textContent='v0.4.0';if(typeof window!=='undefined'){bindDrag();$('contextVeil').addEventListener('click',closeContext);window.addEventListener('keydown',e=>{if(e.key==='Escape')closeContext()});$('dlg').addEventListener('close',()=>{if($('dlg').contains(document.activeElement)&&document.activeElement?.matches?.('input,textarea,select'))document.activeElement.blur()})}
let reminded='';function checkReminder(){if(simDate)return;let r=reminder(),key=today()+r;if(r&&key!==reminded&&!document.hidden&&!$('dlg').open){reminded=key;$('dlg').innerHTML='<h2 tabindex="-1" autofocus>'+esc(r)+'</h2><div class="row"><button class="primary" onclick="closeDialog();date=today();go(\''+(r.startsWith('일일')?'daily':'feedback')+'\')">이동</button><button onclick="closeDialog()">나중에</button></div>';showDialog()}};setInterval(checkReminder,60000);
if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>reg.update()).catch(()=>{});
