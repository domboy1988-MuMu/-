/**
 * 重新測算防呆回歸測試｜node tests/restart-guard.test.js
 *
 * 驗證的問題：使用者在進入 result 階段的 11 秒保險計時器
 * 觸發之前就按下「重新測算」，這顆計時器過去沒有被存下 id，
 * 無法取消，會在新一輪測驗途中才補觸發 bgmBegin()，
 * 造成音樂/狀態跑錯階段；同時 birthday 變數也沒有被歸零。
 *
 * 這支測試用「假計時器」把時間快轉到 11 秒之後，
 * 確認重新測算後不會有任何殘留的非同步呼叫偷偷跑起來。
 */
const fs=require("fs"),vm=require("vm"),path=require("path");
process.chdir(path.join(__dirname,".."));
const store={}, timers=[];
const mk=id=>{
  if(store[id])return store[id];
  const L={};
  const e={id,style:{},dataset:{},value:"",innerHTML:"",textContent:"",scrollTop:0,selectionStart:0,
    volume:0,muted:false,loop:false,src:"",currentTime:0,paused:true,_played:0,offsetWidth:0,
    _cls:new Set(),
    classList:{toggle(c,f){f===undefined?(e._cls.has(c)?e._cls.delete(c):e._cls.add(c)):(f?e._cls.add(c):e._cls.delete(c))},
      add(c){e._cls.add(c)},remove(c){e._cls.delete(c)},contains(c){return e._cls.has(c)}},
    addEventListener(ev,fn){ (L[ev]=L[ev]||[]).push(fn); },
    _fire(ev,a){ (L[ev]||[]).forEach(f=>f(a||{target:e})); },
    play(){e._played++;e.paused=false;return Promise.resolve()},pause(){e.paused=true},
    focus(){},blur(){},scrollIntoView(){},
    querySelectorAll(){return[]},querySelector(){return e},closest(){return null},onclick:null};
  store[id]=e;return e;
};
const ctx={console:{log(){},warn(){},error(){}},Math,Date,JSON,String,Number,Object,Array,RegExp,Promise,Error,
  parseInt,parseFloat,isNaN,
  setTimeout:(f,ms)=>{timers.push({f,ms,cancelled:false});return timers.length},
  clearTimeout:i=>{if(timers[i-1])timers[i-1].cancelled=true},
  setInterval:(f)=>{if(f)f();return 1},clearInterval(){}};
const docL={};
ctx.document={getElementById:mk,querySelectorAll:()=>[],querySelector:()=>mk("q"),
  body:{_cls:new Set(),classList:{toggle(){},add(c){ctx.document.body._cls.add(c)},remove(c){ctx.document.body._cls.delete(c)},contains(c){return ctx.document.body._cls.has(c)}}},
  addEventListener(ev,fn,opts){ (docL[ev]=docL[ev]||[]).push({fn,once:opts&&opts.once}); },
  _fire(ev,a){ (docL[ev]||[]).slice().forEach(h=>{ h.fn(a); if(h.once) docL[ev]=docL[ev].filter(x=>x!==h); }); }};
ctx.addEventListener=()=>{};ctx.window=ctx;ctx.location={protocol:"http:"};
vm.createContext(ctx);
["src/engine.js","src/content.js","src/magnetic.js","src/magnetic-content.js"].forEach(f=>
  vm.runInContext(fs.readFileSync(f,"utf8"),ctx,{filename:f}));
vm.runInContext(fs.readFileSync("src/app.js","utf8"),ctx,{filename:"app.js"});

let pass=0,fail=0;
const ok=(l,c,x="")=>{c?pass++:fail++;console.log(`${c?"✅":"❌"} ${l}${x?"  "+x:""}`)};
const S=()=>vm.runInContext("stage",ctx);
const bgm=store["bgm"];

console.log("\n【快速重新測算 → 11 秒保險計時器防呆】");

console.log("─ 1. 走完整條路徑，抵達 result ─");
ctx.document._fire("click");                 // 解鎖聲音、播放 v1
store["v1"]._fire("ended");                   // → collect
store["bdY"].value="1988"; store["bdY"]._fire("change",{target:store["bdY"]});
store["bdM"].value="7";    store["bdM"]._fire("change",{target:store["bdM"]});
store["bdD"].value="20";   store["bdD"]._fire("change",{target:store["bdD"]});
store["hotBall"]._fire("click");              // → quiz
vm.runInContext(`QUIZ.forEach(q=>{answers[q.key]=q.a.v;}); finishQuiz();`,ctx);
store["v3"]._fire("ended");                   // → result，v4 播放、音樂啟動、埋下 11 秒保險計時器
ok("已抵達 result", S()==="result");
ok("birthday 已填入", vm.runInContext("birthday",ctx)==="1988-07-20");
const bgmPlayedAtResult = bgm._played;

console.log("─ 2. 還沒到 11 秒，馬上按「重新測算」─");
vm.runInContext("restart()",ctx);
ok("回到 intro", S()==="intro", "stage="+S());
ok("birthday 已歸零", vm.runInContext("birthday",ctx)===null);
ok("birthTime 已歸零", vm.runInContext("birthTime",ctx)===null);
ok("hotBall 立刻隱藏", store["hotBall"].style.display==="none");
ok("hotBall 不帶 armed", !store["hotBall"]._cls.has("armed"));

console.log("─ 3. 快轉到 11 秒，確認殘留的保險計時器不會補觸發 ─");
const pendingGuard = timers.filter(t=>!t.cancelled && t.ms===11000);
ok("進入 result 時設下的保險計時器已被取消，而不是留著等它自己空炸",
   pendingGuard.length===0, `尚未取消的 11 秒計時器數量：${pendingGuard.length}`);
// 保險起見，就算真的有漏網之魚，也不該讓 bgm 播放次數暴增（跑到新一輪的畫面上）
timers.forEach(t=>{ if(!t.cancelled) t.f(); });
ok("重新測算後，沒有任何殘留計時器讓背景音樂又冒出來",
   bgm._played===bgmPlayedAtResult, `播放次數 ${bgm._played}（原本 ${bgmPlayedAtResult}）`);

console.log(`\n${fail===0?"🎉 全部通過":"⚠️ 有問題"}：${pass} passed, ${fail} failed`);
process.exit(fail===0?0:1);
