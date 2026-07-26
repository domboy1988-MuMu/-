/**
 * 完整流程回歸測試｜node tests/flow.test.js
 *
 * 驗證整條使用者路徑的每個銜接點：
 *   開場（自動播完直接進入輸入畫面）→ 輸入生日（輕觸水晶球送出）
 *   → 三道問答 → 立即揭曉 → v3 播完直接進命格總覽 → v4 播放
 *   → 背景音樂全程獨立運作、無限循環，重新測算後歸零重來
 *
 * 為何需要：這條鏈路橫跨影片事件、計時器與音訊狀態，
 * 任何一環改動都可能讓後續斷掉，而且不會拋錯——
 * 使用者只會看到「卡住」或「沒有音樂」，難以追查。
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
// 模擬真實瀏覽器的事件冒泡：在某元素上點擊，若沒被 stopPropagation()
// 擋下，同一個事件會繼續往上冒泡到 document。
function fireBubbling(el, ev){
  let stopped=false;
  const evt={stopPropagation(){stopped=true;},target:el};
  el._fire(ev, evt);
  if(!stopped) ctx.document._fire(ev, evt);
}

console.log("\n【模擬完整流程】");
console.log("─ 1. 開場：等待點擊畫面才開始播放（這樣 v1 才能有聲音）─");
ok("初始為 intro", S()==="intro");
ok("v1 尚未播放，等待點擊", store["v1"]._played===0);
ok("水晶球在開場階段不顯示發光圈", store["hotBall"].style.display==="none");
ok("音樂未播", bgm._played===0);

console.log("─ 1b. 點擊畫面任何地方 → 解鎖聲音並開始播放 v1 ─");
ctx.document._fire("click");
ok("soundOn 已解鎖", vm.runInContext("soundOn",ctx)===true);
ok("v1 開始播放", store["v1"]._played>0);
ok("v1 正常有聲（soundOn 已解鎖）", store["v1"].muted===false);

console.log("─ 2. v1 播完 → 自動進入輸入畫面（不需點水晶球）─");
store["v1"]._fire("ended");
ok("自動進入 collect", S()==="collect", "stage="+S());
ok("音樂素材還沒載好前不會播放", bgm._played===0);

console.log("─ 2b. 素材載好，但尚未進入 result → 音樂仍不播放 ─");
bgm._fire("canplay");
ok("素材已載好，音樂仍等 result 階段才播放", bgm._played===0, `播放次數 ${bgm._played}`);

console.log("─ 3. 輸入生日 → 輕觸水晶球送出 ─");
store["bdY"].value="1988"; store["bdY"]._fire("change",{target:store["bdY"]});
store["bdM"].value="7";    store["bdM"]._fire("change",{target:store["bdM"]});
store["bdD"].value="20";   store["bdD"]._fire("change",{target:store["bdD"]});
store["hotBall"]._fire("click");
ok("進入 quiz（三道題）", S()==="quiz", "stage="+S());
ok("scene v2 已播放", store["v2"]._played>0);
ok("soundOn 已解鎖，v2 正常有聲", store["v2"].muted===false);
// 答完三題後應立即進入 reveal（立即播放 v3），不再經過「計算中」等待
vm.runInContext(`QUIZ.forEach(q=>{answers[q.key]=q.a.v;}); finishQuiz();`,ctx);
ok("三題答完立即進入 reveal", S()==="reveal", "stage="+S());
ok("v3 已立即播放，沒有延遲", store["v3"]._played>0);

console.log("─ 3b. v2 播一次就停止，不再重播；播完後只顯示水晶球光暈（無音效）─");
vm.runInContext('stage="quiz";',ctx);
store["v2"].duration = 6.9;
store["v2"].currentTime = 6.9;
store["v2"].paused = true;
store["v2"]._fire("ended");
ok("v2 播完後不會自動重播", store["v2"].currentTime===6.9 && store["v2"].paused===true);
ok("水晶球光暈疊層顯示", store["ballGlow"]._cls.has("on"));
vm.runInContext('go("collect");',ctx);   // 模擬離開 quiz 階段（觸發清理邏輯）
ok("離開 quiz 階段後，光暈疊層關閉", !store["ballGlow"]._cls.has("on"));
vm.runInContext('stage="reveal";',ctx);   // 恢復成原本流程該有的狀態，供後續步驟接續

console.log("─ 5. v3 播完 → 直接進命格總覽 ─");
store["v3"]._fire("ended");
ok("進入 result（命格總覽）", S()==="result", "stage="+S());
ok("v4 已播放", store["v4"]._played>0);
ok("soundOn 已解鎖，v4 正常有聲", store["v4"].muted===false);
ok("報告已產生", vm.runInContext("buildReport().length",ctx) > 2000);
ok("報告從命格總覽開始", /class="crown"/.test(vm.runInContext("buildReport()",ctx)));
ok("v4 開始播放的同時，音樂第一次真正啟動", bgm._played===1, `播放次數 ${bgm._played}`);

console.log("─ 6. 音樂持續播放 ─");
ok("音樂為無限循環", bgm.loop===true);
ok("音量已淡入", bgm.volume>0, `volume=${bgm.volume}`);
ok("靜音鈕已顯示", store["mute"].style.display==="flex");

console.log("─ 7. 保險機制 ─");
const guard=timers.filter(x=>!x.cancelled&&x.ms===11000);
ok("有 11 秒保險計時器", guard.length>0);
const before=bgm._played;
guard.forEach(x=>x.f());
ok("保險觸發不會重複播放", bgm._played===before, `仍為 ${bgm._played} 次`);

console.log("\n─ 8. 重新測算 → 音樂要跟著重置，畫面也要回到剛進場的樣子 ─");
bgm.currentTime = 37;               // 模擬播放中途
const v1PlayedBefore = store["v1"]._played;
// 用事件冒泡模擬真實點擊：點擊會先觸發 hotSun 自己的 restart，
// 若沒有正確 stopPropagation()，同一個點擊會繼續冒泡到 document，
// 被「點擊畫面開始」的全域監聽器搶先接手，把剛重置好的等待畫面蓋掉。
fireBubbling(store["hotSun"], "click");
ok("音樂已暫停", bgm.paused===true);
ok("播放進度已歸零", bgm.currentTime===0, `實際 ${bgm.currentTime}`);
ok("音量已歸零", bgm.volume===0, `實際 ${bgm.volume}`);
ok("bgmStarted 已重置", vm.runInContext("bgmStarted",ctx)===false);
ok("靜音鈕重新隱藏", store["mute"].style.display==="none");
ok("soundOn 已歸零，跟剛進場一樣", vm.runInContext("soundOn",ctx)===false);
ok("靜音狀態也重置", vm.runInContext("bgmMuted",ctx)===false);
ok("v1 還沒有因為重新測算就自動播放", store["v1"]._played===v1PlayedBefore);
ok("「點擊畫面進入測驗」提示確實有重新出現（沒被冒泡的點擊立刻蓋掉）",
   store["introSub"].style.display==="block");

console.log("─ 9. 重新走一輪：需要再次點擊畫面才會播放 v1（不是自動播放）─");
ctx.document._fire("click");
ok("再次點擊畫面後，v1 才開始播放", store["v1"]._played===v1PlayedBefore+1);
ok("v1 正常有聲", store["v1"].muted===false);
store["v1"]._fire("ended");                 // 自動進入 collect
ok("重新走一輪：自動進入 collect", S()==="collect", "stage="+S());
store["bdY"].value="1990"; store["bdY"]._fire("change",{target:store["bdY"]});
store["bdM"].value="1";    store["bdM"]._fire("change",{target:store["bdM"]});
store["bdD"].value="1";    store["bdD"]._fire("change",{target:store["bdD"]});
store["hotBall"]._fire("click");            // 送出生日 → 進 quiz
vm.runInContext(`QUIZ.forEach(q=>{answers[q.key]=q.a.v;}); finishQuiz();`,ctx);
store["v3"]._fire("ended");                 // → result，v4 開始播放、音樂同時啟動
ok("音樂重新開始播放", bgm._played===2, `播放次數 ${bgm._played}`);

console.log(`\n${fail===0?"🎉 流程完整無斷點":"⚠️ 流程有問題"}：${pass} passed, ${fail} failed`);
process.exit(fail===0?0:1);
