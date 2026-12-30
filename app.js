'use strict';
let simDate='',liveSnapshot=null,forecasting=false,annualForecasting=false,simReturn=null;const LIVE_KEY='study-design-v1',TEST_KEY='study-design-test-v1';
const $=id=>document.getElementById(id), esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), uid=()=>Math.random().toString(36).slice(2)+Date.now().toString(36), day=d=>{let x=new Date(d+'T12:00:00');return x}, fmt=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`, today=()=>simDate||learningDay(new Date()), add=(d,n)=>{let x=day(d);x.setDate(x.getDate()+n);return fmt(x)}, week=d=>add(d,-((day(d).getDay()+6)%7)), diff=(a,b)=>Math.round((day(b)-day(a))/86400000), num=(x,min=0)=>Math.max(min,Math.floor(Number(x)||0));
function learningDay(now){let d=new Date(now.getTime());if(d.getHours()<5)d.setDate(d.getDate()-1);return fmt(d)}
const civilToday=()=>simDate||fmt(new Date());
function studyClock(now){return (now.getHours()<5?now.getHours()+24:now.getHours())*60+now.getMinutes()}
function reminderMinute(value){let [h,m]=String(value||'23:00').split(':').map(Number);return (h<5?h+24:h)*60+m}
const defaults=()=>({version:1,projects:[],tasks:[],weeks:{},scores:[],months:{},settings:{weekly:'22:00',monthly:'22:00',daily:'23:00'},weekSettings:{},studyCalendar:{}});let S;try{S=JSON.parse(localStorage.getItem('study-design-v1'))||defaults()}catch{S=defaults()}let page='home', selected='', date=today();
function save(){if(forecasting)return;try{localStorage.setItem(simDate?TEST_KEY:LIVE_KEY,JSON.stringify(simDate?{date:simDate,state:S}:S));showSaved()}catch(e){alert('저장 실패: 백업을 내려받으세요.')}}function go(p){rememberScroll();page=p;render(true)}function btn(t,js,cl=''){return `<button class="${cl}" onclick="${js}">${esc(t)}</button>`}function field(l,id,v='',type='text',extra=''){return `<label>${l}<input id="${id}" type="${type}" value="${esc(v)}" ${extra}></label>`}function sel(l,id,vals,v){return `<label>${l}<select id="${id}">${vals.map(x=>`<option value="${esc(x[0])}" ${String(x[0])===String(v)?'selected':''}>${esc(x[1])}</option>`).join('')}</select></label>`}function val(id){return $(id).value}function modal(title,html,fn){$('dlg').innerHTML=`<h2 tabindex="-1" autofocus class="dialog-title">${esc(title)}</h2><form id="mf">${html}<div class="row" style="margin-top:15px"><button class="primary" type="submit">저장</button><button type="button" onclick="closeDialog()">취소</button></div></form>`;$('mf').onsubmit=e=>{e.preventDefault();if(fn()!==false){closeDialog();save();render(false,true)}};showDialog()}function proj(){return S.projects.find(p=>p.id===selected)}function typ(p,id){return p.types.find(t=>t.id===id)}function book(p,id){return p.books.find(b=>b.id===id)}
// Allocation mode and unit registry. Old projects retain their previous scheduling
// until the user explicitly saves a new allocation mode.
const unitsOf=p=>[...new Set([...(p?.schema080?[]:p?.units||[]),...(p?.types||[]).map(t=>t.unit)].map(x=>String(x).trim()).filter(Boolean))];
const modeOf=p=>p.allocationMode==='su'&&unitsOf(p).length>=2?'su':p.allocationMode==='fixed'&&unitsOf(p).length>=2?'fixed':'direct';
const modeText=p=>modeOf(p)==='su'?'시간 기준 · SU 표시':modeOf(p)==='fixed'?'시간 기준 배정':unitsOf(p).length>=2?'기존 직접 배정 (설정에서 선택 가능)':'직접 배정';
const coef=t=>[.6,.8,1,1.2,1.5].includes(Number(t.burden))?Number(t.burden):1;
const suLimit=p=>Number(p.dailySU)>0?Number(p.dailySU):p.minutes/10;
// One SU is ten minutes at normal burden. The time and SU ceilings both apply.
const positiveMinutes=(x,fallback=5)=>Number.isFinite(Number(x))&&Number(x)>0?Number(x):fallback;
const typeMinutes=(t,method)=>{let u=unitBy(t.unitLibraryId);return method==='book'&&hasLecture(t)?positiveMinutes(u?.bookMinutes??t.bookMinutes,Math.min(20,positiveMinutes(u?.minutes??t.minutes))):positiveMinutes(u?.minutes??t.minutes)};
const bookMinutesFor=(t,b,method)=>positiveMinutes(b?.timeOverrides?.[method==='book'&&hasLecture(t)?'book':'main'],typeMinutes(t,method));
const suPer=(t,method,b)=>bookMinutesFor(t,b,method)/10*coef(t);
const repeatGap=t=>0; // legacy field ignored
const defaultTypeTime=name=>isLectureType(name)?60:5;
function typeTimeSummary(t){if(t.unitMissing)return '학습 단위 미설정';return hasLecture(t)?'수강 + 교재 '+numberText(typeMinutes(t,'lecture'))+'분 / 교재만 '+numberText(typeMinutes(t,'book'))+'분':'단위당 '+numberText(typeMinutes(t))+'분'}
function typeSettings(id){let p=proj(),t=typ(p,id);if(!t)return;
 modal('유형 설정 · '+t.name,(t.unitMissing?sel('학습 단위 다시 연결','restoreUnit',unitOptions(),''):'<p class="muted">학습 단위: '+esc(t.unit)+' · '+esc(typeTimeSummary(t))+' (라이브러리 기본값)</p>')+'<p class="muted">배정 요일은 가이드라인의 각 블록에서 설정합니다. 기본 시간은 학습 단위 라이브러리에서 수정합니다.</p>',()=>{if(t.unitMissing){let u=unitBy(val('restoreUnit'));if(!u)return alert('학습 단위를 선택하세요.'),false;attachUnit(t,u);syncProgramUnits(p)}})
}
function typeSettingsHeader(t,p=proj()){return '<div class="row type-settings-header" data-order-header><b class="grow catalog-handle" '+objAttrs('type',t.id,p.id)+' tabindex="0">'+esc(t.name)+'</b>'+ib('settings','유형 설정',"typeSettings('"+t.id+"')")+ib('plus','교재',"editBook(null,'"+t.id+"')")+'</div><div class="type-time-summary"><span>'+esc(typeTimeSummary(t))+'</span>'+(t.unitMissing?'<small>단위를 다시 지정할 때까지 신규 배정 보류</small>':'')+'</div>'}
function minRepeat(p,b){let t=typ(p,b.type);return t?.unitMissing?(b.repeatMin||1):hasLecture(t)?2:1}
function maxRepeat(p,b){return Math.max(minRepeat(p,b),Math.min(100,num(b.repeat,1)))}
function normalizeRepeats(p){for(let b of p.books){b.repeatMin=minRepeat(p,b);b.repeat=maxRepeat(p,b);if(hasLecture(typ(p,b.type)))b.lectureModes=lectureModes(b,b.repeat)}}
function bookTimeEstimate(p,b,maximum=false){let t=typ(p,b.type),n=planningVolume(b),r=maximum?maxRepeat(p,b):minRepeat(p,b);if(!n||t.unitMissing)return 0;let total=0;for(let i=1;i<=r;i++)total+=n*bookMinutesFor(t,b,lectureModeForBook(p,b,i));return total}

const fixedLimit=(p,u)=>Math.max(0,num(p.fixedTargets?.[u]??0));
const numberText=x=>Number(x.toFixed(2)).toLocaleString('ko-KR');
let unitDraft=null;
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
  $('unitRows').innerHTML=d.units.map(u=>'<div class="row unit-row"><b class="grow">'+esc(u)+'</b><span class="muted">'+esc(unitBy(u)?.minutes??'—')+'분 / 단위</span></div>').join('')||'<p class="muted">교재 등록 시 라이브러리에서 학습 단위를 선택하면 자동으로 연결됩니다.</p>';
  $('unitMode').innerHTML=d.units.length<2?'<p class="muted">학습 시간 기준 배정</p>':`<fieldset><legend>SU 표시</legend><label class="choice"><input type="radio" name="allocationMode" value="su" ${d.mode==='su'?'checked':''} onchange="chooseMode('su')"> 사용 · 시간과 부담을 SU로 표시</label><label class="choice"><input type="radio" name="allocationMode" value="fixed" ${d.mode!=='su'?'checked':''} onchange="chooseMode('fixed')"> 사용하지 않음 · 시간 기준 배정</label><p class="muted">모든 프로그램은 단계별 기본 학습 시간을 사용합니다. SU는 부담 표시용이며 별도 상한이 아닙니다.</p></fieldset>`;
}
function editType(id){
 let p=proj(),t=typ(p,id);
 modal('교재 유형 / 트랙','<div class="grid">'+field('유형명','tn',t?.name||'','text','required')+sel('학습 단위','tu',unitOptions(),t?.unit||'')+(modeOf(p)==='su'?sel('학습 부담 계수','tf',[[.6,'매우 낮음 · 0.6'],[.8,'낮음 · 0.8'],[1,'보통 · 1.0'],[1.2,'높음 · 1.2'],[1.5,'매우 높음 · 1.5']],coef(t||{})):'')+'</div>',()=>{
 let u=unitBy(val('tu')),name=val('tn').trim();if(!u||!name)return alert('유형명과 학습 단위를 확인하세요.'),false;
 if(t&&!t.unitMissing&&t.unit!==u.name&&p.books.some(b=>b.type===t.id))return alert('교재가 연결된 트랙의 단위는 변경할 수 없습니다.'),false;
 if(p.types.some(x=>x!==t&&x.name===name))return alert('이미 등록된 유형입니다.'),false;
 let o={name,representative:'',volume:1,count:0,repeat:1,max:100000,schema070:true,burden:$('tf')?Number(val('tf')):coef(t||{})};
 attachUnit(o,u);if(t)Object.assign(t,o);else p.types.push({id:uid(),...o});syncProgramUnits(p)
 });if(t&&!t.unitMissing&&p.books.some(b=>b.type===t.id))$('tu').disabled=true;
}
const weekdays=['일','월','화','수','목','금','토'];
const defaultDays=()=>[1,2,3,4,5,6];
const cleanDays=a=>Array.isArray(a)?defaultDays().filter(d=>a.includes(d)):[];
const typeDays=(t,p)=>!t?defaultDays():Array.isArray(t.days)?cleanDays(t.days):(()=>{let bs=p?.books?.filter(b=>b.type===t?.id)||[];return bs.length?defaultDays().filter(d=>bs.some(b=>(b.days??defaultDays()).includes(d))):defaultDays()})();
const blockDays=(b,p)=>Array.isArray(b?.days)?cleanDays(b.days):typeDays(typ(p,b?.type),p);
const blockDayText=(b,p)=>blockDays(b,p).map(d=>weekdays[d]).join(' · ')||'없음';
function blockDayFields(b,p,type){let days=b?blockDays(b,p):defaultDays();return '<fieldset><legend>배정 요일</legend><div class="daypick register-daypick">'+defaultDays().map(d=>'<label><input type="checkbox" id="gdDay'+d+'" '+(days.includes(d)?'checked':'')+'><span>'+weekdays[d]+'</span></label>').join('')+'</div><small class="muted">이 블록에만 적용됩니다. 일요일은 선택 보충 학습일입니다.</small></fieldset>'}

function migrateTypeDays(p,t){if(Array.isArray(t.days)){t.days=cleanDays(t.days);if(!t.days.length){t.days=defaultDays();t.dayReview=true}return}let bs=p.books.filter(b=>b.type===t.id),sets=bs.map(b=>cleanDays(b.days??defaultDays()));let union=defaultDays().filter(d=>sets.some(a=>a.includes(d)));t.days=bs.length&&union.length?union:defaultDays();t.dayReview=sets.some(a=>a.join(',')!==t.days.join(','))}
function weekend(d){return [0,6].includes(day(d).getDay())}
function specialKind(d){return !weekend(d)?S.studyCalendar?.[d]||'':''}
const LEVELS=[1,2,3];
const baseTimes=p=>Array.isArray(p?.densityMinutes)&&p.densityMinutes.length===3?p.densityMinutes:[p?.minutes??120,p?.minutes??120,p?.minutes??120];
const holidayExtra=p=>p?.holidayExtra??Math.max(0,(p?.holidayMinutes??p?.minutes??120)-(p?.minutes??120));
const holidayMinutes=p=>baseTimes(p)[0]+holidayExtra(p);
const densityLevel=b=>LEVELS.includes(Number(b?.level))?Number(b.level):b?.density<=50?1:b?.density<100?2:3;
function levelAt(p,d){let b=p.blocks.filter(b=>b.type===DENSITY&&b.start<=d&&b.end>=d).at(-1);return b?densityLevel(b):1}
const dayRatio=(p,d)=>effective(p,week(d),d).minutes/Math.max(1,baseTimes(p)[0]);
function timeSummary(p){return baseTimes(p).map((n,i)=>(i+1)+'단계 '+n+'분').join(' · ')+' · 휴일 +'+holidayExtra(p)+'분'}
function timeFields(p,prefix){return '<div class="grid density-inputs">'+LEVELS.map((n,i)=>field(n+'단계 일반일 (분)',prefix+n,baseTimes(p)[i],'number','min="1" max="1440" step="1" required')).join('')+field('공휴일·방학 추가 시간 (분)',prefix+'extra',holidayExtra(p),'number','min="0" max="1439" step="1" required')+'</div>'}
function readTimes(prefix){let minutes=LEVELS.map(n=>Number(val(prefix+n))),extra=Number(val(prefix+'extra'));if(LEVELS.some(n=>!val(prefix+n).trim())||!val(prefix+'extra').trim()||minutes.some(x=>!Number.isInteger(x)||x<1||x>1440)||!Number.isInteger(extra)||extra<0||minutes[0]>minutes[1]||minutes[1]>minutes[2]||minutes[2]+extra>1440)return null;return {densityMinutes:minutes,holidayExtra:extra,minutes:minutes[0],holidayMinutes:minutes[0]+extra,densityReview:false}}
function timeMigration(p){if(!Array.isArray(p.densityMinutes)){let old=Math.max(1,Math.min(1440,num(p.minutes,1)));p.densityMinutes=[old,old,old];p.holidayExtra=Math.max(0,Math.min(1440-old,num(p.holidayMinutes??old)-old));p.densityReview=p.blocks.some(b=>b.type===DENSITY)||Number(p.holidayMinutes??old)<old;
 for(let b of p.blocks.filter(b=>b.type===DENSITY)){b.legacyPercent=b.density;b.level=densityLevel(b);b.density=100;b.color=['#777b93','#557bc0','#bd8244'][b.level-1]}
 p.minutes=old;p.holidayMinutes=old+p.holidayExtra;
 for(let entries of Object.values(S.weekSettings)){let c=entries[p.id];if(c&&!c.levelMinutes)c.levelMinutes=LEVELS.map(()=>Number(c.minutes)<old?Math.max(0,Number(c.minutes)):null)}
}}


const ownershipOptions=[['ready','출시'],['scheduled','미출시 · 일정 확인'],['unknown','미출시 · 일정 미확인']];
const ownershipStatus=b=>b?.status==='ready'?'ready':'planned';
const launchState=b=>b?.status==='ready'?'ready':bookReleaseDate(b)?'scheduled':'unknown';
const ownershipText=b=>ownershipOptions.find(x=>x[0]===launchState(b))[1];
function ownershipIcon(b){return '<span class="ownership-icon '+(ownershipStatus(b)==='ready'?'is-owned':'is-unowned')+'" aria-hidden="true">'+icon('book')+'</span>'}
function hasOpenBookTasks(b){return S.tasks.some(x=>x.book===b.id&&!x.done&&!x.cancelled&&S.weeks[week(x.date)]&&!S.weeks[week(x.date)].closed)}
function expectedSectionsFit(p,b,expected){return p.books.filter(x=>x.id===b.id||b.seriesId&&x.seriesId===b.seriesId).every(x=>!x.expectedSections?.length||x.expectedSections.reduce((a,z)=>a+z.qty,0)===expected)}
function saveExpected(p,b,expected){if(b.seriesId)for(let v of p.books.filter(v=>v.seriesId===b.seriesId))v.expectedVolume=expected;b.expectedVolume=expected}
const isLectureType=name=>String(name??'').trim()==='강좌';
const hasLecture=t=>!!t&&!t.unitMissing&&(unitBy(t.unitLibraryId||t.unit)?.hasLecture??isLectureType(t.name));
const lectureOptions=[['lecture','강의 수강 + 교재'],['book','교재만 학습']];
const isLectureMode=v=>v==='lecture'||v==='book';
const defaultLectureMode=pass=>pass===1?'lecture':'book';
function lectureModes(b,n){return Array.from({length:Math.max(1,Math.min(100,Number.isInteger(n)?n:1))},(_,i)=>isLectureMode(b?.lectureModes?.[i])?b.lectureModes[i]:defaultLectureMode(i+1))}
function lectureModeForBook(p,b,pass){if(!hasLecture(typ(p,b.type)))return null;return isLectureMode(b.lectureModes?.[pass-1])?b.lectureModes[pass-1]:defaultLectureMode(pass)}
function lectureModeForTask(p,t){
 if(t.review)return null;
 if(Object.hasOwn(t,'lectureMode'))return isLectureMode(t.lectureMode)?t.lectureMode:t.lectureMode==='unknown'?'unknown':null;
 return hasLecture(typ(p,t.type))?'unknown':null;
}
function lectureLabel(mode){return mode==='lecture'?'강의 수강 + 교재':mode==='book'?'교재만 학습':mode==='unknown'?'수강 여부 미설정':''}
function lectureSuffix(mode){let label=lectureLabel(mode);return label?' · '+label:''}
function lectureSummary(b,t){if(!hasLecture(t))return '';let modes=lectureModes(b,Number(b.repeat||t.repeat||1)),text=lectureOptions.map(([k,l])=>{let a=modes.flatMap((m,i)=>m===k?[i+1]:[]);return a.length?a.join(', ')+'회독 '+l:''}).filter(Boolean).join(' · ');return '<p class="lecture-summary muted">'+esc(text)+'</p>'}
function positiveBookNumber(v,max=100000){return Number.isSafeInteger(v)&&v>=1&&v<=max}
function planningVolume(b){return b?.status==='ready'&&Number(b.volume)>0?Number(b.volume):0}
function target(p,b){return planningVolume(b)*maxRepeat(p,b)}function minimumTarget(p,b){return planningVolume(b)*minRepeat(p,b)}function assigned(b){return S.tasks.filter(t=>t.book===b.id&&!t.cancelled&&!t.review).reduce((a,t)=>a+t.qty,0)}function completed(b){return S.tasks.filter(t=>t.book===b.id&&t.done&&!t.cancelled&&!t.review).reduce((a,t)=>a+t.qty,0)}// One daily ledger shared by all tracks. SU and minutes are separate limits.
// The density-based time budget is the sole ceiling; SU remains a workload metric.
function ledger(p,dt){
 const config=effective(p,week(dt),dt),mode=modeOf(p),counts=new Map();let time=0;
 const cost=(t,q,task)=>({time:task?.estimatedMinutes??q*bookMinutesFor(t,book(p,task?.book),task?.lectureMode),su:task?.estimatedSU??q*suPer(t,task?.lectureMode,book(p,task?.book))});
 function use(t,q,c){time+=c.time;counts.set(t.id,(counts.get(t.id)||0)+q)}
 function cap(t,g){return g?.density>0?Infinity:0}
 function fits(t,q,g,task){return q<=cap(t,g)&&time+cost(t,q,task).time<=config.minutes+1e-7}
 function apply(t,q,task){let c=cost(t,q,task);use(t,q,c);return {estimatedMinutes:c.time,estimatedSU:mode==='su'?c.su:null,unitSnapshot:t.unit}}
 for(let task of S.tasks.filter(x=>x.project===p.id&&x.date===dt&&!x.cancelled&&!x.mock)){let t=typ(p,task.type);if(t)use(t,task.qty,cost(t,task.qty,task))}
 return {mode,cap,fits,apply,counts,remaining:()=>Math.max(0,config.minutes-time)};
}
function bookReleaseDate(b){return [b?.available,releaseStart(b||{})].filter(realDate).sort().at(-1)||''}
function eligibleBook(b,g,dt,catchup=false,p){return b&&!b.excluded&&b.status==='ready'&&b.volume>0&&!(p&&typ(p,b.type)?.unitMissing)&&(!bookReleaseDate(b)||bookReleaseDate(b)<=dt)}
// Only confirmed consecutive releases can enter a real plan. Forecasts
// assume a weekly batch from the current date (or later known release date).
function confirmedLectures(b){
 const r=b?.lectureRelease,n=planningVolume(b||{});
 let count=0;
 if(r&&Object.hasOwn(r,'perWeek'))count=num(r.count);
 else if(r?.tracked){
  const bound=Math.min(n||100000,100000);
  while(count<bound){let q=count+1,x=r.overrides?.[q];if(!(x?.state==='released'||!x&&q<=num(r.count)))break;count++}
 }
 return Math.min(count,n||100000,100000)
}
function weeklyLectureRate(b){return Math.min(100000,num(b?.lectureRelease?.perWeek??3))}
function lecturePublic(b,q,method){return method!=='lecture'||q<=confirmedLectures(b)}
function lectureAccess(b,q,dt,method){
 if(lecturePublic(b,q,method))return true;
 if(!annualForecasting||!weeklyLectureRate(b))return false;
 let anchor=[civilToday(),bookReleaseDate(b)].filter(realDate).sort().at(-1);
 let weeks=Math.max(0,Math.floor(diff(anchor,dt)/7));
 return q<=Math.min(planningVolume(b),confirmedLectures(b)+weeks*weeklyLectureRate(b))
}
function taskLecturePending(b,t){return t.lectureMode==='lecture'&&!lecturePublic(b,t.to,'lecture')}
function passReady(t,b,pass,dt){return true}
function taskMethod(p,b,task){return hasLecture(typ(p,b.type))&&isLectureMode(task?.lectureMode)?task.lectureMode:lectureModeForBook(p,b,task?.pass||1)}
function availablePrefix(p,t,b,task,dt){
 if(!passReady(t,b,task.pass,dt))return 0;
 let method=taskMethod(p,b,task),q=0;while(q<task.qty&&lectureAccess(b,task.from+q,dt,method))q++;return q;
}
// Only ranges actually completed/allocated count. No estimated quantities are created.
function rangesFor(b,filter=()=>true){
 let n=Number(b.volume)||0,sets=Array.from({length:Math.min(100,Math.max(1,num(b.repeat,1)))},()=>new Set());
 for(let x of S.tasks.filter(x=>x.book===b.id&&!x.cancelled&&!x.review&&!x.mock&&filter(x))){
  let a=sets[x.pass-1];if(!a)continue;for(let i=Math.max(1,x.from);i<=Math.min(n,x.to);i++)a.add(i);
 }return sets;
}
function remainingMinutes(p,b,filter=x=>x.done){
 let t=typ(p,b.type),n=planningVolume(b);if(!n||!t||t.unitMissing)return 0;
 return rangesFor(b,filter).slice(0,minRepeat(p,b)).reduce((sum,a,i)=>sum+(n-a.size)*bookMinutesFor(t,b,lectureModeForBook(p,b,i+1)),0)
}
function dayCapacity(p,d){return day(d).getDay()===0||d<p.start||d>p.end||!p.types.some(t=>!t.unitMissing&&active(p,t,d)?.density>0)?0:effective(p,week(d),d).minutes}
function futureCapacity(p,t,b,d){let sum=0;for(let dt=d;dt<=p.end;dt=add(dt,1))if(eligibleBook(b,null,dt,false,p)&&active(p,t,dt)?.density>0)sum+=dayCapacity(p,dt);return sum}
function buildWeek(w,ids,from=today(),previewRanks=null){
 if(!forecasting&&archivePastDays())save();
 let created=[];
 for(let p of S.projects.filter(p=>!p.archived&&(!ids||ids.includes(p.id)))){
  normalizeRepeats(p);
  let old=S.tasks.filter(t=>t.project===p.id&&!t.done&&!t.cancelled&&!t.review&&!t.mock&&t.date<w).sort((a,b)=>a.pass-b.pass||a.date.localeCompare(b.date));
  let occupied=new Map(p.books.map(b=>[b.id,rangesFor(b).map(a=>a)])),next=new Map();
  function nextUnit(b){let n=planningVolume(b),sets=occupied.get(b.id);if(!n||!sets)return null;let i=next.get(b.id)||0;while(i<n*sets.length&&sets[Math.floor(i/n)].has(i%n+1))i++;next.set(b.id,i);return i<n*sets.length?{pass:Math.floor(i/n)+1,q:i%n+1,index:i}:null}
  for(let d=0;d<6;d++){
   let dt=add(w,d);if(dt<p.start||dt>p.end||dt<from)continue;
   let L=ledger(p,dt),lanes=p.types.map(t=>({t,g:active(p,t,dt)})).filter(x=>x.g?.density>0),newTasks=new Map(),pace=new Map();
   function prereq(b){if(!p.curriculum)return true;return p.books.filter(x=>!x.excluded&&x.status==='ready'&&x.id!==b.id&&(x.stage||1)<(b.stage||1)).every(x=>occupied.get(x.id)?.slice(0,minRepeat(p,x)).every(a=>a.size>=planningVolume(x)))}
   function eligible(b,l){return eligibleBook(b,l.g,dt,false,p)&&prereq(b)}
   for(let b of p.books.filter(x=>x.required&&!x.excluded&&x.status==='ready')){
    let l=lanes.find(x=>x.t.id===b.type),n=planningVolume(b);if(!l||!n||!eligible(b,l))continue;
    let pending=occupied.get(b.id).slice(0,minRepeat(p,b)).reduce((sum,a,i)=>sum+(n-a.size)*bookMinutesFor(l.t,b,lectureModeForBook(p,b,i+1)),0);
    pending+=old.filter(x=>x.book===b.id&&x.pass<=minRepeat(p,b)).reduce((a,x)=>a+x.qty*bookMinutesFor(l.t,b,taskMethod(p,b,x)),0);
    let capacity=futureCapacity(p,l.t,b,dt);
    if(capacity>0)pace.set(b.id,pending*dayCapacity(p,dt)/capacity);
   }
   function candidates(){
    let result=[];
    for(let l of lanes)for(let b of p.books.filter(b=>b.type===l.t.id&&eligible(b,l))){
     let carry=old.find(x=>x.book===b.id),u=carry?{pass:carry.pass,q:carry.from}:nextUnit(b);if(!u)continue;
     let method=carry?taskMethod(p,b,carry):lectureModeForBook(p,b,u.pass),cost=bookMinutesFor(l.t,b,method);
     if(!lectureAccess(b,u.q,dt,method)||!L.fits(l.t,1,l.g,{book:b.id,lectureMode:method}))continue;
     let due=u.pass<=minRepeat(p,b)&&(pace.get(b.id)||0)>=cost*.5;
     result.push({l,b,u,carry,method,cost,due})
    }
    // Mandatory paced quotas first, then fresh work; ordinary later passes fill spare time.
    return result.sort((a,b)=>{
     let tier=x=>x.u.pass>minRepeat(p,x.b)?4:x.due?0:x.u.pass===1&&!x.b.required?1:x.u.pass===1?2:3;
     return tier(a)-tier(b)||a.u.pass-b.u.pass||Number(!!b.carry)-Number(!!a.carry)||Number(b.l.g.kind==='focus')-Number(a.l.g.kind==='focus')||(tier(a)===0?(pace.get(b.b.id)||0)-(pace.get(a.b.id)||0):0)||p.types.indexOf(a.l.t)-p.types.indexOf(b.l.t)||p.books.indexOf(a.b)-p.books.indexOf(b.b)
    })
   }
   // Allocate one whole unit at a time, grouping contiguous ranges.
   for(let guard=0;guard<15000;guard++){
    let choices=candidates(),c=choices[0];if(!c)break;
    // Within the same allocation priority, prefer a unit that exactly fills the remaining time.
    if(!c.due&&!c.carry){
     let peers=choices.filter(x=>!x.due&&!x.carry&&x.u.pass===c.u.pass&&(x.u.pass<=minRepeat(p,x.b))===(c.u.pass<=minRepeat(p,c.b))&&!!x.b.required===!!c.b.required&&x.l.g.kind===c.l.g.kind),budget=Math.floor((L.remaining()+1e-7)*10);
     // Exact bounded packing for currently accessible whole units in this priority tier.
     if(peers.length>1&&budget>0&&peers.some(x=>Math.abs(x.cost-c.cost)>1e-7)&&peers.every(x=>Math.abs(x.cost*10-Math.round(x.cost*10))<1e-7)){
      let options=peers.map(x=>{let v=Math.round(x.cost*10),limit=Math.min(planningVolume(x.b)-x.u.q+1,Math.floor(budget/v)),n=0;while(n<limit&&!occupied.get(x.b.id)[x.u.pass-1].has(x.u.q+n)&&lectureAccess(x.b,x.u.q+n,dt,x.method))n++;return {x,v,n}});
      // Prefix/suffix packing is unnecessary if the first candidate already gives an exact fit.
      if(!(options[0].v*options[0].n>=budget&&budget%options[0].v===0)){
       let mask=(1n<<BigInt(budget+1))-1n;
       function reachable(skip){let bits=1n;for(let [i,o] of options.entries()){let n=o.n-(i===skip?1:0),m=1;while(n>0){let k=Math.min(m,n);bits=(bits|bits<<BigInt(k*o.v))&mask;n-=k;m*=2}}return bits}
       let best=reachable(-1).toString(2).length-1;
       for(let [i,o] of options.entries())if(o.n>0&&best>=o.v&&((reachable(i)>>BigInt(best-o.v))&1n)){c=o.x;break}
      }
     }
    }
let {l,b,u,carry,method,cost}=c,t=l.t;
    let snap=L.apply(t,1,{book:b.id,lectureMode:method});pace.set(b.id,(pace.get(b.id)||0)-cost);
    if(carry){
     let n=carry.qty,method=taskMethod(p,b,carry),limit=Math.max(1,Math.floor((L.remaining()+cost+1e-7)/cost));
     if(c.due)limit=Math.min(limit,Math.max(1,Math.round(((pace.get(b.id)||0)+cost)/cost)));
     let q=0;while(q<Math.min(n,limit)&&lectureAccess(b,carry.from+q,dt,method))q++;
     if(q>1){let more=L.apply(t,q-1,{book:b.id,lectureMode:method});snap.estimatedMinutes+=more.estimatedMinutes;if(snap.estimatedSU!=null)snap.estimatedSU+=more.estimatedSU;pace.set(b.id,(pace.get(b.id)||0)-(q-1)*cost)}
     rememberCarry(carry);
     if(q<n){let rest={...carry,id:uid(),from:carry.from+q,qty:n-q,estimatedMinutes:carry.estimatedMinutes==null?null:carry.estimatedMinutes*(n-q)/n,estimatedSU:carry.estimatedSU==null?null:carry.estimatedSU*(n-q)/n};S.tasks.push(rest);old.push(rest)}
     Object.assign(carry,snap,{qty:q,to:carry.from+q-1,date:dt,carried:true,extraCarry:false,feedback:null,actualMinutes:null,memo:'',lectureMode:method});created.push(carry.id);old=old.filter(x=>x!==carry);continue
    }
    occupied.get(b.id)[u.pass-1].add(u.q);next.set(b.id,u.index+1);
    let key=b.id+':'+u.pass,task=newTasks.get(key);
    if(task&&task.to===u.q-1){task.to=u.q;task.qty++;task.estimatedMinutes+=snap.estimatedMinutes;if(snap.estimatedSU!=null)task.estimatedSU+=snap.estimatedSU}
    else{task={id:uid(),project:p.id,type:t.id,book:b.id,date:dt,original:dt,qty:1,pass:u.pass,from:u.q,to:u.q,done:false,lectureMode:method,...snap};S.tasks.push(task);newTasks.set(key,task);created.push(task.id)}
   }
  }
  allocateMocks(p,w,from,created);
 }
 return {ids:created,goals:created.map(id=>{let t=S.tasks.find(x=>x.id===id),p=S.projects.find(x=>x.id===t.project);return snapshot(p,t)})}
}
function taskText(p,t){
  if(t.mock)return t.mockName+' · 실전 모의고사 · '+t.pass+'차 응시';
  let unit=t.unitSnapshot??typ(p,t.type)?.unit??'';
  return `${book(p,t.book)?.name||'교재'} · ${t.pass}회독${lectureSuffix(lectureModeForTask(p,t))} · ${rangeText(p,t)} (${t.qty}${unit})${t.review?' · 추가 복습':''}${t.estimatedSU==null?'':' · '+numberText(t.estimatedSU)+' SU'}`
}
function sunday(d){
  if(day(d).getDay()!==0||d!==today()||S.weeks[week(d)]?.closed||!regularDone(d))return;
  let w=week(d),ledgers=new Map();
  for(let task of S.tasks.filter(t=>t.date>=w&&t.date<d&&!t.done&&!t.cancelled&&!t.review&&!t.mock)){
    let p=S.projects.find(x=>x.id===task.project),t=p&&typ(p,task.type),b=p&&book(p,task.book),g=t&&active(p,t,d,true);
    if(!p||!g||!g.density||d<p.start||d>p.end||!eligibleBook(b,g,d,true,p)||availablePrefix(p,t,b,task,d)<task.qty)continue;
    let L=ledgers.get(p.id)||ledger(p,d);ledgers.set(p.id,L);
    if(!L.fits(t,task.qty,g,task,true))continue;
    let snap=L.apply(t,task.qty,task);task.estimatedMinutes??=snap.estimatedMinutes;if(task.estimatedSU==null&&snap.estimatedSU!=null)task.estimatedSU=snap.estimatedSU;task.unitSnapshot??=snap.unitSnapshot;
    rememberCarry(task);Object.assign(task,{date:d,carried:true,extraCarry:true,feedback:null,actualMinutes:null,memo:''});
  }
  save();
}
function dailySummary(p,d){let tasks=S.tasks.filter(x=>x.project===p.id&&x.date===d&&!x.cancelled),suTasks=tasks.filter(t=>t.estimatedSU!=null);if(!tasks.length)return '';let time=tasks.reduce((a,t)=>a+minutesFor(t),0),planned=suTasks.reduce((a,t)=>a+t.estimatedSU,0),done=suTasks.filter(t=>t.done).reduce((a,t)=>a+t.estimatedSU,0);return '<div class="task muted">예상 '+numberText(time)+'분'+(suTasks.length?' · '+numberText(done)+' / '+numberText(planned)+' SU 완료':'')+'</div>'}
function toggle(id,v){let t=S.tasks.find(x=>x.id===id);if(!canFeedback(t))return; if(t.mock&&t.done===v)return;if(t.mock&&!v&&S.scores.some(s=>s.mockTaskId===t.id)){alert('연결된 점수 기록을 먼저 삭제하세요.');render();return}t.done=v;t.completedOn=v?today():null;t.feedback=t.mock?(v?'mockDone':null):null;t.actualMinutes=null;save();render()}
function move(id,n){let i=S.projects.findIndex(p=>p.id===id),j=i+n;if(j>=0&&j<S.projects.length){[S.projects[i],S.projects[j]]=[S.projects[j],S.projects[i]];save();render()}}
function score(p,id,taskId){
 let old=S.scores.find(s=>s.id===id),t=S.tasks.find(t=>t.id===(taskId||old?.mockTaskId)&&t.mock&&t.project===p);
 if(t&&!t.done)return alert('응시 완료 후 점수를 입력하세요.');
 if(t&&!old)old=S.scores.find(s=>s.mockTaskId===t.id);
 const actualPass=t?mockAttempt(t):null;
 modal('모의고사 기록',`${t?'<p class="muted">'+actualPass+'차 응시 · 배정일 '+t.date+'</p>':''}${field('시험지 명칭','sn',t?.mockName||old?.name||'','text',t?'readonly required':'required')}${field('점수','ss',old?.score??'','number','min="0" max="100" required')}${field('시험일','sd',t?.completedOn||old?.date||date,'date',t?'readonly required':`max="${today()}" required`)}${field('잔여 시간 (분, 선택)','st',old?.time??'','number','min="0"')}${field('취약 영역 / 특이사항','sw',old?.weak||'')}`,()=>{
  let value=val('ss'),o={project:p,date:t?.completedOn||val('sd'),name:t?.mockName||val('sn').trim(),score:Number(value),time:val('st'),weak:val('sw')};
  if(!o.name||!realDate(o.date)||o.date>today()||value===''||!Number.isFinite(o.score)||o.score<0||o.score>100)return alert('시험지명, 점수 및 시험일을 확인하세요.'),false;
  if(t)Object.assign(o,{mockTaskId:t.id,mockId:t.mockId,attempt:actualPass});
  if(old)Object.assign(old,o);else S.scores.push({id:uid(),...o});
 });
}
function exportData(){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(simDate?{...S,testData:true}:S,null,2)],{type:'application/json'}));a.download=(simDate?'study-test-backup-':'study-backup-')+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}function importData(e){let f=e.target.files[0];if(!f)return;f.text().then(s=>{let x=JSON.parse(s);if(!validBackup(x))throw Error('형식');if(!simDate&&x.testData)return alert('시범 운영 백업은 시범 모드에서만 복원할 수 있습니다.');if(confirm('현재 데이터를 백업 파일로 교체할까요?')){S=x;migrate();save();go('home')}}).catch(()=>alert('백업 형식 오류'))}

// v0.3.0: immutable weekly targets, actual completion dates and controlled adjustments.
const paletteDefaults=[{id:'steady',name:'정규 학습',color:'#347e70',density:100,difficulty:0,duration:28},{id:'repeat',name:'반복 학습',color:'#5476bd',density:75,difficulty:0,duration:28},{id:'intense',name:'집중 학습',color:'#b67745',density:100,difficulty:0,duration:14},{id:'light',name:'부담 완화',color:'#8373aa',density:50,difficulty:0,duration:14}];
function snapshot(p,t){return {taskId:t.id,project:p.name,projectId:p.id,type:t.type,book:t.book,text:taskText(p,t),qty:t.qty,unit:t.mock?'모의고사 회':t.unitSnapshot??typ(p,t.type)?.unit??'',su:t.estimatedSU??null,minutes:t.estimatedMinutes??null,scheduledDate:t.date}}
function migrateLegacy(){
 S.weekSettings??={};S.pending??=[];S.templates??=[];S.settings.daily??='23:00';
 for(const p of S.projects){p.notes??=[];p.archived??=false;if(!p.notesMigrated){if(p.goal)p.notes.push({id:uid(),title:'연간 목표',text:p.goal,ai:true});if(p.principle)p.notes.push({id:uid(),title:'학습 기조',text:p.principle,ai:true});p.notesMigrated=true;}p.palette??=structuredClone(paletteDefaults);p.blocks.forEach(b=>{b.name??='학습';b.color??=p.color;});}
 for(const [w,g] of Object.entries(S.weeks)){g.ids??=[];g.goals=(g.goals||[]).map((x,i)=>{if(x.taskId)return x;let t=S.tasks.find(t=>t.id===g.ids[i]),p=t&&S.projects.find(p=>p.id===t.project);return p?{...snapshot(p,t),...x,scheduledDate:t.original??t.date}:x});g.closed??=false;}
 for(const [m,v] of Object.entries(S.months))if(v===true)S.months[m]={closed:true,legacy:true};
}
function effective(p,w,dt){let levels=baseTimes(p),level=dt?levelAt(p,dt):1,minutes=levels[level-1]+(dt&&specialKind(dt)?holidayExtra(p):0);return {minutes,su:minutes/10,suSetting:levels[0]/10,level,levelMinutes:levels,baseMinutes:levels[level-1],tracks:{},fixed:{}}}
function isDoneIn(t,w){return !!(t?.done&&t.completedOn&&t.completedOn>=w&&t.completedOn<=add(w,6))}
function weekRows(w,pid){let g=S.weeks[w];if(!g)return [];if(g.closed&&g.results)return g.results.filter(r=>!pid||r.projectId===pid);return (g.goals||[]).filter(r=>!pid||r.projectId===pid).map(r=>({...r,done:isDoneIn(S.tasks.find(t=>t.id===r.taskId),w),feedback:S.tasks.find(t=>t.id===r.taskId)?.feedback??null}))}
function weekStats(w,pid,tid){let rows=weekRows(w,pid).filter(r=>!tid||r.type===tid),done=rows.filter(r=>r.done);return {n:rows.length,d:done.length,pct:rows.length?Math.round(done.length/rows.length*100):null,su:rows.reduce((a,r)=>a+(r.su||0),0),doneSU:done.reduce((a,r)=>a+(r.su||0),0),rows}}
function closeWeek(w,ask=true){
 let g=S.weeks[w];if(!g||g.closed)return false;if(w===week(today())&&day(today()).getDay()!==0)return alert('주간 마감은 일요일부터 가능합니다.'),false;if(w>week(today()))return false;
 if(ask&&!confirm('이 주의 완료 기록 및 달성률을 확정할까요? 마감 이후 완료는 이 주에 반영되지 않습니다.'))return false;
 archivePastDays();
 g.results=weekRows(w).map(r=>({...r}));calibrateWeek(w,g);g.closed=true;g.closedOn=today();save();return true
}
function canFeedback(t){if(!t||t.cancelled)return false;if(t.date<today())return alert('지난 날짜는 피드백 버튼에서 기록을 확인하세요.'),false;if(t.date>today())return alert('미래 과제에는 피드백을 기록할 수 없습니다.'),false;if(week(t.date)!==week(today())||S.weeks[week(t.date)]?.closed)return alert('마감되었거나 지난 주의 과제입니다. 이월 후 완료할 수 있습니다.'),false;return true}
const feedbackOptions=[['ahead','완료 · 시간이 많이 남음',true],['normal','완료 · 시간이 적당함',true],['tight','완료 · 시간이 촉박했음',true],['near','미완료 · 완료에 근접',false],['partial','미완료 · 일부 수행',false],['none','미완료 · 시작하지 못함',false]];
function taskFeedback(id,d=date,sequence=false){
 if(d>today())return alert('미래 과제에는 피드백을 기록할 수 없습니다.');
 archivePastDays();let t=dailyTasks(d).find(x=>x.id===id)||S.tasks.find(x=>x.id===id&&x.date===d);if(!t)return;
 let live=S.tasks.find(x=>x.id===id&&x.date===d&&x.qty===t.qty&&x.from===t.from&&x.to===t.to&&!x.cancelled),locked=!live||week(d)!==week(today())||!!S.weeks[week(d)]?.closed;
 let pr=S.projects.find(p=>p.id===t.project),label=t.mock?t.mockName:pr?taskText(pr,t):'과제';
 const after=()=>{if(sequence)setTimeout(()=>feedbackSequence(d),30)};
 if(t.mock){
  if(!locked&&live&&live.done&&!sequence)return mockScore(id);
  modal('일일 피드백 · 실전 모의고사','<p>'+esc(label)+'</p><p class="muted">'+(t.done?'응시 완료':'미응시')+' · '+(locked?'마감된 기록은 상태를 바꾸지 않습니다.':'미응시 확인')+'</p>',()=>{t.feedback=t.done?'mockDone':'mockMissed';if(live)live.feedback=t.feedback;after()});return
 }
 let choices=feedbackOptions.filter(x=>!locked||x[2]===!!t.done),picked=choices.some(x=>x[0]===t.feedback)?t.feedback:t.done?'normal':'partial';
 modal('일일 피드백','<p class="muted">'+esc(d+' · '+label)+'</p>'+(locked?'<p class="notice">확정된 완료 상태와 주간 달성률은 변경하지 않고 상세 기록만 보완합니다.</p>':'')+choices.map(([k,l])=>`<label class="choice"><input type="radio" name="tfb" value="${k}" ${picked===k?'checked':''}>${l}</label>`).join('')+field('실제 소요 시간 (분, 선택)','actualMinutes',t.actualMinutes??'','number','min="0.1" max="10000" step="0.1"')+'<label>미완료 부분 / 학습 메모 (선택)<textarea id="tfMemo" maxlength="2000" rows="3" placeholder="예: 11~15번 미완료">'+esc(t.memo||'')+'</textarea></label>'+(t.carryMemo?'<p class="carry-memo">이전 이월 메모: '+esc(t.carryMemo)+'</p>':'')+'<p class="muted">이월 시 메모를 함께 표시합니다. 완료 과제의 시간은 주간 보정에 사용합니다.</p>',()=>{
  let v=document.querySelector('[name=tfb]:checked')?.value;if(!choices.some(x=>x[0]===v))return false;
  let raw=val('actualMinutes'),time=raw===''?null:Number(raw);if(time!==null&&!(time>=.1&&time<=10000))return alert('실제 소요 시간을 확인하세요.'),false;
  let done=choices.find(x=>x[0]===v)[2],memo=val('tfMemo').trim(),wasDone=t.done;
  Object.assign(t,{feedback:v,done,completedOn:done?(wasDone&&t.completedOn?t.completedOn:d):null,actualMinutes:time,memo});
  if(live&&live!==t)Object.assign(live,{feedback:t.feedback,done:t.done,completedOn:t.completedOn,actualMinutes:t.actualMinutes,memo:t.memo});
  else if(!live){for(let x of S.tasks.filter(x=>x.book===t.book&&x.pass===t.pass&&!x.done&&x.carried&&x.original===(t.original||d)&&x.from<=t.to&&x.to>=t.from))if(memo)x.carryMemo=memo}
  after()
 })
}
function calibrateWeek(w,g){
 if(g.timeChanges)return;
 let changes=[];const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
 for(let p of S.projects)for(let b of p.books){let t=typ(p,b.type);if(!t||t.unitMissing)continue;
  for(let method of hasLecture(t)?['lecture','book']:[null]){
   let current=bookMinutesFor(t,b,method),samples=[],measured=[];
   for(let r of g.results||[]){
    if(!r.done||r.projectId!==p.id||r.type!==t.id)continue;
    let x=S.tasks.find(x=>x.id===r.taskId);if(!x||x.book!==b.id||x.mock||x.review||(x.unitSnapshot&&x.unitSnapshot!==t.unit)||!isDoneIn(x,w)||lectureModeForTask(p,x)!==method||!x.qty)continue;
    if(Number(x.actualMinutes)>0){measured.push(Number(x.actualMinutes)/x.qty/current);continue}
    let old=Number(r.minutes)/r.qty; // do not make qualitative inferences from obsolete time estimates
    if(!(old>0)||Math.abs(old/current-1)>.15)continue;
    let ratio={ahead:.8,normal:1,tight:1.2}[x.feedback];if(ratio)samples.push(ratio);
   }
   if(!measured.length&&samples.length<2)continue;
   let xs=measured.length?measured:samples;xs.sort((a,b)=>a-b);
   let median=xs.length%2?xs[(xs.length-1)/2]:(xs[xs.length/2-1]+xs[xs.length/2])/2;
   let next=Math.round(clamp(current*(1+.5*(median-1)),current*.85,current*1.15)*10)/10;
   next=Math.max(.1,Math.min(10000,next));if(next===current)continue;
   b.timeOverrides??={};b.timeOverrides[method==='book'?'book':'main']=next;
   changes.push({pid:p.id,tid:t.id,bid:b.id,name:b.name,method,old:current,next,samples:xs.length,measured:!!measured.length});
  }
 }
 g.timeChanges=changes;
}
function timeChangesHTML(g,p){if(!g?.closed)return '';let a=(g.timeChanges||[]).filter(x=>x.pid===p.id);return '<details><summary>주간 교재별 학습 시간 보정</summary>'+(a.length?a.map(x=>'<div class="row task"><span class="grow">'+esc(x.name+lectureSuffix(x.method))+'</span><b>'+numberText(x.old)+' → '+numberText(x.next)+'분</b></div>').join(''):'<p class="muted">유의미한 완료 기록이 부족하거나 변화가 없어 유지했습니다.</p>')+'<p class="muted">다음 미확정 계획부터 적용. 과거 확정 목표와 SU 계수는 그대로 유지됩니다.</p></details>'}
function nextSettings(pid,w){let p=S.projects.find(x=>x.id===pid),g=S.weeks[w];if(!g||!p||w!==week(today())||day(today()).getDay()!==0||g.closed)return alert('이번 주 일요일 마감 전에 응답할 수 있습니다.');
 let prev=g.surveys?.[pid]||{};modal('주간 체감 부담 · '+p.name,'<p class="muted">기본 학습 시간을 모두 활용합니다. 가용 시간이나 별도 학습량 상한은 설정하지 않습니다.</p>'+p.types.map((t,i)=>sel(esc(t.name),'wb'+i,[['','응답하지 않음'],[1,'매우 낮음'],[2,'낮음'],[3,'적당함'],[4,'높음'],[5,'매우 높음']],prev[t.id]??'')).join(''),()=>{g.surveys??={};g.surveys[pid]=Object.fromEntries(p.types.map((t,i)=>[t.id,Number(val('wb'+i))]).filter(([,v])=>v))})
}
function queueBook(pid,bid,action){
 let p=S.projects.find(p=>p.id===pid),b=p&&book(p,bid);if(!b)return;
 if(action==='keep'){S.pending=S.pending.filter(x=>!(x.pid===pid&&x.bid===bid));save();render(false,true);return}
 if(action==='include'||action==='import'){
  if(!b.excluded)return;
  if(confirm('다음 미확정 주간부터 '+b.name+'을 계획에 반입할까요? 실제 과제는 출시 및 확정량 입력 후 배정됩니다.')){setPending(pid,bid,'include');save();render(false,true)}
  return
 }
 if(action==='exclude'&&!b.excluded&&confirm('다음 미확정 주간부터 '+b.name+'을 계획에서 배제할까요? 완료 기록은 보존됩니다.')){setPending(pid,bid,'exclude');save();render()}
}
function setPending(pid,bid,action,data={}){S.pending=S.pending.filter(x=>!(x.pid===pid&&x.bid===bid));S.pending.push({pid,bid,action,data,after:week(today())})}
function applyPending(w){for(const x of [...S.pending]){if(w<=x.after)continue;let p=S.projects.find(p=>p.id===x.pid),b=p&&book(p,x.bid);if(!b)continue;if(x.action==='exclude'){b.excluded=true;for(const t of S.tasks.filter(t=>t.book===b.id&&!t.done&&t.date<w))t.cancelled=true}else if(x.action==='include'){b.excluded=false}else if(x.action==='import'){Object.assign(b,x.data,{status:'ready',excluded:false});}S.pending=S.pending.filter(y=>y!==x)}}
function monthAdjust(m){
 if(S.months[m]?.closed)return alert('이미 마감된 월입니다.');if(m>today().slice(0,7)||(m===today().slice(0,7)&&add(today(),1).slice(0,7)===m))return alert('월간 마감은 해당 월 마지막 날부터 가능합니다.');
 let changes=[];for(const p of S.projects.filter(p=>modeOf(p)==='su'))for(const t of p.types){let ratings=[],rows=[];for(const [w,g] of Object.entries(S.weeks)){if(!g.closed||add(w,6).slice(0,7)!==m)continue;let rating=g.surveys?.[p.id]?.[t.id];let r=weekRows(w,p.id).filter(x=>x.type===t.id);if(rating&&r.length){ratings.push(rating);rows.push(...r)}}if(ratings.length<2)continue;let rate=rows.filter(r=>r.done).length/rows.length,ladder=[.6,.8,1,1.2,1.5],i=ladder.indexOf(coef(t)),j=i;if(ratings.filter(r=>r>=4).length>=2&&ratings.every(r=>r>=3)&&(rate<.95||rows.filter(r=>r.feedback==='tight').length/rows.length>=.3))j=Math.min(4,i+1);if(ratings.filter(r=>r<=2).length>=2&&ratings.every(r=>r<=3)&&rate>=.95)j=Math.max(0,i-1);if(i!==j)changes.push({pid:p.id,tid:t.id,name:p.name+' · '+t.name,old:coef(t),next:ladder[j]})}
 let ps=S.projects.filter(p=>!p.archived);modal('월간 피드백 마감',`<p>예약한 교재 반입·배제는 다음 미확정 주간에 적용됩니다.</p><h3>프로그램별 기본 학습 시간 조정</h3><p class="muted">필요한 프로그램만 변경하세요. 확정된 주간의 과제와 기록은 유지하고 다음 미확정 배정부터 반영합니다.</p>${ps.map((p,i)=>'<fieldset><legend>'+esc(p.name)+'</legend>'+timeFields(p,'mt'+i+'_')+'</fieldset>').join('')}<h3>SU 계수 자동 보정</h3>${changes.map(x=>`<div class="task">${esc(x.name)} · ${x.old} → ${x.next}</div>`).join('')||'<p class="muted">일관된 설문 및 완료 기록이 충분하지 않아 계수를 유지합니다.</p>'}<p class="muted">마감된 주간의 계수와 목표는 변경하지 않습니다. 한 달에 최대 한 단계 보정합니다.</p>`,()=>{let ts=ps.map((p,i)=>readTimes('mt'+i+'_'));if(ts.some(x=>!x))return alert('단계별 시간과 휴일 추가 시간을 확인하세요.'),false;let timeChanges=ps.map((p,i)=>({pid:p.id,name:p.name,old:[...baseTimes(p)],oldExtra:holidayExtra(p),next:ts[i].densityMinutes,nextExtra:ts[i].holidayExtra})).filter(x=>x.old.join()!==x.next.join()||x.oldExtra!==x.nextExtra);ps.forEach((p,i)=>Object.assign(p,ts[i]));for(const x of changes)typ(S.projects.find(p=>p.id===x.pid),x.tid).burden=x.next;S.months[m]={closed:true,changes,timeChanges,closedOn:today()}})
}
function editNote(id){let p=proj(),n=p.notes.find(n=>n.id===id);modal('노트',field('제목','nt',n?.title||'','text','required')+`<label>내용<textarea id="nc" rows="10">${esc(n?.text||'')}</textarea></label><label class="choice"><input type="checkbox" id="na" ${n?.ai?'checked':''}> 추후 AI 분석에 사용할 수 있는 노트</label>`,()=>{let o={title:val('nt'),text:val('nc'),ai:$('na').checked};if(n)Object.assign(n,o);else p.notes.push({id:uid(),...o})})}
function delNote(id){if(confirm('이 노트를 삭제할까요?')){proj().notes=proj().notes.filter(n=>n.id!==id);save();render()}}
let zoom=4, history=[], redo=[], picked=null,selectedBlock=null,cursorDate=null,selectedTrack=null,snapEnabled=true;
function timelineChange(fn){history.push(structuredClone(proj().blocks));if(history.length>80)history.shift();redo=[];fn();save();render()}
function historyMove(back){let src=back?history:redo,dst=back?redo:history;if(!src.length)return;dst.push(structuredClone(proj().blocks));proj().blocks=src.pop();save();render()}
function openTimeline(){fitZoom=true;go('timeline')}
function cloneBlock(id){let b=proj().blocks.find(x=>x.id===id);if(!b)return;if(b.type==='__density')return alert('밀도 구간은 중첩할 수 없습니다. 빈 구간에 추가하세요.');closeDialog();let n={...b,id:uid()};timelineChange(()=>{proj().blocks.push(n);selectedBlock=n.id;selectedTrack=n.type;cursorDate=n.start})}
function deleteBlock(id){if(!confirm('블록을 삭제할까요?'))return;closeDialog();timelineChange(()=>{proj().blocks=proj().blocks.filter(b=>b.id!==id);if(selectedBlock===id)selectedBlock=null})}
const paths={home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-8h6v8"/>',folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10H3z"/><path d="M8 12h8m-8 4h5"/>',check:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 12 3 3 5-6"/>',feedback:'<path d="M4 20V10m6 10V4m6 16v-7m5 7H2"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="m12 2 2 3 4-1 1 4 3 2v4l-3 2-1 4-4-1-2 3-2-3-4 1-1-4-3-2v-4l3-2 1-4 4 1z"/>',plus:'<path d="M12 5v14M5 12h14"/>',note:'<path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/>',tracks:'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',timeline:'<path d="M3 5h18M3 20h18"/><rect x="4" y="8" width="9" height="4" rx="1"/><rect x="10" y="14" width="10" height="4" rx="1"/>',book:'<path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1zM12 5v15"/>',back:'<path d="m14 6-6 6 6 6"/>',edit:'<path d="m4 20 4-1 12-12-4-4L4 15zM14 5l4 4"/>'};
function icon(n){return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[n]||paths.folder)+'</svg>'}
function ib(i,t,js,cl=''){return `<button class="ib ${cl}" onclick="${js}">${icon(i)}<span>${esc(t)}</span></button>`}
function safeColor(s){return /^#[0-9a-f]{6}$/i.test(s||'')?s:'#347e70'}
function title(label,back='project'){return `<div class="row page-title">${ib('back','뒤로',`go('${back}')`)}<h2 class="grow">${esc(label)}</h2></div>`}
function tile(i,n,js){return `<button class="tile" onclick="${js}">${icon(i)}<b>${esc(n)}</b></button>`}
function templateMenu(){let p=proj();modal('트랙 템플릿',`<p class="muted">교재 유형과 배정 설정만 복제합니다. 교재·노트·블록·기록은 포함하지 않습니다.</p>${field('현재 트랙을 저장할 템플릿명','tplName',p.name+' 트랙')}<button type="button" onclick="saveTemplate()">현재 트랙 저장</button><fieldset><legend>저장된 템플릿</legend>${S.templates.map(t=>`<div class="row task"><span class="grow">${esc(t.name)}</span><button type="button" onclick="applyTemplate('${t.id}')">불러오기</button><button type="button" onclick="removeTemplate('${t.id}')">삭제</button></div>`).join('')||'<p class="muted">없음</p>'}</fieldset>`,()=>true)}
function saveTemplate(){let p=proj(),name=val('tplName').trim();if(!name||!p.types.length)return alert('템플릿 이름과 트랙을 입력하세요.');S.templates.push({id:uid(),name,types:structuredClone(p.types)});save();closeDialog();render()}
function applyTemplate(id){let p=proj(),t=S.templates.find(t=>t.id===id);if(t.types.some(t=>!unitBy(t.unit)))return alert('템플릿에 필요한 단위를 학습 단위 라이브러리에 등록하세요.');if(!confirm('기존 트랙은 유지하고 동일 명칭·단위가 없는 트랙만 추가할까요?'))return;for(const tr of t.types)if(!p.types.some(x=>x.name===tr.name&&x.unit===tr.unit))p.types.push(attachUnit({...tr,id:uid(),days:Array.isArray(tr.days)?cleanDays(tr.days):defaultDays()},unitBy(tr.unit)));syncProgramUnits(p);save();closeDialog();render()}
function removeTemplate(id){if(!confirm('템플릿을 삭제할까요?'))return;S.templates=S.templates.filter(t=>t.id!==id);save();closeDialog();render()}
function unitProgress(rows){let units=[...new Set(rows.map(r=>r.unit).filter(Boolean))];return units.map(u=>{let rs=rows.filter(r=>r.unit===u),n=rs.reduce((s,r)=>s+(r.qty||0),0),d=rs.filter(r=>r.done).reduce((s,r)=>s+(r.qty||0),0);return esc(u)+' '+d+' / '+n}).join(' · ')}
function statHTML(st){return `<div class="row"><b class="grow">주간 목표 달성률</b><strong>${st.pct==null?'—':st.pct+'%'}</strong></div><progress max="100" value="${st.pct??0}"></progress><p class="muted">${st.d} / ${st.n} 확정 과제 완료${st.su?' · '+numberText(st.doneSU)+' / '+numberText(st.su)+' SU':''}</p>${unitProgress(st.rows)?'<p class="muted">'+unitProgress(st.rows)+'</p>':''}`}
function showWeek(pid){let w=week(date),g=S.weeks[w],st=weekStats(w,pid);$('dlg').innerHTML=`<h2>주간 목표 ${w}</h2>${g?statHTML(st)+st.rows.map(r=>`<div class="task">${r.done?'✓ ':'○ '}${esc(r.project)} · ${esc(r.scheduledDate||'')}<br>${esc(r.text)}</div>`).join(''):'<p>미확정</p>'}<div class="row"><button onclick="window.print()">인쇄 / PDF</button><button onclick="closeDialog()">닫기</button></div>`;showDialog()}
function feedbackHTML(){let w=week(date),m=date.slice(0,7),g=S.weeks[w],next=add(w,7),cur=week(today()),sundayNow=day(today()).getDay()===0;return `<h2>피드백</h2><div class="period-row">${field('기준일','dd',date,'date')}<span class="muted">주간 · ${w} ~ ${add(w,6)}</span></div><section><div class="row heading"><h3 class="grow">주간 결산</h3><span class="muted">${!g?'미확정':g.closed?'마감됨':'확정 목표'}</span></div>${statHTML(weekStats(w))}${ib('check','확정 목표 보기','showWeek()')} ${g&&!g.closed&&(w<cur||w===cur&&sundayNow)?ib('check','주간 마감',`if(closeWeek('${w}'))render()`,'primary'):''}</section>${S.projects.filter(p=>!p.archived&&p.start<=today()&&p.start<=add(w,6)&&p.end>=w||weekRows(w,p.id).length).map(p=>{let st=weekStats(w,p.id),scores=S.scores.filter(s=>s.project===p.id&&s.date<=date).sort((a,b)=>a.date.localeCompare(b.date)),avg=a=>a.length?(a.reduce((s,x)=>s+x.score,0)/a.length).toFixed(1):'—';return `<section class="subject-section" style="--subject:${safeColor(p.color)}"><div class="row heading"><h3 class="grow">${esc(p.name)}</h3>${g&&!g.closed&&w===cur&&sundayNow&&modeOf(p)==='su'?ib('tracks','체감 부담',`nextSettings('${p.id}','${w}')`):''}</div>${statHTML(st)}${p.types.map(t=>{let s=weekStats(w,p.id,t.id);return `<div class="row"><span class="grow">${esc(t.name)}</span><span class="muted">${s.d}/${s.n} 과제${modeOf(p)==='su'?' · 계수 '+coef(t):''}</span></div>`}).join('')}${timeChangesHTML(g,p)}${mockWeekHTML(p,w)}<div class="row heading"><h3 class="grow">모의고사 분석</h3>${ib('plus','점수 입력',`score('${p.id}')`)}</div><p>최근 4회 평균 ${avg(scores.slice(-4))} · 직전 4회 ${avg(scores.slice(-8,-4))}</p><div class="scroll"><table><tr><th>날짜</th><th>시험지</th><th>점수</th><th>잔여분</th><th>메모</th></tr>${scores.map(s=>`<tr data-kind="score" data-id="${s.id}" data-pid="${p.id}" tabindex="0"><td>${esc(s.date)}</td><td>${esc(s.name)}${s.attempt?' · '+s.attempt+'차':''}</td><td>${s.score}</td><td>${esc(s.time)}</td><td>${esc(s.weak)}</td></tr>`).join('')}</table></div>${scoreGraph(scores)}<p class="muted">시험 난이도 차이는 보정하지 않습니다. 점수만으로 학습량을 자동 조정하지 않습니다.</p></section>`}).join('')}${weeklyLectureHTML(w)}<section><h3>다음 주 확정</h3><p class="muted">일요일 결산 후 다음 주의 목표를 확정합니다. 미완료 과제는 가능한 범위에서 우선 재배정합니다.</p>${(S.weeks[next]?.closed||S.weeks[next]?.goals?.length)?'다음 주 확정됨':w===cur&&sundayNow?ib('check','다음 주 계획 확정',`plan('${next}')`,'primary'):''}</section><section><div class="row heading"><h3 class="grow">${esc(m)} 월간 피드백 · 교재 및 학습 시간</h3>${S.months[m]?.closed?'마감됨':ib('check','월간 마감',`monthAdjust('${m}')`,'primary')}</div><p class="muted">반입·배제는 계획 포함 여부를 변경하며 다음 미확정 주에 반영됩니다. 이번 주 목표와 완료 기록은 유지됩니다.</p><div class="task"><b>기본 학습 시간 (월간 마감에서 조정)</b>${S.months[m]?.closed?(S.months[m].timeChanges||[]).map(x=>'<p>'+esc(x.name)+' · '+x.old.join('/')+' → '+x.next.join('/')+'분 · 휴일 +'+x.oldExtra+' → +'+x.nextExtra+'분</p>').join('')||'<p class="muted">기본 학습 시간 변경 없음</p>':S.projects.filter(p=>!p.archived).map(p=>'<p>'+esc(p.name)+' · '+esc(timeSummary(p))+'</p>').join('')}</div>${S.projects.map(p=>`<h3>${esc(p.name)}</h3>${p.books.map(b=>{let pending=S.pending.find(x=>x.pid===p.id&&x.bid===b.id),included=!b.excluded,ownership=ownershipText(b);return `<div class="task row">${ownershipIcon(b)}<span class="grow"><b>${esc(b.name)}</b><br><span class="muted">${included?'계획 포함':'계획 배제'} · ${ownership}${!planningVolume(b)?' · 분량 미확정':' · 잔여 '+Math.max(0,target(p,b)-completed(b))}${pending?' · '+(pending.action==='exclude'?'배제':'반입')+' 예약':''}</span></span>${pending?btn('예약 취소',`queueBook('${p.id}','${b.id}','keep')`):included?btn('배제',`queueBook('${p.id}','${b.id}','exclude')`):btn('반입',`queueBook('${p.id}','${b.id}','include')`)}</div>`}).join('')}`).join('')}</section>`}
function reminder(){if(simDate)return '';let now=new Date(),time=studyClock(now),d=today(),w=week(d),m=d.slice(0,7);if(add(d,1).slice(0,7)!==m&&time>=reminderMinute(S.settings.monthly)&&!S.months[m]?.closed)return '월간 피드백을 확인하세요.';if(day(d).getDay()===0&&time>=reminderMinute(S.settings.weekly)&&S.weeks[w]&&!S.weeks[w].closed)return '주간 피드백을 확인하세요.';if(time>=reminderMinute(S.settings.daily)&&S.tasks.some(t=>t.date===d&&!t.cancelled&&!hasDailyFeedback(t)))return '일일 피드백을 확인하세요.';return ''}

// Shared UI and data operations.
let clipboard=null,viewScroll=new Map(),lastView='',filterText='',bookSort='original',showArchived=false,theme='auto';
function showSaved(){const el=$('saveStatus');if(el)el.textContent='저장됨'}
function rememberScroll(){if(typeof window==='undefined')return;viewScroll.set(page+':'+(['project','notes','tracks','timeline','books','records','basic','annual','mock','mockPreview'].includes(page)?selected:''),{y:window.scrollY,x:$('timeline')?.scrollLeft||0,ty:$('timeline')?.scrollTop||0})}
function closeDialog(){let d=$('dlg');if(!d?.open)return;try{if(d.contains(document.activeElement))document.activeElement.blur()}catch{}d.close()}
function showDialog(){let d=$('dlg');if(d.open)closeDialog();let heading=d.querySelector?.('h2');if(heading){heading.tabIndex=-1;heading.setAttribute('autofocus','');}d.showModal();heading?.focus({preventScroll:true})}
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
function validBackup(x){
 if(!x||x.version!==1||!Array.isArray(x.projects)||!Array.isArray(x.tasks)||!Array.isArray(x.scores)||!x.weeks||!x.months||!x.settings)return false;
 if(x.unitLibrary!==undefined&&(!Array.isArray(x.unitLibrary)||!x.unitLibrary.every(u=>u&&validId(u.id)&&safeUnitName(u.name)&&(u.hasLecture===undefined||typeof u.hasLecture==='boolean')&&[u.minutes,u.bookMinutes].every(n=>Number.isFinite(n)&&n>=.1&&n<=10000))||new Set(x.unitLibrary.map(u=>u.id)).size!==x.unitLibrary.length||new Set(x.unitLibrary.map(u=>unitKey(u.name))).size!==x.unitLibrary.length))return false;
 if(x.projects.some(p=>p?.books?.some(b=>b.timeOverrides!==undefined&&(!b.timeOverrides||typeof b.timeOverrides!=='object'||Array.isArray(b.timeOverrides)||Object.entries(b.timeOverrides).some(([k,v])=>!['main','book'].includes(k)||!Number.isFinite(v)||v<.1||v>10000)))))return false;
 if(x.dayRecords!==undefined&&(!x.dayRecords||typeof x.dayRecords!=='object'||Array.isArray(x.dayRecords)||!Object.entries(x.dayRecords).every(([d,ts])=>realDate(d)&&Array.isArray(ts)&&ts.every(t=>t&&validId(t.id)&&t.date===d&&typeof t.project==='string'&&Number(t.qty)>0))))return false;
 const ids=a=>Array.isArray(a)&&a.every(o=>o&&validId(o.id))&&new Set(a.map(o=>o.id)).size===a.length;
 if(x.studyCalendar!==undefined&&(!x.studyCalendar||typeof x.studyCalendar!=='object'||Array.isArray(x.studyCalendar)||!Object.entries(x.studyCalendar).every(([d,k])=>realDate(d)&&!weekend(d)&&['holiday','vacation'].includes(k))))return false;
 if(x.bookOpen!==undefined&&(!Array.isArray(x.bookOpen)||!x.bookOpen.every(k=>typeof k==='string')))return false;
 if(x.groups&&(!ids(x.groups)||!x.groups.every(g=>typeof g.name==='string'&&/^\d{4}-\d\d-\d\d$/.test(g.start)&&/^\d{4}-\d\d-\d\d$/.test(g.end)&&g.start<=g.end)))return false;
 if(x.notifications&&(!ids(x.notifications)||!x.notifications.every(n=>['release','mockRelease','daily','weekly','monthly','duplicate'].includes(n.kind)&& (n.kind!=='duplicate'||validId(n.pid)&&validId(n.bid)&&validId(n.eid)&&(n.allowed===undefined||typeof n.allowed==='boolean'))&&typeof n.key==='string'&&typeof n.title==='string'&&typeof n.detail==='string'&&typeof n.due==='string')))return false;
 if(x.quotes&&(!ids(x.quotes)||!x.quotes.every(q=>typeof q.text==='string'&&/^\d{4}-\d\d-\d\d$/.test(q.date))))return false;
 if(!ids(x.projects)||!ids(x.tasks)||!ids(x.scores))return false;
 return x.projects.every(p=>typeof p.name==='string'&&/^\d{4}-\d\d-\d\d$/.test(p.start)&&/^\d{4}-\d\d-\d\d$/.test(p.end)&&p.start<=p.end&&(p.densityMinutes===undefined||Array.isArray(p.densityMinutes)&&p.densityMinutes.length===3&&p.densityMinutes.every(n=>Number.isInteger(n)&&n>=1&&n<=1440)&&p.densityMinutes[0]<=p.densityMinutes[1]&&p.densityMinutes[1]<=p.densityMinutes[2]&&Number.isInteger(p.holidayExtra)&&p.holidayExtra>=0&&p.holidayExtra+p.densityMinutes[2]<=1440)&&(p.holidayMinutes==null||Number.isFinite(p.holidayMinutes)&&p.holidayMinutes>=0&&p.holidayMinutes<=1440)&&(p.catalogTypeOrder===undefined||typeof p.catalogTypeOrder==='boolean')&&(p.catalogBookOrder===undefined||Array.isArray(p.catalogBookOrder)&&p.catalogBookOrder.every(validId))&&(!p.mockPlan||validMockConfig(p.mockPlan,ids))&&ids(p.types)&&ids(p.books)&&ids(p.blocks)&&(!p.notes||ids(p.notes))&&(!p.palette||ids(p.palette))&&p.types.every(t=>(t.days===undefined||Array.isArray(t.days)&&t.days.length>0&&t.days.every(d=>Number.isInteger(d)&&d>=1&&d<=6)&&new Set(t.days).size===t.days.length)&&typeof t.unit==='string'&&Number(t.max)>0&&Number(t.minutes)>0&&(t.bookMinutes==null||Number(t.bookMinutes)>0&&Number(t.bookMinutes)<=10000)&&(t.repeatGap==null||Number.isInteger(t.repeatGap)&&t.repeatGap>=0&&t.repeatGap<=3650))&&p.books.every(b=>p.types.some(t=>t.id===b.type))&&p.blocks.every(b=>(b.type==='__density'||p.types.some(t=>t.id===b.type))&&(b.days===undefined||Array.isArray(b.days)&&b.days.length>0&&b.days.every(d=>defaultDays().includes(d))&&new Set(b.days).size===b.days.length)))&&x.tasks.every(t=>x.projects.some(p=>p.id===t.project)&&Number(t.qty)>0&&(!t.mock||(validId(t.mockId)&&typeof t.mockName==='string'&&Number.isInteger(t.pass)&&t.pass>0)));
}
Object.assign(paths,{copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',trash:'<path d="M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7"/>',archive:'<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v13h14V8M9 13h6"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',up:'<path d="m6 10 6-6 6 6M12 4v16"/>',down:'<path d="m6 14 6 6 6-6M12 4v16"/>',undo:'<path d="m9 5-6 6 6 6M3 11h12a6 6 0 0 1 6 6"/>',redo:'<path d="m15 5 6 6-6 6m6-6H9a6 6 0 0 0-6 6"/>',split:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8 8 13 13M8 16 21 3"/>',move:'<path d="m9 5 3-3 3 3m-3-3v20m-3-3 3 3 3-3M5 9l-3 3 3 3m-3-3h20m-3-3 3 3-3 3"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m14 14 6 6"/>',checkCircle:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',circle:'<circle cx="12" cy="12" r="9"/>',clipboard:'<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M9 12h6m-6 4h6"/>',paste:'<rect x="6" y="6" width="12" height="15" rx="2"/><path d="M9 6V3h6v3M9 12h6m-6 4h6"/>',flask:'<path d="M9 3h6m-5 0v7L4 20h16l-6-10V3M7 15h10"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',magnet:'<path d="M5 4v10a7 7 0 0 0 14 0V4h-5v10a2 2 0 1 1-4 0V4zM5 8h5m4 0h5"/>',calendarDay:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m5 5h3"/>',x:'<path d="m6 6 12 12M18 6 6 18"/>'});
function iconButton(i,js,label,extra=''){return `<button class="icon-btn ${extra}" aria-label="${esc(label)}" title="${esc(label)}" onclick="${js}">${icon(i)}</button>`}
function objAttrs(kind,id,pid=''){return `data-kind="${kind}" data-id="${id}"${pid?` data-pid="${pid}"`:''}`}
function objectFor(kind,id,pid=selected){let p=S.projects.find(p=>p.id===pid)||proj();if(kind==='project')return S.projects.find(p=>p.id===id);if(kind==='score')return S.scores.find(s=>s.id===id);if(!p)return null;if(kind==='series'){let b=p.books.find(b=>b.seriesId===id);return b?{id,name:b.seriesName||b.name}:null}return ({note:p.notes,type:p.types,book:p.books,block:p.blocks,palette:p.palette}[kind]||[]).find(x=>x.id===id)}
function objectLabel(o){return o?.name||o?.title||'항목'}
function selectProject(pid){if(pid)selected=pid}
function editObject(kind,id,pid){selectProject(pid);if(kind==='project')editProject(id);else if(kind==='note')editNote(id);else if(kind==='type')editType(id);else if(kind==='series')editSeries(id);else if(kind==='book')editBook(id);else if(kind==='palette')editPalette(id);else if(kind==='block')editBlock(id);else if(kind==='score')score(pid,id)}
function cloneProject(source){let p=structuredClone(source),map=new Map();p.id=uid();p.name+=' 복제';if(p.mockPlan)p.mockPlan.exams=p.mockPlan.exams.map(e=>({...e,id:uid(),manualAttempts:[]}));p.archived=false;p.firstPlan=false;p.autoStart=p.start>today();p.notesMigrated=true;for(const t of p.types){let id=uid();map.set(t.id,id);t.id=id}if(p.catalogBookOrder)p.catalogBookOrder=p.catalogBookOrder.map(id=>map.get(id)).filter(Boolean);for(const b of p.books){b.id=uid();b.type=b.type===DENSITY?DENSITY:map.get(b.type);b.excluded=false}for(const b of p.blocks){b.id=uid();b.type=b.type===DENSITY?DENSITY:map.get(b.type)}for(const n of p.notes)n.id=uid();for(const a of p.palette)a.id=uid();return p}
function copyObject(kind,id,pid){let o=objectFor(kind,id,pid);if(!o)return;clipboard={kind,object:structuredClone(o),pid:pid||selected};if(['book','block'].includes(kind))clipboard.track=structuredClone(typ(S.projects.find(p=>p.id===clipboard.pid)||proj(),o.type));closeContext();toast('복사했습니다. 붙여넣기를 선택하세요.');render()}
function duplicateObject(kind,id,pid){const o=objectFor(kind,id,pid);if(!o)return;selectProject(pid);insertObject({kind,object:structuredClone(o),pid:pid||selected,track:['book','block'].includes(kind)?structuredClone(typ(proj(),o.type)):null},true)}
function pasteObject(){if(!clipboard)return toast('복사한 항목이 없습니다.');insertObject(clipboard,false)}
function insertObject(c,duplicate=false){
 const kind=c.kind,o=structuredClone(c.object),p=proj();if(kind==='project'){S.projects.push(cloneProject(o));save();render(false,true);toast('프로그램 설정을 복제했습니다. 학습 기록은 복제하지 않습니다.');return}
 if(!p)return alert('붙여넣을 프로그램을 먼저 여세요.');
 o.id=uid();
 if(kind==='note'){o.title+=(duplicate?' 복제':' 복사본');p.notes.push(o)}
 else if(kind==='type'){let u=unitBy(o.unit);if(!u)return alert('학습 단위 라이브러리를 확인하세요.');attachUnit(o,u);o.name+=' 복제';p.types.push(o);syncProgramUnits(p)}
 else if(kind==='book'||kind==='block'){
  let type=(c.pid===p.id&&typ(p,o.type))||p.types.find(t=>t.name===c.track?.name&&t.unit===c.track?.unit);
  if(kind==='block'&&selectedTrack&&typ(p,selectedTrack)&&!duplicate)type=typ(p,selectedTrack);
  if(!type)return alert('같은 유형의 트랙이 필요합니다.');
  o.type=type.id;
  if(kind==='book'){o.name+=' 복제';o.excluded=false;delete o.seriesId;delete o.seriesName;delete o.seriesNo;p.books.push(o)}
  else {let duration=diff(o.start,o.end),start=duplicate?o.start:(cursorDate||o.start);start=add(p.start,Math.max(0,Math.min(diff(p.start,p.end),diff(p.start,start))));o.start=start;o.end=add(start,Math.min(duration,diff(start,p.end)));timelineChange(()=>{if(!validBlockMove(p,o,o,true))return;p.blocks.push(o);selectedBlock=o.id;selectedTrack=o.type;cursorDate=o.start});toast('블록을 추가했습니다.');return}
 }else if(kind==='palette'){o.name+=' 복제';p.palette.push(o)}else return;
 save();render(false,true);toast('추가했습니다.')
}
function projectHasRecords(id){return (S.projects.find(p=>p.id===id)?.mockPlan?.exams||[]).some(e=>manualAttempts(e).length)||S.tasks.some(t=>t.project===id)||S.scores.some(s=>s.project===id)||Object.values(S.weeks).some(g=>g.goals?.some(x=>x.projectId===id))}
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
 if(action==='edit')editObject(kind,id,pid);if(action==='bookDetails'){selectProject(pid);editBookDetails(id)};if(action==='unit')moveUnit(id);if(action==='copy')copyObject(kind,id,pid);if(action==='duplicate')duplicateObject(kind,id,pid);if(action==='delete')deleteObject(kind,id,pid);if(action==='archive')archiveProject(id);if(action==='up')move(id,-1);if(action==='down')move(id,1);if(action==='typeSettings'){selectProject(pid);typeSettings(id)}if(action==='catalogUp'||action==='catalogDown')moveCatalog(pid,kind,id,action==='catalogUp'?-1:1);if(action==='split'){selectedBlock=id;splitDate()};if(action==='exclude')queueBook(pid,id,'exclude')
}
function openContext(kind,id,pid,x,y){
 let o=objectFor(kind,id,pid);if(!o)return;selectProject(pid);if(kind==='block'){selectedBlock=id;selectedTrack=o.type;cursorDate=cursorDate&&cursorDate>=o.start&&cursorDate<=o.end?cursorDate:o.start;refreshBlockSelection()}
 contextData={kind,id,pid:pid||selected};
 const actions=[['edit','edit','수정'],...(['score','series'].includes(kind)?[]:[['copy','copy','복사'],['duplicate','plus','복제']])];
 if(kind==='project'){actions.push(['unit','folder','유닛 이동'],['up','up','앞으로 이동'],['down','down','뒤로 이동'],['archive','archive',o.archived?'보관 해제':'보관'])}
 if(kind==='block')actions.push(['split','split','선택 날짜에서 분할']);
 if(kind==='book')actions.push(['bookDetails','book','권별 정보'],['exclude','archive','제외 예약']);
 if(kind==='type')actions.push(['typeSettings','settings','유형 설정']);
 if(['type','book','series'].includes(kind))actions.push(['catalogUp','up','위로 이동'],['catalogDown','down','아래로 이동']);
 if(kind!=='series')actions.push(['delete','trash','삭제']);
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
function zoomTo(z,clientX){let tl=$('timeline');if(!tl)return;let old=zoom,r=tl.getBoundingClientRect(),offset=(clientX??(r.left+r.width/2))-r.left-132,anchor=(tl.scrollLeft+Math.max(0,offset))/old;fitZoom=false;zoom=Math.max(.05,Math.min(48,z));render();tl=$('timeline');if(tl)tl.scrollLeft=Math.max(0,anchor*zoom-Math.max(0,offset))}
function pickPalette(id){picked=picked===id?null:id;selectedBlock=null;render();if(picked)toast(paletteInfo(proj().palette.find(a=>a.id===id)))}
function laneDate(lane,x){let p=proj();return clampDate(p,add(p.start,Math.floor((x-lane.getBoundingClientRect().left)/zoom)))}
function laneClick(e,tid){let p=proj(),d=laneDate(e.currentTarget,e.clientX);cursorDate=d;selectedTrack=tid;if(picked){placeBlock(tid,picked,d);return}selectedBlock=null;refreshBlockSelection()}
function selectBlock(id){let b=proj().blocks.find(x=>x.id===id);if(!b)return;selectedBlock=id;selectedTrack=b.type;picked=null;cursorDate=b.start;refreshBlockSelection()}
function refreshBlockSelection(){if(typeof document.querySelectorAll!=='function')return;document.querySelectorAll('[data-template]').forEach(n=>n.classList.toggle('chosen',n.dataset.template===picked));document.querySelectorAll('[data-block]').forEach(n=>{n.classList.toggle('selected',n.dataset.block===selectedBlock);n.setAttribute('aria-pressed',String(n.dataset.block===selectedBlock))});let bar=$('timelineTools');if(bar)bar.innerHTML=timelineActions(proj());let c=$('dateCursor');if(c&&cursorDate){c.style.left=diff(proj().start,cursorDate)*zoom+'px';if($('timeline')?.scrollHeight)c.style.height=$('timeline').scrollHeight+'px';}let r=$('cursorLabel');if(r)r.textContent=cursorDate||''}
function chooseCursor(e){let p=proj(),r=e.currentTarget.getBoundingClientRect();cursorDate=clampDate(p,add(p.start,Math.floor((e.clientX-r.left)/zoom)));refreshBlockSelection()}
function chooseCursorDate(d){if(!d)return;cursorDate=clampDate(proj(),d);refreshBlockSelection()}
function snapOffset(p,b,tid,start,edge=null){if(!snapEnabled)return start;let d=diff(p.start,start),best=d,tol=Math.min(7,Math.max(1,Math.ceil(10/zoom))),distance=tol+1;for(let o of p.blocks.filter(x=>x.id!==b?.id&&x.type===tid)){for(let mark of [o.start,add(o.end,1),add(o.start,-1),o.end]){let n=diff(p.start,mark),delta=Math.abs(n-d);if(delta<distance&&delta<=tol){best=n;distance=delta}}}return clampDate(p,add(p.start,best))}
function geometry(b,tid,delta,edge){let p=proj(),s=b.start,e=b.end;if(edge==='start'){s=clampDate(p,add(s,delta));s=snapOffset(p,b,b.type,s,'start');if(s>e)s=e;tid=b.type}else if(edge==='end'){e=clampDate(p,add(e,delta));e=snapOffset(p,b,b.type,e,'end');if(e<s)e=s;tid=b.type}else{let span=diff(s,e);s=snapOffset(p,b,tid,clampDate(p,add(s,delta)));if(add(s,span)>p.end)s=add(p.end,-span);if(s<p.start)s=p.start;e=add(s,span)}return{start:s,end:e,type:tid}}
function moveBlock(id,tid,delta,edge){let b=proj().blocks.find(x=>x.id===id);if(!b)return;let wasSnap=snapEnabled;snapEnabled=false;let o=geometry(b,tid||b.type,delta,edge);snapEnabled=wasSnap;if(!validBlockMove(proj(),b,o)||o.start===b.start&&o.end===b.end&&o.type===b.type)return;timelineChange(()=>{Object.assign(b,o);selectedBlock=b.id;selectedTrack=b.type;cursorDate=b.start})}
function splitBlock(id=selectedBlock){let p=proj(),b=p.blocks.find(x=>x.id===id);if(!b)return toast('블록을 먼저 선택하세요.');let d=cursorDate;if(!d||d<=b.start||d>b.end)return alert('분할 위치는 블록 시작일 다음 날부터 종료일까지의 날짜를 선택하세요. 날짜 눈금 또는 분할 날짜 입력을 이용하세요.');let next={...b,id:uid(),start:d};timelineChange(()=>{b.end=add(d,-1);p.blocks.push(next);selectedBlock=next.id;selectedTrack=next.type});toast('분할했습니다.')}
function splitDate(){let b=proj().blocks.find(x=>x.id===selectedBlock);if(!b)return;modal('블록 분할',field('분할 후 두 번째 블록 시작일','splitDay',cursorDate>b.start&&cursorDate<=b.end?cursorDate:add(b.start,1),'date','required'),()=>{let d=val('splitDay');if(d<=b.start||d>b.end)return alert('블록 내부의 날짜를 선택하세요.'),false;cursorDate=d;splitBlock(b.id);return true})}
function timelineActions(p){let b=p.blocks.find(x=>x.id===selectedBlock);return b?`<div class="selected-meta"><b>${esc(b.name)}</b><span class="muted">${b.start} – ${b.end} · ${b.type==='__density'?densityLevel(b)+'단계':kindLabel(b.kind)+' · '+blockDayText(b,p)}</span></div><div class="timeline-actions">${ib('edit','수정',`editBlock('${b.id}')`)}${ib('split','분할','splitDate()')}${ib('copy','복제',`cloneBlock('${b.id}')`)}${ib('copy','복사',`copyObject('block','${b.id}','${p.id}')`)}${ib('move','하루 앞',`moveBlock('${b.id}','${b.type}',-1)`)}${ib('move','하루 뒤',`moveBlock('${b.id}','${b.type}',1)`)}${ib('trash','삭제',`deleteBlock('${b.id}')`)}</div><p class="muted">수치 변경은 블록을 길게 눌러 수정 메뉴에서 진행합니다.</p>`:'<p class="muted">블록을 선택하면 편집 도구가 표시됩니다.</p>'}
function timelineHTML(p){
 let total=diff(p.start,p.end)+1,width=Math.max(1,total*zoom),ticks=[];
 let lastTick=-1000;for(let i=0;i<total;i++){let d=add(p.start,i),dy=day(d).getDay(),isMonth=d.endsWith('-01'),show=i===0||isMonth||(zoom>=10&&dy===1)||(zoom>=30),short=zoom<3,space=short?34:60;if(show&&(i===0||i*zoom-lastTick>=space)&&i*zoom<=width-16){ticks.push('<span class="'+(isMonth?'major':'')+'" style="left:'+i*zoom+'px">'+(zoom>=30?d.slice(5):short?(i===0?d.slice(2,7):d.slice(5,7)+'월'):isMonth||i===0?d.slice(0,7):d.slice(5))+'</span>');lastTick=i*zoom}}

 let shown=[{id:'__density',name:'학습 밀도'},...p.types].map(t=>{let blocks=p.blocks.filter(b=>b.type===t.id).sort((a,b)=>a.start.localeCompare(b.start)),ends=[],items=blocks.map(b=>{let lane=ends.findIndex(d=>d<b.start);if(lane<0)lane=ends.length;ends[lane]=b.end;let left=Math.max(0,diff(p.start,b.start))*zoom,bw=Math.max(1,(diff(b.start,b.end)+1)*zoom);return `<button class="tl-block ${selectedBlock===b.id?'selected':''}" ${objAttrs('block',b.id,p.id)} data-block="${b.id}" aria-pressed="${selectedBlock===b.id}" style="left:${left}px;width:${bw}px;top:${lane*36+4}px;--shade:${b.density};--block-color:${safeColor(b.color)}" onclick="event.stopPropagation();selectBlock('${b.id}')" aria-label="${esc(b.name+' '+b.start+' – '+b.end)}"><i data-edge="start"></i><span>${esc(b.name)}${b.type==='__density'?' · '+densityLevel(b)+'단계':''}</span><i data-edge="end"></i></button>`}).join('');return `<div class="tl-row"><div class="tl-label" ${t.id==='__density'?'':objAttrs('type',t.id,p.id)} tabindex="0"><b>${esc(t.name)}</b><button class="small-add" onclick="placeBlock('${t.id}',picked,cursorDate||'${p.start}')" aria-label="${esc(t.name)} 블록 추가">＋</button></div><div class="tl-lane" data-track="${t.id}" onclick="laneClick(event,'${t.id}')" style="width:${width}px;height:${Math.max(44,ends.length*36+8)}px;--day:${zoom}px">${items}</div></div>`}).join('');
 return `<div class="row timeline-toolbar">${iconButton('undo','historyMove(true)','실행 취소')}${iconButton('redo','historyMove(false)','다시 실행')}<span class="sep"></span><button onclick="fitTimeline()">전체</button><button onclick="zoomTo(zoom/1.5)" aria-label="축소">−</button><b class="muted">${zoom<3?'연간':zoom<10?'월간':zoom<30?'주간':'일간'}</b><button onclick="zoomTo(zoom*1.5)" aria-label="확대">＋</button>${iconButton('magnet','snapEnabled=!snapEnabled;render()','스냅 '+(snapEnabled?'켜짐':'꺼짐'),snapEnabled?'active-tool':'')}<div class="grow"></div>${pasteButton(['block','palette'])}</div>
 <section class="palette-section"><div class="row heading"><h3 class="grow">블록 팔레트</h3>${ib('plus','추가','editPalette()')}</div><div class="palette">${p.palette.map(a=>`<button class="pal ${picked===a.id?'chosen':''}" ${objAttrs('palette',a.id,p.id)} data-template="${a.id}" onclick="pickPalette('${a.id}')">${esc(a.name)}<span class="pal-dot" style="background:${safeColor(a.color)}"></span></button>`).join('')}</div><p class="muted palette-hint">${picked?esc(paletteInfo(p.palette.find(a=>a.id===picked))):"선택 또는 드래그하여 배치 · 길게 눌러 수정"}</p></section>
 <section class="timeline-scroll" id="timeline"><div class="timeline-inner" style="width:${width+132}px"><div class="tl-row tl-ruler"><div class="tl-label">기간</div><div class="ruler" style="width:${width}px" onclick="chooseCursor(event)">${ticks.join('')}<div id="dateCursor" class="cursor" style="left:${Math.max(0,diff(p.start,cursorDate||p.start))*zoom}px"></div></div></div>${shown||'<p class="muted" style="padding:16px">교재 유형을 먼저 추가하세요.</p>'}</div></section>
 <div class="row cursor-row"><span class="muted">선택 날짜</span><b id="cursorLabel">${esc(cursorDate||p.start)}</b><input aria-label="선택 날짜" type="date" min="${p.start}" max="${p.end}" value="${cursorDate||p.start}" onchange="chooseCursorDate(this.value)"></div><section id="timelineTools">${timelineActions(p)}</section>
 <details><summary>편집 방법</summary><p>짧게 눌러 선택, 길게 눌러 메뉴, 중앙을 끌어 이동, 양끝을 끌어 기간을 변경합니다. 빈 공간을 끌어 스크롤하고 두 손가락을 벌리거나 모아 확대·축소합니다. 정규·집중 블록 중첩 시 집중이 우선이며 과제 분량은 중복 생성하지 않습니다. 밀도 구간은 서로 중첩할 수 없습니다.</p></details>`
}
function shiftTrackOrder(from,to){let i=S.projects.findIndex(p=>p.id===from),j=S.projects.findIndex(p=>p.id===to);if(i>=0&&j>=0&&i!==j){S.projects.splice(j,0,S.projects.splice(i,1)[0]);save();render()}}

// Pointer-based gesture recognizer. Tap, hold, scroll, drag and pinch are
// distinct states so a normal tap never opens the numeric block form.
function bindDrag(){
 const root=$('app');let gesture=null,pointers=new Map(),pinch=null,holdTimer=0,frame=0,suppressUntil=0;
 const clock=()=>Date.now();
 const clearHold=()=>{clearTimeout(holdTimer);holdTimer=0};
 function removeGhost(g){g?.ghost?.remove();g?.preview?.remove();g?.el?.classList.remove('drag-source','held');g?.target?.classList.remove('drop-target','catalog-before','catalog-after')}
 function cleanup(){clearHold();if(frame)cancelAnimationFrame(frame);frame=0;removeGhost(gesture);gesture=null;pinch=null;pointers.clear()}
 function beginPreview(g){if(g.ghost)return;let ghost=document.createElement('div');ghost.className='drag-ghost';ghost.textContent=(g.order?g.el?.querySelector?.('.catalog-name')?.textContent||g.el?.textContent:g.el?.textContent)?.trim().slice(0,70)||'이동';document.body.appendChild(ghost);g.ghost=ghost;g.el?.classList.add('drag-source')}
 function preview(g,x,y){
  beginPreview(g);g.ghost.style.left=x+'px';g.ghost.style.top=(y-34)+'px';
  let hit=document.elementFromPoint(x,y),lane=hit?.closest('[data-track]'),target=hit?.closest('[data-reorder]');
  if(g.kind==='project'){
   if(g.target!==target){g.target?.classList.remove('drop-target');target?.classList.add('drop-target');g.target=target}
  }else if(g.order){
   let drop=catalogDrop(g.order,hit,y);
   if(g.target)g.target.classList.remove('catalog-before','catalog-after');
   g.target=drop?.node||null;g.drop=drop;
   if(g.target)g.target.classList.add(drop.after?'catalog-after':'catalog-before');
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
  else if((g.kind==='project'||g.order)&&typeof window!=='undefined'){let top=g.order?(document.querySelector('header')?.getBoundingClientRect().bottom||0)+36:60;if(g.lastY<top)window.scrollBy(0,-12);else if(g.lastY>innerHeight-55)window.scrollBy(0,12);preview(g,g.lastX,g.lastY)}frame=requestAnimationFrame(edgeLoop)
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
  gesture={el,kind,id,pid,order:el?.classList.contains('catalog-handle')?catalogDescriptor(el.closest('[data-order-kind]')):null,tl:!!tl,edge:e.target.dataset.edge,pointer:e.pointerId,state:'pending',x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,started:clock(),scrollX:tl?.scrollLeft||0,scrollY:tl?.scrollTop||0,winY:window.scrollY||0,tableScroll:el?.closest('.scroll'),tableX:el?.closest('.scroll')?.scrollLeft||0,dayAtDown:0};
  if(kind==='block'){let lane=el.closest('[data-track]');gesture.dayAtDown=(e.clientX-lane.getBoundingClientRect().left)/zoom;}
  if(el)holdTimer=setTimeout(()=>{if(gesture?.state==='pending'){gesture.state='held';el.classList.add('held');if(kind==='block')selectBlock(id);suppressUntil=clock()+600;try{el.setPointerCapture(e.pointerId)}catch{}}},470)
 }
 function motion(e){
  if(pointers.has(e.pointerId))pointers.set(e.pointerId,{...pointers.get(e.pointerId),x:e.clientX,y:e.clientY});
  if(pinch&&pointers.size>=2){e.preventDefault();let [a,b]=[...pointers.values()],dist=Math.hypot(a.x-b.x,a.y-b.y);if(pinch.dist>0&&Math.abs(dist-pinch.dist)>3){zoomTo(zoom*dist/pinch.dist,(a.x+b.x)/2);pinch.dist=dist}return}
  let g=gesture;if(!g||g.pointer!==e.pointerId)return;let dx=e.clientX-g.x,dy=e.clientY-g.y,dist=Math.hypot(dx,dy);g.lastX=e.clientX;g.lastY=e.clientY;if(dist<6&&g.state==='pending'||dist<5&&g.state==='held')return;
  if(g.state==='pending'||g.state==='held'){
   let held=g.state==='held';clearHold();
   if(g.kind==='block'||g.kind==='palette'||(g.kind==='project'||g.order)&&held){g.state='drag';closeContext();try{root.setPointerCapture(e.pointerId)}catch{}beginPreview(g);frame=requestAnimationFrame(edgeLoop)}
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
   else if(g.order){let drop=catalogDrop(g.order,hit,e.clientY);if(drop)commitCatalog(g.order,drop.order,drop.after)}
   else if(g.kind==='palette'&&o)placeBlock(o.type,g.id,o.start);
   else if(g.kind==='block'&&o){let b=proj().blocks.find(x=>x.id===g.id);if(b&&validBlockMove(proj(),b,o)&&(o.start!==b.start||o.end!==b.end||o.type!==b.type))timelineChange(()=>{Object.assign(b,o);selectedBlock=b.id;selectedTrack=b.type;cursorDate=b.start})}
   return
  }
  if(g.state==='scroll'){suppressUntil=clock()+400;removeGhost(g);return}removeGhost(g)
 }
 root.addEventListener('pointerdown',pointerDown,true);
 window.addEventListener('pointermove',motion,{passive:false});window.addEventListener('pointerup',e=>finish(e),true);window.addEventListener('pointercancel',e=>finish(e,true),true);
 root.addEventListener('click',e=>{if(clock()<suppressUntil){e.preventDefault();e.stopImmediatePropagation()}},true);
 root.addEventListener('contextmenu',e=>{let el=e.target.closest('[data-kind]');if(!el)return;e.preventDefault();if(gesture?.order&&e.pointerType!=='mouse')return;cleanup();suppressUntil=clock()+450;openContext(el.dataset.kind,el.dataset.id,el.dataset.pid,e.clientX,e.clientY)});
 root.addEventListener('keydown',e=>{let el=e.target.closest('[data-kind]');if(el&&(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10'))){e.preventDefault();let r=el.getBoundingClientRect();openContext(el.dataset.kind,el.dataset.id,el.dataset.pid,r.left+r.width/2,r.top+r.height/2)}});
 window.addEventListener('blur',cleanup);
}

// Broadcast-schedule-inspired daily plan. Dates are selectable, durations are
// estimates rather than scheduled clock times, and confirmed targets stay fixed.
function minutesFor(t){if(t.mock)return 0;let p=S.projects.find(p=>p.id===t.project);return Number(t.estimatedMinutes??t.qty*(p&&typ(p,t.type)?bookMinutesFor(typ(p,t.type),book(p,t.book),t.lectureMode):0))||0}
function durationText(n){n=Math.round(n);return (n>=60?Math.floor(n/60)+'시간 ':'')+(n%60||n<60?n%60+'분':'')}
function changeDay(d){if(!d)return;date=d;render()}
function shiftMonth(n){let d=day(date),m=d.getMonth()+n;d.setDate(1);d.setMonth(m);date=fmt(d);render()}
function scheduleDateBar(){let w=week(date),d=day(date);return `<section class="date-panel"><div class="row month-nav">${iconButton('back','shiftMonth(-1)','이전 달')}<b class="grow">${d.getFullYear()}년 ${d.getMonth()+1}월</b><button class="icon-btn" aria-label="다음 달" onclick="shiftMonth(1)">›</button></div><div class="week-nav"><button class="icon-btn" aria-label="이전 주" onclick="changeDay(add(date,-7))">‹</button><div class="week-grid">${Array.from({length:7},(_,i)=>{let x=add(w,i),active=x===date,todayMark=x===today();return `<button aria-pressed="${active}" class="day-tab ${active?'is-selected':''} ${todayMark?'is-today':''}" onclick="changeDay('${x}')"><span>${weekdays[day(x).getDay()]}</span><b>${day(x).getDate()}</b>${todayMark?'<i></i>':''}</button>`}).join('')}</div><button class="icon-btn" aria-label="다음 주" onclick="changeDay(add(date,7))">›</button></div><div class="row date-controls"><button onclick="changeDay(today())">오늘</button><input aria-label="날짜 직접 선택" type="date" id="dd" value="${date}"><span class="muted">${gStatus(w)}</span></div></section>`}
function gStatus(w){let g=S.weeks[w];return !g||!g.closed&&!g.goals?.length?'주간 미확정':g.closed?'주간 마감':'주간 확정'}
function hasDailyFeedback(t){return t.mock?(t.done||t.feedback==='mockMissed'):feedbackOptions.some(x=>x[0]===t.feedback)}
function dailyTasks(d){return (d<today()&&S.dayRecords?.[d]?S.dayRecords[d]:S.tasks.filter(t=>t.date===d&&!t.cancelled)).filter(t=>!t.cancelled)}
function archivePastDays(){
 if(forecasting)return false;S.dayRecords??={};let changed=false;
 for(let d of new Set(S.tasks.filter(t=>!t.cancelled&&t.date<today()).map(t=>t.date))){
  if(Object.hasOwn(S.dayRecords,d))continue;
  let tasks=S.tasks.filter(t=>!t.cancelled&&t.date===d);
  for(let t of tasks)if(!hasDailyFeedback(t)){t.feedback=t.done?'autoDone':'autoMissed';changed=true}
  S.dayRecords[d]=structuredClone(tasks);changed=true
 }return changed
}
function rememberCarry(t){if(!forecasting)archivePastDays();t.original??=t.date;t.carryMemo=t.memo||t.carryMemo||''}
function regularDone(d){return dailyTasks(d).filter(t=>!t.extraCarry).every(t=>t.done)}
function carryPermitted(t,d){
 let p=S.projects.find(p=>p.id===t.project),b=p&&book(p,t.book),ty=p&&typ(p,t.type);
 return !!(p&&!p.archived&&b&&ty&&!t.done&&!t.cancelled&&!t.mock&&!t.review&&t.date<d&&active(p,ty,d,true)?.density>0&&eligibleBook(b,null,d,true,p)&&availablePrefix(p,ty,b,t,d)>=t.qty)
}
function takeCarry(id){
 if(date!==today()||!regularDone(date)||S.weeks[week(date)]?.closed)return alert('오늘의 정규 과제를 모두 완료한 뒤 선택할 수 있습니다.');
 let t=S.tasks.find(t=>t.id===id);if(!t||!carryPermitted(t,date))return alert('현재 수행할 수 없는 이월 과제입니다.');
 if(!confirm('이월 과제 '+durationText(minutesFor(t))+'을 추가 수행할까요? 기본 학습 시간 외의 선택 과제입니다.'))return;
 rememberCarry(t);Object.assign(t,{date,carried:true,extraCarry:true,feedback:null,actualMinutes:null,memo:''});save();render()
}
function feedbackLabel(t){return t.feedback==='autoMissed'?'자동 미완료 · 피드백 확인 필요':t.feedback==='autoDone'?'완료 확인됨 · 상세 피드백 필요':feedbackOptions.find(x=>x[0]===t.feedback)?.[1]||''}
function feedbackSequence(d=date){let t=dailyTasks(d).find(t=>!hasDailyFeedback(t));if(!t)return toast('일일 피드백이 모두 완료되었습니다.');taskFeedback(t.id,d,true)}

function dailyHTML(){let w=week(date),g=S.weeks[w],daily=dailyTasks(date).filter(t=>(S.projects.find(p=>p.id===t.project)?.start||'')<=today()),regular=daily.filter(t=>!t.extraCarry),extra=daily.filter(t=>t.extraCarry),feedbackDone=daily.filter(hasDailyFeedback).length,done=regular.filter(t=>t.done).length,pct=regular.length?Math.round(done/regular.length*100):0,time=daily.reduce((a,t)=>a+minutesFor(t),0),backlog=S.tasks.filter(t=>t.date<date&&!t.done&&!t.cancelled&&!t.review&&!t.mock&& !S.projects.find(p=>p.id===t.project)?.archived),canEdit=date===today()&&w===week(today())&&!g?.closed;
 return `<div class="row heading page-heading"><h2 class="grow">${icon('calendar')}일일 목표</h2>${iconButton('check','showWeek()','전체 주간 목표')}</div>${scheduleDateBar()}${specialKind(date)?'<p class="date-kind muted">'+(specialKind(date)==='holiday'?'공휴일':'방학')+' · 지정 학습 시간 적용 (미확정 계획)</p>':''}
 <section class="daily-overview"><div class="metrics"><div><span class="muted">정규 과제 달성률</span><strong>${pct}%</strong><span class="muted">${done}/${regular.length} 과제</span></div><div><span class="muted">예상 학습 시간${daily.some(t=>t.mock)?' (모의고사 제외)':''}</span><strong>${durationText(time)}</strong><span class="muted">${durationText(daily.filter(t=>!t.done).reduce((a,t)=>a+minutesFor(t),0))} 남음</span></div></div><progress max="100" value="${pct}"></progress><div class="daily-feedback-status ${daily.length&&feedbackDone===daily.length?'finished':''}"><span>${daily.length&&feedbackDone===daily.length?icon('checkCircle'):icon('clipboard')} 일일 피드백 ${!daily.length?'대상 과제 없음':date>today()?'작성 예정':feedbackDone===daily.length?'완료':'미완료'}</span><b>${feedbackDone}/${daily.length}</b></div>${extra.length?'<p class="muted">선택 이월 과제 '+extra.filter(t=>t.done).length+' / '+extra.length+' 완료</p>':''}${date<=today()&&feedbackDone<daily.length?'<div class="row">'+btn('남은 피드백 이어서 작성','feedbackSequence(date)','primary')+'</div>':''}${!g?.closed&&missingPrograms(w).length&&w===week(today())?'<div class="row">'+ib('plus',g?.goals?.length?'빈 프로그램 계획 확정':'주간 계획 확정',`plan('${w}')`,'primary')+'</div>':''}</section>
 ${S.projects.filter(p=>(!p.archived&&p.start<=date&&p.end>=date&&p.start<=today())||daily.some(t=>t.project===p.id)).map(p=>{let tasks=daily.filter(t=>t.project===p.id),su=tasks.reduce((a,t)=>a+(t.estimatedSU||0),0),doneSU=tasks.filter(t=>t.done).reduce((a,t)=>a+(t.estimatedSU||0),0),pt=tasks.reduce((a,t)=>a+minutesFor(t),0);return `<section class="schedule-subject subject-section" style="--subject:${safeColor(p.color)}"><div class="schedule-heading"><h3 class="grow drag-title" ${objAttrs('project',p.id,p.id)} data-reorder="${p.id}" tabindex="0">${esc(p.name)}${p.archived?' · 보관':''}</h3><button class="week-link" onclick="showWeek('${p.id}')">주간 목표 ${icon('back')}</button></div>${tasks.length?`<div class="subject-meta">${durationText(pt)}${tasks.some(t=>t.mock)?' (시험 제외)':''} · ${tasks.filter(t=>t.done).length}/${tasks.length} 완료${su?' · '+numberText(doneSU)+'/'+numberText(su)+' SU':''}</div>`:''}${tasks.map(t=>{if(t.mock)return mockDailyRow(p,t,canEdit);let b=book(p,t.book),type=typ(p,t.type),unit=t.unitSnapshot||type?.unit||'',label=feedbackLabel(t);return `<div class="schedule-row ${t.done?'completed':''}"><div class="time-cell"><strong>${numberText(minutesFor(t))}</strong><span>분</span></div><div class="task-detail"><b>${esc(b?.name||'교재')}</b><span>${esc(type?.name||'학습')} · ${t.pass}회독${lectureSuffix(lectureModeForTask(p,t))} · ${esc(rangeText(p,t))} (${t.qty}${esc(unit)})${t.review?' · 추가 복습':''}${t.estimatedSU!=null?' · '+numberText(t.estimatedSU)+' SU':''}</span>${taskLecturePending(b,t)&&!t.done?'<span class="carry-tag">공개 확인 필요</span>':''}${t.carried?'<span class="carry-tag">'+(t.extraCarry?'선택 이월':'이월')+'</span>':''}${t.carryMemo?'<span class="carry-memo">이월 메모: '+esc(t.carryMemo)+'</span>':''}${t.memo?'<span class="carry-memo">메모: '+esc(t.memo)+'</span>':''}${label?`<span class="feedback-label">${esc(label)}</span>`:''}</div><label class="task-check" aria-label="${t.done?'완료 취소':'완료'}"><input type="checkbox" aria-label="${esc(b?.name||'과제')} 완료" ${t.done?'checked':''} ${canEdit?'':'disabled'} onchange="toggle('${t.id}',this.checked)"><span>${icon(t.done?'checkCircle':'circle')}</span></label><button class="feedback-btn" ${date<=today()?'':'disabled'} onclick="taskFeedback('${t.id}',date)">${icon('clipboard')}<span>피드백</span></button></div>`}).join('')||'<p class="empty">배정된 과제 없음</p>'}</section>`}).join('')||'<section class="empty">이 날짜에 운영 중인 프로그램이 없습니다.</section>'}
 ${backlog.length?`<section><h3>미완료 이월 대기 <small>${backlog.length}</small></h3><p class="muted">${date===today()&&regularDone(date)?'정규 과제를 완료했습니다. 수행할 이월 과제를 선택하세요.':'당일 정규 과제 완료 후 추가로 수행할 수 있습니다.'}</p><details ${date===today()&&regularDone(date)?'open':''}><summary>이월 과제 보기</summary>${backlog.map(t=>`<div class="record-line row"><div class="grow"><span class="muted">${t.date} · ${durationText(minutesFor(t))}</span><div>${esc(taskText(S.projects.find(p=>p.id===t.project),t))}</div>${t.memo||t.carryMemo?'<small class="carry-memo">'+esc(t.memo||t.carryMemo)+'</small>':''}</div>${date===today()&&regularDone(date)&&!g?.closed&&carryPermitted(t,date)?btn('수행하기',"takeCarry('"+t.id+"')"):''}</div>`).join('')}</details></section>`:''}`
}
function scoreGraph(scores){let a=scores.slice(-12);if(!a.length)return '';let pts=a.map((s,i)=>[16+(a.length===1?130:i*268/(a.length-1)),88-Math.max(0,Math.min(100,s.score))*.7]);return `<div class="score-graph"><svg viewBox="0 0 300 110" role="img" aria-label="최근 모의고사 점수 추이"><path d="M16 18H284M16 53H284M16 88H284" stroke="currentColor" opacity=".14" fill="none"/><polyline points="${pts.map(p=>p.join(',')).join(' ')}" stroke="currentColor" stroke-width="2" fill="none"/>${pts.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="3" fill="currentColor"/><text x="${x}" y="${Math.max(11,y-7)}" text-anchor="middle" font-size="9" fill="currentColor">${a[i].score}</text>`).join('')}<text x="16" y="105" font-size="9" fill="currentColor">${esc(a[0].date.slice(5))}</text><text x="284" y="105" text-anchor="end" font-size="9" fill="currentColor">${esc(a.at(-1).date.slice(5))}</text></svg></div>`}
function annualEstimate(p,t){let start=today()>p.start?today():p.start,expected=num(t.count)*num(t.volume)*num(t.repeat,1),bs=p.books.filter(b=>b.type===t.id&&!b.excluded),registered=bs.reduce((a,b)=>a+target(p,b),0),planned=Math.max(expected,registered),done=p.books.filter(b=>b.type===t.id).reduce((a,b)=>a+completed(b),0),remaining=Math.max(0,planned-done),capacity=0,days=0;
 for(let d=start;d<=p.end;d=add(d,1)){if(day(d).getDay()===0)continue;let g=active(p,t,d);if(!g||g.density===0)continue;let c=effective(p,week(d),d);if(c.minutes<=0)continue;let limit=Math.min(t.max,c.tracks[t.id]??t.max),max=Math.min(limit>0?Math.max(1,Math.floor(limit*g.density/100)):0,Math.floor(c.minutes/typeMinutes(t)));if(modeOf(p)==='su')max=Math.min(max,Math.floor(c.su/suPer(t)));if(modeOf(p)==='fixed')max=Math.min(max,c.fixed[t.unit]??fixedLimit(p,t.unit));capacity+=max;days++}
 return {planned,done,remaining,capacity,days,rate:days?remaining/days:0,unregistered:Math.max(0,planned-registered)}
}
function tracksHTML(p){return '<section><div class="row heading"><h3 class="grow">교재 유형</h3>'+ib('plus','유형 추가','editType()')+'</div><div class="row">'+ib('folder','트랙 템플릿','templateMenu()')+pasteButton(['type'])+'</div>'+p.types.map(t=>'<div class="row task"><div class="grow" '+objAttrs('type',t.id,p.id)+'><b>'+esc(t.name)+'</b><p class="muted">'+esc(t.unit)+' · '+esc(typeTimeSummary(t))+' · '+p.books.filter(b=>b.type===t.id).length+'권</p></div>'+btn('수정',"editType('"+t.id+"')")+'</div>').join('')+'</section>'}
function booksHTML(p){return '<div class="row filter-row">'+searchBox('교재 검색')+'<select aria-label="교재 정렬" onchange="bookSort=this.value;render()">'+[['original','사용자 순서'],['name','이름순'],['priority','우선순위']].map(([k,v])=>'<option value="'+k+'" '+(bookSort===k?'selected':'')+'>'+v+'</option>').join('')+'</select>'+pasteButton(['book'])+'</div><div id="filteredContent">'+(p.types.map(t=>'<section>'+catalogTypeHTML(p,t,bookSort)+'</section>').join('')||'<p class="empty">교재 유형을 먼저 추가하세요.</p>')+'</div>'}
function recordHTML(p){let rows=Object.keys(S.weeks).sort().filter(w=>weekRows(w,p.id).length),recent=rows.slice(-12);return `<section><h3>누적 학습량</h3>${p.types.map(t=>{let bs=p.books.filter(b=>b.type===t.id),d=bs.reduce((a,b)=>a+completed(b),0),n=bs.filter(b=>!b.excluded).reduce((a,b)=>a+target(p,b),0),pct=n?Math.min(100,Math.round(d/n*100)):0;return `<div class="task"><div class="row"><b class="grow">${esc(t.name)}</b><b>${d} / ${n} ${esc(t.unit)}</b></div><progress max="100" value="${pct}"></progress><p class="muted">완료 기록은 제외 교재까지 보존합니다.</p></div>`}).join('')}</section><section><h3>주간 달성률</h3><div class="week-chart">${recent.map(w=>{let st=weekStats(w,p.id);return `<div class="chart-col"><b>${st.pct??0}%</b><div class="chart-bar"><span style="height:${st.pct??0}%"></span></div><small>${w.slice(5)}</small></div>`}).join('')||'<p class="muted">기록 없음</p>'}</div>${rows.reverse().map(w=>{let s=weekStats(w,p.id);return `<div class="row record-line"><span class="grow">${w} · ${S.weeks[w].closed?'마감':'진행 중'}</span><b>${s.d}/${s.n} · ${s.pct==null?'—':s.pct+'%'}</b></div>`}).join('')}</section><section><h3>모의고사 성적</h3>${scoreGraph(S.scores.filter(s=>s.project===p.id).sort((a,b)=>a.date.localeCompare(b.date)))}${S.scores.filter(s=>s.project===p.id).length?'':'<p class="muted">기록 없음</p>'}</section>`}

// Test environment uses a distinct storage key and never writes live data.
function seedDemo(start){let s=defaults(),end=add(start,100);
 function create(name,color,mode,units,defs){let p={id:uid(),name,color,allocationMode:mode,units,minutes:150,dailySU:12,fixedTargets:{단어:20,지문:3},start,end,types:[],books:[],blocks:[],notes:[{id:uid(),title:'학습 메모',text:'시범 운영 데이터입니다. 직접 수정해 보세요.',ai:false}],notesMigrated:true,palette:structuredClone(paletteDefaults),archived:false};for(let def of defs){let [name,unit,vol,count,max,min,bookName]=def,t={id:uid(),name,unit,volume:vol,count,repeat:1,max,minutes:min,burden:1};p.types.push(t);p.books.push({id:uid(),name:bookName,type:t.id,status:'ready',volume:vol,repeat:1,difficulty:3,priority:1,days:[1,2,3,4,5,6],excluded:false});p.blocks.push({id:uid(),type:t.id,name:'정규 학습',start,end,density:100,difficulty:0,color:'#777777',memo:''})}p.books.push({id:uid(),name:'출시 예정 교재',type:p.types[0].id,status:'planned',volume:0,repeat:1,difficulty:0,priority:2,days:[1,2,3,4,5,6],excluded:false});s.projects.push(p)}
 create('국어','#bd6565','direct',['지문'],[['월간지','지문',90,4,8,8,'독서·문학 월간지'],['기출','지문',60,2,5,8,'평가원 기출']]);
 create('영어','#5479bb','fixed',['단어','지문'],[['어휘','단어',600,1,30,1,'어휘 교재'],['독해','지문',120,1,4,8,'독해 교재']]);
 create('통합과학','#69967c','su',['강','문항'],[['강좌','강',40,2,2,40,'개념 완성 강좌'],['문제집','문항',500,1,24,4,'실전 문제집']]);
 s.projects.at(-1).books[0].repeat=3;s.projects.at(-1).books[0].lectureModes=['lecture','book','book'];s.projects.at(-1).books[0].lectureRelease={count:10,perWeek:3};
 return s
}
function defaultTestDate(){let d=fmt(new Date()).slice(0,7)+'-01',w=week(d);return w<d?add(w,7):w}
function enterSimulation(fresh=false,empty=false){if(simDate)return;simReturn={page,selected,date};let existing=null;try{existing=JSON.parse(localStorage.getItem(TEST_KEY)||'null')}catch{};liveSnapshot=structuredClone(S);if(!fresh&&existing&&validBackup(existing.state)&&/^\d{4}-\d\d-\d\d$/.test(existing.date)){simDate=existing.date;S=existing.state}else{simDate=defaultTestDate();S=empty?defaults():seedDemo(simDate)}migrate();selected='';date=simDate;page='daily';viewScroll.clear();filterText='';clipboard=null;showTheme();save();render(true);toast('시범 운영 모드 · 실제 기록에는 영향을 주지 않습니다.')}
function resetSimulation(empty=false){if(!simDate||!confirm('시범 운영 데이터만 초기화할까요? 실제 기록은 유지됩니다.'))return;simDate=defaultTestDate();S=empty?defaults():seedDemo(simDate);migrate();selected='';date=simDate;page='daily';viewScroll.clear();save();render(true)}
function exitSimulation(){if(!simDate)return;let targetProject=proj();save();S=liveSnapshot||JSON.parse(localStorage.getItem(LIVE_KEY)||'null')||defaults();simDate='';liveSnapshot=null;migrate();let targetPage=page;selected=simReturn?.selected||'';if(targetProject){let match=S.projects.find(p=>p.name===targetProject.name);if(match)selected=match.id;}date=today();page=['project','notes','tracks','timeline','books','records','basic','annual','mock','mockPreview'].includes(targetPage)&&!proj()?'manage':targetPage;simReturn=null;viewScroll.clear();filterText='';clipboard=null;showTheme();render(true);toast('실제 학습 데이터로 돌아왔습니다.')}
function setSimDate(d){if(!simDate||!d)return;if(d<simDate){alert('시범 운영 날짜는 앞으로만 변경합니다. 이전 날짜는 일일 목표에서 조회하거나 시범 운영을 초기화하세요.');render();return}simDate=d;date=d;save();render()}
function nextSunday(){let n=6-diff(week(simDate),simDate);setSimDate(add(simDate,n||7))}
function monthEnd(){let x=day(simDate);x.setMonth(x.getMonth()+1,0);let d=fmt(x);if(d===simDate){x.setMonth(x.getMonth()+2,0);d=fmt(x)}setSimDate(d)}
function sampleFeedback(){if(!simDate)return;let w=week(simDate),g=S.weeks[w];if(!g||g.closed)return alert('이번 주 계획을 먼저 확정하세요.');let ts=S.tasks.filter(t=>t.date>=w&&t.date<=simDate&&!t.cancelled);if(!ts.length)return alert('현재까지 배정된 과제가 없습니다.');if(!confirm('시범 운영의 이번 주 과제에 샘플 완료/미완료 피드백을 입력할까요?'))return;ts.forEach((t,i)=>{if(!t.feedback&&!t.done){t.done=i%4!==0;t.feedback=t.mock?(t.done?'mockDone':'mockMissed'):(t.done?(i%3===0?'tight':'normal'):'near');t.completedOn=t.done?t.date:null}});if(day(simDate).getDay()===0){g.surveys??={};for(let p of S.projects.filter(p=>modeOf(p)==='su'))g.surveys[p.id]=Object.fromEntries(p.types.map(t=>[t.id,4]))}save();render();toast('샘플 피드백을 저장했습니다.')}
function simulationBar(){return simDate?`<section class="simulation-bar"><div class="row heading"><b class="grow">${icon('flask')} 시범 운영 중 · 실제 데이터와 분리</b>${btn('종료','exitSimulation()')}</div><div class="row sim-controls"><input type="date" aria-label="시범 날짜" value="${simDate}" onchange="setSimDate(this.value)">${btn('+1일',"setSimDate(add(simDate,1))")}${btn('일요일','nextSunday()')}${btn('월말','monthEnd()')}${btn('샘플 피드백','sampleFeedback()')}</div></section>`:''}
function settingsHTML(){return `<h2>백업 / 설정</h2><section><h3>화면 설정</h3><div class="row"><span class="grow">외관</span><select aria-label="화면 테마" onchange="setTheme(this.value)" style="width:auto"><option value="auto" ${!S.settings.theme||S.settings.theme==='auto'?'selected':''}>시스템 설정</option><option value="light" ${S.settings.theme==='light'?'selected':''}>라이트</option><option value="dark" ${S.settings.theme==='dark'?'selected':''}>다크</option></select></div></section>
 <section><h3>데이터 백업</h3><p class="muted">${simDate?'시범 운영 데이터만 저장하거나 복원합니다.':'기존 데이터를 보존하려면 업데이트 전 JSON 파일을 저장하세요.'}</p>${ib('folder','JSON 백업 다운로드','exportData()','primary')}<label>백업 복원<input type="file" accept="application/json,.json" onchange="importData(event)"></label></section>
 <section><h3>시범 운영</h3><p class="muted">가상 날짜와 별도 데이터를 사용해 주간·월간 피드백을 바로 시험합니다. 실제 학습 기록에는 영향을 주지 않습니다.</p><div class="row">${simDate?ib('flask','시범 데이터 초기화','resetSimulation()')+ib('x','시범 운영 종료','exitSimulation()'):ib('flask','시범 운영 시작','enterSimulation()','primary')+btn('빈 데이터로 시작','enterSimulation(true,true)')}</div></section>
 <section><h3>피드백 알림</h3><div class="grid">${['daily','weekly','monthly'].map((k,i)=>field(['일일','주간','월간'][i],'time'+k,S.settings[k],'time')).join('')}</div>${btn('저장',"['daily','weekly','monthly'].forEach(k=>S.settings[k]=val('time'+k));save();render()",'primary')}<p class="muted">앱 실행 중에만 안내합니다. 학습일은 오전 5시에 바뀝니다. 오전 0~4시 알림 시각은 앞 학습일에 속합니다.</p></section><section><h3>SU와 학습 시간</h3><p>SU(Study Unit)는 여러 학습 단위의 부담을 비교하는 공통 척도입니다. 보통 부담의 10분 = 1 SU입니다.</p><div class="task"><b>예시 · 강좌</b><p>강의 + 교재 60분 = 6 SU, 교재만 20분 = 2 SU (부담 계수 1.0).</p><p>하루 100분이면 강의 1강과 교재 학습 2강을 배정할 수 있습니다 (보통 부담에서 10 SU).</p></div><p>예상 시간 = 단위당 기본 시간 × 분량. SU = 예상 시간 ÷ 10 × 부담 계수. 시간 한도를 지킵니다. SU는 부담을 비교하는 지표입니다. 계수가 1.2라면 60분은 7.2 SU입니다.</p><p>SU 미사용 프로그램도 시간 한도를 지킵니다. SU 미사용 프로그램도 동일한 시간 기준으로 배정합니다.</p><p>보통 부담에서 1단계 60분은 6 SU, 2단계 90분은 9 SU, 공휴일 추가 30분이면 12 SU입니다. SU는 별도 상한이 아니며 주간 가용 시간은 따로 설정하지 않습니다. 밀도에 퍼센트를 다시 곱하지 않습니다.</p><p class="muted">학습 단위 라이브러리에서 기본 시간을 바꿀 수 있습니다. 주간 마감에서 완료 기록을 바탕으로 시간을 보정하며, 확정 목표는 변경하지 않습니다.</p></section><section><h3>v0.9.2</h3><p class="muted">AI 연결은 아래에서 설정할 수 있습니다. 앱 종료 중 알림·기기 간 동기화는 아직 지원하지 않습니다.</p></section>`}
function notesHTML(p){return title('노트')+`<div class="row filter-row">${searchBox('노트 검색')}${pasteButton(['note'])}</div><div class="tile-grid">${p.notes.map(n=>`<button class="tile note-tile" ${objAttrs('note',n.id,p.id)} data-filter="${esc(n.title+' '+n.text)}" onclick="editNote('${n.id}')">${icon('note')}<b>${esc(n.title)}</b><span>${esc(n.text.slice(0,65))}</span></button>`).join('')}${tile('plus','노트 추가','editNote()')}</div>`}
function applyFilter(){let q=filterText.trim().toLocaleLowerCase();if(typeof document.querySelectorAll!=='function')return;
 document.querySelectorAll('[data-filter]').forEach(el=>{let status=el.dataset.bookStatus;el.hidden=!!q&&!el.dataset.filter.toLocaleLowerCase().includes(q)||!!status&&catalogFilter!=='all'&&status!==catalogFilter});
 if(['project','books'].includes(page))document.querySelectorAll('.catalog-series').forEach(el=>{let match=[...el.querySelectorAll('[data-book-status]')].some(b=>!b.hidden);el.hidden=!match;if(match&&(q||catalogFilter!=='all'))el.open=true});
}
function applyFilter(){let q=filterText.trim().toLocaleLowerCase();if(typeof document.querySelectorAll!=='function')return;document.querySelectorAll('[data-filter]').forEach(el=>{el.hidden=!!q&&!el.dataset.filter.toLocaleLowerCase().includes(q)})}
let calendarMonth=today().slice(0,7)+'-01';
function changeCalendarMonth(n){let d=day(calendarMonth);d.setMonth(d.getMonth()+n);calendarMonth=fmt(d);render()}
function openStudyCalendar(){calendarMonth=today().slice(0,7)+'-01';go('calendar')}
function setCalendarRange(a,b,k){
 if(!realDate(a)||!realDate(b)||a>b||diff(a,b)>3653||!['holiday','vacation','clear'].includes(k))return false;
 S.studyCalendar??={};for(let d=a;d<=b;d=add(d,1)){if(weekend(d))continue;if(k==='clear')delete S.studyCalendar[d];else S.studyCalendar[d]=k}return true
}
function toggleCalendarDay(d){if(!realDate(d)||weekend(d))return;setCalendarRange(d,d,specialKind(d)?'clear':'holiday');save();render()}
function editCalendarRange(){modal('공휴일·방학 지정', '<div class="grid date-pair">'+field('시작일','calStart',calendarMonth,'date','required')+field('종료일','calEnd',calendarMonth,'date','required')+'</div>'+sel('날짜 구분','calKind',[['vacation','방학'],['holiday','공휴일'],['clear','지정 해제']],'vacation')+'<p class="muted">기간의 평일만 지정됩니다. 기존 지정은 선택한 구분으로 변경됩니다. 확정된 주간 목표는 그대로 유지합니다.</p>',()=>{if(!setCalendarRange(val('calStart'),val('calEnd'),val('calKind')))return alert('시작일과 종료일을 확인하세요. 최대 10년까지 지정할 수 있습니다.'),false;calendarMonth=val('calStart').slice(0,7)+'-01';return true})}
function calendarHTML(){
 let m=day(calendarMonth),last=new Date(m.getFullYear(),m.getMonth()+1,0,12).getDate(),offset=(m.getDay()+6)%7,ds=Array.from({length:last},(_,i)=>add(calendarMonth,i)),h=ds.filter(d=>specialKind(d)==='holiday').length,v=ds.filter(d=>specialKind(d)==='vacation').length;
 return '<div class="row heading"><h2>학습 달력</h2>'+ib('plus','기간 지정','editCalendarRange()','primary')+'</div><section class="study-calendar"><div class="row month-nav">'+iconButton('back','changeCalendarMonth(-1)','이전 달')+'<b class="grow">'+m.getFullYear()+'년 '+(m.getMonth()+1)+'월</b><button class="icon-btn" aria-label="다음 달" onclick="changeCalendarMonth(1)">›</button></div><div class="cal-grid"><div class="cal-week">월</div><div class="cal-week">화</div><div class="cal-week">수</div><div class="cal-week">목</div><div class="cal-week">금</div><div class="cal-week">토</div><div class="cal-week">일</div>'+Array.from({length:offset},()=>'<span></span>').join('')+ds.map(d=>{let k=specialKind(d),label=k==='holiday'?'공휴일':k==='vacation'?'방학':weekend(d)?'주말':'일반일';return '<button class="cal-day '+(k?'cal-'+k:'')+(d===today()?' cal-today':'')+'" '+(weekend(d)?'disabled':'')+' aria-label="'+d+' '+label+'" aria-pressed="'+!!k+'" onclick="toggleCalendarDay(\''+d+'\')"><b>'+day(d).getDate()+'</b>'+(k?'<small>'+label+'</small>':'')+'</button>'}).join('')+'</div><div class="row cal-legend"><span><i class="cal-holiday"></i>공휴일 '+h+'일</span><span><i class="cal-vacation"></i>방학 '+v+'일</span><span class="grow"></span>'+btn('오늘','openStudyCalendar()')+'</div><p class="muted">평일을 누르면 공휴일 지정 또는 해제. 연속된 방학은 기간 지정에서 설정하세요. 모든 프로그램의 해당 날짜에 각 프로그램의 공휴일·방학 추가 시간이 적용됩니다. 토·일은 기존 기준을 유지합니다.</p></section><section><h3>프로그램별 학습 시간</h3>'+S.projects.filter(p=>!p.archived).map(p=>'<div class="row record-line"><b class="grow">'+esc(p.name)+'</b><span>'+esc(timeSummary(p))+'</span>'+iconButton('settings',"editProject('"+p.id+"')",'학습 시간 설정')+'</div>').join('')+'</section>'
}
function render(routeChange=false,promptDuplicates=false){
 let newDuplicates=[];
 if(!forecasting){
  for(let p of S.projects)normalizeRepeats(p);
  const prior=new Set((S.notifications||[]).filter(n=>n.kind==='duplicate'&&!n.resolved).map(n=>n.id));
  refreshNotifications();
  if(promptDuplicates)newDuplicates=S.notifications.filter(n=>n.kind==='duplicate'&&!n.resolved&&!prior.has(n.id)).map(n=>n.id);
  // Give the user a chance to resolve a newly registered collision before auto-start.
  if(!newDuplicates.length&&!duplicateDialogOpen()){activateDue();refreshNotifications();}
 }
 let key=page+':'+(['project','notes','tracks','timeline','books','records','basic','annual','mock','mockPreview'].includes(page)?selected:''),changed=key!==lastView;
 let oldScroll=$('timeline')?.scrollLeft||0,oldY=$('timeline')?.scrollTop||0,top=typeof window!=='undefined'?window.scrollY:0;
 if(changed){filterText='';catalogFilter='all';lastView=key;if(['project','timeline'].includes(page)){fitZoom=true;if(timelinePid!==selected){history=[];redo=[];picked=null;selectedBlock=null;selectedTrack=null;cursorDate=proj()?.start;timelinePid=selected}}}let nav=[['home','홈','home'],['manage','프로그램 관리','folder'],['daily','일일 목표','check'],['feedback','피드백','feedback'],['calendar','학습 달력','calendar']];
 $('nav').innerHTML=nav.filter(([q])=>page!=='home').map(([q,t,i])=>ib(i,t,q==='calendar'?'openStudyCalendar()':`go('${q}')`,page===q?'primary':'')).join('');
 if($('settingsSlot'))$('settingsSlot').innerHTML=iconButton('settings',"go('settings')",'백업 / 설정',page==='settings'?'primary':'');
 if($('assistantSlot'))$('assistantSlot').innerHTML=iconButton('assistant','openAssistant()','AI 도우미');if($('manualSlot'))$('manualSlot').innerHTML=iconButton('book',"go('manual')",'앱 사용 설명서',page==='manual'?'primary':'');paintBell();let h='',p=proj();if(p&&fitZoom&&['project','timeline'].includes(page))zoom=fitWidth(p);
 if(page==='home'){h=`<div class="home"><div class="home-mark">${icon('home')}</div><h2>홈</h2><div class="home-grid">${tile('folder','프로그램 관리',"go('manage')")}${tile('check','일일 목표',"date=today();go('daily')")}${tile('calendar','학습 달력','openStudyCalendar()')}${tile('feedback','피드백',"go('feedback')")}</div></div>`}
 else if(page==='manual')h=manualHTML();else if(page==='calendar')h=calendarHTML();else if(page==='manage')h=projectCards();else if(page==='notifications')h=notificationHTML();
 else if(['project','notes','tracks','timeline','books','records','basic','annual','mock','mockPreview'].includes(page)){
  if(!p){page='manage';return render(true)}
  if(page==='project')h=projectDetail(p);
  if(page==='mock')h=title('실전 모의고사')+mockHTML(p);if(page==='mockPreview')h=mockPreviewHTML(p);
  if(page==='annual')h=title('연간 계획 미리보기')+annualHTML(p,changed);
  if(page==='basic')h=title('기본 정보')+`<section class="subject-section" style="--subject:${safeColor(p.color)}"><h3>${esc(p.name)}</h3><p>${esc(p.start)} ~ ${esc(p.end)}</p><p>${esc(modeText(p))} · ${esc(timeSummary(p))}</p><p>${esc(unitsOf(p).join(' · '))}${modeOf(p)==='su'?' · '+numberText(suLimit(p))+' SU 기준 지표':''}</p>${ib('edit','수정',`editProject('${p.id}')`,'primary')}</section>`;
  if(page==='notes')h=notesHTML(p);if(page==='tracks')h=title('교재 유형 · 트랙')+tracksHTML(p);if(page==='timeline')h='<div class="editor-full">'+title('가이드라인 · '+p.name)+timelineHTML(p)+'</div>';if(page==='books')h=title('교재 저장소')+booksHTML(p);if(page==='records')h=title('학습 기록')+recordHTML(p)
 }else if(page==='daily'){h=dailyHTML()}else if(page==='feedback')h=feedbackHTML()+quoteEditor();else if(page==='settings')h=settingsHTML()+unitLibraryHTML()+extraSettings();
 let r=simDate?'':reminder();$('app').innerHTML=simulationBar()+quoteHTML()+(r&&page!=='feedback'?'<div class="notice row"><span class="grow">'+esc(r)+'</span>'+btn('확인',"date=today();go('"+(r.startsWith('일일')?'daily':'feedback')+"')")+'</div>':'')+h;
 if($('dd'))$('dd').onchange=e=>changeDay(e.target.value||today());if($('filterText'))$('filterText').oninput=e=>{filterText=e.target.value;applyFilter()};applyFilter();
 const tl=$('timeline'),remembered=viewScroll.get(key);if(tl){tl.scrollLeft=changed?(remembered?.x||0):oldScroll;tl.scrollTop=changed?(remembered?.ty||0):oldY;let cursor=$('dateCursor');if(cursor&&tl.scrollHeight)cursor.style.height=tl.scrollHeight+'px'}
 if(typeof window!=='undefined'){if(changed)window.scrollTo(0,remembered?.y||0);else window.scrollTo(0,Math.min(top,Math.max(0,document.documentElement.scrollHeight-window.innerHeight)))}
 if(newDuplicates.length)showDuplicateReview(newDuplicates);
}
// v0.6.0: unit dates, textbook-first workflow and independent timeline density.
let fitZoom=true,timelinePid='';
const DENSITY='__density';
const colorSet={steady:'#368a7d',review:'#557bc0',focus:'#bd8244',density:'#777b93',custom:'#8973b6'};
function kindLabel(k){return ({steady:'정규 학습',review:'회독 학습',focus:'집중 학습',legacy:'이전 블록'})[k]||'정규 학습'}
function paletteInfo(a){return a?({steady:'정규 학습: 등록한 회독을 순서대로 진행합니다. 각 회독에는 학습과 자체 복습이 포함됩니다.',review:'회독 학습: 등록된 회독을 순서대로 진행합니다.',focus:'집중 학습: 겹친 정규 학습과 함께 적용되어 해당 트랙을 우선 배정합니다. 같은 과제나 분량을 중복 생성하지 않습니다.',legacy:'이전 버전 설정을 유지하는 블록입니다.'}[a.kind]||'등록한 활동을 진행합니다.'):'블록을 선택하세요.'}
function groupOf(p){return S.groups.find(g=>g.id===p?.groupId)}
function statusOf(p,d=today()){return p.archived?'보관':d<p.start?'비활성 · 준비 중':d>p.end?'종료':'활성'}
function migrate(){
 migrateLegacy();if(!Array.isArray(S.bookOpen))S.bookOpen=[];S.groups??=[];S.quotes??=[];S.settings.api??={url:'',enabled:false};S.notifications??=[];S.studyCalendar??={};
 for(let p of S.projects){
  p.holidayMinutes??=p.minutes;timeMigration(p);
  if(p.catalogBookOrder!=null&&!Array.isArray(p.catalogBookOrder))p.catalogBookOrder=[];
  let group=groupOf(p);if(group){p.start=group.start;p.end=group.end}
  p.mockPlan??={enabled:false,start:null,end:null,exams:[]};for(let e of p.mockPlan.exams){e.season??='';e.releaseDate??='';e.deadline??='';e.owned??=true;e.baseName??=e.name;e.round??=null;}
  for(let t of p.types){
   migrateTypeDays(p,t);
   if(!t.schema070){if(hasLecture(t)){if(Number(t.minutes)===5&&!t.timeConfigured)t.minutes=60;t.bookMinutes??=Math.min(20,positiveMinutes(t.minutes));}t.repeatGap??=0;t.schema070=true;}
  }
  for(let b of p.blocks)if(b.type!==DENSITY&&!Array.isArray(b.days))b.days=typeDays(typ(p,b.type),p);
  for(let b of p.books){
    if(!Object.hasOwn(b,'expectedVolume'))b.expectedVolume=b.status!=='ready'&&b.volume>0&&!S.tasks.some(t=>t.book===b.id)?Number(b.volume):null;
    if(b.status!=='ready'&&b.expectedVolume!=null&&!b.schema060&&!S.tasks.some(t=>t.book===b.id))b.volume=0;
    b.schema060=true;b.status=ownershipStatus(b);b.required=!!b.required;b.releaseKind??='unknown';b.releaseDate??='';b.remindDate??='';
    if(!b.schema070){let d=bookReleaseDate(b);if(d&&d!==b.releaseDate){b.releaseDate=d;b.releaseKind='exact';b.remindDate='';}else if(d&&b.releaseKind==='unknown')b.releaseKind='exact';b.available=d;b.expectedSections??=[];b.schema070=true;}
  }
  if(!p.schema050){
   p.schema050=true;p.autoStart=p.start>=today()&&!S.tasks.some(t=>t.project===p.id);
   for(let b of p.blocks){b.kind='legacy';b.color=colorSet[b.name==='반복 학습'?'review':b.name==='집중 학습'?'focus':'steady'];}
   // Legacy non-100% density stays attached to legacy blocks.
   p.palette=p.palette.filter(a=>a.id!=='light'&&a.name!=='부담 완화').map(a=>({...a,kind:a.id==='repeat'?'review':a.id==='intense'?'focus':'steady',color:colorSet[a.id==='repeat'?'review':a.id==='intense'?'focus':'steady'],density:100}));
  }
  // Optional extra review has been retired. Preserve placed dates and user-created
  // templates; previously dedicated review periods now continue registered passes.
  for(let b of p.blocks)if(b.kind==='review'||b.kind==='legacy'&&b.name==='반복 학습'){
   if(b.kind==='review')b.kind='steady';
   if(b.name==='반복 학습')b.name='회독 학습';
  }
  p.palette=p.palette.filter(a=>!(a.kind==='review'&&a.id==='repeat'&&a.name==='반복 학습')).map(a=>a.kind==='review'?{...a,kind:'steady',name:a.name==='반복 학습'?'회독 학습':a.name}:a);
  for(let b of p.books)if(hasLecture(typ(p,b.type))){
   b.lectureModes=lectureModes(b,Number(b.repeat||typ(p,b.type)?.repeat||1));
   // Collapse old per-lecture exceptions into the last verified consecutive
   // prefix. An untracked course has no verified count. v0.9.2 defaults to 3/week for forecasts only.
   if(!b.lectureRelease||!Object.hasOwn(b.lectureRelease,'perWeek'))b.lectureRelease={count:confirmedLectures(b),perWeek:3,rateConfigured:false};
   else if(b.lectureRelease.rateConfigured===undefined){b.lectureRelease.rateConfigured=Number(b.lectureRelease.perWeek)>0;if(!b.lectureRelease.rateConfigured)b.lectureRelease.perWeek=3}
  }
 }
 migrateUnitLibrary();S.dayRecords??={};for(let p of S.projects)normalizeRepeats(p);
 // Mark old assigned course tasks as unrecorded rather than inventing their method.
 for(let t of S.tasks)if(!Object.hasOwn(t,'lectureMode')){let p=S.projects.find(x=>x.id===t.project);t.lectureMode=!t.review&&p&&hasLecture(typ(p,t.type))?'unknown':null}
}
function newPalette(){return [{id:'steady',name:'정규 학습',kind:'steady',color:colorSet.steady,duration:28,difficulty:0,density:100},{id:'intense',name:'집중 학습',kind:'focus',color:colorSet.focus,duration:14,difficulty:0,density:100}]}
function densityAt(p,d){return levelAt(p,d)}
function active(p,t,d,catchup=false){
 if(d<p.start||d>p.end||t.unitMissing)return;
 let bs=p.blocks.filter(b=>b.type===t.id&&b.start<=d&&b.end>=d&&(catchup||blockDays(b,p).includes(day(d).getDay()))).sort((a,b)=>b.start.localeCompare(a.start)||p.blocks.indexOf(b)-p.blocks.indexOf(a));if(!bs.length)return;
 let focus=bs.find(b=>b.kind==='focus'||b.kind==='legacy'&&b.name==='집중 학습'),base=bs.find(b=>b!==focus&&b.kind!=='focus'&&!(b.kind==='legacy'&&b.name==='집중 학습'))||focus||bs[0];
 return {...base,kind:focus?'focus':base.kind,difficulty:focus?.difficulty||base.difficulty,density:(base.kind==='legacy'?(base.density??100):100)};
}
function difficultyDistance(b,g){return !g.difficulty?0:!b.difficulty?2:Math.abs(b.difficulty-g.difficulty)}
function prerequisiteMet(p,b){if(!p.curriculum)return true;let stage=Number(b.stage)||1;return p.books.filter(x=>!x.excluded&&x.id!==b.id&&(Number(x.stage)||1)<stage).every(x=>x.volume>0&&rangesFor(x,t=>t.done).slice(0,minRepeat(p,x)).every(a=>a.size>=x.volume))}
function commitWeek(w,result,existing){let g=existing||{createdAt:today(),closed:false,ids:[],goals:[]};g.ids.push(...result.ids);g.goals.push(...result.goals);S.weeks[w]=g;for(let id of new Set(result.goals.map(x=>x.projectId))){let p=S.projects.find(x=>x.id===id);if(p&&p.start<=today())p.firstPlan=true}return g}
function missingPrograms(w,from=today()){
 let g=S.weeks[w];return S.projects.filter(p=>!p.archived&&p.start<=add(w,6)&&p.end>=w&&p.end>=from&&!g?.goals?.some(x=>x.projectId===p.id)).map(p=>p.id)
}
function plan(w,quiet=false){
 if(!forecasting&&archivePastDays())save();let prev=S.weeks[w];if(prev?.closed)return quiet?false:alert('이미 마감된 주간 목표입니다.');
 if(w<week(today())||w>week(today())&&(day(today()).getDay()!==0||w!==add(week(today()),7)))return quiet?false:alert('현재 주 또는 일요일의 다음 주만 확정할 수 있습니다.');
 if(w>week(today())&&S.weeks[week(today())]&&!S.weeks[week(today())].closed)return quiet?false:alert('이번 주 피드백을 먼저 마감하세요.');
 let ids=missingPrograms(w);if(!ids.length)return quiet?false:alert('모든 프로그램의 주간 목표가 이미 확정되었습니다.');
 // Simulate on a copy, keeping all existing snapshots immutable.
 let live=S,copy=structuredClone(S),r;try{S=copy;forecasting=true;for(let k of Object.keys(S.weeks).sort().filter(k=>k<w&&!S.weeks[k].closed))closeWeek(k,false);applyPending(w);r=buildWeek(w,ids,today())}finally{S=live;forecasting=false}
 if(!r.ids.length)return quiet?false:alert('배정 가능한 과제가 없습니다. 출시·확정량·강의 공개 수·가이드라인·요일·시간을 확인하세요.');
 for(let k of Object.keys(S.weeks).sort().filter(k=>k<w&&!S.weeks[k].closed))closeWeek(k,false);
 applyPending(w);r=buildWeek(w,ids,today());if(!r.ids.length)return false;commitWeek(w,r,prev);save();if(!quiet)render();return true
}
function activateDue(){
 if(!forecasting&&archivePastDays())save();let w=week(today()),g=S.weeks[w];if(g?.closed||day(today()).getDay()===0)return false;
 let ids=missingPrograms(w).filter(id=>{let p=S.projects.find(x=>x.id===id);return p.start<=today()&&(!!g?.goals?.length||p.autoStart&&!p.firstPlan||Object.keys(S.weeks).some(k=>k<w&&S.weeks[k].goals?.some(x=>x.projectId===id)))});
 if(!ids.length)return false;
 // Restrict automatic recovery to missing active programs only; never rebuild frozen goals.
 let live=S,copy=structuredClone(S),r;try{S=copy;forecasting=true;for(let k of Object.keys(S.weeks).sort().filter(k=>k<w&&!S.weeks[k].closed))closeWeek(k,false);applyPending(w);r=buildWeek(w,ids,today())}finally{S=live;forecasting=false}
 if(!r.ids.length)return false;for(let k of Object.keys(S.weeks).sort().filter(k=>k<w&&!S.weeks[k].closed))closeWeek(k,false);applyPending(w);r=buildWeek(w,ids,today());if(!r.ids.length)return false;commitWeek(w,r,g);save();return true
}
function dateValid(a,b){return a&&b&&a<=b&&diff(a,b)<=3653}
function dateAllowed(p,a,b){return !S.tasks.some(t=>t.project===p.id&&!t.cancelled&&(t.date<a||t.date>b))}
function resizeProject(p,a,b){let delta=diff(p.start,a);p.blocks=p.blocks.map(x=>({...x,start:add(x.start,delta),end:add(x.end,delta)})).filter(x=>x.start<=b&&x.end>=a).map(x=>({...x,start:x.start<a?a:x.start,end:x.end>b?b:x.end}));p.start=a;p.end=b;if(!S.tasks.some(t=>t.project===p.id)){p.autoStart=true;p.firstPlan=false}}
function editGroup(id){
 let g=S.groups.find(x=>x.id===id);modal('유닛 '+(g?'설정':'생성'),field('유닛 명칭','ugn',g?.name||'','text','required')+'<div class="grid date-pair">'+field('시작일','ugs',g?.start||add(today(),1),'date','required')+field('종료일','uge',g?.end||add(today(),365),'date','required')+'</div><p class="muted">소속 프로그램의 시작일과 종료일이 함께 고정됩니다. 기간 단축은 미배정 블록이 잘릴 수 있습니다.</p>',()=>{
  let name=val('ugn').trim(),a=val('ugs'),b=val('uge');if(!name||!dateValid(a,b))return alert('유닛 명칭과 기간을 확인하세요.'),false;
  let members=S.projects.filter(p=>p.groupId===id&&id);if(members.some(p=>!dateAllowed(p,a,b)))return alert('기존 배정 기록이 새 기간 밖에 있어 변경할 수 없습니다.'),false;
  if(g&&(a!==g.start||b!==g.end)&&members.some(p=>p.blocks.length)&&!confirm('가이드라인 블록을 새 시작일에 맞춰 이동하고 종료일 밖의 블록은 자릅니다. 계속할까요?'))return false;
  if(g){if(a!==g.start||b!==g.end)members.forEach(p=>resizeProject(p,a,b));Object.assign(g,{name,start:a,end:b})}else S.groups.push({id:uid(),name,start:a,end:b})
 })
}
function removeGroup(id){if(!confirm('유닛을 해제할까요? 각 프로그램의 기간과 기록은 유지됩니다.'))return;S.projects.filter(p=>p.groupId===id).forEach(p=>p.groupId='');S.groups=S.groups.filter(g=>g.id!==id);save();render()}
function editProject(id,gid=''){
 let p=S.projects.find(x=>x.id===id),group=groupOf(p)||S.groups.find(g=>g.id===gid);
 unitDraft={units:unitsOf(p),mode:p?.allocationMode==='su'?'su':'fixed',targets:Object.fromEntries(unitsOf(p).map(u=>[u,p?.fixedTargets?.[u]??Math.max(1,(p?.types||[]).filter(t=>t.unit===u).reduce((a,t)=>a+t.max,0))])),su:p?.dailySU??(p?.minutes||120)/10,used:new Set((p?.types||[]).map(t=>t.unit))};
 modal('프로그램 설정',field('프로그램 명칭','pn',p?.name||'','text','required')+sel('소속 유닛','pg',[['','독립 프로그램'],...S.groups.map(g=>[g.id,g.name])],group?.id||'')+'<div class="grid date-pair">'+field('시작일','ps',group?.start||p?.start||add(today(),1),'date','required')+field('종료일','pe',group?.end||p?.end||add(today(),365),'date','required')+'</div><h3>학습 시간</h3>'+timeFields(p,'pm')+'<p class="muted">1단계가 기본입니다. 단계 1 ≤ 2 ≤ 3, 휴일 추가 시간은 지정된 평일에만 더합니다. 토요일은 일반일, 일요일은 선택 보충 학습일입니다.</p>'+(p?.densityReview?'<p class="notice">기존 퍼센트 및 휴일 설정을 이전했습니다. 단계별 시간을 확인하고 저장하세요.</p>':'')+field('색상','pc',p?.color||'#527db5','color')+'<label class="choice"><input id="curriculum" type="checkbox" '+(p?.curriculum?'checked':'')+'> 커리큘럼 순차 진행 (앞 단계의 회독 완료 후 다음 단계)</label><details><summary>학습 단위 / SU 설정</summary><fieldset><legend>학습 단위</legend><p class="muted">등록된 교재 유형에서 자동으로 연결됩니다. 단위와 기본 시간은 백업 / 설정의 학습 단위 라이브러리에서 관리합니다.</p><div id="unitRows"></div><div id="unitMode"></div></fieldset></details>',()=>{
  collectUnits();let g=S.groups.find(x=>x.id===val('pg')),a=g?.start||val('ps'),b=g?.end||val('pe'),name=val('pn').trim();
  if(!name||!dateValid(a,b))return alert('명칭과 기간을 확인하세요.'),false;
  let times=readTimes('pm');if(!times)return alert('1 ≤ 2 ≤ 3단계, 추가 시간 0분 이상, 합계 1440분 이하로 입력하세요.'),false;
  if(p&&!dateAllowed(p,a,b))return alert('기존 배정 기록이 새 기간 밖에 있습니다.'),false;
  if(unitDraft.units.length>=2&&!['su','fixed'].includes(unitDraft.mode))return alert('SU 사용 여부를 선택하세요.'),false;
  if(p&&(a!==p.start||b!==p.end)){if(p.blocks.length&&!confirm('블록을 새 시작일 기준으로 이동하고 종료일 밖의 부분을 자를까요?'))return false;resizeProject(p,a,b)}
  let o={schema080:true,name,start:a,end:b,color:val('pc'),groupId:g?.id||'',...times,units:[...unitDraft.units],allocationMode:unitDraft.units.length<2?'direct':unitDraft.mode,dailySU:Number(unitDraft.su)||12,fixedTargets:Object.fromEntries(unitDraft.units.map(u=>[u,num(unitDraft.targets[u],1)])),curriculum:$('curriculum').checked};
  if(p)Object.assign(p,o);else{p={id:uid(),schema050:true,autoStart:true,types:[],books:[],blocks:[],notes:[],palette:newPalette(),notesMigrated:true,...o};S.projects.push(p)}
  selected=p.id;if(page!=='calendar')page='project'
 });
 const syncDates=()=>{let g=S.groups.find(x=>x.id===val('pg'));$('ps').disabled=$('pe').disabled=!!g;if(g){$('ps').value=g.start;$('pe').value=g.end}};$('pg').onchange=syncDates;syncDates();
 renderUnits()
}
function projectCards(){
 let ps=S.projects.filter(p=>showArchived?p.archived:!p.archived);
 const cards=(a,g)=>'<div class="tile-grid">'+a.map(p=>'<div class="project-card-wrap"><button class="tile project-tile" '+objAttrs('project',p.id,p.id)+' data-reorder="'+p.id+'" data-filter="'+esc(p.name)+'" style="--subject:'+safeColor(p.color)+'" onclick="selected=\''+p.id+'\';go(\'project\')">'+icon('book')+'<b>'+esc(p.name)+'</b></button><small>'+statusOf(p)+'</small></div>').join('')+(!showArchived?tile('plus','추가',g?"editProject(null,'"+g.id+"')":"editProject()"):'')+'</div>';
 return '<div class="row heading page-heading"><h2 class="grow">프로그램 관리</h2>'+(!showArchived?ib('plus','유닛 생성','editGroup()'):'')+btn(showArchived?'프로그램':'보관함','showArchived=!showArchived;render()')+'</div><div class="row filter-row">'+searchBox('프로그램 검색')+pasteButton(['project'])+'</div>'+S.groups.map(g=>'<section><div class="row heading"><h3 class="grow">'+esc(g.name)+'</h3>'+ib('edit','유닛 설정',"editGroup('"+g.id+"')")+iconButton('trash',"removeGroup('"+g.id+"')",'유닛 해제')+'</div><p class="muted">'+g.start+' ~ '+g.end+' · '+statusOf(g)+'</p>'+cards(ps.filter(p=>p.groupId===g.id),g)+'</section>').join('')+'<section><h3>독립 프로그램</h3>'+cards(ps.filter(p=>!groupOf(p)))+'</section>'
}
function parseSections(raw){let rows=raw.trim().split(/\n/).map(x=>x.trim()).filter(Boolean);return rows.map(s=>{let i=s.lastIndexOf('|'),name=s.slice(0,i).trim(),qty=Number(s.slice(i+1).trim());if(i<1||!name||!Number.isInteger(qty)||qty<1)throw Error('구간은 이름 | 분량 형식으로 입력하세요.');return {name,qty}})}
function rangeText(p,t){let b=book(p,t.book),sections=b?.sections||[];if(!sections.length)return t.from===t.to?String(t.from):t.from+'–'+t.to;let offset=0,labels=[];for(let x of sections){let start=Math.max(t.from,offset+1),end=Math.min(t.to,offset+x.qty);if(start<=end)labels.push(x.name+' '+(start-offset)+(start===end?'':'–'+(end-offset)));offset+=x.qty}return labels.join(' / ')||t.from+'–'+t.to}
function bookRegisterNames(name,count){name=name.trim()||'교재';return Array.from({length:count},(_,i)=>count===1?name:name+' '+(i+1)+'권')}
function launchFields(b,prefix='b'){
 return sel('출시 상태',prefix+'State',ownershipOptions,launchState(b))+'<div id="'+prefix+'LaunchDate">'+field('출시 예정일',prefix+'Date',bookReleaseDate(b||{}),'date')+'</div>'
}
function bindLaunch(prefix,confirmed,updateExtra=()=>{}){
 let update=()=>{let v=val(prefix+'State');$(prefix+'LaunchDate').hidden=v!=='scheduled';$(prefix+'Date').disabled=v!=='scheduled';$(prefix+'Date').required=v==='scheduled';if(confirmed){$(confirmed).hidden=v!=='ready';for(let input of $(confirmed).querySelectorAll('input,select,textarea'))input.disabled=v!=='ready'}updateExtra(v)};
 $(prefix+'State').onchange=update;update()
}
function releaseFrom(prefix,b){let state=val(prefix+'State'),d=state==='scheduled'?val(prefix+'Date'):state==='ready'&&b?.status==='ready'?bookReleaseDate(b):'';if(state==='scheduled'&&!realDate(d))throw Error('출시 예정일을 입력하세요.');return {status:state==='ready'?'ready':'planned',available:d,releaseDate:d,releaseKind:d?'exact':'unknown',releaseLabel:'',remindDate:''}}
function makeBook090(o){return {id:uid(),name:'',status:'planned',volume:0,repeat:1,required:false,priority:2,stage:1,available:'',source:'',checked:'',sections:[],excluded:false,releaseKind:'unknown',releaseDate:'',releaseLabel:'',remindDate:'',schema060:true,schema070:true,...o}}
function typeFor090(p,name,unit,create=false){
 let u=unitBy(unit);if(!name||!u)throw Error('교재 유형 및 학습 단위를 확인하세요.');
 let t=p.types.find(x=>x.name===name&&(x.unit===u.name||x.unitMissing));
 if(t?.unitMissing&&create)attachUnit(t,u);
 if(!t&&p.types.some(x=>x.name===name))throw Error('기존 유형의 학습 단위를 사용하세요.');
 if(!t&&create){t=attachUnit({id:uid(),name,volume:1,count:0,repeat:1,max:100000,schema070:true,burden:1,days:defaultDays()},u);p.types.push(t);syncProgramUnits(p)}
 return t
}
function commonBookFields(p,b,t,count=1){
 return field(b?.seriesId?'시리즈명':'교재명','bn',b?.seriesName||b?.name||'','text','required maxlength="160"')+'<div class="grid">'+field('교재 유형','btName',t?.name||'','text','list="regTypes" required')+sel('학습 단위','buUnit',unitOptions(),t?.unit||'')+field('총 권수','bCount',count,'number','min="1" max="100" required')+sel('학습 우선순위','bRequired',[[0,'추가 교재'],[1,'필수 교재']],b?.required?1:0)+'</div><datalist id="regTypes">'+p.types.map(x=>'<option value="'+esc(x.name)+'">').join('')+'</datalist>'+(p.curriculum?field('커리큘럼 단계','bStage',b?.stage||1,'number','min="1" max="1000" required'):'')
}
function bindCommon(p){
 let sync=()=>{let matches=p.types.filter(x=>x.name===val('btName').trim()),t=matches.length===1?matches[0]:null;if(t&&!t.unitMissing)$('buUnit').value=t.unit;$('buUnit').disabled=!!t&&!t.unitMissing};
 $('btName').oninput=sync;$('btName').onchange=sync;sync()
}
function repeatFields(prefix,max,min){
 return '<div class="grid repeat-fields">'+field('최소 회독 수',prefix+'rMin',min,'number','readonly')+field('최대 회독 수',prefix+'r',Math.max(max,min),'number','min="'+min+'" max="100" step="1"')+'</div><p class="muted">최소 회독을 먼저 배정하고, 추가 회독은 다른 최소 과제보다 후순위로 배정합니다.</p>'
}
function syncRepeatFields(prefix,min){let a=$(prefix+'rMin'),b=$(prefix+'r'),changed=a&&Number(a.value)!==min;if(a)a.value=String(min);if(b){b.min=String(min);if(changed&&b.value!==''&&Number(b.value)<min)b.value=String(min)}}
function passFields090(b,prefix,repeat){return Array.from({length:repeat},(_,i)=>sel((i+1)+'회독',prefix+'Mode'+(i+1),lectureOptions,lectureModes(b,repeat)[i])).join('')}
function readPass090(prefix,repeat){return Array.from({length:repeat},(_,i)=>val(prefix+'Mode'+(i+1)))}
function editBook(id,tid){
 let p=proj();if(!p)return;let b=book(p,id),t=typ(p,b?.type||tid);
 if(b?.seriesId)return editBookDetails(id);
 if(b)return editShared090(p,[b],null);
 let draftCount=0,draftRepeat=0,passDraft={};
 modal('교재 등록',commonBookFields(p,null,t)+launchFields(null)+'<div id="bConfirmed"><div id="bAmounts"></div>'+repeatFields('b',1,hasLecture(t)?2:1)+'<div id="bPass"></div></div><p class="muted">미출시 교재는 예상 분량과 회독을 입력하지 않습니다. 출시 후 권별 정보에서 확정합니다. 필수 교재는 가이드라인 기간에 고르게 배정합니다.</p><div id="bCreated" class="register-preview"></div>',()=>{
  try{
   let name=val('bn').trim(),tn=val('btName').trim(),unit=val('buUnit'),n=Number(val('bCount')),release=releaseFrom('b'),r=release.status==='ready'?Number(val('br')):1;
   if(!name||!positiveBookNumber(n,100)||!positiveBookNumber(r,100)||(release.status==='ready'&&r<(unitBy(unit)?.hasLecture?2:1)))throw Error('교재명, 권수, 회독을 확인하세요.');
   typeFor090(p,tn,unit);let names=bookRegisterNames(name,n);if(names.some(x=>p.books.some(b=>b.name===x)))throw Error('이미 등록된 교재명이 있습니다.');
   let amounts=release.status==='ready'?Array.from({length:n},(_,i)=>Number(val('bQty'+i))):Array(n).fill(0);if(release.status==='ready'&&amounts.some(x=>!positiveBookNumber(x)))throw Error('각 권의 확정 학습량을 입력하세요.');
   let target=typeFor090(p,tn,unit,true),sid=n>1?uid():null,methods=hasLecture(target)&&release.status==='ready'?readPass090('b',r):null;
   for(let i=0;i<n;i++)p.books.push(makeBook090({name:names[i],type:target.id,...release,volume:amounts[i],repeat:r,required:val('bRequired')==='1',stage:$('bStage')&&p.curriculum?num(val('bStage'),1):1,lectureModes:methods?[...methods]:null,...(hasLecture(target)?{lectureRelease:{count:0,perWeek:3,rateConfigured:false}}:{}),...(sid?{seriesId:sid,seriesName:name,seriesNo:i+1}:{})}));
   if(unitsOf(p).length>=2&&!['su','fixed'].includes(p.allocationMode))p.allocationMode=confirm('여러 학습 단위를 사용합니다. SU 부담 지표를 표시할까요?')?'su':'fixed';page='project';return true
  }catch(e){alert(e.message);return false}
 });
 function update(){
  let raw=Number(val('bCount')),n=positiveBookNumber(raw,100)?raw:1,m=unitBy(val('buUnit'))?.hasLecture?2:1;syncRepeatFields('b',m);let r=Number(val('br')),nr=positiveBookNumber(r,100)&&m===2?r:0,state=val('bState');
  if(n!==draftCount){let vals=Array.from({length:draftCount},(_,i)=>$('bQty'+i)?.value||'');$('bAmounts').innerHTML=Array.from({length:n},(_,i)=>field((n>1?(i+1)+'권 ':'')+'확정 학습량','bQty'+i,vals[i]||'','number','min="1" max="100000" step="1"')).join('');draftCount=n}
  if(nr!==draftRepeat){for(let i=1;i<=draftRepeat;i++)passDraft[i]=$('bMode'+i)?.value||defaultLectureMode(i);$('bPass').innerHTML=nr?'<h3>회독별 학습 방식</h3>'+Array.from({length:nr},(_,i)=>sel((i+1)+'회독','bMode'+(i+1),lectureOptions,passDraft[i+1]||defaultLectureMode(i+1))).join(''):'';draftRepeat=nr}
  for(let e of $('bConfirmed').querySelectorAll('input,select'))e.disabled=state!=='ready';$('bCreated').innerHTML='<b>등록할 교재 · '+n+'권</b>'+bookRegisterNames(val('bn'),n).map(n=>'<div class="register-book">'+esc(n)+'</div>').join('');
 }
 bindCommon(p);let sync=$('btName').oninput;$('btName').oninput=$('btName').onchange=()=>{sync();update()};$('bn').oninput=$('bCount').oninput=$('br').oninput=$('buUnit').onchange=update;bindLaunch('b','bConfirmed',update)
}
function editShared090(p,bs,sid){
 let b=bs[0],t=typ(p,b.type),locked=bs.some(x=>S.tasks.some(y=>y.book===x.id));
 modal(sid?'시리즈 수정':'교재 수정',commonBookFields(p,b,t,bs.length)+'<p class="muted">출시 상태, 확정 학습량, 회독, 단원 및 공개 강의는 권별 정보에서 관리합니다. 필수 여부는 전체 권에 적용합니다.</p>',()=>{
  try{
   let name=val('bn').trim(),tn=val('btName').trim(),unit=val('buUnit'),n=Number(val('bCount')),oldN=bs.length;
   if(!name||!positiveBookNumber(n,100))throw Error('교재명과 권수를 확인하세요.');
   let target=typeFor090(p,tn,unit);if(locked&&target?.id!==b.type)throw Error('배정 기록이 있는 교재의 유형은 변경할 수 없습니다.');
   let sorted=[...bs].sort((a,b)=>(a.seriesNo||1)-(b.seriesNo||1)),removed=sorted.slice(n),keep=sorted.slice(0,n);
   if(removed.some(x=>S.tasks.some(y=>y.book===x.id)))throw Error('학습 기록이 있는 권은 삭제할 수 없습니다.');
   if(removed.length&&!confirm('마지막 '+removed.length+'권을 삭제할까요?'))return false;
   let group=sid||n>1&&(uid())||null,maxNo=Math.max(0,...keep.map(x=>x.seriesNo||1)),numbers=Array.from({length:n},(_,i)=>i<keep.length?(keep[i].seriesNo||i+1):maxNo+i-keep.length+1),labels=n===1&&!group?[name]:numbers.map((k,i)=>{let x=keep[i];return x?.seriesId&&x.name!==x.seriesName+' '+x.seriesNo+'권'?x.name:name+' '+k+'권'});
   if(new Set(labels).size!==labels.length||labels.some(x=>p.books.some(y=>!bs.includes(y)&&y.name===x)))throw Error('중복 교재명을 확인하세요.');
   target=typeFor090(p,tn,unit,true);let required=val('bRequired')==='1',stage=p.curriculum?num(val('bStage'),1):b.stage||1;
   p.books=p.books.filter(x=>!removed.includes(x));
   keep.forEach((x,i)=>{if(x.type!==target.id)delete x.timeOverrides;Object.assign(x,{name:labels[i],type:target.id,required,stage});if(group)Object.assign(x,{seriesId:group,seriesName:name,seriesNo:x.seriesNo||i+1});else{delete x.seriesId;delete x.seriesName;delete x.seriesNo}});
   for(let i=keep.length;i<n;i++)p.books.push(makeBook090({name:labels[i],type:target.id,required,stage,seriesId:group,seriesName:name,seriesNo:numbers[i]}));
   syncProgramUnits(p);return true
  }catch(e){alert(e.message);return false}
 });bindCommon(p);if(locked){$('btName').readOnly=true;$('buUnit').disabled=!t.unitMissing}
}
function sectionText(xs){return (xs||[]).map(x=>x.name+' | '+x.qty).join('\n')}
function editBookDetails(id){
 let p=proj(),b=p&&book(p,id);if(!b)return;let t=typ(p,b.type),isCourse=hasLecture(t),hasTasks=S.tasks.some(x=>x.book===b.id),passes=0,draft={};
 modal('권별 정보 · '+b.name,field('교재명','dName',b.name,'text','required maxlength="160"')+launchFields(b,'d')+'<div id="dConfirmed">'+field('확정 학습량 ('+esc(t.unit)+')','dv',b.volume||'','number','min="1" max="100000" step="1"')+repeatFields('d',maxRepeat(p,b),minRepeat(p,b))+(isCourse?'<div id="dPass"></div><div class="grid">'+field('연속 공개 강의 수','dc',confirmedLectures(b),'number','min="0" max="100000" step="1"')+field('예상 주당 공개 강의 수','ds',weeklyLectureRate(b),'number','min="0" max="100000" step="1"')+'</div>':'')+'<details><summary>단원 / 회차 구성 (선택)</summary><label>단원명 | 분량<textarea id="dSections" rows="4" placeholder="1단원 | 50">'+esc(sectionText(b.sections))+'</textarea></label></details>'+(Object.keys(b.timeOverrides||{}).length?'<label class="choice"><input id="dResetTime" type="checkbox"> 개별 시간 보정을 해제하고 라이브러리 기본값 사용</label>':'')+'</div><p class="muted">출시 전에는 일정만 관리합니다. 출시일이 지나도 자동 반입되지 않으며 확정량을 입력한 뒤 배정합니다.</p>',()=>{
  try{
   let name=$('dName')?val('dName').trim():b.name;if(!name||p.books.some(x=>x!==b&&x.name===name))throw Error('중복되지 않는 교재명을 입력하세요.');
   let release=releaseFrom('d',b);if(hasTasks&&release.status!=='ready')throw Error('배정 기록이 있는 교재의 출시 상태는 되돌릴 수 없습니다.');
   if(release.status==='ready'){
    let volume=Number(val('dv'))||0,r=Number(val('dr')),sections=parseSections(val('dSections'));
    if(sections.length){let sum=sections.reduce((a,x)=>a+x.qty,0);if(volume&&volume!==sum)throw Error('단원 분량 합계와 확정량이 다릅니다.');volume=sum}
    if(!positiveBookNumber(volume)||!positiveBookNumber(r,100)||r<minRepeat(p,b))throw Error('확정 학습량과 최대 회독 수를 확인하세요.');
    if(hasTasks&&(volume!==b.volume||JSON.stringify(sections)!==JSON.stringify(b.sections||[])||S.tasks.some(x=>x.book===b.id&&x.pass>r)))throw Error('배정 기록과 분량·단원·회독이 충돌합니다.');
    let methods=isCourse?readPass090('d',r):null;
    if(isCourse){let n=Number(val('dc')),rate=Number(val('ds'));if(!Number.isInteger(n)||n<0||n>volume||!Number.isInteger(rate)||rate<0||rate>100000)throw Error('공개 강의 수와 속도를 확인하세요.');
     if(S.tasks.some(x=>x.book===b.id&&!x.cancelled&&x.lectureMode==='lecture'&&(x.to>n||methods[x.pass-1]!=='lecture')))throw Error('기존 강의 과제와 공개 수 또는 회독 방식이 충돌합니다.');
     if(S.tasks.some(x=>x.book===b.id&&!x.cancelled&&isLectureMode(x.lectureMode)&&methods[x.pass-1]!==x.lectureMode))throw Error('기존 회독의 학습 방식은 변경할 수 없습니다.');
     b.lectureRelease={count:n,perWeek:rate,rateConfigured:true}
    }
    Object.assign(b,{volume,repeat:r,sections,lectureModes:methods});if($('dResetTime')?.checked)delete b.timeOverrides
   }
   Object.assign(b,release,{name});return true
  }catch(e){alert(e.message);return false}
 });
 function update(){if(!isCourse)return;let r=Number(val('dr')),n=positiveBookNumber(r,100)?r:0;if(n!==passes){for(let i=1;i<=passes;i++)draft[i]=$('dMode'+i)?.value;let modes=lectureModes(b,n);$('dPass').innerHTML=n?'<h3>회독별 학습 방식</h3>'+Array.from({length:n},(_,i)=>sel((i+1)+'회독','dMode'+(i+1),lectureOptions,draft[i+1]||modes[i])).join(''):'';passes=n}for(let e of $('dPass').querySelectorAll('select'))e.disabled=val('dState')!=='ready'}
 $('dr').oninput=update;bindLaunch('d','dConfirmed',update);
}
function lectureAccessSummary(b){
 let n=planningVolume(b),count=confirmedLectures(b),rate=weeklyLectureRate(b);
 return '공개 '+count+' / '+(n||'미확정')+'강'+(n&&count>=n?' · 완강 공개':rate?' · 예상 주 '+rate+'강':' · 예상 추가 공개 없음')
}
function editLectureRelease(id,pid=selected){
 let p=S.projects.find(x=>x.id===pid),b=p&&book(p,id);if(!b||!hasLecture(typ(p,b.type)))return;
 let n=planningVolume(b);
 modal('강의 관리 · '+b.name,
 field('처음부터 연속으로 공개된 강의 수','lrCount',confirmedLectures(b),'number','min="0" max="'+(n||100000)+'" step="1" required')+
 field('예상 강의 공개 속도 (강 / 주)','lrRate',weeklyLectureRate(b),'number','min="0" max="100000" step="1" required')+
 '<p class="muted">실제 계획에는 공개를 확인한 강의만 배정합니다. 미리보기는 오늘 또는 이후 출시 예정일을 기준으로 7일마다 입력한 강의 수만큼 공개된다고 가정합니다. 기본값은 주 3강이며 0으로 설정하면 추가 공개를 예측하지 않습니다. 교재만 학습하는 회독은 공개 제한을 받지 않습니다.</p>',()=>{
  let count=Number(val('lrCount')),perWeek=Number(val('lrRate'));
  if(!Number.isInteger(count)||count<0||count>(n||100000)||!Number.isInteger(perWeek)||perWeek<0||perWeek>100000)return alert('공개 강의 수와 주당 공개 속도를 확인하세요.'),false;
  if(S.tasks.some(x=>x.book===b.id&&!x.cancelled&&x.lectureMode==='lecture'&&x.to>count))return alert('기존 강의 배정 기록보다 공개 수를 낮출 수 없습니다.'),false;
  b.lectureRelease={count,perWeek,rateConfigured:true};return true
 })
}
function weeklyLectureHTML(w){
 if(w!==week(today()))return '';
 let end=add(w,13);
 let groups=S.projects.filter(p=>!p.archived&&p.start<=end&&p.end>=w).map(p=>({p,books:p.books.filter(b=>!b.excluded&&planningVolume(b)>0&&hasLecture(typ(p,b.type))&&lectureModes(b,Number(b.repeat||typ(p,b.type)?.repeat||1)).includes('lecture')&&(!planningVolume(b)||confirmedLectures(b)<planningVolume(b)))})).filter(x=>x.books.length);
 if(!groups.length)return '';
 return '<section><h3>강의 공개 현황</h3><p class="muted">다음 주 계획을 확정하기 전에 실제로 공개된 강의 수를 확인하세요.</p>'+groups.map(({p,books})=>'<h4>'+esc(p.name)+'</h4>'+books.map(b=>'<div class="row task"><span class="grow"><b>'+esc(b.name)+'</b><br><span class="muted">'+esc(lectureAccessSummary(b))+'</span></span>'+btn('갱신',"editLectureRelease('"+b.id+"','"+p.id+"')")+'</div>').join('')).join('')+'</section>'
}
function projectDetail(p){
 let group=groupOf(p);return '<div class="project-title subject-section" style="--subject:'+safeColor(p.color)+'">'+title(p.name,'manage')+'<p class="muted">'+esc(group?group.name+' · ':'')+p.start+' ~ '+p.end+' · '+statusOf(p)+'</p></div>'+(p.densityReview?'<div class="notice row"><span class="grow">기존 밀도·휴일 시간이 이전되었습니다. 단계별 시간을 확인하세요.</span>'+btn('시간 설정',"editProject(selected)")+'</div>':'')+'<section><div class="row heading"><h3 class="grow">교재 및 강좌</h3>'+ib('image','커리큘럼 분석','openCurriculum()')+ib('plus','교재 추가','editBook()','primary')+'</div>'+(!p.types.length?'<p class="empty">교재를 등록하면 교재 유형과 학습 단위가 자동으로 연결됩니다.</p>':'<p class="muted catalog-help">교재를 누르면 펼쳐집니다. 교재 또는 유형 이름을 길게 눌러 순서를 변경하세요.</p>'+catalogControls()+p.types.map(t=>catalogTypeHTML(p,t)).join(''))+'</section><div class="row heading"><h3 class="grow">가이드라인</h3>'+ib('timeline','전체 화면','openTimeline()')+'</div><div class="editor-inline">'+timelineHTML(p)+'</div><div class="tile-grid bottom-tiles">'+tile('calendar','연간 계획 미리보기',"go('annual')")+tile('clipboard','실전 모의고사',"go('mock')")+tile('settings','기본 정보',"go('basic')")+tile('note','노트',"go('notes')")+tile('feedback','학습 기록',"go('records')")+tile('tracks','트랙 배정 설정',"go('tracks')")+(S.settings.api.enabled?tile('feedback','AI 계획 검토','requestAI(proj())'):'')+'</div>'
}
function fitWidth(p){let w=typeof window==='undefined'?960:Math.min(960,window.innerWidth-36);return Math.max(.02,(w-134)/(diff(p.start,p.end)+1))}
function fitTimeline(){fitZoom=true;zoom=fitWidth(proj());render();if($('timeline'))$('timeline').scrollLeft=0}
function validBlockMove(p,b,o,isNew=false){if((b.type===DENSITY)!==(o.type===DENSITY))return alert('밀도와 학습 블록은 서로 다른 트랙에 배치해야 합니다.'),false;if(o.type===DENSITY&&p.blocks.some(x=>x.type===DENSITY&&(isNew||x.id!==b.id)&&x.start<=o.end&&x.end>=o.start))return alert('밀도 구간은 서로 중첩할 수 없습니다.'),false;return true}
function editPalette(id){let p=proj(),a=p.palette.find(x=>x.id===id);modal('범용 블록',field('명칭','an',a?.name||'','text','required')+'<div class="grid">'+sel('기능','ak',[['steady','정규 학습'],['focus','집중 학습']],a?.kind||'steady')+field('기본 기간 (일)','al',a?.duration||28,'number','min="1" required')+field('색상','ac',a?.color||colorSet.custom,'color')+'</div><p class="muted">밀도는 별도 트랙에서 설정합니다.</p>',()=>{let o={name:val('an'),kind:val('ak'),color:val('ac'),duration:num(val('al'),1),difficulty:0,density:100};if(a)Object.assign(a,o);else p.palette.push({id:uid(),...o})})}
function editBlock(id,tid,template,start){
 let p=proj(),b=p.blocks.find(x=>x.id===id),a=p.palette.find(x=>x.id===template),type=b?.type||tid||p.types[0]?.id||DENSITY,isDensity=type===DENSITY,s=b?.start||start||p.start,e=b?.end||add(s,Math.min((a?.duration||28)-1,diff(s,p.end)));
 modal(isDensity?'학습 밀도 구간':'가이드라인 블록',(!isDensity?field('블록명','gn',b?.name||a?.name||'정규 학습','text','required')+sel('트랙','gt',p.types.map(t=>[t.id,t.name]),type)+sel('기능','gk',[['steady','정규 학습'],['focus','집중 학습'],...(b?.kind==='legacy'?[['legacy','기존 설정 유지']]:[])],b?.kind||a?.kind||'steady'):'')+'<div class="grid date-pair">'+field('시작일','gs',s,'date','required')+field('종료일','ge',e,'date','required')+'</div><div class="grid">'+(isDensity?sel('학습 밀도 단계','gd',LEVELS.map((n,i)=>[n,n+'단계 · '+baseTimes(p)[i]+'분']),b?densityLevel(b):1):field('색상','gc',b?.color||a?.color||colorSet.steady,'color'))+'</div>'+(!isDensity&&b?.kind==='legacy'?'<p class="muted">기존 블록의 밀도 '+b.density+'%는 기존 설정 유지 시에만 적용됩니다. 기능을 바꾸면 전체 밀도 트랙만 적용됩니다.</p>':'')+(isDensity?'<p class="muted">미지정 기간은 1단계입니다. 단계별 학습 시간은 프로그램 설정에서 지정합니다. 실제 과제는 유형 트랙이 있는 기간만 배정합니다.</p>':blockDayFields(b,p,type)+field('메모','gm',b?.memo||'')),()=>{
  let kind=isDensity?'density':val('gk'),o={type:isDensity?DENSITY:val('gt'),name:isDensity?'학습 밀도':val('gn'),start:val('gs'),end:val('ge'),density:isDensity?100:kind==='legacy'?b.density:100,level:isDensity?Number(val('gd')):undefined,kind,difficulty:0,color:isDensity?['#777b93','#557bc0','#bd8244'][Number(val('gd'))-1]:val('gc'),memo:isDensity?'':val('gm')};
  if(!isDensity){o.days=defaultDays().filter(d=>$('gdDay'+d)?.checked);if(!o.days.length)return alert('배정 요일을 선택하세요.'),false;}
  if(o.start>o.end||o.start<p.start||o.end>p.end)return alert('프로그램 기간 안에 설정하세요.'),false;
  if(!validBlockMove(p,b||o,o,!b))return false;
  history.push(structuredClone(p.blocks));redo=[];if(b)Object.assign(b,o);else{b={id:uid(),...o};p.blocks.push(b)}selectedBlock=b.id;selectedTrack=b.type;cursorDate=b.start;return true
 })
}
function placeBlock(tid,template,start){let p=proj();start=clampDate(p,start);if(tid===DENSITY)return editBlock(null,DENSITY,null,start);if(!typ(p,tid))return;let a=p.palette.find(x=>x.id===template)||p.palette[0];if(!a)return editBlock(null,tid,null,start);let b={id:uid(),type:tid,name:a.name,start,end:add(start,Math.min(a.duration-1,diff(start,p.end))),density:100,kind:a.kind||'steady',difficulty:a.difficulty||0,color:a.color,memo:'',days:defaultDays()};timelineChange(()=>{p.blocks.push(b);selectedBlock=b.id;selectedTrack=tid;cursorDate=start;picked=null});}
function missingReason(p,b,pass,start){
 let t=typ(p,b.type);if(!t||t.unitMissing)return '학습 단위 미설정';
 let n=planningVolume(b),method=lectureModeForBook(p,b,pass);
 if(start>p.end)return '남은 기간 없음';
 let dates=[];for(let d=start;d<=p.end;d=add(d,1))if(day(d).getDay()!==0&&active(p,t,d)?.density>0)dates.push(d);
 if(!dates.length)return '가이드라인 또는 배정 요일 부족';
 if(method==='lecture'&&!lectureAccess(b,n,p.end,method))return '예상 공개 강의 수 부족';
 if(!dates.some(d=>dayCapacity(p,d)+1e-7>=bookMinutesFor(t,b,method)))return '단위당 시간이 하루 학습 시간보다 큼';
 return pass>minRepeat(p,b)?'최소 목표 우선 배정 후 여유 부족':'다른 과제 우선순위 또는 잔여 학습 시간 부족'
}
function forecast(p){
 const live=S;let out;
 try{
  S=structuredClone(S);forecasting=true;annualForecasting=true;let q=S.projects.find(x=>x.id===p.id);q.archived=false;for(let e of q.mockPlan?.exams||[])if(!e.owned)e.excluded=true;
  let start=today()>q.start?today():q.start,rows=[],confirmed=q.books.filter(b=>b.status==='ready'&&planningVolume(b)>0&&!b.excluded),initial=new Map(confirmed.map(b=>[b.id,completed(b)])),pending=q.books.filter(b=>b.status!=='ready'&&!b.excluded).map(b=>({id:b.id,name:b.name,type:typ(q,b.type)?.name,date:bookReleaseDate(b),required:!!b.required,...referenceMinutes(q,b)}));
  let available=0;for(let d=start;d<=q.end;d=add(d,1))available+=dayCapacity(q,d);
  let committed=confirmed.reduce((a,b)=>a+remainingMinutes(q,b),0),missingUnits=confirmed.filter(b=>typ(q,b.type)?.unitMissing).length;
  if(start<=q.end)for(let w=week(start);w<=q.end;w=add(w,7)){
   let g=S.weeks[w],r,fixed=!!g?.goals?.some(x=>x.projectId===q.id);
   S.pending=S.pending.filter(x=>x.action!=='import');applyPending(w);
   if(fixed)r={ids:g.ids.filter(id=>S.tasks.some(t=>t.id===id&&t.project===q.id))};
   else if(g?.closed)r={ids:[]};else r=buildWeek(w,[q.id],start);
   let tasks=r.ids.map(id=>S.tasks.find(t=>t.id===id)).filter(t=>t&&!t.cancelled&&t.date>=start&&t.date<=q.end&&(t.mock||fixed||book(q,t.book)?.status==='ready'));
   rows.push({w,n:tasks.length,minutes:tasks.reduce((a,t)=>a+minutesFor(t),0),fixed,tasks:tasks.map(t=>{
    if(t.mock)return {date:t.date,text:taskText(q,t),name:t.mockName,typeName:'실전 모의고사',pass:t.pass,qty:1,unit:'회',minutes:0,su:null,mock:true,mockId:t.mockId,done:t.done,actualFixed:fixed};
    let b=book(q,t.book),type=typ(q,t.type);
    return {date:t.date,text:taskText(q,t),name:b?.name||'교재',typeName:type?.name||'학습',pass:t.pass,range:rangeText(q,t),qty:t.qty,unit:t.unitSnapshot||type?.unit||'',minutes:minutesFor(t),su:t.estimatedSU,review:!!t.review,lectureMode:lectureModeForTask(q,t),carried:!!t.carried,optional:t.pass>minRepeat(q,b),book:t.book,done:t.done,actualFixed:fixed,lecturePending:taskLecturePending(b,t)}
   })});
   tasks.forEach(t=>{if(!t.done){t.done=true;t.completedOn=t.date}})
  }
  let books=confirmed.map(b=>{let sets=rangesFor(b,x=>x.done),n=planningVolume(b),missing=sets.map((a,i)=>({pass:i+1,qty:Math.max(0,n-a.size),optional:i+1>minRepeat(q,b),})).filter(x=>x.qty>0).map(x=>({...x,reason:missingReason(q,b,x.pass,start)}));return {id:b.id,name:b.name,required:!!b.required,excluded:b.excluded,unit:typ(q,b.type)?.unit||'',volume:n,goal:target(q,b),minimum:minimumTarget(q,b),done:initial.get(b.id)||0,projected:sets.reduce((a,x)=>a+x.size,0),missing}});
  let last=rows.flatMap(r=>r.tasks).map(t=>t.date).sort().at(-1)||start,monthEnd=fmt(new Date(day(last).getFullYear(),day(last).getMonth()+1,0,12));
  out={start,rows,books,pending,available,committed,missingUnits,unregistered:[],detailEnd:monthEnd<q.end?monthEnd:q.end}
 }finally{S=live;forecasting=false;annualForecasting=false}return out
}
// Preview calendar ends at the last month with an assignment, but can be expanded.
let annualView=null;
function annualLimit(p,v){return v.full?p.end:v.f.detailEnd}
function toggleAnnualFull(){if(!annualView)return;annualView.full=!annualView.full;let p=proj(),last=annualLimit(p,annualView);if(annualView.day>last)annualView.day=last;render()}
function annualState(p,reset=false){
 let signature=JSON.stringify([today(),p,S.tasks.filter(t=>t.project===p.id),S.weeks,S.weekSettings,S.pending,S.studyCalendar,S.unitLibrary]);
 if(reset||annualView?.pid!==p.id||annualView.signature!==signature){
  let f=forecast(p),d=!reset&&annualView?.pid===p.id?annualView.day:f.start,byDay=new Map();
  for(let r of f.rows)for(let t of r.tasks){if(!byDay.has(t.date))byDay.set(t.date,[]);byDay.get(t.date).push(t)}
  annualView={pid:p.id,signature,f,byDay,full:!reset&&annualView?.pid===p.id&&!!annualView.full,day:d<f.start?f.start:d>p.end&&f.start<=p.end?p.end:d};if(annualView.day>annualLimit(p,annualView)&&f.start<=p.end)annualView.day=annualLimit(p,annualView);
 }
 return annualView
}
function changeAnnualDay(d){let p=proj();if(!p||!realDate(d))return;let v=annualState(p);if(v.f.start>p.end)return;v.day=d<v.f.start?v.f.start:d>annualLimit(p,v)?annualLimit(p,v):d;render()}
function stepAnnualWeek(n){if(annualView)changeAnnualDay(add(annualView.day,n*7))}
function shiftAnnualMonth(n){if(!annualView)return;let d=day(annualView.day);d.setDate(1);d.setMonth(d.getMonth()+n);changeAnnualDay(fmt(d))}
function refreshAnnual(){if(annualView)annualView.signature='';render()}
function annualDateBar(p,v){
 let selected=v.day,w=week(selected),d=day(selected),first=v.f.start,last=annualLimit(p,v),notBefore=x=>x<first,notAfter=x=>x>last,m0=new Date(d.getFullYear(),d.getMonth(),1,12),m1=new Date(d.getFullYear(),d.getMonth()+1,1,12),canPrev=fmt(m0)>first,canNext=fmt(m1)<=last,fx=v.f.rows.find(r=>r.w===w)?.fixed;
 return `<section class="date-panel"><div class="row month-nav"><button class="icon-btn" aria-label="이전 달" onclick="shiftAnnualMonth(-1)" ${canPrev?'':'disabled'}>${icon('back')}</button><b class="grow">${d.getFullYear()}년 ${d.getMonth()+1}월</b><button class="icon-btn" aria-label="다음 달" onclick="shiftAnnualMonth(1)" ${canNext?'':'disabled'}>›</button></div><div class="week-nav"><button class="icon-btn" aria-label="이전 주" onclick="stepAnnualWeek(-1)" ${w>first?'':'disabled'}>‹</button><div class="week-grid">${Array.from({length:7},(_,i)=>{let x=add(w,i),active=x===selected,mark=x===today(),disabled=notBefore(x)||notAfter(x);return `<button aria-pressed="${active}" class="day-tab ${active?'is-selected':''} ${mark?'is-today':''}" ${disabled?'disabled':''} onclick="changeAnnualDay('${x}')"><span>${weekdays[day(x).getDay()]}</span><b>${day(x).getDate()}</b>${mark?'<i></i>':''}</button>`}).join('')}</div><button class="icon-btn" aria-label="다음 주" onclick="stepAnnualWeek(1)" ${add(w,7)<=last?'':'disabled'}>›</button></div><div class="row date-controls"><button onclick="changeAnnualDay('${first}')">${first===today()?'오늘':'첫날'}</button><input aria-label="미리보기 날짜 직접 선택" type="date" min="${first}" max="${last}" value="${selected}" onchange="changeAnnualDay(this.value)"><span class="muted">${fx?'주간 확정':'예상 계획'}</span></div></section>`
}
function forecastTaskTags(t){return [t.optional?'추가 회독':'',t.carried?'이월':'',t.actualFixed?'실제 확정':t.estimated?'예상 분량':'',!t.actualFixed&&t.unowned?'미보유':'',t.lecturePending?(t.actualFixed?'공개 확인 필요':'공개 예정'):''].filter(Boolean)}
function forecastScheduleRow(t){
 if(t.mock)return '<div class="schedule-row forecast-row mock-row"><div class="time-cell">'+icon('clipboard')+'<span>시험</span></div><div class="task-detail"><b>'+esc(t.name)+'</b><span>실전 모의고사 · '+t.pass+'차 응시 '+(t.actualFixed?'· 실제 확정':'· 예상')+'</span></div></div>';
 let tags=forecastTaskTags(t);
 return `<div class="schedule-row forecast-row"><div class="time-cell"><strong>${numberText(t.minutes)}</strong><span>분</span></div><div class="task-detail"><b>${esc(t.name)}</b><span>${esc(t.typeName)} · ${t.pass}회독${lectureSuffix(t.lectureMode)} · ${esc(t.range)} (${t.qty}${esc(t.unit)})${t.review?' · 추가 복습':''}${t.su==null?'':' · '+numberText(t.su)+' SU'}</span>${tags.length?'<div class="forecast-tags">'+tags.map(x=>'<span class="carry-tag">'+esc(x)+'</span>').join('')+'</div>':''}</div></div>`
}
function showAnnualWeek(){
 let p=proj();if(!p)return;let v=annualState(p),w=week(v.day),r=v.f.rows.find(x=>x.w===w),tasks=r?.tasks||[];
 $('dlg').innerHTML='<h2>주간 목표 미리보기</h2><p class="muted">'+w+' ~ '+add(w,6)+' · '+tasks.length+'개 · '+durationText(r?.minutes||0)+'</p>'+Array.from({length:7},(_,i)=>{let d=add(w,i),ts=tasks.filter(t=>t.date===d);return ts.length?'<h3>'+d+'</h3>'+ts.map(forecastScheduleRow).join(''):''}).join('')+(tasks.length?'':'<p class="empty">배정된 과제 없음</p>')+'<div class="row" style="margin-top:15px"><button type="button" onclick="closeDialog()">닫기</button></div>';showDialog()
}
// Month list is a second, read-only presentation of the existing forecast cache.
function annualMonthData(p,v){
 let d=day(v.day),m0=fmt(new Date(d.getFullYear(),d.getMonth(),1,12)),m1=fmt(new Date(d.getFullYear(),d.getMonth()+1,1,12)),lastMonthDay=add(m1,-1);
 let first=v.f.start>m0?v.f.start:m0,limit=annualLimit(p,v),last=limit<lastMonthDay?limit:lastMonthDay,days=[];
 for(let x=first;x<=last;x=add(x,1)){
  let tasks=v.byDay.get(x)||[];
  days.push({date:x,tasks,minutes:tasks.reduce((a,t)=>a+t.minutes,0),su:tasks.reduce((a,t)=>a+(t.su||0),0),fixed:!!v.f.rows.find(r=>r.w===week(x))?.fixed});
 }
 return {label:d.getFullYear()+'년 '+(d.getMonth()+1)+'월',first,last,canPrev:m0>v.f.start,canNext:m1<=limit,days,n:days.reduce((a,x)=>a+x.tasks.length,0),minutes:days.reduce((a,x)=>a+x.minutes,0),su:days.reduce((a,x)=>a+x.su,0)};
}
function scrollAnnualSection(id){
 if(typeof window==='undefined')return;let el=$(id);if(!el?.getBoundingClientRect)return;
 let header=document.querySelector('header'),inset=header?.getBoundingClientRect().bottom||0;
 window.scrollTo({top:Math.max(0,window.scrollY+el.getBoundingClientRect().top-inset-12),behavior:'auto'});
 el.focus?.({preventScroll:true});
}
function browseAnnualMonth(n){
 shiftAnnualMonth(n);scrollAnnualSection('annualMonth');
}
function jumpAnnualDay(d){
 changeAnnualDay(d);scrollAnnualSection('annualDaily');
}
function monthlyForecastTask(t){
 if(t.mock)return '<div class="month-task"><div class="month-task-info"><b>'+esc(t.name)+'</b><span>실전 모의고사 · '+t.pass+'차 응시</span></div><span class="month-task-time">시험</span></div>';
 let tags=forecastTaskTags(t);
 return `<div class="month-task"><div class="month-task-info"><b>${esc(t.name)}</b><span>${esc(t.typeName)} · ${t.pass}회독${lectureSuffix(t.lectureMode)} · ${esc(t.range)} (${t.qty}${esc(t.unit)})${t.review?' · 추가 복습':''}${t.su==null?'':' · '+numberText(t.su)+' SU'}</span>${tags.length?'<div class="month-task-tags">'+tags.map(x=>'<span>'+esc(x)+'</span>').join('')+'</div>':''}</div><span class="month-task-time">${numberText(t.minutes)}분</span></div>`;
}
function annualMonthHTML(p,v){
 let m=annualMonthData(p,v);
 let rows=m.days.map(x=>{
  let d=day(x.date),selected=x.date===v.day,label=(d.getMonth()+1)+'월 '+d.getDate()+'일 '+weekdays[d.getDay()]+'요일';
  return `<div class="month-day${selected?' selected-month-day':''}" data-month-day="${x.date}"><div class="month-date"><button type="button" class="month-date-link" aria-label="${label} 일일 계획 보기" ${selected?'aria-current="date"':''} onclick="jumpAnnualDay('${x.date}')"><strong>${d.getDate()}</strong><span>${weekdays[d.getDay()]}</span></button></div><div class="month-day-main"><div class="month-day-summary"><span>${x.tasks.length}개 과제 · ${durationText(x.minutes)}${x.tasks.some(t=>t.mock)?' (시험 제외)':''}${x.su?' · '+numberText(x.su)+' SU':''}</span>${x.fixed?'<span class="month-fixed">주간 확정</span>':''}</div>${x.tasks.length?x.tasks.map(monthlyForecastTask).join(''):'<div class="month-no-tasks">배정된 과제 없음</div>'}</div></div>`;
 }).join('');
 return `<section id="annualMonth" class="annual-month" tabindex="-1" aria-label="월간 일정"><div class="month-list-heading"><h3>월간 일정</h3><div class="row month-nav month-list-nav"><button type="button" class="icon-btn" aria-label="월간 일정 이전 달" onclick="browseAnnualMonth(-1)" ${m.canPrev?'':'disabled'}>‹</button><b class="grow">${m.label}</b><button type="button" class="icon-btn" aria-label="월간 일정 다음 달" onclick="browseAnnualMonth(1)" ${m.canNext?'':'disabled'}>›</button></div><div class="month-list-summary"><span>${m.days.length}일 · ${m.n}개 과제${m.days.some(x=>x.tasks.some(t=>t.mock))?' · 시험 시간 제외':''}</span><strong>${durationText(m.minutes)}${m.su?' · '+numberText(m.su)+' SU':''}</strong></div></div><div class="month-day-list">${rows}</div><div class="month-list-footer"><button type="button" onclick="browseAnnualMonth(-1)" ${m.canPrev?'':'disabled'}>‹ 이전 달</button><button type="button" onclick="browseAnnualMonth(1)" ${m.canNext?'':'disabled'}>다음 달 ›</button></div></section>`;
}
function pendingTimeline(p,f){
 let dated=f.pending.filter(b=>b.date).sort((a,b)=>a.date.localeCompare(b.date)),undated=f.pending.filter(b=>!b.date),estimate=b=>b.minutes===null?'산정 기준 부족':durationText(b.minutes),total=f.pending.filter(b=>b.minutes!==null).reduce((a,b)=>a+b.minutes,0),unknown=f.pending.filter(b=>b.minutes===null).length,left=f.available-f.committed-total;
 let totalDays=Math.max(1,diff(f.start,p.end)+1),pct=d=>Math.max(0,Math.min(100,diff(f.start,d)/totalDays*100)),monthTicks=[];
 for(let d=fmt(new Date(day(f.start).getFullYear(),day(f.start).getMonth(),1,12));d<=p.end;){if(d>=f.start)monthTicks.push({d,label:(day(d).getMonth()+1)+'월'});let z=day(d);z.setMonth(z.getMonth()+1);d=fmt(z)}
 let startLabel=f.start.slice(5).replace('-','.'),endLabel=p.end.slice(5).replace('-','.');
 let rows=dated.map(b=>'<div class="future-row"><div class="future-name"><b>'+esc(b.name)+'</b><small class="muted">'+esc(b.date)+(b.required?' · 필수':'')+' · '+esc(estimate(b))+(b.count?' (기준 '+b.count+'권)':'')+'</small></div><div class="future-axis-row" aria-label="'+esc(b.date+'부터 프로그램 종료일까지')+'">'+(b.date>p.end?'<small class="muted">기간 이후 출시</small>':'<span class="future-arrow" style="left:'+pct(b.date)+'%" title="'+esc(b.date)+'"></span>')+'</div></div>').join('');
 let ticks=monthTicks.map(x=>'<span style="left:'+pct(x.d)+'%">'+esc(x.label)+'</span>').join('');
 return '<section class="future-preview"><h3>미출시 교재 · 시간 계획</h3><div class="metrics future-metrics"><div><span class="muted">확정 교재 최소 목표 잔여 시간</span><strong>'+durationText(f.committed)+'</strong></div><div><span class="muted">남은 전체 학습 가능 시간</span><strong>'+durationText(f.available)+'</strong></div></div><div class="capacity-bar" role="img" aria-label="현재 확정 교재 시간과 남은 시간"><span style="width:'+Math.min(100,f.available?f.committed/f.available*100:0)+'%"></span><i style="width:'+Math.min(Math.max(0,100-(f.available?f.committed/f.available*100:100)),f.available?total/f.available*100:0)+'%"></i></div><div class="row capacity-key"><span><i></i>확정 교재</span><span><i></i>미출시 추정</span></div><div class="metrics"><div><span class="muted">미출시 추정 필요 시간</span><strong>'+durationText(total)+'</strong></div><div><span class="muted">'+(left<0?'추정 부족 시간':'추정 여유 시간')+'</span><strong>'+durationText(Math.abs(left))+'</strong></div></div>'+ (f.missingUnits?'<p class="notice">학습 단위 미설정 확정 교재 '+f.missingUnits+'권은 시간 합계와 신규 배정에서 제외됩니다.</p>':'')+(unknown?'<p class="notice">'+unknown+'권은 동일 유형의 확정 교재가 없어 평균 산정 불가 · 위 추정에 미포함</p>':'')+'<p class="muted">오늘 이후의 일반 학습 시간(일요일·실전 모의고사 제외)과 확정 교재의 잔여 학습량을 비교합니다. 미출시 교재는 같은 유형의 계획 포함 확정 교재 1권당 최소 회독 학습 시간의 평균을 적용합니다. 주간 피드백으로 시간이 바뀌면 다시 계산됩니다.</p>'+(dated.length?'<h4>출시 예정일 확인</h4><div class="future-chart"><div class="future-row future-header"><div class="future-name"><small class="muted">교재 / 필요 시간</small></div><div class="future-axis"><span class="future-first">'+esc(startLabel)+'</span>'+ticks+'<span class="future-last">'+esc(endLabel)+'</span></div></div>'+rows+'</div><p class="muted">화살표는 출시 예정일부터 프로그램 종료일까지의 가능 기간입니다. 실제 배정 또는 완료 보장이 아니며 유형별 블록·요일·공개 상태에 따라 달라집니다.</p>':'')+(undated.length?'<h4>출시 일정 미확인</h4>'+undated.map(b=>'<div class="row future-undated"><span class="grow">'+esc(b.name)+(b.required?' · 필수':'')+'</span><b>'+esc(estimate(b))+'</b></div>').join(''):'')+(!f.pending.length?'<p class="muted">대기 중인 미출시 교재가 없습니다.</p>':'')+'</section>'
}
function annualHTML(p,reset=false){
 let v=annualState(p,reset),f=v.f,n=f.rows.reduce((a,r)=>a+r.n,0),min=f.rows.reduce((a,r)=>a+r.minutes,0),tasks=v.byDay.get(v.day)||[],pt=tasks.reduce((a,t)=>a+t.minutes,0),su=tasks.reduce((a,t)=>a+(t.su||0),0),missing=f.books.filter(b=>!b.excluded&&b.missing.length);
 let mockN=f.rows.reduce((a,r)=>a+r.tasks.filter(t=>t.mock).length,0),optionalMinutes=f.rows.reduce((a,r)=>a+r.tasks.filter(t=>t.optional).reduce((z,t)=>z+t.minutes,0),0);
 let summary='<section><div class="row heading"><h3 class="grow">'+esc(p.name)+'</h3>'+ib('redo','다시 계산','refreshAnnual()')+'</div><p class="muted">'+f.start+' ~ '+p.end+' · 현재 등록 정보 기준 · 예상 완료 가정</p><div class="metrics"><div><span class="muted">예정 과제</span><strong>'+n+'</strong></div><div><span class="muted">최소 목표 배정 시간</span><strong>'+durationText(min-optionalMinutes)+'</strong></div></div><p class="muted">추가 회독 배정 '+durationText(optionalMinutes)+' · 전체 예상 '+durationText(min)+'</p>'+(mockN?'<p class="muted">실전 모의고사 '+mockN+'회 · 예상 시간에서 제외</p>':'')+'<p class="muted">출시 및 확정량이 입력된 교재만 과제로 배정합니다. 미공개 강의는 미리보기에서만 예상 공개 속도를 적용합니다. 실제 기록과 확정 목표는 변경하지 않습니다.</p>'+(missing.length?'<div class="notice"><b>기간 내 미배정 학습량</b>'+missing.map(b=>'<div class="unassigned-row"><b>'+esc(b.name)+(b.required?' · 필수':'')+'</b><div>'+b.missing.map(x=>'<span>'+x.pass+'회독 · '+numberText(x.qty)+' '+esc(b.unit)+(x.optional?' · 추가 목표':' · 최소 목표')+'<small class="muted"> '+esc(x.reason)+'</small></span>').join('')+'</div></div>').join('')+'<small>최소 목표의 미배정량은 조정이 필요할 수 있습니다. 추가 목표 미배정은 최소 목표 부족과 구분합니다. 표시된 원인은 현재 조건에 따른 추정입니다.</small></div>':'<p class="muted">확정 교재 미배정량 없음</p>')+'</section>';
 let future=pendingTimeline(p,f);
 if(f.start>p.end)return summary+future+'<section class="empty">남은 계획 기간이 없습니다.</section>';
 return summary+future+'<div class="row annual-range"><span class="grow muted">상세 일정: '+f.start+' ~ '+annualLimit(p,v)+'</span>'+(f.detailEnd<p.end?btn(v.full?'배정된 달까지만':'전체 기간 보기','toggleAnnualFull()'):'')+'</div>'+annualDateBar(p,v)+'<section id="annualDaily" tabindex="-1" aria-label="일일 계획" class="schedule-subject subject-section" style="--subject:'+safeColor(p.color)+'"><div class="schedule-heading"><h3 class="grow">'+esc(p.name)+'</h3><button class="week-link" onclick="showAnnualWeek()">주간 목표 '+icon('back')+'</button></div><div class="subject-meta">'+durationText(pt)+(tasks.some(t=>t.mock)?' (시험 제외)':'')+' · '+tasks.length+'개 과제'+(su?' · '+numberText(su)+' SU':'')+'</div>'+(tasks.map(forecastScheduleRow).join('')||'<p class="empty">배정된 과제 없음</p>')+'</section>'+annualMonthHTML(p,v)
}
function manualHTML(){let topics=[
 ['회독 범위','교재는 최소 1회독, 강의가 있는 단위는 최소 2회독입니다. 최대 회독 수까지 추가 수행할 수 있으며 최소 회독이 우선입니다. 미출시 교재의 추정 시간과 최소 필요 시간은 최소 회독 기준입니다. 강의가 있는 교재는 첫 회독부터 학습 방식을 선택할 수 있습니다.'],
 ['일일 피드백과 이월','학습일은 오전 5시에 변경됩니다. 미기록 과제는 자동 미완료로 분류하되 체크한 완료 상태는 보존합니다. 앱 실행 중 또는 다시 열 때 자동 마감 및 앱 내 알림을 처리합니다. 알림에서 지난 날짜의 상세 피드백을 보완하세요. 이미 마감된 주간의 달성률은 변경하지 않습니다. 정규 과제를 모두 완료한 날에는 이월 과제를 선택적으로 추가할 수 있습니다. 메모는 이월 과제에 표시됩니다.'],
 ['교재 관리 편의 기능','교재 검색, 출시 상태 필터, 모두 펼치기·접기, 시리즈 일괄 설정을 이용할 수 있습니다. 일괄 설정은 출시 교재의 최대 회독이나 미출시 교재의 일정 등을 한꺼번에 지정합니다. 연간 미리보기는 최소 목표와 추가 목표의 미배정량 및 추정 원인을 구분해 표시합니다.'],
 ['학습 단위 라이브러리','백업 / 설정에서 공통 학습 단위와 단위당 기본 시간을 등록합니다. 강의 존재 여부를 설정하면 강의+교재와 교재만 학습하는 시간을 분리할 수 있습니다. 연결된 단위 삭제 시 교재와 기록은 유지하고 연결만 해제하며 새 배정을 보류합니다. 교재 유형 설정에서 다시 연결할 수 있습니다. 주간 피드백은 교재별 시간만 보정하며 라이브러리를 변경하지 않습니다.'],
 ['AI 도우미','상단 AI 아이콘에서 프로그램을 선택하고 이미지 및 요청을 전달합니다. 서버가 제안한 조작을 검토하고 필요한 항목만 적용합니다. 실제 계획은 앱의 기존 배정 규칙에 따라 계산하며 API 미연결 상태에서도 기존 기능을 사용할 수 있습니다.'],
 ['처음 시작하기','프로그램 관리에서 유닛을 만들고 공통 시작일·종료일을 설정합니다. 과목의 프로그램을 추가하거나 기존 프로그램을 유닛에 이동할 수 있습니다. 시작일 전에는 비활성 상태이며 일일 목표에는 등장하지 않습니다. 종료일은 유닛 기준이며, 특정 유형을 먼저 끝내려면 가이드라인 구간을 줄입니다.'],
 ['교재와 강좌 등록','프로그램에서 교재 추가에서 명칭·유형·학습 단위·권수·필수 여부·출시 상태를 입력합니다. 출시 교재는 확정 분량과 회독을, 미출시 교재는 일정이 확인된 경우 예정일만 등록합니다. 시리즈 수정은 공통 정보, 권별 정보는 개별 분량·출시 상태·회독·단원·공개 강의를 관리합니다. 가이드라인의 개별 블록에서 배정 요일을 지정합니다. 시리즈 내 권별 정보에서 각 이름도 변경할 수 있습니다. 한 번의 회독은 학습과 복습을 포함하며, 자체 복습은 별도 과제로 생성하지 않습니다. 강좌는 회독마다 수강+교재 또는 교재만을 선택합니다. 권별 정보에서는 실제 공개된 연속 강의 수를 입력하고, 예상 공개 속도(기본 주 3강)는 미리보기에서만 사용합니다.'],
 ['가이드라인과 학습 시간','정규 블록은 해당 유형을 배정하는 기간과 요일, 집중 블록은 해당 유형 우선 배정입니다. 같은 과제를 중복 배정하지 않습니다. 빈 기간은 과제를 배정하지 않습니다. 블록을 누르면 선택, 길게 누르면 수정·복사·삭제; 양끝을 끌어 기간 조절. 밀도 트랙은 1·2·3단계 중 선택하며 비어 있으면 1단계입니다. 프로그램 설정에서 각 단계의 일반일 최대 시간과 휴일 추가 시간을 등록합니다. 예: 60/90/120분, 추가 30분이면 2단계 공휴일은 120분입니다.'],
 ['학습 달력','공휴일은 평일을 눌러 지정합니다. 방학은 기간 지정으로 여러 평일을 설정합니다. 주말은 추가 시간 미적용, 토요일 일반 학습, 일요일 보충 학습입니다.'],
 ['일일 목표와 연간 미리보기','일일 및 상세 연간 미리보기는 출시·확정량·강의 공개·요일·블록을 확인합니다. 미출시 교재는 동일 유형 확정 교재의 평균 필요 시간으로 별도 표시합니다. 일정이 확인된 교재는 출시일부터 종료일까지 화살표로 표시합니다. 필수 교재는 기간에 맞게 분산하고 추가 교재는 남는 시간에 배정합니다. 배정 가능한 최소 목표를 우선하고 그 안에서는 신규 학습을 후속 회독보다 우선합니다. 추가 회독은 남은 시간에 배정합니다. 교재 목록이나 시간을 수정하면 다시 계산할 수 있으며 확정 주간의 목표와 실제 기록에는 영향을 주지 않습니다. 달성 기록은 완료 체크와 실제 소요 시간 또는 체감 응답으로 남깁니다. 일일 피드백 완료 표시는 모든 과제의 피드백 입력 여부를 표시합니다. 모의고사는 응시 완료 또는 미응시 피드백을 기준으로 합니다.'],
 ['주간 피드백','학습일은 현지 오전 5시에 바뀝니다. 일요일에는 지난 일요일 확정한 이번 주 목표를 기준으로 달성률을 마감합니다. 마감 뒤 이월 완료로 지난 주 달성률은 바뀌지 않습니다. 개별 교재의 단위 시간을 완료 기록으로 보정하고, 단계별 기본 학습 시간을 전부 배정에 활용합니다. 주간 가용 시간은 따로 지정하지 않습니다. 이미 목표가 있는 프로그램은 고정하고, 목표가 없는 프로그램만 추가로 확정할 수 있습니다. 체감 부담 설문은 월간 SU 계수 보정에 활용합니다. 실제 기록이 부족하면 보정을 하지 않습니다.'],
 ['월간 피드백','교재 반입·배제를 결정하고 프로그램별 1~3단계 기본 시간 및 휴일 추가 시간을 검토합니다. 월간 마감에서 필요한 값만 수정합니다. SU 계수는 일관된 체감 부담 및 달성률을 바탕으로 최대 한 단계 보정합니다. 확정 과제와 기록은 유지하며 이후 미확정 배정에 반영됩니다.'],
 ['SU와 직접 배정','단일 학습 단위는 직접 배정. 여러 학습 단위에서 SU 표시 여부를 선택할 수 있습니다. 1 SU는 보통 부담 10분입니다. 예상 시간 = 단위 시간 × 분량, SU = 예상 시간 ÷ 10 × 부담 계수. 시간만 배정 상한으로 사용하며 SU는 부담 지표입니다. 자세한 예시는 설정의 SU와 학습 시간에서 확인하세요.'],
 ['실전 모의고사','프로그램의 실전 모의고사에서 운영 기간과 시험지명·시즌·회분 수·보유·출시일·마감일을 등록합니다. 토요일과 일요일 각 1회, 미응시·가까운 마감 우선, 모두 응시하면 순환합니다. 시간과 SU는 산정하지 않습니다. 미보유 시험지는 출시 예정일 이후 미리보기에서만 반영됩니다. 월간 미리보기에는 각 주말 시험지 목록이 표시됩니다. 완료 후 점수를 입력할 수 있습니다. 시험지 목록의 원형 표시에서 계획 외 응시를 직접 기록할 수 있으며, 다음 미확정 배정부터 순환 횟수에 반영합니다.'],
 ['개인 문구와 알림','일요일 주간 피드백 아래에서 문구를 선택적으로 작성합니다. 첫 문구는 바로 표시하고, 이후 작성 순서대로 매주 월요일 오전 5시에 한 문구를 순환 표시합니다. 알림 센터는 피드백과 교재·모의고사 예정 출시일 전날 알림을 제공합니다. 앱을 실행할 때 확인하며 백그라운드 푸시가 아닙니다.'],
 ['백업, 시범 운영, AI','설정에서 JSON 백업을 저장한 뒤 업데이트하세요. 시범 운영은 별도 저장 공간과 가상 날짜를 사용하므로 실제 데이터를 변경하지 않습니다. AI는 별도 HTTPS 서버와 개인 접속 토큰을 연결한 경우에만 사용됩니다. 커리큘럼 이미지를 전송해 출시 일정을 분석한 뒤 직접 확인하여 등록합니다. 실시간 출시 확인이나 자동 구매는 하지 않습니다. 홈 화면 아이콘 변경은 설정에서 이미지 파일 내보내기 후 직접 적용합니다.']
 ];return '<h2>앱 사용 설명서</h2><section class="manual-intro"><h3>학습 계획 v0.9.2</h3><p>교재 등록 → 가이드라인 → 계획 확인 → 주간·월간 피드백</p></section>'+topics.map(([title,body])=>'<section class="manual-section"><details><summary>'+esc(title)+'</summary><p>'+esc(body)+'</p></details></section>').join('')}
function quoteHTML(){let w=week(today()),sorted=[...S.quotes].sort((a,b)=>a.date.localeCompare(b.date));if(!sorted.length)return '';let origin=add(week(sorted[0].date),7),cursor=-1,item=w<origin&&sorted[0].date<=today()?sorted[0]:null;for(let d=origin;d<=w;d=add(d,7)){let eligible=sorted.filter(q=>q.date<d);if(!eligible.length)continue;cursor=(cursor+1)%eligible.length;item=eligible[cursor]}return item?'<div class="quote"><span>'+esc(item.text)+'</span><small>'+esc(item.date)+'</small></div>':''}

function quoteEditor(){return '<section><h3>이번 주의 문구</h3>'+(day(today()).getDay()===0&&week(date)===week(today())?'<label>기록할 문구 (선택)<textarea id="quoteInput" maxlength="300" rows="2"></textarea></label>'+btn('문구 저장','saveQuote()','primary'):'<p class="muted">일요일 주간 피드백에서 선택적으로 기록합니다. 첫 문구는 바로 표시되고, 새 문구는 다음 주부터 순환에 포함됩니다.</p>')+'</section>'}
function saveQuote(){let text=val('quoteInput').trim();if(!text)return;S.quotes.push({id:uid(),date:today(),text});save();render()}
function deleteQuote(id){if(confirm('문구를 삭제할까요?')){S.quotes=S.quotes.filter(q=>q.id!==id);save();render()}}
function extraSettings(){let api=S.settings.api;return '<section><h3>개인 문구</h3>'+S.quotes.map(q=>'<div class="row record-line"><div class="grow">'+esc(q.text)+'<small class="muted"> · '+q.date+'</small></div>'+iconButton('trash',"deleteQuote('"+q.id+"')",'삭제')+'</div>').join('')+'<p class="muted">작성일 순서로 매주 월요일 오전 5시에 한 문구씩 순환합니다. 기기에 저장하며 JSON 백업에 포함됩니다.</p></section><section><h3>AI 연동 (선택)</h3><p class="muted">별도 HTTPS 서버의 API 주소를 설정하세요. 기본값은 미연결입니다. API 키는 서버에만 저장하고 이 화면에는 입력하지 않습니다.</p>'+field('연동 서버 URL','apiUrl',api.url,'url')+field('개인 접속 토큰 (발급한 APP_TOKEN, OpenAI 키 아님)','apiToken','','password','autocomplete="off"')+'<p class="muted">'+(getApiToken()?'접속 토큰 저장됨 · 빈칸이면 유지':'접속 토큰 미설정')+'</p>'+btn('토큰 지우기','clearApiToken()')+'<label class="choice"><input type="checkbox" id="apiEnabled" '+(api.enabled?'checked':'')+'> AI 사용</label><div class="row">'+btn('설정 저장','saveApi()','primary')+btn('연결 확인','checkApi()')+'</div><p id="apiResult" class="muted"></p></section><section><h3>아이콘 개인 설정</h3><label>정사각형 이미지 (아이콘 파일 내보내기)<input type="file" accept="image/*" onchange="exportIcon(event)"></label><p class="muted">홈 화면 아이콘을 자동 변경할 수 없습니다. 이미지 파일을 내려받은 뒤 단축어 또는 GitHub 아이콘 파일을 변경하세요.</p></section>'}
function saveApi(){if(simDate)return alert('실제 모드에서 AI 연결을 설정하세요.');let u=val('apiUrl').trim();if(u){try{let x=new URL(u);if(x.protocol!=='https:'||x.username||x.password||x.search||x.hash)throw Error()}catch{return alert('HTTPS 서버 주소만 허용됩니다.')}}if($('apiEnabled').checked&&!u)return alert('서버 주소를 입력하세요.');if($('apiToken').value.trim()&&!setApiToken($('apiToken').value.trim(),u.replace(/\/$/,'')))return;S.settings.api={url:u.replace(/\/$/,''),enabled:$('apiEnabled').checked};save();render()}
async function checkApi(){let api=S.settings.api;if(!api.enabled||!api.url)return alert('연결 설정을 먼저 저장하세요.');let el=$('apiResult');el.textContent='연결 확인 중…';try{let r=await fetch(api.url+'/health',{method:'GET',headers:apiHeaders(),cache:'no-store',credentials:'omit'});if(!r.ok)throw Error('HTTP '+r.status);let result=await r.json();if(result.ok!==true)throw Error('응답 형식 오류');el.textContent='서버 연결 확인 완료 (AI 모델 사용 여부는 별도 확인)'}catch(e){el.textContent='연결 실패: '+e.message}}
async function requestAI(p){if(simDate)return alert('시범 운영 중에는 AI 요청을 하지 않습니다.');let api=S.settings.api;if(!api.enabled||!api.url)return alert('백업 / 설정에서 연동 서버를 설정하세요.');if(!confirm('교재 정보, 가이드라인 및 AI 공유를 허용한 노트를 설정된 서버에 전송할까요?'))return;let payload={version:'0.5.0',project:{name:p.name,start:p.start,end:p.end,types:p.types,books:p.books,blocks:p.blocks,notes:p.notes.filter(n=>n.ai).map(n=>({title:n.title,text:n.text}))}};try{let r=await fetch(api.url+'/analyze',{method:'POST',headers:apiHeaders(),credentials:'omit',body:JSON.stringify(payload)});if(!r.ok)throw Error('HTTP '+r.status);let x=await r.json();if(typeof x.analysis!=='string')throw Error('응답 형식 오류');$('dlg').innerHTML='<h2>AI 검토</h2><p style="white-space:pre-wrap">'+esc(x.analysis)+'</p>'+btn('닫기','closeDialog()');showDialog()}catch(e){alert('AI 요청 실패: '+e.message)}}
function exportIcon(e){let file=e.target.files?.[0];if(!file)return;let im=new Image(),url=URL.createObjectURL(file);im.onload=()=>{URL.revokeObjectURL(url);let c=document.createElement('canvas');c.width=c.height=512;let size=Math.min(im.width,im.height);c.getContext('2d').drawImage(im,(im.width-size)/2,(im.height-size)/2,size,size,0,0,512,512);c.toBlob(blob=>{if(!blob)return;let a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='icon512.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)},'image/png')};im.onerror=()=>{URL.revokeObjectURL(url);alert('이미지를 읽지 못했습니다.')};im.src=url}

// v0.6.0: estimated/confirmed volumes, series, release reminders, curriculum import.
Object.assign(paths,{bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m3 18 6-6 4 4 3-3 5 5"/>'});
const releaseOptions=[['unknown','미정'],['exact','정확한 날짜'],['month','월 / 범위 / 상·중·하순']];
function realDate(d){return /^\d{4}-\d{2}-\d{2}$/.test(d||'')&&!isNaN(+day(d))&&fmt(day(d))===d}
function releaseStart(b){return realDate(b.releaseDate)?b.releaseDate:''}
function releaseLabel(b){return b.releaseKind==='exact'&&releaseStart(b)?b.releaseDate:b.releaseKind==='month'?(b.releaseLabel||'대략 '+b.releaseDate):'미정'}
function remindOn(b){let start=releaseStart(b);return realDate(b.remindDate)?b.remindDate:start&&['exact','month'].includes(b.releaseKind)?add(start,-1):''}
function releaseFields(b){return field('출시 예정일 (선택)','brDate',bookReleaseDate(b||{}),'date')+'<small class="muted">월만 아는 경우 해당 월의 1일을 입력하세요. 출시 예정일 전에는 미리보기에서도 배정하지 않습니다. 하루 전 앱 내부 알림을 제공합니다.</small>'}
function readRelease(b){let d=val('brDate');if(d&&!realDate(d))return alert('출시 예정일을 확인하세요.'),null;return {releaseKind:d?'exact':'unknown',releaseDate:d,releaseLabel:'',remindDate:'',available:d}}
function moveUnit(id){let p=S.projects.find(p=>p.id===id);if(!p)return;modal('유닛 이동 · '+p.name,sel('이동할 유닛','mu',[['','독립 프로그램'],...S.groups.map(g=>[g.id,g.name])],p.groupId||'')+'<p class="muted">유닛에 편입하면 기간이 일치합니다. 독립 프로그램으로 이동할 때는 현재 기간을 유지합니다.</p>',()=>{let g=S.groups.find(g=>g.id===val('mu'));if(g&&(p.start!==g.start||p.end!==g.end)){if(!dateAllowed(p,g.start,g.end))return alert('배정 기록을 포함할 수 없는 기간입니다.'),false;if(p.blocks.length&&!confirm('가이드라인을 새 시작일로 이동하고 범위 밖을 자를까요?'))return false;resizeProject(p,g.start,g.end)}p.groupId=g?.id||'';return true})}
// v0.7.2 — catalog presentation and ordering. Order is independent of
// identities, series numbers and already-confirmed plan snapshots.
function catalogGroups(p,tid){
 const groups=[],byId=new Map();
 for(const b of p.books.filter(b=>b.type===tid)){
  if(!b.seriesId){groups.push({kind:'book',id:b.id,books:[b]});continue}
  if(!byId.has(b.seriesId)){let g={kind:'series',id:b.seriesId,books:[]};byId.set(b.seriesId,g);groups.push(g)}
  byId.get(b.seriesId).books.push(b);
 }
 if(!p.catalogBookOrder?.includes(tid))for(const g of groups)if(g.kind==='series')g.books.sort((a,b)=>(a.seriesNo||0)-(b.seriesNo||0));
 return groups;
}
function catalogScope(tid,seriesId=''){return seriesId?'vol:'+tid+':'+seriesId:'books:'+tid}
function orderInfo(p,kind,id){
 if(kind==='type')return p.types.some(t=>t.id===id)?{pid:p.id,kind,id,scope:'types'}:null;
 if(kind==='series'){let b=p.books.find(b=>b.seriesId===id);return b?{pid:p.id,kind,id,scope:catalogScope(b.type)}:null}
 let b=p.books.find(b=>b.id===id);return kind==='book'&&b?{pid:p.id,kind,id,scope:catalogScope(b.type,b.seriesId)}:null;
}
function orderAttrs(p,kind,id){let o=orderInfo(p,kind,id);return o?'data-order-kind="'+esc(kind)+'" data-order-id="'+esc(id)+'" data-order-pid="'+esc(p.id)+'" data-order-scope="'+esc(o.scope)+'"':''}
function catalogDescriptor(el){if(!el)return null;let d=el.dataset;return {pid:d.orderPid,kind:d.orderKind,id:d.orderId,scope:d.orderScope}}
function catalogDrop(src,hit,y){
 let node=hit?.closest('[data-order-kind]');
 while(node){let to=catalogDescriptor(node);if(to.pid===src.pid&&to.scope===src.scope){
  if(to.id===src.id&&to.kind===src.kind)return null;
  let header=node.querySelector(':scope > [data-order-header]')||node,r=header.getBoundingClientRect();
  return {node,order:to,after:y>r.top+r.height/2};
 }node=node.parentElement?.closest('[data-order-kind]')}
 return null;
}
function catalogPeers(p,src){
 if(src.kind==='type')return p.types.map(t=>({kind:'type',id:t.id}));
 const b=src.kind==='series'?p.books.find(b=>b.seriesId===src.id):book(p,src.id);
 if(!b)return [];
 return src.kind==='book'&&b.seriesId?catalogGroups(p,b.type).find(g=>g.kind==='series'&&g.id===b.seriesId).books.map(x=>({kind:'book',id:x.id})):catalogGroups(p,b.type);
}
function moveItem(list,i,j,after){let copy=list.slice(),[item]=copy.splice(i,1);copy.splice(j-(i<j?1:0)+(after?1:0),0,item);return copy}
function reorderCatalog(p,src,dst,after){
 let a=orderInfo(p,src.kind,src.id),b=orderInfo(p,dst.kind,dst.id);
 if(!a||!b||src.pid!==p.id||dst.pid!==p.id||a.scope!==b.scope||src.scope!==a.scope||dst.scope!==b.scope)return false;
 let peers=catalogPeers(p,a),i=peers.findIndex(x=>x.kind===a.kind&&x.id===a.id),j=peers.findIndex(x=>x.kind===b.kind&&x.id===b.id);
 if(i<0||j<0||i===j)return false;
 let moved=moveItem(peers,i,j,after);if(moved.every((x,k)=>x===peers[k]))return false;
 if(a.kind==='type'){p.types=moved.map(x=>typ(p,x.id));p.catalogTypeOrder=true;return true}
 let first=a.kind==='series'?p.books.find(b=>b.seriesId===a.id):book(p,a.id),tid=first.type,groups=catalogGroups(p,tid);
 if(a.kind==='book'&&first.seriesId){let group=groups.find(g=>g.kind==='series'&&g.id===first.seriesId);group.books=moved.map(x=>book(p,x.id))}
 else groups=moved;
 let ordered=groups.flatMap(g=>g.books),k=0;
 p.books=p.books.map(b=>b.type===tid?ordered[k++]:b);
 p.catalogBookOrder=[...new Set([...(p.catalogBookOrder||[]),tid])];
 return true;
}
function commitCatalog(src,dst,after){
 let p=S.projects.find(p=>p.id===src.pid);
 if(p&&reorderCatalog(p,src,dst,after)){if(page==='books')bookSort='original';save();render();toast('순서를 저장했습니다.');return true}return false;
}
function moveCatalog(pid,kind,id,step){
 let p=S.projects.find(x=>x.id===pid),src=p&&orderInfo(p,kind,id);if(!src)return;
 let peers=catalogPeers(p,src),i=peers.findIndex(x=>x.kind===kind&&x.id===id),target=peers[i+step];
 if(target)commitCatalog(src,orderInfo(p,target.kind,target.id),step>0);
}
function foldKey(p,kind,id){return p.id+':'+kind+':'+id}
function foldOpen(p,kind,id){return (S.bookOpen||[]).includes(foldKey(p,kind,id))}
function toggleBookFold(event,summary){
 event.preventDefault();let el=summary.parentElement,key=el.dataset.fold;
 el.open=!el.open;
 let keys=new Set(S.bookOpen||[]);if(el.open)keys.add(key);else keys.delete(key);
 S.bookOpen=[...keys];save();
}
function foldSummary(p,kind,id,content){return '<summary data-order-header class="catalog-handle catalog-summary" '+objAttrs(kind,id,p.id)+' onclick="toggleBookFold(event,this)">'+content+'</summary>'}
let catalogFilter='all';
function catalogStatus(b){return b.excluded?'excluded':b.status==='ready'?'ready':bookReleaseDate(b)?'dated':'unknown'}
function catalogControls(){return '<div class="row filter-row catalog-controls">'+searchBox('교재 검색')+'<select aria-label="출시 상태" onchange="catalogFilter=this.value;applyFilter()">'+[['all','전체'],['ready','출시'],['dated','출시 예정'],['unknown','일정 미확인'],['excluded','배제']].map(([k,v])=>'<option value="'+k+'" '+(catalogFilter===k?'selected':'')+'>'+v+'</option>').join('')+'</select></div><div class="row catalog-controls">'+btn('모두 펼치기','foldCatalog(true)')+btn('모두 접기','foldCatalog(false)')+'</div>'}
function foldCatalog(open){let p=proj();if(!p)return;let keys=p.books.flatMap(b=>[foldKey(p,'book',b.id),...(b.seriesId?[foldKey(p,'series',b.seriesId)]:[])]);let set=new Set(S.bookOpen);for(let k of keys)open?set.add(k):set.delete(k);S.bookOpen=[...set];save();render()}
function editSeriesBulk(id){
 let p=proj(),bs=p.books.filter(b=>b.seriesId===id);if(!bs.length)return;
 modal('권별 정보 일괄 수정', '<p class="muted">출시 교재의 최대 회독 수와 미출시 교재의 예정일을 한 화면에서 수정합니다. 출시 전환과 확정량, 강의 방식은 권별 정보에서 관리합니다.</p>'+bs.map((b,i)=>'<fieldset><legend>'+esc(b.name)+'</legend>'+(b.status==='ready'?field('최대 회독 수 (최소 '+minRepeat(p,b)+')','bulk'+i,maxRepeat(p,b),'number','min="'+minRepeat(p,b)+'" max="100" required'):field('출시 예정일 (미확인 시 비움)','bulk'+i,bookReleaseDate(b),'date'))+'</fieldset>').join(''),()=>{
  let vals=bs.map((b,i)=>val('bulk'+i));for(let [i,b] of bs.entries()){let v=vals[i];if(b.status==='ready'){let n=Number(v);if(!positiveBookNumber(n,100)||n<minRepeat(p,b)||S.tasks.some(t=>t.book===b.id&&!t.cancelled&&t.pass>n))return alert(b.name+': 기존 회독 기록 또는 최소 회독 수와 충돌합니다.'),false}else if(v&&!realDate(v))return alert('날짜를 확인하세요.'),false}
  for(let [i,b] of bs.entries()){let v=vals[i];if(b.status==='ready'){b.repeat=Number(v);if(hasLecture(typ(p,b.type)))b.lectureModes=lectureModes(b,b.repeat)}else Object.assign(b,{available:v,releaseDate:v,releaseKind:v?'exact':'unknown',releaseLabel:'',remindDate:''})}return true
 })
}
function catalogTypeHTML(p,t,sort='original'){return '<div class="catalog-type" '+orderAttrs(p,'type',t.id)+'>'+typeSettingsHeader(t,p)+seriesHTML(p,t,sort)+'</div>'}
function referenceMinutes(p,b){
 let samples=p.books.filter(x=>x.type===b.type&&x.id!==b.id&&!x.excluded&&x.status==='ready'&&planningVolume(x)>0).map(x=>bookTimeEstimate(p,x)).filter(x=>x>0);
 return {minutes:samples.length?samples.reduce((a,x)=>a+x,0)/samples.length:null,count:samples.length}
}
function bookCard060(p,t,b){
 let released=b.status==='ready',est=referenceMinutes(p,b),sub=b.seriesId?'':ib('edit','수정',"editBook('"+b.id+"')");
 return '<details class="book-fold" data-fold="'+esc(foldKey(p,'book',b.id))+'" '+orderAttrs(p,'book',b.id)+' '+(foldOpen(p,'book',b.id)?'open':'')+' data-book-status="'+catalogStatus(b)+'" data-filter="'+esc(b.name+' '+t.name+' '+ownershipText(b))+'">'+foldSummary(p,'book',b.id,ownershipIcon(b)+'<span class="catalog-name">'+esc(b.name)+'</span><small class="catalog-status">'+esc(ownershipText(b)+(b.required?' · 필수':'')+(b.excluded?' · 배제':''))+'</small>')+'<div class="book-object book-fold-body"><div class="row book-actions"><span class="grow"></span>'+sub+btn('권별 정보',"editBookDetails('"+b.id+"')")+'</div>'+(released?'<p class="muted">'+(minRepeat(p,b)+'~'+maxRepeat(p,b))+'회독'+(p.curriculum?' · '+(b.stage||1)+'단계':'')+'</p>'+lectureSummary(b,t)+(hasLecture(t)?'<p class="muted">'+esc(lectureAccessSummary(b))+'</p>':'')+'<div class="book-amounts"><span>확정 <b>'+(b.volume||'—')+'</b> '+esc(t.unit)+'</span><span>최소 필요 시간 <b>'+(t.unitMissing?'단위 재설정 필요':durationText(bookTimeEstimate(p,b)))+'</b></span></div>'+bookTimeHTML(t,b)+'<small class="muted">완료 '+completed(b)+' / 최소 '+minimumTarget(p,b)+' / 최대 '+target(p,b)+(b.volume?'':' · 확정량 입력 필요')+'</small>':'<p class="muted">'+(bookReleaseDate(b)?'출시 예정 '+esc(bookReleaseDate(b)):'출시 일정 미확인')+'</p><p>추정 필요 시간 <b>'+(est.minutes===null?'산정 기준 부족':durationText(est.minutes))+'</b></p><small class="muted">'+(est.count?'동일 유형 확정 교재 '+est.count+'권의 평균':'확정 교재 등록 후 계산')+' · 대기 중</small>')+'</div></details>';
}
function seriesHTML(p,t,sort='original'){let groups=catalogGroups(p,t.id);if(sort==='name')groups.sort((a,b)=>(a.books[0].seriesName||a.books[0].name).localeCompare(b.books[0].seriesName||b.books[0].name,'ko'));if(sort==='priority')groups.sort((a,b)=>Number(b.books.some(x=>x.required))-Number(a.books.some(x=>x.required)));return groups.map(g=>{
 if(g.kind==='book')return bookCard060(p,t,g.books[0]);let bs=g.books,b=bs[0],released=bs.filter(x=>x.status==='ready').length;
 return '<details class="series catalog-series" data-fold="'+esc(foldKey(p,'series',g.id))+'" '+orderAttrs(p,'series',g.id)+' '+(foldOpen(p,'series',g.id)?'open':'')+' data-filter="'+esc(t.name+' '+bs.map(x=>x.name+' '+ownershipText(x)).join(' '))+'">'+foldSummary(p,'series',g.id,ownershipIcon({status:released===bs.length?'ready':'planned'})+'<span class="catalog-name">'+esc(b.seriesName||b.name)+' · '+bs.length+'권</span><small class="catalog-status">출시 '+released+' / '+bs.length+'권'+(bs.some(x=>x.required)?' · 필수':'')+'</small>')+'<div class="series-body"><div class="row heading"><span class="grow muted">시리즈 공통 정보</span>'+ib('edit','수정',"editSeries('"+g.id+"')")+btn('권별 일괄 수정',"editSeriesBulk('"+g.id+"')")+'</div>'+bs.map(x=>bookCard060(p,t,x)).join('')+'</div></details>'
 }).join('')||'<p class="muted">교재 없음</p>'}
function editSeries(id){let p=proj(),bs=p.books.filter(b=>b.seriesId===id);if(bs.length)editShared090(p,bs,id)}
function refreshNotifications(){
 if(forecasting)return false;S.notifications??=[];let changed=archivePastDays();changed=syncDuplicateAlerts()||changed;let d=today(),keys=new Set(S.notifications.map(n=>n.key));
 function put(key,o){if(keys.has(key))return;S.notifications.push({id:uid(),key,read:false,...o});keys.add(key);changed=true}
 for(let p of S.projects.filter(p=>!p.archived))for(let b of p.books.filter(b=>!b.excluded&&(b.status!=='ready'||!b.volume))){let due=remindOn(b);if(due&&due<=civilToday())put('release:'+p.id+':'+b.id+':'+due+':'+b.releaseDate,{kind:'release',pid:p.id,bid:b.id,due,date:d,title:b.name+' · 출시 안내',detail:releaseLabel(b)})}
 for(let p of S.projects.filter(p=>!p.archived))for(let e of mockConfig(p).exams.filter(e=>!e.excluded&&e.owned===false&&realDate(e.releaseDate))){let due=add(e.releaseDate,-1);if(due<=civilToday())put('mockRelease:'+p.id+':'+e.id+':'+e.releaseDate,{kind:'mockRelease',pid:p.id,eid:e.id,due,date:d,title:e.name+' · 모의고사 출시 안내',detail:'출시 예정 '+e.releaseDate})}
 for(let n of S.notifications.filter(n=>n.kind==='mockRelease'&&!n.resolved)){let p=S.projects.find(p=>p.id===n.pid),e=p&&mockConfig(p).exams.find(e=>e.id===n.eid);if(!e||p.archived||e.excluded||e.owned||n.key!=='mockRelease:'+p.id+':'+e.id+':'+e.releaseDate){n.read=true;n.resolved=true;changed=true}}
 // Keep historical reminders, but suppress obsolete unread reminders after changes.
 for(let n of S.notifications){if(n.kind!=='release'||n.read)continue;let p=S.projects.find(p=>p.id===n.pid),b=p&&book(p,n.bid);if(!b||p.archived||b.excluded||b.status==='ready'&&b.volume>0||n.key!=='release:'+p.id+':'+b.id+':'+remindOn(b)+':'+b.releaseDate){n.read=true;n.resolved=true;changed=true}}
 let now=new Date(),clock=simDate?1739:studyClock(now);
 const dueTime=(dt,k)=>dt<d||dt===d&&clock>=reminderMinute(S.settings[k]);
 const dates=[...new Set([...Object.keys(S.dayRecords||{}),...S.tasks.filter(t=>!t.cancelled&&t.date<=d).map(t=>t.date)])].filter(dt=>dailyTasks(dt).some(t=>!hasDailyFeedback(t)));
 for(let dt of dates){if(dueTime(dt,'daily')){
  let pending=dailyTasks(dt).filter(t=>!hasDailyFeedback(t)),past=dt<d,key='daily:'+dt,detail=dt+' · '+pending.length+'개 미기록'+(past?' · 자동 미완료 '+pending.filter(t=>t.feedback==='autoMissed').length+'개':'');
  put(key,{kind:'daily',due:dt,date:d,title:past?'일일 피드백 확인 요청':'일일 피드백',detail,autoStage:past});
  let n=S.notifications.find(n=>n.key===key);if(past&&!n.autoStage){Object.assign(n,{autoStage:true,read:false,resolved:false,title:'일일 피드백 확인 요청',detail});changed=true}
 }}
 for(let [w,g] of Object.entries(S.weeks)){let dt=add(w,6);if(!g.closed&&dueTime(dt,'weekly'))put('weekly:'+w,{kind:'weekly',due:dt,date:d,title:'주간 피드백',detail:w+' ~ '+dt})}
 let months=[...new Set(Object.keys(S.weeks).filter(w=>w<=d).map(w=>add(w,6).slice(0,7)))];
 for(let m of months){let dt=day(m+'-01');dt.setMonth(dt.getMonth()+1,0);let md=fmt(dt);if(!S.months[m]?.closed&&dueTime(md,'monthly'))put('monthly:'+m,{kind:'monthly',due:md,date:d,title:'월간 피드백',detail:m})}
 for(let n of S.notifications){if(n.resolved||n.kind==='release'||n.kind==='mockRelease'||n.kind==='duplicate')continue;const resolved=n.kind==='daily'?!dailyTasks(n.due).some(t=>!hasDailyFeedback(t)):n.kind==='weekly'?!!S.weeks[week(n.due)]?.closed:!!S.months[n.due.slice(0,7)]?.closed;if(resolved){n.read=true;n.resolved=true;changed=true}}
 if(changed)save();return changed
}
function paintBell(){let e=$('bellSlot');if(!e)return;let n=(S.notifications||[]).filter(x=>!x.read).length;e.innerHTML='<button class="bell-button" aria-label="알림 센터 · 미확인 '+n+'개" onclick="go(\'notifications\')">'+icon('bell')+(n?'<b class="bell-count">'+(n>99?'99+':n)+'</b>':'')+'</button>'}
function notificationHTML(){let ns=[...S.notifications].sort((a,b)=>Number(a.read)-Number(b.read)||b.due.localeCompare(a.due));return '<div class="row heading page-heading"><h2 class="grow">알림 센터</h2>'+btn('모두 읽음','readAllNotifications()')+'</div><p class="muted">앱 실행 시 예정일을 확인합니다. 지난 알림도 확인할 수 있습니다.</p><section>'+(!ns.length?'<p class="empty">새로운 알림이 없습니다.</p>':ns.map(n=>'<div class="notification task '+(n.read?'read':'')+'"><div class="row"><span>'+icon(n.kind==='duplicate'?'clipboard':n.kind==='release'?'book':'calendar')+'</span><b class="grow">'+esc(n.title)+'</b><small class="muted">'+(n.kind==='duplicate'?(n.allowed?'중복 허용':n.resolved?'처리 완료':n.read?'확인 · 미처리':'미확인'):n.read?'확인':'미확인')+'</small></div><p class="muted">'+esc(n.due)+' · '+esc(n.detail)+'</p>'+(n.kind==='release'?'<p>출시 여부를 확인하고 교재 확보 후 확정 학습량을 입력하세요.</p>':n.kind==='mockRelease'?'<p>출시 여부를 확인하고 구매 후 보유 상태를 갱신하세요.</p>':'')+'<div class="row">'+(!n.resolved?btn(n.kind==='duplicate'?'중복 검토':n.kind==='release'?'교재 정보 입력':n.kind==='mockRelease'?'시험지 정보 입력':'피드백 보기',"openNotification('"+n.id+"')",'primary'):'')+(n.kind==='duplicate'&&n.allowed?btn('허용 취소',"revokeDuplicate('"+n.id+"')"):'')+(!n.read?btn('읽음',"readNotification('"+n.id+"')"):'')+'</div></div>').join(''))+'</section>'}
function readNotification(id){let n=S.notifications.find(x=>x.id===id);if(n)n.read=true;save();render()}
function readAllNotifications(){S.notifications.forEach(n=>n.read=true);save();render()}
function openNotification(id){let n=S.notifications.find(n=>n.id===id);if(!n)return;n.read=true;save();if(n.kind==='duplicate'){showDuplicateReview([n.id]);render();return}if(n.kind==='mockRelease'){let p=S.projects.find(p=>p.id===n.pid);if(!p||!mockConfig(p).exams.some(e=>e.id===n.eid))return render();selected=p.id;go('mock');editMockExam(n.eid);return}if(n.kind==='release'){let p=S.projects.find(p=>p.id===n.pid);if(!p||!book(p,n.bid))return render();selected=p.id;go('project');editBookDetails(n.bid)}else{date=n.due;go(n.kind==='daily'?'daily':'feedback')}}
// Personal access token is bound to a configured server origin, excluded from JSON backups.
const API_TOKEN_KEY='study-design-api-token';
function getApiToken(){try{let x=JSON.parse(localStorage.getItem(API_TOKEN_KEY)||'null');return x?.url===S.settings.api.url&&x.url.startsWith('https://')?x.token:''}catch{return ''}}
function setApiToken(token,url){if(/^sk-/i.test(token)||token.length<24||!url){alert('24자 이상의 별도 개인 접속 토큰과 서버 URL을 입력하세요. OpenAI API 키는 앱에 입력하지 않습니다.');return false}localStorage.setItem(API_TOKEN_KEY,JSON.stringify({token,url}));return true}
function clearApiToken(){if(simDate)return;localStorage.removeItem(API_TOKEN_KEY);render()}
function apiHeaders(){let token=getApiToken();return {'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})}}
let curriculumDraft=null, curriculumRequest=0;
function emptyCurriculumRow(){return {name:'',type:'',unit:'',count:1,expected:'',repeat:1,minutes:'',max:20,releaseKind:'unknown',releaseDate:'',releaseLabel:'',remindDate:'',stage:1}}
function openCurriculum(){
 let p=proj();if(!p)return;curriculumDraft={pid:p.id,rows:[],source:'',year:String(day(p.end).getFullYear()),notes:'',summary:'',image:null};
 showCurriculum()
}
function showCurriculum(){
 let d=curriculumDraft,p=S.projects.find(x=>x.id===d?.pid);if(!p)return;
 $('dlg').innerHTML='<h2 tabindex="-1" autofocus>커리큘럼 분석</h2><p class="muted">'+esc(p.name)+' · 이미지에서 교재명과 출시 일정을 추출합니다. 결과는 검토한 뒤 등록합니다.</p><div class="grid">'+field('출시 연도 (이미지에 연도가 없을 때)','cy',d.year,'number','min="2020" max="2100"')+field('출처 URL (선택)','cs',d.source,'url')+'</div><label>커리큘럼 이미지 (PNG / JPEG / WEBP / GIF)<input id="currFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label><label>AI에게 전달할 추가 설명 (선택)<textarea id="currPrompt" rows="2" maxlength="1500">'+esc(d.notes)+'</textarea></label><div class="row">'+btn('이미지 분석','analyzeCurriculum()','primary')+btn('직접 입력','currAddRow()')+btn('닫기','closeDialog()')+'</div><p id="currStatus" class="muted">'+esc(d.summary)+'</p><div id="currRows"></div>';
 showDialog();drawCurrRows()
}
function readCurrHeader(){let d=curriculumDraft;d.year=val('cy');d.source=val('cs').trim();d.notes=val('currPrompt').trim()}
function collectCurrRows(){let d=curriculumDraft;d.rows=d.rows.map((r,i)=>{let o={...r};for(let k of ['name','type','unit','count','expected','repeat','minutes','max','releaseDate','stage']){let e=$('cr'+i+k);if(e)o[k]=e.value}if(o.releaseDate!==r.releaseDate||(!['exact','month'].includes(o.releaseKind)&&realDate(o.releaseDate))){o.releaseKind=o.releaseDate?'exact':'unknown';o.releaseLabel='';o.remindDate=''}return o});readCurrHeader()}
function drawCurrRows(){let d=curriculumDraft,p=S.projects.find(x=>x.id===d.pid);$('currRows').innerHTML=d.rows.length?'<h3>등록할 교재 · '+d.rows.length+'개 항목</h3><p class="muted">일정·이름을 원문과 비교하세요. 신규 유형은 라이브러리 단위를 선택합니다. 기존 유형의 단위는 유지됩니다.</p>'+d.rows.map((r,i)=>'<fieldset class="curr-row"><legend>교재 '+(i+1)+'</legend><div class="grid">'+field('교재 / 시리즈명','cr'+i+'name',r.name)+field('교재 유형','cr'+i+'type',r.type,'text','list="currTypes"')+sel('학습 단위','cr'+i+'unit',unitOptions(),r.unit)+field('권수','cr'+i+'count',r.count,'number','min="1" max="100"')+field('출시 예정일 (선택)','cr'+i+'releaseDate',r.releaseDate,'date')+(r.releaseLabel?'<small class="muted">이미지 원문: '+esc(r.releaseLabel)+'</small>':'')+field('커리큘럼 단계','cr'+i+'stage',r.stage,'number','min="1"')+'</div>'+btn('행 제거','currRemoveRow('+i+')')+'</fieldset>').join('')+'<datalist id="currTypes">'+p.types.map(t=>'<option value="'+esc(t.name)+'">').join('')+'</datalist><datalist id="currUnits">'+unitsOf(p).map(u=>'<option value="'+esc(u)+'">').join('')+'</datalist><div class="row">'+btn('교재 추가','currAddRow()')+btn('선택 교재 등록','commitCurriculum()','primary')+'</div>':'' ;for(let i=0;i<d.rows.length;i++){let t=$('cr'+i+'type'),u=$('cr'+i+'unit');let sync=()=>{let m=p.types.filter(x=>x.name===t.value.trim());if(m.length===1)u.value=m[0].unit;u.disabled=m.length===1};if(t&&u){t.oninput=sync;t.onchange=sync;sync()}}}
function currAddRow(){collectCurrRows();curriculumDraft.rows.push(emptyCurriculumRow());drawCurrRows()}
function currRemoveRow(i){collectCurrRows();curriculumDraft.rows.splice(i,1);drawCurrRows()}
function imageData(file){return new Promise((ok,no)=>{let r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(Error('이미지 읽기 실패'));r.readAsDataURL(file)})}
function normalizedCurrRows(x){if(!Array.isArray(x?.books))throw Error('교재 목록 형식 오류');return x.books.slice(0,100).filter(b=>b&&typeof b.name==='string'&&b.name.trim()).map(b=>({...emptyCurriculumRow(),name:b.name.trim().slice(0,200),type:typeof b.type==='string'?b.type.slice(0,100):'',count:Number.isInteger(b.count)&&b.count>0&&b.count<=100?b.count:1,releaseKind:['exact','month'].includes(b.releaseKind)&&realDate(b.releaseDate)?b.releaseKind:'unknown',releaseDate:realDate(b.releaseDate)?b.releaseDate:'',releaseLabel:typeof b.releaseLabel==='string'?b.releaseLabel.slice(0,150):''}))}
async function analyzeCurriculum(){
 let d=curriculumDraft,api=S.settings.api;if(simDate)return alert('시범 운영에서는 직접 입력을 사용하세요. 실제 API 요청은 하지 않습니다.');if(!api.enabled||!api.url||!getApiToken())return alert('백업 / 설정에서 AI 서버 주소와 개인 접속 토큰을 설정하세요. 직접 입력은 연결 없이 가능합니다.');
 collectCurrRows();let f=$('currFile').files?.[0];if(!f)return alert('이미지를 선택하세요.');if(!['image/png','image/jpeg','image/webp','image/gif'].includes(f.type)||f.size>8*1024*1024)return alert('8MB 이하 PNG, JPEG, WEBP, GIF 이미지를 선택하세요.');if(!Number.isInteger(Number(d.year))||Number(d.year)<2020||Number(d.year)>2100)return alert('연도를 확인하세요.');
 if(!confirm('선택한 이미지와 추가 설명을 AI 서버에 보내 분석할까요? API 사용료가 발생할 수 있습니다.'))return;
 let request=++curriculumRequest;let status=$('currStatus');status.textContent='분석 중…';try{let img=await imageData(f),p=S.projects.find(p=>p.id===d.pid);let response=await fetch(api.url+'/curriculum',{method:'POST',credentials:'omit',headers:apiHeaders(),body:JSON.stringify({image:img,year:Number(d.year),subject:p.name,context:d.notes})});if(!response.ok)throw Error('HTTP '+response.status);let x=await response.json();if(request!==curriculumRequest||curriculumDraft!==d||!$('dlg').open||$('currStatus')!==status)return;let rows=normalizedCurrRows(x);if(!rows.length)throw Error('추출된 교재가 없습니다. 더 선명한 이미지를 사용하거나 직접 입력하세요.');collectCurrRows();d.rows.push(...rows);d.summary='AI 분석 완료 · 원문과 비교한 뒤 등록하세요.'+(x.summary?' '+String(x.summary).slice(0,500):'');status.textContent=d.summary;drawCurrRows()}catch(e){if(curriculumDraft===d&&request===curriculumRequest)status.textContent='분석 실패: '+e.message}
}
function commitCurriculum(){
 collectCurrRows();let d=curriculumDraft,p=S.projects.find(p=>p.id===d.pid);if(!p||!d.rows.length)return;
 let rows=d.rows,positive=(v,max)=>Number.isInteger(+v)&&+v>0&&+v<=max;
 if(rows.some(r=>!r.name.trim()||!r.type.trim()||!unitBy(r.unit.trim())||!positive(r.count,100)||!positive(r.repeat,100)||!positive(r.max,100000)||!positive(r.stage,1000)||r.minutes!==''&&!(+r.minutes>=.1&&+r.minutes<=10000)||r.expected&&!positive(r.expected,100000)||r.releaseKind!=='unknown'&&!realDate(r.releaseDate)||r.remindDate&&!realDate(r.remindDate)))return alert('모든 행의 교재명, 유형, 단위, 수치 및 날짜를 확인하세요.');
 if(rows.reduce((a,r)=>a+Number(r.count),0)>300)return alert('한 번에 최대 300권까지 등록할 수 있습니다.');
 if(d.source){try{if(!['https:','http:'].includes(new URL(d.source).protocol))throw Error()}catch{return alert('출처 URL을 확인하세요.')}}
 let links=new Map();for(let r of rows){let name=r.type.trim(),u=r.unit.trim(),existing=p.types.filter(t=>t.name===name);if(existing.some(t=>t.unitMissing))return alert('단위가 삭제된 유형은 교재 화면의 유형 설정에서 먼저 다시 연결하세요.');if(existing.length&&!existing.some(t=>t.unit===u)||links.has(name)&&links.get(name)!==u)return alert('같은 유형에는 동일한 학습 단위를 사용하세요.');links.set(name,u)}
 let units=[...new Set([...unitsOf(p),...rows.map(r=>r.unit.trim())])];let mode=p.allocationMode,targets={...p.fixedTargets};
 if(units.length>=2&&(!['su','fixed'].includes(mode)||units.some(u=>!unitsOf(p).includes(u)))){if(confirm('학습 단위가 여러 개입니다. SU 부담 지표를 표시할까요? 취소하면 시간만 표시합니다.'))mode='su';else mode='fixed'}
 let names=new Set(p.books.map(b=>b.name.trim()));let count=0,duplicate=0;for(let r of rows)for(let i=1;i<=+r.count;i++){let name=r.name.trim()+(+r.count>1?' '+i+'권':'');if(names.has(name))duplicate++;else{names.add(name);count++}}
 if(!count)return alert('이미 등록된 교재입니다.');if(!confirm(count+'권을 미출시 교재로 등록할까요?'+(duplicate?' 동일 명칭 '+duplicate+'권은 건너뜁니다.':'')))return;
 let existingNames=new Set(p.books.map(b=>b.name.trim()));
 for(let r of rows){let t=p.types.find(t=>t.name===r.type.trim()&&t.unit===r.unit.trim());if(!t){t={id:uid(),name:r.type.trim(),unit:r.unit.trim(),volume:Math.max(1,+r.expected||1),count:0,repeat:+r.repeat,max:+r.max,minutes:r.minutes===''?defaultTypeTime(r.type.trim()):+r.minutes,bookMinutes:isLectureType(r.type.trim())?20:null,repeatGap:0,schema070:true,timeConfigured:r.minutes!=='',burden:1,days:defaultDays()};attachUnit(t,unitBy(t.unit));p.types.push(t)}let seriesId=+r.count>1?uid():null;
  for(let i=1;i<=+r.count;i++){let name=r.name.trim()+(seriesId?' '+i+'권':'');if(existingNames.has(name))continue;existingNames.add(name);p.books.push({id:uid(),name,type:t.id,volume:0,expectedVolume:null,schema060:true,repeat:1,lectureModes:null,required:false,status:'planned',difficulty:0,priority:2,available:'',source:d.source,checked:'',stage:+r.stage,sections:[],excluded:false,releaseKind:r.releaseKind,releaseDate:r.releaseKind==='unknown'?'':r.releaseDate,releaseLabel:r.releaseLabel,remindDate:r.remindDate,...(seriesId?{seriesId,seriesName:r.name.trim(),seriesNo:i}:{})})}
 }
 p.schema080=true;p.units=units;p.allocationMode=units.length<2?'direct':mode;p.dailySU=p.dailySU||p.minutes/10;p.fixedTargets=targets;curriculumDraft=null;save();closeDialog();render(false,true);toast(count+'권을 등록했습니다.')
}

// v6 r8 — independent weekend mock-exam rotation. No time or SU cost.
function mockConfig(p){return p.mockPlan||{enabled:false,start:null,end:null,exams:[]}}
function validMockConfig(c,ids){return typeof c.enabled==='boolean'&&(!c.start||realDate(c.start))&&(!c.end||realDate(c.end))&&(!c.start||!c.end||c.start<=c.end)&&ids(c.exams)&&c.exams.every(e=>typeof e.name==='string'&&typeof e.excluded==='boolean'&&(e.manualAttempts===undefined||ids(e.manualAttempts)&&e.manualAttempts.every(a=>realDate(a.date)))&&(e.owned===undefined||typeof e.owned==='boolean')&&(!e.releaseDate||realDate(e.releaseDate))&&(!e.deadline||realDate(e.deadline))&&(!e.releaseDate||!e.deadline||e.releaseDate<=e.deadline))}
function mockRange(p){let c=mockConfig(p);return {start:c.start&&c.start>p.start?c.start:p.start,end:c.end&&c.end<p.end?c.end:p.end}}
function mockSlots(p){let {start,end}=mockRange(p),n=0;for(let d=start;d<=end;d=add(d,1))if([0,6].includes(day(d).getDay()))n++;return n}
function manualAttempts(e){return Array.isArray(e?.manualAttempts)?e.manualAttempts:[]}
function examAttempts(p,e){let records=mockTasks(p).filter(t=>t.mockId===e.id&&t.done).map(t=>({id:t.id,date:t.completedOn||t.date,scheduled:t.date,auto:true}));return records.concat(manualAttempts(e).map(a=>({...a,auto:false}))).sort((a,b)=>a.date.localeCompare(b.date)||Number(b.auto)-Number(a.auto)||String(a.scheduled||a.createdAt||a.id).localeCompare(String(b.scheduled||b.createdAt||b.id))||a.id.localeCompare(b.id))}
function mockAttempt(t){let p=S.projects.find(p=>p.id===t.project),e=p&&mockConfig(p).exams.find(e=>e.id===t.mockId);return e?Math.max(1,examAttempts(p,e).findIndex(a=>a.id===t.id)+1):t.pass||1}
function recordMockAttempt(id){let p=proj(),e=p&&mockConfig(p).exams.find(x=>x.id===id);if(!e)return;if(e.owned===false)return alert('실제로 응시한 시험지는 보유 상태로 변경해 주세요.');(e.manualAttempts??=[]).push({id:uid(),date:today(),createdAt:new Date().toISOString()});save();render(false,true)}
function removeMockAttempt(id,attempt){let p=proj(),e=p&&mockConfig(p).exams.find(x=>x.id===id);if(!e||!manualAttempts(e).some(x=>x.id===attempt)||!confirm('직접 기록한 응시를 삭제할까요?'))return;e.manualAttempts=e.manualAttempts.filter(x=>x.id!==attempt);save();render(false,true)}
function examAttemptHTML(p,e){let a=examAttempts(p,e),n=Math.max(6,a.length+1);return '<div class="mock-attempts" aria-label="응시 기록">'+Array.from({length:n},(_,i)=>{let x=a[i];if(x)return '<button class="attempt-dot checked '+(x.auto?'automatic':'manual')+'" type="button" title="'+esc((i+1)+'차 · '+x.date+' · '+(x.auto?'계획 완료':'직접 기록'))+'" aria-label="'+esc((i+1)+'차 응시 완료 '+(x.auto?'자동':'직접'))+'" '+(x.auto?'disabled':`onclick="removeMockAttempt('${e.id}','${x.id}')"`)+'>●</button>';return '<button class="attempt-dot" type="button" aria-label="'+(i+1)+'차 응시 기록" '+(i===a.length?`onclick="recordMockAttempt('${e.id}')"`:'disabled')+'>○</button>'}).join('')+'</div>'}
function mockTasks(p){return S.tasks.filter(t=>t.mock&&t.project===p.id&&!t.cancelled)}
function mockEligible(e,d,preview=false){return !e.excluded&&(!e.deadline||d<=e.deadline)&&(!e.releaseDate||d>=e.releaseDate)&&(e.owned!==false||preview&&!!e.releaseDate)}
function allocateMocks(p,w,from,created){
 let c=mockConfig(p),pool=c.exams,range=mockRange(p);
 if(!c.enabled||!pool.length)return;
 let ts=mockTasks(p),counts=new Map(pool.map(e=>[e.id,manualAttempts(e).filter(a=>a.date<=today()).length]));
 for(let t of ts)if(counts.has(t.mockId)&&(t.done||t.date>=w))counts.set(t.mockId,counts.get(t.mockId)+1);
 for(let d of [add(w,5),add(w,6)]){
  if(d<from||d<range.start||d>range.end||ts.some(t=>t.date===d))continue;
  let usable=pool.filter(e=>mockEligible(e,d,annualForecasting)),e=usable.sort((a,b)=>counts.get(a.id)-counts.get(b.id)||String(a.deadline||'9999-12-31').localeCompare(String(b.deadline||'9999-12-31'))||pool.indexOf(a)-pool.indexOf(b))[0];if(!e)continue;
  let pass=counts.get(e.id)+1;counts.set(e.id,pass);
  let t={id:uid(),project:p.id,type:'__mock_exam',book:null,mock:true,mockId:e.id,mockName:e.name,date:d,original:d,qty:1,pass,from:1,to:1,unitSnapshot:'회',estimatedMinutes:null,estimatedSU:null,done:false,feedback:null};
  S.tasks.push(t);ts.push(t);created.push(t.id);
 }
}

function mockHTML(p){
 let c=mockConfig(p),range=mockRange(p),pool=c.exams.filter(e=>!e.excluded),ts=mockTasks(p);
 return '<section class="subject-section" style="--subject:'+safeColor(p.color)+'"><div class="row heading"><h3 class="grow">'+esc(p.name)+' · '+(c.enabled?'운영 중':'미사용')+'</h3>'+ib('edit','설정','editMockSettings()')+'</div><p>'+range.start+' ~ '+range.end+'</p><p class="muted">토요일 1회 · 일요일 1회 · 일반 학습 시간 및 SU 산정 제외</p><div class="metrics small-metrics"><div><span class="muted">기간 내 예정 횟수</span><strong>'+(c.enabled?mockSlots(p):0)+'회</strong></div><div><span class="muted">등록 시험지</span><strong>'+pool.length+'회분</strong></div><div><span class="muted">누적 응시</span><strong>'+(ts.filter(t=>t.done).length+c.exams.reduce((n,e)=>n+manualAttempts(e).length,0))+'회</strong></div></div></section><section><div class="row heading"><h3 class="grow">시험지 목록</h3>'+ib('calendar','월간 미리보기','openMockPreview()')+ib('image','출시 일정 분석','openMockAnalysis()')+ib('plus','시험지 추가','addMockExams()','primary')+'</div><p class="muted">보유한 미응시 시험지를 우선 배정하고, 마감일이 가까운 시험지를 먼저 사용합니다. 모두 응시하면 다시 순환합니다. 마감일 당일까지 사용 가능합니다. 변경은 다음 미확정 주간부터 적용됩니다. 일반 교재 목록과 이름 및 회차가 겹치면 중복 검토 알림을 표시합니다. ●는 응시 완료, ○를 누르면 계획 외 응시를 기록합니다. 자동 완료는 일일 목표에서 변경하고 직접 기록은 여기에서 취소할 수 있습니다.</p>'+c.exams.map(e=>'<div class="record-line row"><div class="grow"><b>'+esc(e.name)+'</b><div class="muted">'+examAttempts(p,e).length+'회 응시 · '+(e.owned!==false?'보유':'미보유')+(e.releaseDate?' · 출시 '+esc(e.releaseDate):'')+(e.deadline?' · 마감 '+esc(e.deadline):'')+(e.excluded?' · 배제':'')+'</div>'+examAttemptHTML(p,e)+'</div>'+ib('edit','수정',"editMockExam('"+e.id+"')")+btn(e.excluded?'반입':'배제',"toggleMockExam('"+e.id+"')")+'</div>').join('')+(!c.exams.length?'<p class="empty">등록된 시험지가 없습니다. 등록 전에는 시험이 배정되지 않습니다.</p>':'')+'</section>';
}
function editMockSettings(){
 let p=proj(),c=mockConfig(p),r=mockRange(p);if(r.start>r.end)r={start:p.start,end:p.end};
 modal('실전 모의고사 설정',sel('운영 여부','mockEnabled',[['yes','사용'],['no','미사용']],c.enabled?'yes':'no')+'<div class="grid date-pair">'+field('시작일','mockStart',r.start,'date','required')+field('종료일','mockEnd',r.end,'date','required')+'</div><p class="muted">매주 토요일·일요일 각 1회. 확정된 주간 계획과 기록은 유지됩니다.</p>',()=>{
  let a=val('mockStart'),b=val('mockEnd');if(!realDate(a)||!realDate(b)||a>b||a<p.start||b>p.end)return alert('프로그램 기간 내의 시작일과 종료일을 입력하세요.'),false;
  p.mockPlan={...c,enabled:val('mockEnabled')==='yes',start:a,end:b};
 });
}
function mockName(name,season,round){return [name,season,round==null?'':round+'회'].filter(Boolean).join(' ')}
function mockFields(e={}){return field('시험지 명칭','mockName',e.baseName||e.name||'','text','required maxlength="200"')+field('시즌 (선택)','mockSeason',e.season||'','text','placeholder="예: 시즌 1" maxlength="80"')+sel('보유 여부','mockOwned',[['yes','보유'],['no','미보유']],e.owned===false?'no':'yes')+'<div class="grid date-pair">'+field('출시 예정일 (선택)','mockRelease',e.releaseDate||'','date')+field('사용 마감일 (선택)','mockDeadline',e.deadline||'','date')+'</div>'}
function readMockFields(){let name=val('mockName').trim(),season=val('mockSeason').trim(),owned=val('mockOwned')==='yes',releaseDate=val('mockRelease'),deadline=val('mockDeadline');if(!name||releaseDate&&!realDate(releaseDate)||deadline&&!realDate(deadline)||releaseDate&&deadline&&releaseDate>deadline)return null;return {baseName:name,season,owned,releaseDate,deadline}}
function addMockExams(){
 let p=proj();
 modal('시험지 추가',mockFields()+ '<div class="grid">'+field('회분 수','mockCount',1,'number','required min="1" max="200"')+field('시작 회차 번호 (여러 회분인 경우)','mockFirst',1,'number','required min="1" max="9999"')+'</div><p class="muted">시즌은 이름에 표시됩니다. 미보유 시험지는 출시 예정일이 있는 경우 미리보기에만 배정됩니다. 마감일 당일까지 사용합니다.</p>',()=>{
  let o=readMockFields(),n=Number(val('mockCount')),first=Number(val('mockFirst'));if(!o||!Number.isInteger(n)||n<1||n>200||!Number.isInteger(first)||first<1||first>9999)return alert('시험지 명칭, 날짜와 회차를 확인하세요.'),false;
  let c=p.mockPlan??=mockConfig(p),names=new Set(c.exams.map(e=>e.name)),added=0;
  for(let i=0;i<n;i++){let round=n===1?null:i+first,label=mockName(o.baseName,o.season,round);if(!names.has(label)){c.exams.push({id:uid(),...o,round,name:label,excluded:false});names.add(label);added++}}
  if(!added)return alert('이미 등록된 시험지입니다.'),false;
 });
}

function editMockExam(id){
 let p=proj(),e=mockConfig(p).exams.find(e=>e.id===id);if(!e)return;
 modal('시험지 수정',mockFields(e)+'<p class="muted">확정된 시험지 이름과 완료 기록은 유지됩니다. 미완료 확정 시험과 충돌하는 날짜·보유 상태 변경은 주간 마감 후 가능합니다.</p>',()=>{
  let o=readMockFields();if(!o)return alert('시험지 정보와 날짜를 확인하세요.'),false;let n=mockName(o.baseName,o.season,e.round);
  if(mockConfig(p).exams.some(x=>x.id!==id&&x.name===n))return alert('이미 등록된 시험지입니다.'),false;
  if(mockTasks(p).some(t=>t.mockId===id&&!t.done&&t.date>=today()&&S.weeks[week(t.date)]&&!S.weeks[week(t.date)].closed&&!mockEligible({...e,...o,excluded:false},t.date)))return alert('이미 확정된 미완료 시험이 새 조건과 충돌합니다. 마감 후 수정하세요.'),false;
  Object.assign(e,o,{name:n});
 });
}

function toggleMockExam(id){let p=proj(),e=mockConfig(p).exams.find(e=>e.id===id);if(!e)return;e.excluded=!e.excluded;save();render(false,true)}
let mockPreviewMonth='',mockPreviewPid='';
function openMockPreview(){mockPreviewPid=selected;let r=mockRange(proj());mockPreviewMonth=(today()>r.start?today():r.start).slice(0,7)+'-01';if(mockPreviewMonth>r.end)mockPreviewMonth=r.end.slice(0,7)+'-01';go('mockPreview')}
function stepMockMonth(n){let d=day(mockPreviewMonth);d.setMonth(d.getMonth()+n);mockPreviewMonth=fmt(d);render()}
function mockForecast(p){
 const live=S,previousForecast=forecasting,previousAnnual=annualForecasting;let rows=[];try{S=structuredClone(S);forecasting=true;annualForecasting=true;let q=S.projects.find(x=>x.id===p.id),r=mockRange(q),from=today()>r.start?today():r.start;
 for(let w=week(r.start);w<=r.end;w=add(w,7)){
  let g=S.weeks[w],fixed=!!(g?.closed||g?.goals?.some(x=>x.projectId===q.id)||g?.goals?.length&&w===week(today())&&(!q.autoStart||q.firstPlan));
  if(!fixed&&add(w,6)>=from)allocateMocks(q,w,from,[]);
  for(let d of [add(w,5),add(w,6)])if(d>=r.start&&d<=r.end){let t=mockTasks(q).find(t=>t.date===d),e=t&&mockConfig(q).exams.find(e=>e.id===t.mockId);rows.push({d,w,name:t?.mockName||'',pass:t?.pass,actual:!!t&&(fixed||d<today()),done:!!t?.done,provisional:!!t&&e?.owned===false&&!fixed});if(t&&!t.done&&d>=from){t.done=true;t.completedOn=d}}
 }
 }finally{S=live;forecasting=previousForecast;annualForecasting=previousAnnual}return rows
}
function mockPreviewHTML(p){let r=mockRange(p),m=mockPreviewMonth.slice(0,7),first=r.start.slice(0,7),last=r.end.slice(0,7),rows=mockForecast(p).filter(x=>x.d.startsWith(m)),groups=[...new Set(rows.map(x=>x.w))];return '<div class="row heading">'+iconButton('back',"go('mock')",'실전 모의고사로 돌아가기')+'<h2 class="grow">모의고사 월간 미리보기</h2></div><section><h3>'+esc(p.name)+'</h3><p class="muted">토·일 각 1회. 실제 확정 과제 유지, 미래 계획은 응시 완료 가정. 미보유 시험지는 출시 예정일부터 가정 배정됩니다. 마감일까지 사용하며, 월 경계 주말은 해당 날짜의 월에 표시합니다.</p><div class="row month-nav"><button onclick="stepMockMonth(-1)" '+(m<=first?'disabled':'')+'>‹</button><b class="grow">'+m.slice(0,4)+'년 '+Number(m.slice(5))+'월</b><button onclick="stepMockMonth(1)" '+(m>=last?'disabled':'')+'>›</button></div><p class="muted">'+rows.filter(x=>x.name).length+'회 배정 / '+rows.length+'회 가능</p>'+groups.map(w=>'<div class="mock-preview-week"><h3>'+Number(w.slice(5,7))+'/'+Number(w.slice(8))+' ~ '+add(w,6).slice(5).replace('-','/')+'</h3>'+rows.filter(x=>x.w===w).map(x=>'<div class="row record-line"><b class="mock-date">'+x.d.slice(5).replace('-','.')+' ('+weekdays[day(x.d).getDay()]+')</b><div class="grow">'+(x.name?'<b>'+esc(x.name)+'</b><small class="muted"> · '+x.pass+'차 응시 · '+(x.actual?(x.done?'완료':'확정'):x.provisional?'출시 예정 · 예상':'예상')+'</small>':'<span class="muted">배정 없음</span>')+'</div></div>').join('')+'</div>').join('')+(!groups.length?'<p class="empty">해당 월에 예정된 주말이 없습니다.</p>':'')+'</section>'}
let mockAnalysis=null;
function openMockAnalysis(){let p=proj();mockAnalysis={pid:p.id,rows:[],seq:0};$('dlg').innerHTML='<h2 tabindex="-1" autofocus>모의고사 출시 일정 분석</h2><p class="muted">커리큘럼 이미지의 이름, 시즌, 회분 수, 예정일을 추출합니다. 등록 전 직접 확인하세요.</p>'+field('출시 연도','mockYear',day(p.end).getFullYear(),'number','min="2020" max="2100"')+'<label>커리큘럼 이미지<input id="mockImage" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label><div class="row">'+btn('이미지 분석','analyzeMock()','primary')+btn('직접 입력','addMockDraft()')+btn('닫기','closeDialog()')+'</div><p id="mockAIStatus" class="muted"></p><div id="mockAIRows"></div>';showDialog();drawMockDraft()}
function collectMockDraft(){if(!mockAnalysis)return;mockAnalysis.rows=mockAnalysis.rows.map((r,i)=>Object.fromEntries(['name','season','count','releaseDate','deadline'].map(k=>[k,$('ma'+i+k)?.value??r[k]])))}
function addMockDraft(){collectMockDraft();mockAnalysis.rows.push({name:'',season:'',count:1,releaseDate:'',deadline:''});drawMockDraft()}
function removeMockDraft(i){collectMockDraft();mockAnalysis.rows.splice(i,1);drawMockDraft()}
function drawMockDraft(){let d=mockAnalysis;$('mockAIRows').innerHTML=d.rows.map((r,i)=>'<fieldset><legend>시험지 '+(i+1)+'</legend>'+field('시험지명','ma'+i+'name',r.name)+field('시즌','ma'+i+'season',r.season)+'<div class="grid">'+field('회분 수','ma'+i+'count',r.count,'number','min="1" max="200"')+field('출시 예정일','ma'+i+'releaseDate',r.releaseDate,'date')+field('사용 마감일','ma'+i+'deadline',r.deadline,'date')+'</div>'+btn('행 제거','removeMockDraft('+i+')')+'</fieldset>').join('')+(d.rows.length?btn('미보유 시험지로 등록','commitMockDraft()','primary'):'')}
async function analyzeMock(){let d=mockAnalysis,api=S.settings.api;if(simDate)return alert('시범 운영에서는 직접 입력을 사용하세요.');if(!api.enabled||!api.url||!getApiToken())return alert('백업 / 설정에서 AI 서버를 연결하세요.');let f=$('mockImage').files?.[0],year=Number(val('mockYear'));if(!f||!['image/png','image/jpeg','image/webp','image/gif'].includes(f.type)||f.size>8*1024*1024||!Number.isInteger(year)||year<2020||year>2100)return alert('8MB 이하 이미지와 연도를 확인하세요.');if(!confirm('선택한 이미지를 AI 서버에 전송할까요? 사용료가 발생할 수 있습니다.'))return;collectMockDraft();let seq=++d.seq,status=$('mockAIStatus');status.textContent='분석 중…';try{let image=await imageData(f),p=S.projects.find(p=>p.id===d.pid),response=await fetch(api.url+'/curriculum',{method:'POST',credentials:'omit',headers:apiHeaders(),body:JSON.stringify({image,year,subject:p.name,context:'실전 모의고사만 추출. name에 시험지명과 시즌을 포함하고 count에 명시된 회분 수, releaseDate에 출시 예정일을 넣으세요. 불명확한 날짜는 추측하지 마세요.'})});if(!response.ok)throw Error('HTTP '+response.status);let x=await response.json();if(mockAnalysis!==d||d.seq!==seq||!$('dlg').open||$('mockAIStatus')!==status)return;collectMockDraft();let rows=normalizedCurrRows(x);if(!rows.length)throw Error('추출된 시험지가 없습니다.');d.rows.push(...rows.map(r=>({name:r.name,season:'',count:r.count,releaseDate:r.releaseDate,deadline:''})));status.textContent='분석 완료 · 시험지명, 시즌, 날짜를 원문과 비교하고 필요한 경우 수정하세요.';drawMockDraft()}catch(e){if(mockAnalysis===d&&d.seq===seq)status.textContent='분석 실패: '+e.message}}
function commitMockDraft(){collectMockDraft();let d=mockAnalysis,p=S.projects.find(p=>p.id===d.pid);if(!p||!d.rows.length)return;if(d.rows.some(r=>!r.name.trim()||!Number.isInteger(+r.count)||+r.count<1||+r.count>200||r.releaseDate&&!realDate(r.releaseDate)||r.deadline&&!realDate(r.deadline)||r.releaseDate&&r.deadline&&r.releaseDate>r.deadline)||d.rows.reduce((a,r)=>a+Number(r.count),0)>300)return alert('시험지명, 날짜, 회분 수(총 300회 이내)를 확인하세요.');let c=p.mockPlan??=mockConfig(p),names=new Set(c.exams.map(e=>e.name)),added=0;for(let r of d.rows)for(let i=1;i<=+r.count;i++){let round=+r.count===1?null:i,name=mockName(r.name.trim(),r.season.trim(),round);if(names.has(name))continue;c.exams.push({id:uid(),name,baseName:r.name.trim(),season:r.season.trim(),round,owned:false,releaseDate:r.releaseDate,deadline:r.deadline,excluded:false});names.add(name);added++}if(!added)return alert('모두 이미 등록되어 있습니다.');closeDialog();save();render(false,true);toast(added+'회분을 등록했습니다.')}
function mockScore(id){let t=S.tasks.find(t=>t.id===id&&t.mock&&!t.cancelled);if(t)score(t.project,undefined,id)}
function mockFeedback(id){
 let t=S.tasks.find(t=>t.id===id&&t.mock);if(!t)return;
 if(t.date<today())return taskFeedback(id,t.date);
 if(!canFeedback(t))return;
 if(t.done)return mockScore(id);
 modal('실전 모의고사', '<p>'+esc(t.mockName)+'</p><p class="muted">미응시로 기록해도 주말에 추가 시험을 배정하지 않습니다. 다음 미확정 주간에서 다시 순환 대상이 됩니다.</p>',()=>{t.feedback='mockMissed';t.done=false;t.completedOn=null});
}
function mockDailyRow(p,t,canEdit){
 let sc=S.scores.find(s=>s.mockTaskId===t.id);
 return '<div class="schedule-row mock-row '+(t.done?'completed':'')+'"><div class="time-cell">'+icon('clipboard')+'<span>시험</span></div><div class="task-detail"><b>'+esc(t.mockName)+'</b><span>실전 모의고사 · '+(t.done?mockAttempt(t):t.pass)+'차 응시'+(t.feedback==='mockMissed'?' · 미응시':t.feedback==='autoMissed'?' · 자동 미완료':'')+'</span>'+(sc?'<span class="feedback-label">'+sc.score+'점</span>':'')+'</div><label class="task-check"><input type="checkbox" aria-label="'+esc(t.mockName)+' 응시 완료" '+(t.done?'checked':'')+' '+(canEdit?'':'disabled')+' onchange="toggle(\''+t.id+'\',this.checked)"><span>'+icon(t.done?'checkCircle':'circle')+'</span></label><button class="feedback-btn" '+(t.done||date<=today()?'':'disabled')+' onclick="'+(t.done?'mockScore':'mockFeedback')+'(\''+t.id+'\')">'+icon('clipboard')+'<span>'+(t.done?'점수':'미응시')+'</span></button></div>';
}
function mockWeekHTML(p,w){
 let ts=mockTasks(p).filter(t=>t.date>=w&&t.date<=add(w,6));if(!ts.length)return '';
 return '<h3 style="margin-top:16px">주말 실전 모의고사</h3>'+ts.map(t=>{let sc=S.scores.find(s=>s.mockTaskId===t.id);return '<div class="record-line row"><div class="grow">'+esc(t.mockName)+' · '+(t.done?mockAttempt(t):t.pass)+'차 응시<div class="muted">'+t.date+' · '+(t.done?'응시 완료':t.date>today()?'예정':'미응시')+(sc?' · '+sc.score+'점':'')+'</div></div>'+(t.done?btn(sc?'점수 수정':'점수 입력',"mockScore('"+t.id+"')"):'')+'</div>'}).join('');
}

// v6 r9 — review cross-list collisions without silently changing either plan.
let duplicateReviewIds=[];
function duplicateName(name){return String(name??'').normalize('NFKC').toLocaleLowerCase('ko-KR').replace(/\s+/gu,'')}
function duplicateRound(name){
 const raw=String(name??'').normalize('NFKC').trim().toLocaleLowerCase('ko-KR');
 const m=raw.match(/^(.+?)\s*(?:제\s*)?(\d+)\s*(?:회차|회|권)$/u);
 return m&&duplicateName(m[1])?{base:duplicateName(m[1]),n:Number(m[2])}:null
}
function duplicateMatch(p,b,e){
 const a=duplicateName(b.name),z=duplicateName(e.name);if(!a||!z)return '';
 if(a===z)return 'name';
 const br=duplicateRound(b.name),er=duplicateRound(e.name);
 if(br&&er&&br.base===er.base&&br.n===er.n)return 'round';
 // A general book can represent a collection of multiple exam rounds.
 // Match only an explicit exam-round unit or a mock-exam track and a matching series name.
 const t=typ(p,b.type),unit=duplicateName(t?.unit),mockTrack=/모의고사|실모/u.test(duplicateName(t?.name));
 if(!br&&er&&a===er.base&&(['회','회차','세트','회분'].includes(unit)||mockTrack)){
  const qty=planningVolume(b);
  if(!qty||er.n<=qty)return 'collection'
 }
 return ''
}
function plannedBookIncluded(p,b){
 const change=S.pending?.find(x=>x.pid===p.id&&x.bid===b.id);
 return change?change.action!=='exclude':!b.excluded;
}
function duplicateConflicts(){
 const list=[];
 for(const p of S.projects.filter(p=>!p.archived)){
  const examPool=mockConfig(p).exams.filter(e=>!e.excluded);
  if(!examPool.length)continue;
  for(const b of p.books.filter(b=>plannedBookIncluded(p,b)))for(const e of examPool){
   const reason=duplicateMatch(p,b,e);if(!reason)continue;
   const key='duplicate:'+p.id+':'+b.id+':'+e.id+':'+JSON.stringify([duplicateName(b.name),duplicateName(e.name)]);
   list.push({p,b,e,key,reason})
  }
 }
 return list;
}
function syncDuplicateAlerts(){
 let changed=false,active=new Map(duplicateConflicts().map(c=>[c.key,c])),now=today();
 let old=new Map(S.notifications.filter(n=>n.kind==='duplicate').map(n=>[n.key,n]));
 for(const [key,c] of active){
  const {p,b,e,reason}=c,detail=p.name+' · '+b.name+' / '+e.name+(reason==='collection'?' · 회차 포함 가능성':''),title='중복 반입 검토';
  let n=old.get(key);
  if(!n){S.notifications.push({id:uid(),key,kind:'duplicate',pid:p.id,bid:b.id,eid:e.id,due:now,date:now,title,detail,read:false,resolved:false,allowed:false});changed=true}
  else {
   if(n.detail!==detail){n.detail=detail;changed=true}
   if(n.resolved&&!n.allowed){Object.assign(n,{read:false,resolved:false,due:now,date:now});changed=true}
  }
 }
 for(const [key,n] of old)if(!active.has(key)&&(!n.resolved||!n.read||n.allowed)){
  Object.assign(n,{read:true,resolved:true,allowed:false});changed=true
 }
 return changed;
}
function duplicateDialogOpen(){return !!($('dlg')?.open&&duplicateReviewIds.length&&$('dlg').innerHTML.includes('id="duplicateReview"'))}
function showDuplicateReview(ids){
 const active=new Map(duplicateConflicts().map(c=>[c.key,c]));
 const rows=ids.map(id=>S.notifications.find(n=>n.id===id&&n.kind==='duplicate'&&!n.resolved)).filter(n=>n&&active.has(n.key)).map(n=>({n,...active.get(n.key)}));
 duplicateReviewIds=rows.map(r=>r.n.id);
 if(!rows.length){closeDialog();return}
 $('dlg').innerHTML='<h2 id="duplicateReview" tabindex="-1" autofocus>중복 반입 감지</h2><p class="muted">일반 교재와 실전 모의고사 목록에 같은 시험지가 등록되어 있을 가능성이 있습니다. 처리 방법을 선택하세요. 확정된 주간 목표 및 지난 기록은 유지됩니다.</p>'+
 rows.map(({n,p,b,e,reason})=>'<div class="task duplicate-card"><h3>'+esc(p.name)+'</h3><div class="record-line"><span class="muted">일반 교재</span><b class="grow">'+esc(b.name)+'</b></div><div class="record-line"><span class="muted">실전 모의고사</span><b class="grow">'+esc(e.name)+'</b></div>'+(reason==='collection'?'<p class="muted">일반 교재의 여러 회분에 이 시험지가 포함될 가능성이 있습니다. 일반 교재 배제를 선택하면 해당 교재 전체가 배제됩니다.</p>':'')+(!mockConfig(p).enabled?'<p class="muted">실전 모의고사 운영은 현재 미사용 상태입니다.</p>':'')+'<div class="duplicate-actions"><button type="button" onclick="resolveDuplicate(\''+n.id+'\',\'book\')">일반 교재에서 배제</button><button type="button" onclick="resolveDuplicate(\''+n.id+'\',\'mock\')">실전모의고사에서 배제</button><button type="button" onclick="resolveDuplicate(\''+n.id+'\',\'allow\')">중복 반입 허용</button></div></div>').join('')+
 '<div class="row"><button type="button" onclick="dismissDuplicateReview()">나중에 검토</button></div>';
 showDialog();
}
function dismissDuplicateReview(){duplicateReviewIds=[];closeDialog();render()}
function resolveDuplicate(id,action){
 const n=S.notifications.find(n=>n.id===id&&n.kind==='duplicate'&&!n.resolved),c=n&&duplicateConflicts().find(c=>c.key===n.key);
 if(!c){refreshNotifications();showDuplicateReview(duplicateReviewIds);render();return}
 const {p,b,e}=c,more=duplicateReviewIds.filter(x=>x!==id);
 if(action==='book'){
  const w=week(today()),frozen=Object.entries(S.weeks).some(([k,g])=>k>=w&&g.goals?.some(x=>x.projectId===p.id));
  // Revoke a queued re-inclusion instead of modifying an already excluded book.
  S.pending=(S.pending||[]).filter(x=>!(x.pid===p.id&&x.bid===b.id));
  if(!b.excluded){
   if(frozen)setPending(p.id,b.id,'exclude');
   else {b.excluded=true;for(const t of S.tasks.filter(t=>t.book===b.id&&!t.done&&t.date<w))t.cancelled=true}
  }
 }else if(action==='mock'){e.excluded=true}
 else if(action==='allow'){n.allowed=true;n.read=true;n.resolved=true}
 else return;
 refreshNotifications();save();
 const remaining=more.filter(id=>S.notifications.some(n=>n.id===id&&!n.resolved));
 if(remaining.length){showDuplicateReview(remaining);render()}
 else dismissDuplicateReview();
}
function revokeDuplicate(id){
 const n=S.notifications.find(n=>n.id===id&&n.kind==='duplicate'&&n.allowed);
 if(!n)return;n.allowed=false;n.resolved=false;n.read=false;refreshNotifications();save();if(!n.resolved)showDuplicateReview([id]);render();
}

// v0.9.2 — shared learning units and per-book calibration.
function libraryUnits(){return S.unitLibrary||[]}
function unitKey(x){return String(x??'').trim().normalize('NFC').replace(/\s+/g,' ')}
function safeUnitName(x){return typeof x==='string'&&x.length>0&&x.length<=80&&!['__proto__','prototype','constructor'].includes(x)}
function unitBy(x){return libraryUnits().find(u=>u.id===x||unitKey(u.name)===unitKey(x))}
function unitOptions(){return [['','선택'],...libraryUnits().map(u=>[u.name,u.name+' · '+numberText(u.minutes)+'분'])]}
function attachUnit(t,u){if(!u)throw Error('등록되지 않은 학습 단위');Object.assign(t,{unit:u.name,unitLibraryId:u.id,minutes:u.minutes,bookMinutes:u.hasLecture?u.bookMinutes:null,timeConfigured:true,unitMissing:false});return t}
function syncProgramUnits(p){p.schema080=true;p.units=unitsOf(p);p.fixedTargets??={};if(p.units.length<2)p.allocationMode='direct';else if(!['su','fixed'].includes(p.allocationMode))p.allocationMode='direct';if(p.allocationMode==='fixed')for(let u of p.units)if(!Object.hasOwn(p.fixedTargets,u))Object.defineProperty(p.fixedTargets,u,{value:1,writable:true,enumerable:true,configurable:true});}
function migrateUnitLibrary(){
 if(!Array.isArray(S.unitLibrary))S.unitLibrary=[['문항',5,5],['지문',15,15],['강',60,20],['페이지',3,3],['단원',30,30],['회',60,60]].map(([name,minutes,bookMinutes])=>({id:uid(),name,minutes,bookMinutes,hasLecture:name==='강'}));
 function ensure(name,minutes=5,bookMinutes=minutes){name=unitKey(name);if(!safeUnitName(name))return null;let u=unitBy(name);if(!u){u={id:uid(),name,minutes:positiveMinutes(minutes),bookMinutes:positiveMinutes(bookMinutes,positiveMinutes(minutes)),hasLecture:name==='강'};S.unitLibrary.push(u)}return u}
 for(let u of S.unitLibrary)if(typeof u.hasLecture!=='boolean')u.hasLecture=u.name==='강'||[...S.projects,...(S.templates||[])].some(p=>(p.types||[]).some(t=>!t.unitMissing&&(t.unitLibraryId===u.id||t.unit===u.name)&&isLectureType(t.name)));
 for(let p of S.projects){
  // Migrate types before unused unit names, preserving the first custom type default.
  for(let t of p.types){if(t.unitMissing)continue;let old=positiveMinutes(t.minutes),oldBook=positiveMinutes(t.bookMinutes,Math.min(20,old)),u=unitBy(t.unitLibraryId)||ensure(t.unit,old,oldBook);if(!u)continue;
   if(!t.unitLibraryId&&isLectureType(t.name))u.hasLecture=true;
   if(!t.unitLibraryId)for(let b of p.books.filter(b=>b.type===t.id)){let o=b.timeOverrides??={};if(old!==u.minutes&&o.main==null)o.main=old;if(hasLecture(t)&&oldBook!==u.bookMinutes&&o.book==null)o.book=oldBook}
   // Legacy names that differ only by spaces retain their historical task snapshots.
   if(t.unit!==u.name){let oldName=t.unit;if(Object.hasOwn(p.fixedTargets||{},oldName)&&!Object.hasOwn(p.fixedTargets,u.name))Object.defineProperty(p.fixedTargets,u.name,{value:p.fixedTargets[oldName],writable:true,enumerable:true,configurable:true});for(let w of Object.values(S.weekSettings||{})){let f=w[p.id]?.fixed;if(f&&Object.hasOwn(f,oldName)&&!Object.hasOwn(f,u.name))Object.defineProperty(f,u.name,{value:f[oldName],writable:true,enumerable:true,configurable:true})}}
   attachUnit(t,u)
  }
  for(let name of p.units||[])if(name)ensure(name);
  syncProgramUnits(p)
 }
 for(let tpl of S.templates||[])for(let t of tpl.types||[]){if(t.unitMissing)continue;let u=unitBy(t.unitLibraryId)||ensure(t.unit,t.minutes,t.bookMinutes);if(u)attachUnit(t,u)}
}
function unitReferences(u){return S.projects.reduce((n,p)=>n+p.types.filter(t=>t.unitLibraryId===u.id||t.unit===u.name).length,0)+(S.templates||[]).reduce((n,t)=>n+(t.types||[]).filter(t=>t.unitLibraryId===u.id||t.unit===u.name).length,0)}
function unitLibraryHTML(){return '<section><div class="row heading"><h3 class="grow">학습 단위 라이브러리</h3>'+ib('plus','단위 추가','editLibraryUnit()','primary')+'</div><p class="muted">모든 프로그램이 공유하는 기본 시간입니다. 교재별 보정값이 있으면 우선 적용합니다.</p>'+libraryUnits().map(u=>'<div class="row record-line"><div class="grow"><b>'+esc(u.name)+'</b><div class="muted">'+numberText(u.minutes)+'분 / 단위'+(u.hasLecture?' · 강의 포함 · 교재만 '+numberText(u.bookMinutes)+'분':' · 강의 없음')+(unitReferences(u)?' · '+unitReferences(u)+'개 유형 연결':'')+'</div></div>'+ib('edit','수정',"editLibraryUnit('"+u.id+"')")+iconButton('trash',"deleteLibraryUnit('"+u.id+"')",'삭제')+'</div>').join('')+'</section>'}
function editLibraryUnit(id){let u=unitBy(id);modal(u?'학습 단위 수정':'학습 단위 추가',field('단위 명칭','ulName',u?.name||'','text','required maxlength="80" '+(u&&unitReferences(u)?'readonly':''))+sel('강의 존재 여부','ulCourse',[[0,'없음 · 교재 학습'],[1,'있음 · 강의와 교재']],u?.hasLecture?1:0)+field('단위당 기본 시간 (분)','ulMin',u?.minutes??5,'number','required min=".1" max="10000" step=".1"')+'<div id="ulBookWrap">'+field('교재만 학습 (분)','ulBook',u?.bookMinutes??20,'number','min=".1" max="10000" step=".1"')+'</div><p class="muted">강의가 있을 때에만 교재만 학습하는 시간을 따로 설정합니다. 확정 과제는 유지됩니다.</p>',()=>{
 let name=unitKey(val('ulName')),minutes=Number(val('ulMin')),hasLecture=val('ulCourse')==='1',bookMinutes=hasLecture?Number(val('ulBook')):minutes;if(!safeUnitName(name)||unitBy(name)&&unitBy(name)!==u||![minutes,bookMinutes].every(t=>Number.isFinite(t)&&t>=.1&&t<=10000)||u&&unitReferences(u)&&name!==u.name)return alert('중복되지 않는 명칭과 유효한 시간을 입력하세요.'),false;
 if(u&&u.hasLecture!==hasLecture&&unitReferences(u)&&!confirm('연결된 모든 교재의 학습 방식이 변경됩니다. 확정 과제는 유지합니다. 계속할까요?'))return false;
 if(u)Object.assign(u,{name,minutes,bookMinutes,hasLecture});else S.unitLibrary.push({id:uid(),name,minutes,bookMinutes,hasLecture});
 for(let p of [...S.projects,...(S.templates||[])])for(let t of p.types||[])if(u&&t.unitLibraryId===u.id)attachUnit(t,u);
 });let update=()=>{$('ulBookWrap').hidden=val('ulCourse')!=='1';$('ulBook').disabled=val('ulCourse')!=='1';$('ulBook').required=val('ulCourse')==='1'};$('ulCourse').onchange=update;update();}
function deleteLibraryUnit(id){let u=unitBy(id);if(!u)return;let linked=unitReferences(u);if(!confirm(linked?'해당 단위와 연결된 교재가 있습니다. 단위를 삭제하면 교재의 해당 정보도 삭제됩니다. 교재·분량·학습 기록은 유지되며 새 계획은 단위를 다시 지정할 때까지 보류됩니다. 삭제할까요?':u.name+' 단위를 삭제할까요?'))return;
 for(let p of [...S.projects,...(S.templates||[])]){for(let t of p.types||[])if(t.unitLibraryId===u.id||t.unit===u.name){for(let x of S.tasks.filter(x=>x.project===p.id&&x.type===t.id&&!x.mock)){x.unitSnapshot??=t.unit;x.estimatedMinutes??=x.qty*bookMinutesFor(t,book(p,x.book),x.lectureMode);if(x.estimatedSU==null&&modeOf(p)==='su')x.estimatedSU=x.qty*suPer(t,x.lectureMode,book(p,x.book))}for(let b of p.books||[])if(b.type===t.id)delete b.timeOverrides;Object.assign(t,{unit:'',unitLibraryId:null,unitMissing:true,timeConfigured:false});}if(p.units)p.units=p.units.filter(n=>n!==u.name);if(p.types&&S.projects.includes(p))syncProgramUnits(p)}
 S.unitLibrary=S.unitLibrary.filter(x=>x.id!==id);save();render();
}
function resetBookTime(id){let p=proj(),b=book(p,id);if(!b||!confirm('이 교재의 개별 시간 보정을 해제하고 라이브러리 기본값을 사용할까요?'))return;delete b.timeOverrides;save();render()}
function bookTimeHTML(t,b){if(t.unitMissing)return '<p class="muted">학습 단위 미설정 · 유형 설정에서 다시 연결하세요.</p>';let a=bookMinutesFor(t,b,'lecture'),z=bookMinutesFor(t,b,'book');return '<div class="row book-time-line"><span class="grow muted">'+esc(numberText(a)+'분 / '+t.unit+(hasLecture(t)?' · 교재만 '+numberText(z)+'분':'')+(Object.keys(b.timeOverrides||{}).length?' · 개별 보정':' · 기본값'))+'</span>'+'</div>'}

// Structured proposals are untrusted. Only these explicit operations can mutate
// a clone of the selected program. Nothing is committed before review.
const ASSISTANT_OPS={type_add:'교재 유형 추가',type_update:'교재 유형 수정',book_add:'교재 추가',book_update:'교재 정보 수정',lecture_update:'강의 공개 갱신',mock_add:'시험지 추가',mock_update:'시험지 수정',mock_settings:'모의고사 운영 설정',block_set:'가이드라인 설정',time_set:'학습 시간 설정'};
const ASSISTANT_KEYS={
 type_add:['name','unit'],type_update:['id','unit'],
 book_add:['name','type','count','volume','status','repeat','required','releaseDate','stage','lectureModes','seriesName','seriesNo'],
 book_update:['id','name','volume','status','releaseDate','repeat','required','excluded','stage','lectureModes'],
 lecture_update:['id','count','perWeek'],mock_add:['name','season','count','first','round','owned','releaseDate','deadline'],
 mock_update:['id','name','season','owned','releaseDate','deadline','excluded'],mock_settings:['enabled','start','end'],
 block_set:['id','type','kind','level','name','start','end','days'],time_set:['densityMinutes','holidayExtra']
};
function aiAssert(ok,msg){if(!ok)throw Error(msg)}
function aiText(x,label,max=160){aiAssert(typeof x==='string'&&x.trim()&&x.length<=max,label+' 확인 필요');return x.trim()}
function aiInt(x,lo,hi,label){aiAssert(Number.isInteger(x)&&x>=lo&&x<=hi,label+' 확인 필요');return x}
function aiDate(x,label){aiAssert(x===''||realDate(x),label+' 확인 필요');return x}
function aiBoolean(x,label){aiAssert(typeof x==='boolean',label+' 확인 필요');return x}
function aiFind(xs,id,label){let a=xs.find(x=>x.id===id);aiAssert(a,label+' ID를 찾을 수 없습니다.');return a}
function aiType(p,ref){let a=p.types.filter(t=>t.id===ref||t.name===ref);aiAssert(a.length===1,'교재 유형이 없거나 모호합니다: '+String(ref));return a[0]}
function aiTypeFields(t,a){if('days'in a){aiAssert(Array.isArray(a.days)&&a.days.length&&a.days.every(d=>Number.isInteger(d)&&d>=1&&d<=6)&&new Set(a.days).size===a.days.length,'배정 요일 확인 필요');t.days=[...a.days].sort((a,b)=>a-b);t.dayReview=false}if('repeatGap'in a)t.repeatGap=aiInt(a.repeatGap,0,3650,'회독 간격');if('max'in a)t.max=aiInt(a.max,1,100000,'일일 최대량')}
function aiBookFields(p,b,t,a,isNew){
 let tasks=S.tasks.filter(x=>x.book===b.id),open=hasOpenBookTasks(b);
 if('name'in a)b.name=aiText(a.name,'교재명');if('status'in a){aiAssert(['ready','planned'].includes(a.status),'출시 상태 확인 필요');aiAssert(!tasks.length||a.status===b.status,'배정 기록이 있는 교재의 출시 상태는 변경 불가');b.status=a.status}
 if('volume'in a){let v=aiInt(a.volume,1,100000,'확정 분량');aiAssert(!tasks.length||v===b.volume,'기존 배정 기록이 있는 확정량은 변경 불가');aiAssert(!b.sections?.length||b.sections.reduce((n,x)=>n+x.qty,0)===v,'단원 합계와 확정량 불일치');b.volume=v}
 if('expectedVolume'in a){let v=a.expectedVolume===null?null:aiInt(a.expectedVolume,1,100000,'예상 분량');aiAssert(expectedSectionsFit(p,b,v),'예상 단원 합계 확인 필요');saveExpected(p,b,v)}
 if('repeat'in a){let v=aiInt(a.repeat,hasLecture(t)&&b.status==='ready'?2:1,100,'최대 회독');aiAssert(!tasks.length||v===b.repeat,'배정 기록이 있는 회독은 변경 불가');b.repeat=v}
 if('required'in a)b.required=aiBoolean(a.required,'필수 교재 여부');
 if('stage'in a)b.stage=aiInt(a.stage,1,1000,'커리큘럼 단계');
 if('excluded'in a)b.excluded=aiBoolean(a.excluded,'배제 여부');
 if('releaseDate'in a){let d=aiDate(a.releaseDate,'출시일');aiAssert(!tasks.some(x=>!x.done&&!x.cancelled&&x.date>=today()&&d&&x.date<d),'확정 과제와 출시일 충돌');Object.assign(b,{available:d,releaseDate:d,releaseKind:d?'exact':'unknown',releaseLabel:'',remindDate:''})}
 if(b.status==='ready'&&hasLecture(t))b.repeat=Math.max(2,b.repeat||1);
 if('lectureModes'in a){aiAssert(hasLecture(t)&&Array.isArray(a.lectureModes)&&a.lectureModes.length===b.repeat&&a.lectureModes.every(isLectureMode),'회독별 강의 수강 여부 확인 필요');aiAssert(!tasks.length||JSON.stringify(a.lectureModes)===JSON.stringify(lectureModes(b,b.repeat)),'확정 기록이 있는 회독 방식은 변경 불가');b.lectureModes=[...a.lectureModes]}
 if(hasLecture(t)){b.lectureModes=lectureModes(b,b.repeat);b.lectureRelease??={count:0,perWeek:3,rateConfigured:false}}
 aiAssert(b.status!=='ready'||b.volume>0,'출시 교재의 확정 분량 필요');aiAssert(b.status==='ready'||!('volume'in a||'repeat'in a||'lectureModes'in a),'미출시 교재는 확정량·회독·학습 방식 입력 불가');
}
function aiMockFields(e,a){if('name'in a)e.baseName=aiText(a.name,'시험지명',200);if('season'in a){aiAssert(typeof a.season==='string'&&a.season.length<=80,'시즌 확인 필요');e.season=a.season.trim()}if('owned'in a)e.owned=aiBoolean(a.owned,'보유 여부');if('excluded'in a)e.excluded=aiBoolean(a.excluded,'배제 여부');for(let k of ['releaseDate','deadline'])if(k in a)e[k]=aiDate(a[k],k==='deadline'?'마감일':'출시일');aiAssert(!e.releaseDate||!e.deadline||e.releaseDate<=e.deadline,'출시일이 마감일보다 늦음');e.name=mockName(e.baseName,e.season,e.round);}
function aiExecute(p,a){
 aiAssert(a&&typeof a==='object'&&!Array.isArray(a)&&Object.hasOwn(ASSISTANT_KEYS,a.op),'지원하지 않는 조작');
 aiAssert(Object.keys(a).every(k=>k==='op'||ASSISTANT_KEYS[a.op].includes(k)),'허용되지 않는 입력 항목');
 let op=a.op,t,b,c,e;
 switch(op){
 case 'type_add':{let name=aiText(a.name,'유형명'),u=unitBy(a.unit);aiAssert(u,'등록된 라이브러리 단위를 선택하세요.');aiAssert(!p.types.some(t=>t.name===name),'이미 같은 유형이 있습니다.');t=attachUnit({id:uid(),name,representative:'',volume:1,count:0,repeat:a.repeat===undefined?1:aiInt(a.repeat,1,100,'회독'),max:20,repeatGap:0,burden:1,schema070:true,days:defaultDays()},u);aiTypeFields(t,a);p.types.push(t);syncProgramUnits(p);return name+' · '+u.name}
 case 'type_update':t=aiFind(p.types,a.id,'유형');if('unit'in a){let u=unitBy(a.unit);aiAssert(u&&(t.unitMissing||t.unit===u.name||!p.books.some(b=>b.type===t.id)),'연결된 유형의 단위를 변경할 수 없습니다.');attachUnit(t,u);syncProgramUnits(p)}return t.name;
 case 'book_add':{t=aiType(p,a.type);let name=aiText(a.name,'교재명'),count=a.count===undefined?1:aiInt(a.count,1,100,'권수'),seriesId=count>1?uid():null;aiAssert(a.status===undefined||a.status==='planned'||a.status==='ready','출시 상태 확인 필요');aiAssert(count===1||a.status!=='ready','여러 출시 교재의 확정량은 권별로 지정하세요.');aiAssert(a.seriesNo===undefined||count===1,'개별 권 번호는 한 권씩 등록하세요.');
 let groupName=a.seriesName===undefined?(count>1?name:''):aiText(a.seriesName,'시리즈명');if(groupName&&count===1){aiAssert(a.seriesNo!==undefined,'개별 권 번호 필요');seriesId=p.books.find(b=>b.seriesName===groupName&&b.type===t.id)?.seriesId||uid()}
 let labels=bookRegisterNames(name,count);for(let [i,label] of labels.entries()){aiAssert(!p.books.some(b=>b.name===label),'중복 교재: '+label);let no=count>1?i+1:a.seriesNo!==undefined?aiInt(a.seriesNo,1,10000,'권 번호'):null;if(seriesId){aiAssert(!p.books.some(b=>b.seriesId===seriesId&&b.seriesNo===no),'중복 권 번호')}
 b={id:uid(),name:label,type:t.id,status:'planned',volume:0,expectedVolume:null,repeat:t.repeat||1,difficulty:0,priority:2,stage:1,sections:[],expectedSections:[],excluded:false,schema060:true,schema070:true,available:'',source:'',checked:'',releaseDate:'',releaseKind:'unknown',releaseLabel:'',remindDate:'',...(seriesId?{seriesId,seriesName:groupName,seriesNo:no}:{})};let fields={...a,name:label};aiBookFields(p,b,t,fields,true);p.books.push(b)}return name+' · '+count+'권'}
 case 'book_update':b=aiFind(p.books,a.id,'교재');t=typ(p,b.type);aiBookFields(p,b,t,a,false);aiAssert(!p.books.some(x=>x!==b&&x.name===b.name),'중복 교재명');return b.name;
 case 'lecture_update':b=aiFind(p.books,a.id,'강좌');aiAssert(hasLecture(typ(p,b.type)),'강좌만 가능');{let n='count'in a?aiInt(a.count,0,planningVolume(b)||100000,'공개 강의 수'):confirmedLectures(b),r='perWeek'in a?aiInt(a.perWeek,0,100000,'주당 공개 속도'):weeklyLectureRate(b);aiAssert(!S.tasks.some(x=>x.book===b.id&&x.lectureMode==='lecture'&&!x.done&&!x.cancelled&&x.date>=today()&&x.to>n),'확정된 강의 과제와 공개 수 충돌');b.lectureRelease={count:n,perWeek:r,rateConfigured:'perWeek'in a||!!b.lectureRelease?.rateConfigured};return b.name+' · '+n+'강 공개 / 주 '+r+'강'}
 case 'mock_add':{c=p.mockPlan??=mockConfig(p);let count=a.count===undefined?1:aiInt(a.count,1,200,'회분 수'),first=a.first===undefined?1:aiInt(a.first,1,9999,'시작 회차');aiAssert(a.round===undefined||count===1,'개별 회차는 한 회씩 지정하세요.');for(let i=0;i<count;i++){e={id:uid(),baseName:aiText(a.name,'시험지명',200),season:'',round:a.round===undefined?(count===1&&a.first===undefined?null:first+i):aiInt(a.round,1,9999,'회차'),owned:false,excluded:false,releaseDate:'',deadline:''};aiMockFields(e,a);aiAssert(!c.exams.some(x=>x.name===e.name),'중복 시험지: '+e.name);c.exams.push(e)}return a.name+' · '+count+'회분'}
 case 'mock_update':c=p.mockPlan??=mockConfig(p);e=aiFind(c.exams,a.id,'시험지');aiMockFields(e,a);aiAssert(!c.exams.some(x=>x!==e&&x.name===e.name),'중복 시험지명');aiAssert(!mockTasks(p).some(x=>x.mockId===e.id&&!x.done&&x.date>=today()&&!mockEligible({...e,excluded:false},x.date)),'확정 시험과 새 조건 충돌');return e.name;
 case 'mock_settings':c=p.mockPlan??=mockConfig(p);if('enabled'in a)c.enabled=aiBoolean(a.enabled,'운영 여부');if('start'in a)c.start=aiDate(a.start,'시작일');if('end'in a)c.end=aiDate(a.end,'종료일');aiAssert((!c.start||c.start>=p.start)&&(!c.end||c.end<=p.end)&&(!c.start||!c.end||c.start<=c.end),'프로그램 기간 확인 필요');return p.name;
 case 'time_set':{let m=a.densityMinutes??baseTimes(p),extra=a.holidayExtra??holidayExtra(p);aiAssert(Array.isArray(m)&&m.length===3&&m.every(x=>Number.isInteger(x)&&x>=1&&x<=1440)&&m[0]<=m[1]&&m[1]<=m[2]&&Number.isInteger(extra)&&extra>=0&&m[2]+extra<=1440,'단계별 시간 확인 필요');Object.assign(p,{densityMinutes:[...m],holidayExtra:extra,minutes:m[0],holidayMinutes:m[0]+extra,densityReview:false});return m.join(' / ')+'분 · 휴일 +'+extra+'분'}
 case 'block_set':{let old=a.id?aiFind(p.blocks,a.id,'블록'):null,ref=a.type??old?.type;let tr=ref===DENSITY?DENSITY:aiType(p,ref).id,start=a.start??old?.start,end=a.end??old?.end;aiAssert(realDate(start)&&realDate(end)&&start>=p.start&&end<=p.end&&start<=end,'블록 기간 확인 필요');aiAssert(!old||(old.type===DENSITY)===(tr===DENSITY),'밀도 트랙 변경 불가');let o={id:old?.id||uid(),type:tr,start,end,density:100};if(tr===DENSITY){let level=aiInt(a.level??old?.level,1,3,'밀도 단계');aiAssert(!p.blocks.some(x=>x.type===DENSITY&&x.id!==o.id&&x.start<=end&&x.end>=start),'밀도 구간 중첩');Object.assign(o,{kind:'density',level,name:level+'단계',color:['#777b93','#557bc0','#bd8244'][level-1],difficulty:0})}else{let days=a.days??(old?blockDays(old,p):defaultDays());aiAssert(Array.isArray(days)&&days.length&&days.length===new Set(days).size&&days.every(d=>defaultDays().includes(d)),'블록 배정 요일 확인 필요');o.days=cleanDays(days);let kind=a.kind??old?.kind??'steady';aiAssert(['steady','focus'].includes(kind),'블록 기능 확인 필요');Object.assign(o,{kind,name:a.name===undefined?kindLabel(kind):aiText(a.name,'블록 이름'),color:colorSet[kind],difficulty:0})}if(old)Object.assign(old,o);else p.blocks.push(o);return o.name+' · '+start+' ~ '+end}
 }
}
function aiValidate(pid,actions){aiAssert(Array.isArray(actions)&&actions.length<=100,'최대 100개 조작을 검토할 수 있습니다.');let live=S,copy=structuredClone(S),labels=[];try{S=copy;let p=aiFind(S.projects,pid,'프로그램');aiAssert(!p.archived,'보관된 프로그램에는 적용할 수 없습니다.');let initial=p.books.length+mockConfig(p).exams.length;for(let [i,a] of actions.entries()){try{labels.push(aiExecute(p,a))}catch(e){throw Error((i+1)+'번째 조작: '+e.message)}aiAssert(p.books.length+mockConfig(p).exams.length-initial<=300,'한 번에 최대 300권/회분');}aiAssert(validBackup(copy),'등록 데이터 형식 오류');return {copy,labels}}finally{S=live}}
let aiDraft=null,aiUndo=null;
function assistantContext(p){return {version:'0.9.2',today:today(),program:{id:p.id,name:p.name,start:p.start,end:p.end,allocationMode:p.allocationMode,densityMinutes:baseTimes(p),holidayExtra:holidayExtra(p),types:p.types.map(t=>({id:t.id,name:t.name,unit:t.unit,unitMissing:!!t.unitMissing,})),books:p.books.map(b=>({id:b.id,name:b.name,type:b.type,status:b.status,volume:planningVolume(b)||null,repeat:b.status==='ready'?maxRepeat(p,b):null,repeatMin:b.status==='ready'?minRepeat(p,b):null,required:!!b.required,releaseDate:bookReleaseDate(b),lectureModes:b.lectureModes,lectureRelease:b.lectureRelease,excluded:!!b.excluded,stage:b.stage,seriesName:b.seriesName,seriesNo:b.seriesNo})),blocks:p.blocks.map(b=>({id:b.id,type:b.type,kind:b.kind,level:b.level,start:b.start,end:b.end,name:b.name,days:b.type===DENSITY?undefined:blockDays(b,p)})),mock:mockConfig(p)},unitLibrary:libraryUnits().map(({name,minutes,bookMinutes,hasLecture})=>({name,minutes,bookMinutes,hasLecture})),operations:ASSISTANT_KEYS}}
function openAssistant(){
 aiDraft={seq:0,pid:proj()?.id||S.projects.find(p=>!p.archived)?.id||'',snapshot:null,actions:[],labels:[]};
 $('dlg').innerHTML='<h2 tabindex="-1" autofocus>AI 도우미</h2><p class="muted">교재·모의고사·가이드라인·학습 시간 변경을 제안받고 확인 후 반영합니다.</p>'+sel('대상 프로그램','aiPid',[['','선택'],...S.projects.filter(p=>!p.archived).map(p=>[p.id,p.name])],aiDraft.pid)+'<label>요청<textarea id="aiPrompt" rows="4" maxlength="6000" placeholder="예: 사진에 나온 월간지와 모의고사만 등록하고, 발송일을 출시 예정일로 사용해 줘."></textarea></label><label>커리큘럼 이미지 (선택, 최대 6장)<input id="aiImages" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple></label><label class="choice"><input id="aiPlan" type="checkbox"> 연간 미리보기 요약 함께 전송 (선택)</label><div class="row">'+btn('AI 요청','askAssistant()','primary')+btn('닫기','closeDialog()')+'</div><p id="aiStatus" class="muted">'+(S.settings.api.enabled&&getApiToken()?'AI 연결 설정됨':'API 미연결 · 직접 조작안 검토는 가능')+'</p><details><summary>직접 조작안 입력 (연결 점검용)</summary><label>조작안 JSON<textarea id="aiManual" rows="6" placeholder=\'{"actions":[]}\'></textarea></label>'+btn('검토','reviewManualAssistant()')+'</details><div id="aiReview"></div>'+(aiUndo?btn('직전 AI 적용 취소','undoAssistant()'):'');showDialog();
}
function aiResponse(x){aiAssert(x&&typeof x==='object'&&Array.isArray(x.actions)&&x.actions.length<=100,'조작안 응답 형식 오류');return {actions:x.actions,summary:typeof x.summary==='string'?x.summary.slice(0,3000):'',questions:Array.isArray(x.questions)?x.questions.filter(q=>typeof q==='string').slice(0,20).map(q=>q.slice(0,500)):[]}}
function reviewManualAssistant(){try{let p=aiFind(S.projects,val('aiPid'),'프로그램'),x=aiResponse(JSON.parse(val('aiManual')));receiveAssistant(p.id,x)}catch(e){$('aiStatus').textContent=e.message}}
async function askAssistant(){
 let d=aiDraft,api=S.settings.api,p=S.projects.find(x=>x.id===val('aiPid')),prompt=val('aiPrompt').trim(),files=Array.from($('aiImages').files||[]),status=$('aiStatus');
 if(simDate)return alert('시범 운영에서는 API를 요청하지 않습니다.');
 if(!p||!prompt)return alert('프로그램과 요청을 입력하세요.');
 if(!api.enabled||!api.url?.startsWith('https://')||!getApiToken())return alert('백업 / 설정에서 AI 서버와 개인 접속 토큰을 먼저 설정하세요.');
 if(files.length>6||files.some(f=>!['image/png','image/jpeg','image/webp','image/gif'].includes(f.type)||f.size>8*1024*1024)||files.reduce((n,f)=>n+f.size,0)>16*1024*1024)return alert('이미지당 8MB, 전체 16MB, 최대 6장까지 선택하세요.');
 if(!confirm('선택한 프로그램의 교재·가이드라인 설정, 입력한 요청과 이미지를 AI 서버로 보낼까요? 비용이 발생할 수 있습니다. 학습 기록 원문·점수·개인 문구·API 키는 보내지 않습니다. 미리보기 요약을 선택하면 계산된 학습량도 전송됩니다.'))return;
 let seq=++d.seq,context=assistantContext(p),signature=JSON.stringify(p);status.textContent='분석 중…';$('aiReview').innerHTML='';
 try{if($('aiPlan')?.checked){let f=forecast(p);context.preview={start:f.start,months:Object.entries(f.rows.flatMap(r=>r.tasks).reduce((m,t)=>{let k=t.date.slice(0,7);m[k]??={tasks:0,minutes:0};m[k].tasks++;m[k].minutes+=t.minutes||0;return m},{})).map(([month,x])=>({month,...x})),books:f.books.map(b=>({name:b.name,goal:b.goal,projected:b.projected}))}}let images=await Promise.all(files.map(imageData)),response=await fetch(api.url+'/assistant',{method:'POST',headers:apiHeaders(),credentials:'omit',body:JSON.stringify({prompt,images,context})});if(!response.ok)throw Error('HTTP '+response.status);let x=aiResponse(await response.json());if(aiDraft!==d||seq!==d.seq||!$('dlg').open||$('aiStatus')!==status)return;if(JSON.stringify(S.projects.find(q=>q.id===p.id))!==signature)throw Error('프로그램이 변경되었습니다. 다시 요청하세요.');receiveAssistant(p.id,x)}catch(e){if(aiDraft===d&&seq===d.seq)status.textContent='요청 실패: '+e.message}
}
function receiveAssistant(pid,x){aiDraft.pid=pid;aiDraft.snapshot=JSON.stringify(S.projects.find(p=>p.id===pid));aiDraft.librarySnapshot=JSON.stringify(S.unitLibrary);aiDraft.actions=x.actions;aiDraft.summary=x.summary;aiDraft.questions=x.questions;aiDraft.checked=x.actions.map(()=>true);drawAssistantReview()}
const AI_LABELS={required:'필수 교재',id:'대상 ID',name:'이름',unit:'학습 단위',type:'유형',days:'배정 요일',repeatGap:'회독 간격(일)',max:'일일 상한',count:'수량',expectedVolume:'예상 분량',volume:'확정 분량',status:'출시 상태',repeat:'회독',difficulty:'난이도',releaseDate:'출시 예정일',deadline:'사용 마감일',stage:'커리큘럼 단계',lectureModes:'회독 방식',seriesName:'시리즈',seriesNo:'권 번호',perWeek:'주당 공개 수',season:'시즌',first:'시작 회차',round:'회차',owned:'보유 여부',excluded:'배제',enabled:'운영 여부',start:'시작일',end:'종료일',kind:'블록 기능',level:'밀도 단계',densityMinutes:'단계별 시간(분)',holidayExtra:'휴일 추가 시간(분)'};
function aiReadable(a){let p=S.projects.find(p=>p.id===aiDraft.pid);return Object.entries(a||{}).filter(([k])=>k!=='op').map(([k,v])=>{let text=Array.isArray(v)?v.map(x=>k==='days'?weekdays[x]:k==='lectureModes'?(x==='lecture'?'수강 + 교재':'교재만'):String(x)).join(' · '):v===true?'예':v===false?'아니오':v===null?'미정':v==='ready'?'출시':v==='planned'?'미출시':String(v||'미지정');if(k==='id'||k==='type')text=[...p.types,...p.books,...p.blocks,...mockConfig(p).exams].find(x=>x.id===v)?.name||text;return '<div class="row ai-field"><small class="muted">'+esc(AI_LABELS[k]||k)+'</small><span class="grow">'+esc(text)+'</span></div>'}).join('')}
function drawAssistantReview(){
 let d=aiDraft;let result='';try{let v=aiValidate(d.pid,d.actions.filter((_,i)=>d.checked[i]));result='<p class="muted">'+v.labels.length+'개 조작 검증 완료. 아래 내용을 확인하세요.</p>'}catch(e){result='<p class="notice">'+esc(e.message)+'</p>'}
 $('aiStatus').textContent='검토 준비 · 아직 반영되지 않았습니다.';
 $('aiReview').innerHTML='<h3>조작안 검토</h3>'+(d.summary?'<p>'+esc(d.summary)+'</p>':'')+(d.questions.length?'<div class="notice"><b>추가 확인 사항</b>'+d.questions.map(x=>'<p>'+esc(x)+'</p>').join('')+'</div>':'')+result+d.actions.map((a,i)=>'<div class="ai-action"><label class="choice"><input type="checkbox" '+(d.checked[i]?'checked':'')+' onchange="aiDraft.checked['+i+']=this.checked"><b>'+esc(ASSISTANT_OPS[a?.op]||'미지원 조작')+'</b></label>'+aiReadable(a)+'<details><summary>입력값 수정 (JSON)</summary><label>입력 내용<textarea id="aiAction'+i+'" rows="4" spellcheck="false">'+esc(JSON.stringify(a,null,2))+'</textarea></label></details></div>').join('')+(d.actions.length?'<div class="row">'+btn('수정 내용 다시 검증','recheckAssistant()')+btn('선택 조작 적용','commitAssistant()','primary')+'</div>':'<p class="muted">적용할 조작이 없습니다.</p>');
}
function readAssistantActions(){let d=aiDraft;return d.actions.map((a,i)=>d.checked[i]?JSON.parse(val('aiAction'+i)):a)}
function recheckAssistant(){try{aiDraft.actions=readAssistantActions();drawAssistantReview()}catch(e){$('aiStatus').textContent='JSON 확인: '+e.message}}
function commitAssistant(){try{let d=aiDraft,p=aiFind(S.projects,d.pid,'프로그램');aiAssert(val('aiPid')===d.pid,'대상 프로그램이 변경되었습니다. 다시 검토하세요.');aiAssert(JSON.stringify(p)===d.snapshot&&JSON.stringify(S.unitLibrary)===d.librarySnapshot,'검토 중 설정이 변경되었습니다. 다시 요청하세요.');let a=readAssistantActions().filter((_,i)=>d.checked[i]);aiAssert(a.length,'적용할 조작을 선택하세요.');let {copy,labels}=aiValidate(d.pid,a);if(!confirm(p.name+'에 '+labels.length+'개 조작을 적용할까요?\n'+labels.join('\n')))return;let before=S;localStorage.setItem(simDate?TEST_KEY:LIVE_KEY,JSON.stringify(simDate?{date:simDate,state:copy}:copy));S=copy;closeDialog();render(false,true);save();aiUndo={before,after:JSON.stringify(S),simDate};toast('AI 조작을 적용했습니다.')}catch(e){$('aiStatus').textContent='적용 실패: '+e.message}}
function undoAssistant(){if(!aiUndo||aiUndo.simDate!==simDate||JSON.stringify(S)!==aiUndo.after)return alert('적용 이후 기록이나 설정이 변경되어 자동 취소할 수 없습니다.');if(!confirm('직전 AI 조작만 취소할까요?'))return;try{let before=aiUndo.before;localStorage.setItem(simDate?TEST_KEY:LIVE_KEY,JSON.stringify(simDate?{date:simDate,state:before}:before));S=before;aiUndo=null;closeDialog();render();save();toast('직전 AI 조작을 취소했습니다.')}catch(e){alert('취소 저장 실패: '+e.message)}}
Object.assign(paths,{assistant:'<path d="M12 2l2.5 6.5L21 11l-6.5 2.5L12 20l-2.5-6.5L3 11l6.5-2.5L12 2zM20 2v4m-2-2h4"/>'});

migrate();showTheme();save();render();$('buildVersion').textContent='v0.9.2';if(typeof window!=='undefined'){bindDrag();$('contextVeil').addEventListener('click',closeContext);window.addEventListener('keydown',e=>{if(e.key==='Escape')closeContext()});let resizeTimer;window.addEventListener('resize',()=>{if(fitZoom&&['project','timeline'].includes(page)&&!$('dlg').open){clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(!$('dlg').open)render()},160)}});$('dlg').addEventListener('close',()=>{if($('dlg').contains(document.activeElement)&&document.activeElement?.matches?.('input,textarea,select'))document.activeElement.blur()})}
let reminded='',lastLearningDay=today();function checkReminder(){if(!simDate&&today()!==lastLearningDay&&!$('dlg').open){if(date===lastLearningDay)date=today();lastLearningDay=today();render();}if(refreshNotifications()){paintBell();if(page==='notifications'&&!$('dlg').open)render()}if(simDate)return;if(!$('dlg').open&&!duplicateDialogOpen()&&activateDue())render();let r=reminder(),key=today()+r;if(r&&key!==reminded&&!document.hidden&&!$('dlg').open){reminded=key;$('dlg').innerHTML='<h2 tabindex="-1" autofocus>'+esc(r)+'</h2><div class="row"><button class="primary" onclick="closeDialog();date=today();go(\''+(r.startsWith('일일')?'daily':'feedback')+'\')">이동</button><button onclick="closeDialog()">나중에</button></div>';showDialog()}};setInterval(checkReminder,60000);if(typeof document.addEventListener==='function')document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkReminder()});
if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>reg.update()).catch(()=>{});
