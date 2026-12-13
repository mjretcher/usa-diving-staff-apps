/* ─────────────────────────────────────────────────────────────────────────
   WHOLE MEET BOARD: every day of an already-built meet as a column.

   "Plan events" is for placing rounds on days when a meet starts from
   nothing. This board is for rearranging a meet that already exists (a saved
   schedule or a template such as 2027 USA Nationals): every day side by side,
   every block as a card, every event as a chip inside its session card.

     • Drag a block (its header) to any gap in any column. It lands exactly
       there and the day makes room for it.
     • Drag an event chip onto another session card to add it to that session,
       or onto a gap to give it a session of its own at that spot.
     • Click chips to select several (or use "Select"), then drag any one of
       them, or use "Move selected": each group keeps its session, so moving
       all synchro to Day 1 moves the synchro prelim session and the synchro
       final session together, in order.

   Timing is never invented here. Times come from calcSessTiming() like
   everywhere else. After a move the touched days are laid out one of two
   ways (see layDay): keep every other block's clock time and let Open
   Training give way (default), or the app's own "Re-stack times" rule.
   Every move is one upd(), so Cmd+Z undoes it in one step.

   Events that run together move together: a combined pair (combinedWith)
   and a simultaneous group (simulGroup) are one chip. Blocks that run
   alongside another block (parallel) travel with that block.
   ───────────────────────────────────────────────────────────────────────── */
(function(){
'use strict';

const ROUND_RANK={Qualifier:0,Prelim:1,Semifinal:2,Final:3};
const ROUND_SHORT={Qualifier:'Q',Prelim:'P',Semifinal:'S',Final:'F'};
const ROUND_WORD={Qualifier:'Qualifier',Prelim:'Prelims',Semifinal:'Semis',Final:'Final'};
// Session fields that describe how a session runs (timing, broadcast, tags).
// A session split off by an event drop copies these from where the event came
// from; who works it (judges, announcer order) and its wording do not copy.
const NO_COPY=new Set(['id','events','title','announcer','judges','note','noteInternal','parallel','parallelWith','parallelOffset','plannerRound','timing']);

let drag=null; // {kind:'sess',id} | {kind:'ev',keys:[...]}

function isComp(ev){return ev&&ev.style!=='Custom Block'}
function evKey(e){return `${e.level}|${e.gender}|${e.apparatus}|${e.style||'Individual'}`}
function restackOn(){return UI.mbRestack===true}
function dayOpen(s,dayId){const d=s.meet.days.find(x=>x.id===dayId);return d&&d.openMinutes!=null?Number(d.openMinutes):0}
function emptyDayStart(s,dayId){const d=s.meet.days.find(x=>x.id===dayId);return d&&d.openMinutes!=null?Number(d.openMinutes):420}
function stackOf(s,dayId,except){
  return s.sessions.filter(x=>x.dayId===dayId&&!isParallel(x)&&!(except&&except.has(x.id)))
    .sort((a,b)=>Number(a.warmupStartMinutes)-Number(b.warmupStartMinutes));
}
function endOf(sess){return calcSessTiming(sess).sessionEndMinutes+Number(sess.bufferMinutes||0)}

// ── event groups (one chip each) ────────────────────────────────────────
// Union of combinedWith pairs and simulGroup sets inside one session. The
// group's key is its first event's id.
function groupsOf(sess){
  const evs=sess.events.filter(isComp);
  const parent=new Map(evs.map(e=>[e.id,e.id]));
  const find=id=>{while(parent.get(id)!==id)id=parent.get(id);return id};
  const join=(a,b)=>{if(!parent.has(a)||!parent.has(b))return;const ra=find(a),rb=find(b);if(ra!==rb)parent.set(rb,ra)};
  const bySimul=new Map();
  evs.forEach(e=>{
    if(e.combinedWith)join(e.combinedWith,e.id);
    if(e.simulGroup){if(bySimul.has(e.simulGroup))join(bySimul.get(e.simulGroup),e.id);else bySimul.set(e.simulGroup,e.id);}
  });
  const out=new Map();
  evs.forEach(e=>{const r=find(e.id);if(!out.has(r))out.set(r,[]);out.get(r).push(e)});
  return [...out.values()].map(list=>({key:list[0].id,events:list}));
}
function findGroup(s,key){
  for(const sess of s.sessions){
    if(sess.isPractice)continue;
    const g=groupsOf(sess).find(x=>x.key===key);
    if(g)return{sess,group:g};
  }
  return null;
}

// ── laying out a day ────────────────────────────────────────────────────
// Open Training is filler: in the 2025-style schedules it runs whenever the
// pool isn't hosting an event, so its length is whatever the gap is. A plain
// practice block with no flights whose name says training is treated that way.
function isFiller(sess){
  if(!sess.isPractice||sess.fitToClose||(sess.flights&&sess.flights.length))return false;
  const lbl=`${sess.title||''} ${(sess.events[0]&&(sess.events[0].customLabel||''))||''}`;
  return /\b(open\s+)?training\b|\bopen pool\b/i.test(lbl);
}
function squeezeNote(){return squeezed?` · ${squeezed} open training block${squeezed===1?'':'s'} squeezed out`:''}
function setDur(sess,mins){if(sess.events[0])sess.events[0].customDurationMinutes=Math.max(0,Math.round(mins))}
let squeezed=0; // filler blocks removed by the last move (for the toast)

// order: the day's stacked (non-parallel) sessions in their new order.
// anchor: where the day starts. ins: index where moved blocks were inserted
// (or -1). moved: ids of blocks this move placed.
//
// "Re-stack the day": the app's own Re-stack rule, every block back-to-back
// from the anchor.
// "Keep times" (default): every block that didn't move keeps its clock time
// unless something now overlaps it, in which case it is pushed later. Open
// Training gives way first: it shrinks to make room and stretches to fill a
// gap left behind, so a 4:30 PM qualifier stays at 4:30 PM.
function layDay(s,dayId,order,anchor,ins,moved){
  const open=dayOpen(s,dayId);
  if(restackOn()){
    for(let i=0;i<order.length;i++){
      order[i].warmupStartMinutes=i===0?anchor:Math.max(ruUp(endOf(order[i-1]),5),open);
    }
    positionParallels(s,dayId);
    return;
  }
  const fill=order.map(x=>isFiller(x)&&!moved.has(x.id));
  const origStart=order.map(x=>Number(x.warmupStartMinutes));
  const origEnd=order.map(x=>calcSessTiming(x).sessionEndMinutes);
  // Where the moved run starts.
  let D=null;
  if(ins>=0){
    let k=ins;const run=[];while(k<order.length&&moved.has(order[k].id)){run.push(order[k]);k++;}
    let total=0;run.forEach(m=>{total=ruUp(total,5)+(calcSessTiming(m).sessionEndMinutes-Number(m.warmupStartMinutes))+Number(m.bufferMinutes||0)});
    let prevFixed=-1;for(let j=ins-1;j>=0;j--){if(!fill[j]){prevFixed=j;break;}}
    const lo=prevFixed<0?anchor:Math.max(ruUp(endOf(order[prevFixed]),5),open);
    const before=ins>0?ins-1:-1;
    let nextFixed=-1;for(let j=k;j<order.length;j++){if(!fill[j]){nextFixed=j;break;}}
    if(ins===0)D=anchor;
    else if(before>=0&&fill[before]){
      if(nextFixed>=0){const want=Math.floor((origStart[nextFixed]-total)/5)*5;D=Math.max(lo,want);}
      else D=Math.max(lo,ruUp(origEnd[before],5));
    }else D=lo;
  }
  // Pass 1: blocks that are not filler.
  let last=-Infinity,inRun=false;
  for(let i=0;i<order.length;i++){
    if(fill[i])continue;
    const x=order[i];
    let want;
    if(moved.has(x.id)){want=inRun||D==null?last:D;inRun=true;}
    else{inRun=false;want=origStart[i];}
    const st=Math.max(want,last===-Infinity?want:ruUp(last,5),open);
    x.warmupStartMinutes=st;
    last=endOf(x);
  }
  // Pass 2: filler runs from the block before it to the block after it.
  const drop=new Set();
  for(let i=0;i<order.length;i++){
    if(!fill[i])continue;
    const x=order[i];
    const prev=(()=>{for(let j=i-1;j>=0;j--)if(!drop.has(order[j].id))return order[j];return null})();
    const st=prev?Math.max(ruUp(endOf(prev),5),open):Math.min(origStart[i],anchor);
    const nx=order[i+1];
    const en=nx&&!fill[i+1]?Number(nx.warmupStartMinutes):Math.max(origEnd[i],st);
    if(en-st<5){drop.add(x.id);continue;}
    x.warmupStartMinutes=st;setDur(x,en-st);
  }
  if(drop.size){squeezed+=drop.size;s.sessions=s.sessions.filter(x=>!drop.has(x.id));}
  positionParallels(s,dayId);
}
// Blocks pinned alongside `sess` (and anything pinned to those), all days.
function attachedTo(s,sess){
  const out=[];const seen=new Set([sess.id]);let frontier=[sess.id];
  while(frontier.length){
    const next=[];
    s.sessions.forEach(x=>{if(isParallel(x)&&x.parallelWith&&frontier.includes(x.parallelWith)&&!seen.has(x.id)){seen.add(x.id);out.push(x);next.push(x.id);}});
    frontier=next;
  }
  return out;
}
// Put `sessions` (in this order) on dayId before `beforeId` (null = end of
// day) and lay out the target day and every day they left.
function placeSessions(s,sessions,dayId,beforeId){
  if(!sessions.length)return;
  const movedIds=new Set(sessions.map(x=>x.id));
  // Dropped just above one of the blocks being moved: land before the first
  // block after it that is staying.
  if(beforeId&&movedIds.has(beforeId)){
    const cur=stackOf(s,dayId);const i=cur.findIndex(x=>x.id===beforeId);
    const next=i<0?null:cur.slice(i).find(x=>!movedIds.has(x.id));
    beforeId=next?next.id:null;
  }
  const fromDays=new Map(); // dayId -> anchor before the move
  sessions.forEach(x=>{if(x.dayId!==dayId&&!fromDays.has(x.dayId)){const st=stackOf(s,x.dayId);fromDays.set(x.dayId,st.length?Number(st[0].warmupStartMinutes):null);}});
  const before=stackOf(s,dayId);
  const anchor=before.length?Number(before[0].warmupStartMinutes):emptyDayStart(s,dayId);
  sessions.forEach(x=>{
    x.dayId=dayId;
    attachedTo(s,x).forEach(p=>{p.dayId=dayId});
  });
  const rest=stackOf(s,dayId,movedIds);
  let idx=beforeId?rest.findIndex(x=>x.id===beforeId):-1;
  if(idx<0)idx=rest.length;
  const order=rest.slice(0,idx).concat(sessions.filter(x=>!isParallel(x)),rest.slice(idx));
  layDay(s,dayId,order,anchor,idx,movedIds);
  // Floating alongside blocks dropped on a day keep their own clock time.
  fromDays.forEach((oldAnchor,fd)=>{
    const st=stackOf(s,fd);
    if(!st.length){positionParallels(s,fd);return;}
    layDay(s,fd,st,oldAnchor==null?Number(st[0].warmupStartMinutes):Math.min(oldAnchor,Number(st[0].warmupStartMinutes)),-1,new Set());
  });
}
// An empty competition session (no events of any kind left) is removed.
function pruneEmpty(s,sess){
  if(!sess||sess.isPractice||sess.events.length)return false;
  s.sessions=s.sessions.filter(x=>x!==sess);
  if(UI.editSessId===sess.id)UI.editSessId=null;
  return true;
}
// Announcer order and clubs are keyed by event id inside a session; carry
// them along when an event changes session.
function carryAnnouncer(from,to,ev){
  const a=from.announcer;if(!a)return;
  ['order','clubs'].forEach(k=>{
    if(a[k]&&Object.prototype.hasOwnProperty.call(a[k],ev.id)){
      to.announcer=to.announcer||{};to.announcer[k]=to.announcer[k]||{};
      to.announcer[k][ev.id]=a[k][ev.id];delete a[k][ev.id];
    }
  });
}
function cloneSettings(src,dayId){
  const ns={};
  Object.keys(src).forEach(k=>{if(!NO_COPY.has(k))ns[k]=JSON.parse(JSON.stringify(src[k]))});
  ns.id=uid();ns.dayId=dayId;ns.title='';ns.events=[];ns.isPractice=false;
  return ns;
}
function meetOrderCmp(s){
  const di=new Map(s.meet.days.map((d,i)=>[d.id,i]));
  return(a,b)=>(di.get(a.dayId)-di.get(b.dayId))||(Number(a.warmupStartMinutes)-Number(b.warmupStartMinutes));
}

// ── state-level moves (exposed for tests) ───────────────────────────────
function moveSessionTo(s,sessId,dayId,beforeId){
  const sess=s.sessions.find(x=>x.id===sessId);if(!sess)return false;
  if(beforeId===sessId)return false;
  placeSessions(s,[sess],dayId,beforeId);
  return true;
}
// dest: {sessId} (join that session) or {dayId, beforeId} (a gap).
function moveGroupsTo(s,keys,dest){
  const found=keys.map(k=>findGroup(s,k)).filter(Boolean);
  if(!found.length)return 0;
  if(dest.sessId){
    const target=s.sessions.find(x=>x.id===dest.sessId);
    if(!target||target.isPractice)return 0;
    const touched=new Map();
    let n=0;
    found.forEach(({sess,group})=>{
      if(sess===target)return;
      group.events.forEach(ev=>{sess.events=sess.events.filter(e=>e!==ev);carryAnnouncer(sess,target,ev);target.events.push(ev);n++;});
      touched.set(sess.id,sess);
    });
    if(!n)return 0;
    const days=new Set([target.dayId]);
    touched.forEach(src=>{days.add(src.dayId);});
    // Re-lay each touched day from its own first block.
    const anchors=new Map([...days].map(d=>{const st=stackOf(s,d);return[d,st.length?Number(st[0].warmupStartMinutes):null]}));
    touched.forEach(src=>pruneEmpty(s,src));
    days.forEach(d=>{
      const st=stackOf(s,d);if(!st.length)return;
      const a=anchors.get(d);
      layDay(s,d,st,a==null?Number(st[0].warmupStartMinutes):a,-1,new Set());
    });
    return n;
  }
  // A gap: one session per source session, in meet order. A source session
  // whose every event is moving travels whole (its settings, judges and
  // announcer come with it); otherwise the moving events get a new session
  // with the source's settings.
  const bySrc=new Map();
  found.forEach(({sess,group})=>{if(!bySrc.has(sess.id))bySrc.set(sess.id,{sess,groups:[]});bySrc.get(sess.id).groups.push(group)});
  const srcs=[...bySrc.values()].sort((a,b)=>meetOrderCmp(s)(a.sess,b.sess));
  const placing=[];let n=0;
  const leftDays=new Map();
  srcs.forEach(({sess,groups})=>{
    const moving=new Set(groups.flatMap(g=>g.events));
    n+=moving.size;
    const others=sess.events.filter(e=>!moving.has(e));
    if(!others.length){placing.push(sess);return;}
    if(!leftDays.has(sess.dayId)){const st=stackOf(s,sess.dayId);leftDays.set(sess.dayId,st.length?Number(st[0].warmupStartMinutes):null);}
    const ns=cloneSettings(sess,sess.dayId);
    sess.events.filter(e=>moving.has(e)).forEach(ev=>{carryAnnouncer(sess,ns,ev);ns.events.push(ev)});
    sess.events=others;
    ns.warmupStartMinutes=Number(sess.warmupStartMinutes);
    s.sessions.push(ns);
    placing.push(ns);
  });
  placeSessions(s,placing,dest.dayId,dest.beforeId||null);
  // Days that lost part of a session (but kept the session) close up too.
  leftDays.forEach((a,d)=>{if(d===dest.dayId)return;const st=stackOf(s,d);if(st.length)layDay(s,d,st,a==null?Number(st[0].warmupStartMinutes):a,-1,new Set());});
  return n;
}
window.mbMoveSessionTo=moveSessionTo;
window.mbMoveGroupsTo=moveGroupsTo;
window.mbGroupsOf=groupsOf;

// ── selection ───────────────────────────────────────────────────────────
function selSet(){return new Set(UI.mbSel||[])}
function allGroups(){
  const out=[];
  S.sessions.forEach(sess=>{if(!sess.isPractice)groupsOf(sess).forEach(g=>out.push({sess,group:g}))});
  return out;
}
const SELECTORS=[
  {id:'synchro',label:'All synchro',test:e=>e.style==='Synchronized'},
  {id:'individual',label:'All individual',test:e=>e.style!=='Synchronized'},
  {id:'1m',label:'All 1m',test:e=>/^1-?m/i.test(e.apparatus)||e.apparatus==='1-Meter'},
  {id:'3m',label:'All 3m',test:e=>e.apparatus==='3-Meter'||/^3-?m/i.test(e.apparatus)},
  {id:'plat',label:'All platform',test:e=>isPlatform(e.apparatus)},
  {id:'women',label:'All women',test:e=>e.gender==='Women'||e.gender==='Girls'},
  {id:'men',label:'All men',test:e=>e.gender==='Men'||e.gender==='Boys'},
  {id:'mixed',label:'All mixed',test:e=>e.gender==='Mixed'},
  {id:'Qualifier',label:'All qualifiers',test:e=>e.round==='Qualifier'},
  {id:'Prelim',label:'All prelims',test:e=>e.round==='Prelim'},
  {id:'Semifinal',label:'All semifinals',test:e=>e.round==='Semifinal'},
  {id:'Final',label:'All finals',test:e=>e.round==='Final'},
];
function levelSelectors(){
  const lv=[...new Set(allGroups().flatMap(x=>x.group.events.map(e=>e.level)))].filter(Boolean);
  return lv.map(l=>({id:'lv:'+l,label:'All '+l,test:e=>e.level===l}));
}
window.mbToggleSel=function(key,e){
  if(e){e.stopPropagation();}
  const s=selSet();if(s.has(key))s.delete(key);else s.add(key);UI.mbSel=[...s];render();
};
window.mbSelectBy=function(id){
  if(!id)return;
  const sel=[...SELECTORS,...levelSelectors()].find(x=>x.id===id);if(!sel)return;
  const s=selSet();let n=0;
  allGroups().forEach(({group})=>{if(group.events.some(sel.test)){if(!s.has(group.key))n++;s.add(group.key)}});
  UI.mbSel=[...s];render();
  toast(n?`${n} event${n===1?'':'s'} added to the selection`:'Nothing new to select');
};
window.mbClearSel=function(){UI.mbSel=[];render()};
window.mbSetKeep=function(keep){UI.mbRestack=!keep;try{localStorage.setItem('sb-mb-restack',keep?'0':'1')}catch(e){}render()};

// ── open ────────────────────────────────────────────────────────────────
window.openMeetBoard=function(){
  UI.editSessId=null;UI.entriesOpen=false;UI.previewOpen=false;
  if(UI.mbRestack==null){try{UI.mbRestack=localStorage.getItem('sb-mb-restack')==='1'}catch(e){UI.mbRestack=false}}
  UI.mbSel=(UI.mbSel||[]).filter(k=>findGroup(S,k));
  UI.modal='overview';render();
};
window.mbOpenSess=function(sessId){
  const sess=S.sessions.find(x=>x.id===sessId);if(!sess)return;
  UI.modal=null;UI.dayId=sess.dayId;UI.editSessId=sessId;render();
};

// ── drag and drop ───────────────────────────────────────────────────────
function lockedAny(dayIds){return dayIds.some(d=>dayLocked(d))}
window.mbDragSess=function(e,id){
  drag={kind:'sess',id};
  e.dataTransfer.setData('text/plain','MBSESS::'+id);e.dataTransfer.effectAllowed='move';
  e.stopPropagation();
  requestAnimationFrame(()=>document.body.classList.add('mb-dragging'));
};
window.mbDragEv=function(e,key){
  const sel=selSet();
  const keys=sel.has(key)?[...sel]:[key];
  drag={kind:'ev',keys};
  e.dataTransfer.setData('text/plain','MBEV::'+keys.join(','));e.dataTransfer.effectAllowed='move';
  e.stopPropagation();
  requestAnimationFrame(()=>document.body.classList.add('mb-dragging','mb-dragging-ev'));
};
window.mbDragEnd=function(){
  drag=null;
  document.body.classList.remove('mb-dragging','mb-dragging-ev');
  document.querySelectorAll('.mb-over').forEach(x=>x.classList.remove('mb-over'));
};
window.mbOver=function(e,el){
  if(!drag)return;
  // A session cannot be dropped into another session.
  if(el.classList.contains('mb-card')&&drag.kind!=='ev')return;
  e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';
  document.querySelectorAll('.mb-over').forEach(x=>{if(x!==el)x.classList.remove('mb-over')});
  el.classList.add('mb-over');
};
window.mbLeave=function(el){el.classList.remove('mb-over')};
window.mbDropSlot=function(e,dayId,beforeId){
  e.preventDefault();e.stopPropagation();
  const d=drag;mbDragEnd();if(!d)return;
  if(lockedAny([dayId,...(d.kind==='sess'?[S.sessions.find(x=>x.id===d.id)?.dayId]:d.keys.map(k=>findGroup(S,k)?.sess.dayId))].filter(Boolean))){lockRefused();return;}
  const dayName=shortDate((S.meet.days.find(x=>x.id===dayId)||{}).date||'');
  if(d.kind==='sess'){
    const sess=S.sessions.find(x=>x.id===d.id);if(!sess)return;
    squeezed=0;upd(s=>{moveSessionTo(s,d.id,dayId,beforeId||null)});
    toast(`${sess.isPractice?(sess.title||'Block'):'Session'} moved to ${dayName}${restackOn()?' and the day re-stacked':''}${squeezeNote()} (Cmd+Z to undo)`,4200);
    return;
  }
  let n=0;
  squeezed=0;upd(s=>{n=moveGroupsTo(s,d.keys,{dayId,beforeId:beforeId||null})});
  UI.mbSel=[];render();
  toast(`${n} event${n===1?'':'s'} moved to ${dayName}${squeezeNote()} (Cmd+Z to undo)`,4200);
};
window.mbDropCard=function(e,sessId){
  e.preventDefault();e.stopPropagation();
  const d=drag;mbDragEnd();if(!d||d.kind!=='ev')return;
  const target=S.sessions.find(x=>x.id===sessId);if(!target)return;
  if(lockedAny([target.dayId,...d.keys.map(k=>findGroup(S,k)?.sess.dayId)].filter(Boolean))){lockRefused();return;}
  if(target.isPractice){toast('Drop events on a competition session, or on a gap between blocks to give them their own session');return;}
  let n=0;
  squeezed=0;upd(s=>{n=moveGroupsTo(s,d.keys,{sessId})});
  UI.mbSel=[];render();
  toast(n?`${n} event${n===1?'':'s'} added to that session${squeezeNote()} (Cmd+Z to undo)`:'Already in that session',4200);
};
// Move the selection without dragging: to the start or end of a day.
window.mbMoveSelected=function(dayId,where){
  const keys=UI.mbSel||[];if(!keys.length||!dayId)return;
  const src=keys.map(k=>findGroup(S,k)).filter(Boolean).map(f=>f.sess.dayId);
  if(lockedAny([dayId,...src])){lockRefused();return;}
  let beforeId=null;
  if(where==='start'){const st=stackOf(S,dayId);beforeId=st.length?st[0].id:null;}
  let n=0;
  squeezed=0;upd(s=>{n=moveGroupsTo(s,keys,{dayId,beforeId})});
  UI.mbSel=[];render();
  toast(`${n} event${n===1?'':'s'}${squeezeNote()} moved to the ${where} of ${shortDate((S.meet.days.find(x=>x.id===dayId)||{}).date||'')} (Cmd+Z to undo)`);
};

// ── checks shown on the board ───────────────────────────────────────────
// A later round placed before the round that feeds it.
function orderIssues(timed){
  const di=new Map(S.meet.days.map((d,i)=>[d.id,i]));
  const byKey=new Map();
  timed.forEach(sess=>{if(sess.isPractice)return;sess.events.forEach(ev=>{if(!isComp(ev)||ROUND_RANK[ev.round]==null)return;
    const k=evKey(ev);if(!byKey.has(k))byKey.set(k,[]);byKey.get(k).push({ev,day:di.get(sess.dayId),start:sess.timing.warmupStartMinutes,end:sess.timing.sessionEndMinutes,sid:sess.id})})});
  const bad=new Map();
  byKey.forEach(list=>{
    list.forEach(a=>list.forEach(b=>{
      if(ROUND_RANK[a.ev.round]>=ROUND_RANK[b.ev.round])return; // a earlier round than b
      const before=b.day<a.day||(b.day===a.day&&(b.sid===a.sid||b.start<a.end));
      if(before)bad.set(b.ev.id,`${ROUND_WORD[b.ev.round]} now ${b.sid===a.sid?'in the same session as':'before'} the ${ROUND_WORD[a.ev.round].toLowerCase()}`);
    }));
  });
  return bad;
}

// ── render ──────────────────────────────────────────────────────────────
function chipName(ev){
  const r=ROUND_SHORT[ev.round]?` <span class="mb-rd r-${String(ev.round).toLowerCase()}">${ROUND_SHORT[ev.round]}</span>`:'';
  return `${esc(evName(ev))}${r}`;
}
window.renderMeetBoardModal=function(){
  const timed=allTimed();
  const days=S.meet.days;
  const sel=selSet();
  const bad=orderIssues(timed);
  const anyLock=typeof anyLocked==='function'&&anyLocked();
  const slot=(dayId,beforeId)=>`<div class="mb-slot" ondragover="mbOver(event,this)" ondragleave="mbLeave(this)" ondrop="mbDropSlot(event,'${dayId}',${beforeId?`'${beforeId}'`:'null'})"><span>Drop here</span></div>`;
  const cols=days.map((day,di)=>{
    const daySess=timed.filter(x=>x.dayId===day.id);
    const stacked=daySess.filter(x=>!isParallel(x));
    const alongside=new Map();const floating=[];
    daySess.filter(isParallel).forEach(p=>{if(p.parallelWith&&stacked.some(x=>x.id===p.parallelWith)){const l=alongside.get(p.parallelWith)||[];l.push(p);alongside.set(p.parallelWith,l)}else floating.push(p)});
    const start=daySess.length?Math.min(...daySess.map(x=>x.timing.warmupStartMinutes)):null;
    const end=daySess.length?Math.max(...daySess.map(x=>x.timing.sessionEndMinutes)):null;
    const nEv=daySess.reduce((n,x)=>n+(x.isPractice?0:x.events.filter(isComp).length),0);
    const close=day.closeMinutes!=null?Number(day.closeMinutes):null;
    const late=!day.closeAfterLast&&close!=null&&end!=null&&end>close;
    const early=day.openMinutes!=null&&start!=null&&start<Number(day.openMinutes);
    const lk=dayLocked(day.id);
    const card=sess=>{
      const t=sess.timing;
      const n=getSessNum(sess,timed);
      const prac=sess.isPractice;
      const name=prac?(sess.title||(sess.events[0]&&evName(sess.events[0]))||'Block'):(sess.title||`Session ${n}`);
      const chips=prac?'':groupsOf(sess).map(g=>{
        const issue=g.events.map(e=>bad.get(e.id)).find(Boolean);
        const on=sel.has(g.key);
        return`<div class="mb-chip ${on?'on':''} ${issue?'bad':''}" draggable="${lk?'false':'true'}" ondragstart="mbDragEv(event,'${g.key}')" ondragend="mbDragEnd()" onclick="mbToggleSel('${g.key}',event)" title="${esc(g.events.map(evName).join(' + '))}${issue?' — '+esc(issue):''}. Click to select, drag to move${on&&sel.size>1?` (moves all ${sel.size} selected)`:''}.">
          <span class="mb-chip-nm">${g.events.map(chipName).join('<span class="mb-plus">+</span>')}</span>
          ${issue?`<span class="mb-chip-warn">${esc(issue)}</span>`:''}
        </div>`;
      }).join('');
      const al=(alongside.get(sess.id)||[]).map(p=>`<div class="mb-along" title="Runs at the same time as this block and moves with it">∥ ${esc(p.title||'Block')} ${f12(p.timing.warmupStartMinutes)}</div>`).join('');
      return`<div class="mb-card ${prac?(sess.title==='Open Training'?'train':'prac'):'comp'}" ondragover="mbOver(event,this)" ondragleave="mbLeave(this)" ondrop="mbDropCard(event,'${sess.id}')">
        <div class="mb-card-hd" draggable="${lk?'false':'true'}" ondragstart="mbDragSess(event,'${sess.id}')" ondragend="mbDragEnd()" title="Drag to move this whole block · double-click to open it" ondblclick="mbOpenSess('${sess.id}')">
          <span class="mb-grip" aria-hidden="true">⠿</span>
          <span class="mb-card-nm">${esc(name)}</span>
          <button type="button" class="mb-open" onclick="event.stopPropagation();mbOpenSess('${sess.id}')" title="Open this block on its day">Open</button>
        </div>
        <div class="mb-card-time">${f12(t.warmupStartMinutes)} – ${f12(t.sessionEndMinutes)} <span>· ${fdur(t.sessionEndMinutes-t.warmupStartMinutes)}</span></div>
        ${chips?`<div class="mb-chips">${chips}</div>`:''}
        ${al}
      </div>`;
    };
    const body=stacked.map(x=>slot(day.id,x.id)+card(x)).join('')+slot(day.id,null)
      +floating.map(p=>`<div class="mb-card prac along" ><div class="mb-card-hd" draggable="${lk?'false':'true'}" ondragstart="mbDragSess(event,'${p.id}')" ondragend="mbDragEnd()"><span class="mb-grip">⠿</span><span class="mb-card-nm">${esc(p.title||'Block')}</span></div><div class="mb-card-time">${f12(p.timing.warmupStartMinutes)} – ${f12(p.timing.sessionEndMinutes)} · alongside</div></div>`).join('');
    return`<div class="mb-col ${lk?'locked':''} ${day.id===UI.dayId?'cur':''}">
      <button type="button" class="mb-col-hd" onclick="UI.modal=null;selectDay('${day.id}')" title="Go to this day">
        <span class="mb-col-date">${esc(shortDate(day.date))}${lk?' <span class="mb-lock">locked</span>':''}</span>
        <span class="mb-col-meta">${daySess.length?`${f12(start)} – ${f12(end)} · ${fdur(end-start)}`:'empty'}</span>
        <span class="mb-col-meta">${nEv} event${nEv===1?'':'s'}${late?` · <b class="mb-warn">past ${f12(close)} close</b>`:''}${early?` · <b class="mb-warn">before ${f12(Number(day.openMinutes))} open</b>`:''}</span>
      </button>
      <div class="mb-col-body" data-keepscroll="mb-${day.id}">${body}${!stacked.length&&!floating.length?'<div class="mb-empty">Empty day — drop a block or event here</div>':''}</div>
    </div>`;
  }).join('');
  const dayOpts=days.map(d=>`<option value="${d.id}">${esc(shortDate(d.date))}</option>`).join('');
  const issues=bad.size;
  return`<div class="modal modal-xl mb-modal" onclick="event.stopPropagation()">
    <div class="modal-hd">
      <div><span class="modal-title">Whole meet</span><div class="mb-sub">Drag a block by its header to any gap · drag an event onto a session or a gap · click events to select several${issues?` · <span class="mb-warn">${issues} round${issues===1?'':'s'} now ahead of the round that feeds ${issues===1?'it':'them'}</span>`:''}</div></div>
      <div class="mb-hd-tools">
        <button type="button" class="btn btn-sm btn-gh" onclick="undo()" title="Undo (Cmd+Z)">Undo</button>
        <button type="button" class="btn btn-sm btn-gh" onclick="redo()" title="Redo (Shift+Cmd+Z)">Redo</button>
        <button class="modal-close" aria-label="Close" onclick="UI.modal=null;render()">×</button>
      </div>
    </div>
    <div class="mb-tools">
      <div class="mb-tg"><span class="mb-tl">After a move</span>
        <button type="button" class="chip ${restackOn()?'':'on'}" onclick="mbSetKeep(true)" title="Blocks that didn't move keep their clock times unless something now overlaps them, then they are pushed later. Open Training gives way first: it shrinks to make room and stretches to fill a gap left behind.">Keep times, open training gives way</button>
        <button type="button" class="chip ${restackOn()?'on':''}" onclick="mbSetKeep(false)" title="The days a move touches are re-stacked like Re-stack times: every block starts when the one above it ends, plus its buffer. Every block keeps its length, Open Training included, and gaps close up.">Re-stack back-to-back</button>
      </div>
      <div class="mb-tg"><span class="mb-tl">Select</span>
        <select class="fi-sm" onchange="mbSelectBy(this.value);this.value=''" aria-label="Select events by kind"><option value="" selected disabled>pick events…</option>${[...SELECTORS,...levelSelectors()].map(x=>`<option value="${esc(x.id)}">${esc(x.label)}</option>`).join('')}</select>
      </div>
      ${sel.size?`<div class="mb-tg mb-selbar"><b>${sel.size} selected</b>
        <span class="mb-tl">Move to</span>
        <select class="fi-sm" id="mbDay" aria-label="Day to move the selection to">${dayOpts}</select>
        <button type="button" class="btn btn-sm" onclick="mbMoveSelected(document.getElementById('mbDay').value,'start')">Start of day</button>
        <button type="button" class="btn btn-sm" onclick="mbMoveSelected(document.getElementById('mbDay').value,'end')">End of day</button>
        <button type="button" class="btn btn-sm btn-gh" onclick="mbClearSel()">Clear</button>
      </div>`:''}
      ${anyLock?'<span class="mb-tl">Locked days can’t be changed</span>':''}
    </div>
    <div class="modal-body mb-wrap" data-keepscroll="mb-board"><div class="mb-board">${cols||'<div class="mb-empty">No days yet</div>'}</div></div>
  </div>`;
};
})();
