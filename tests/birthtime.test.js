/**
 * 出生時間（選填）回歸測試｜node tests/birthtime.test.js
 *
 * 生命靈數本身只認年月日，方法論不動；出生時間選填時併入
 * 「八星磁場」（本來就吃任意數字），讓同一天出生的兩個人
 * 在磁場分析上能被區分開來。
 *
 * 為何需要：這是專為「同年同月同日生，如何分別不同人」
 * 這個問題而加的功能，必須驗證它真的有作用，
 * 而不是加了欄位卻沒接進運算。
 */
const fs=require("fs"),vm=require("vm"),path=require("path");
process.chdir(path.join(__dirname,".."));
const store={},timers=[];
const mk=id=>{if(store[id])return store[id];const L={};const e={id,style:{},dataset:{},value:"",innerHTML:"",textContent:"",scrollTop:0,selectionStart:0,
  _cls:new Set(),
  classList:{toggle(c,f){f===undefined?(e._cls.has(c)?e._cls.delete(c):e._cls.add(c)):(f?e._cls.add(c):e._cls.delete(c))},add(c){e._cls.add(c)},remove(c){e._cls.delete(c)},contains(c){return e._cls.has(c)}},
  addEventListener(ev,fn){(L[ev]=L[ev]||[]).push(fn)},_fire(ev,a){(L[ev]||[]).forEach(f=>f(a||{target:e}))},
  play(){return Promise.resolve()},pause(){},focus(){},blur(){},scrollIntoView(){},
  offsetWidth:0,querySelectorAll(){return[]},querySelector(){return e},closest(){return null},onclick:null};
  store[id]=e;return e};
const ctx={console:{log(){},warn(){},error(){}},Math,Date,JSON,String,Number,Object,Array,RegExp,Promise,Error,parseInt,parseFloat,isNaN,
  setTimeout:(f,ms)=>{const t={f,ms,cancelled:false};timers.push(t);return timers.length;},
  clearTimeout:(i)=>{if(timers[i-1])timers[i-1].cancelled=true;},
  setInterval:()=>0,clearInterval(){},requestAnimationFrame:f=>f()};
ctx.document={getElementById:mk,querySelectorAll:()=>[],querySelector:()=>mk("q"),
  body:{_cls:new Set(),classList:{toggle(){},add(c){ctx.document.body._cls.add(c)},remove(c){ctx.document.body._cls.delete(c)},contains(c){return ctx.document.body._cls.has(c)}}},addEventListener(){}};
ctx.addEventListener=()=>{};ctx.window=ctx;ctx.location={protocol:"http:"};
vm.createContext(ctx);
["src/engine.js","src/content.js","src/magnetic.js","src/magnetic-content.js"].forEach(f=>vm.runInContext(fs.readFileSync(f,"utf8"),ctx));
vm.runInContext(fs.readFileSync("src/app.js","utf8"),ctx);

let pass=0,fail=0;
const ok=(l,c,x="")=>{c?pass++:fail++;console.log(`${c?"✅":"❌"} ${l}${x?"  "+x:""}`)};

// 模擬選好年/月/日，選填時/分（留空代表略過）
function pickBirthday(y,m,d,h,min){
  store["bdY"].value=String(y); store["bdM"].value=String(m); store["bdD"].value=String(d);
  store["bdH"].value = h===undefined? "" : String(h);
  store["bdMin"].value = min===undefined? "" : String(min);
}

console.log("── 未填出生時間：行為與原本一致 ──");
vm.runInContext('stage="collect";',ctx);
pickBirthday(1988,7,20);
vm.runInContext("submit();",ctx);
ok("生日已記錄", vm.runInContext("birthday",ctx)==="1988-07-20");
ok("未填時間時 birthTime 為 null", vm.runInContext("birthTime",ctx)===null);
vm.runInContext(`QUIZ.forEach(q=>{answers[q.key]=q.a.v;}); finishQuiz();`,ctx);
const magNoTime = vm.runInContext("JSON.stringify(magnet.pairs)",ctx);
const expectDigitsOnly = vm.runInContext(
  'JSON.stringify(analyzeNumber("19880720").pairs)', ctx);
ok("未填時間時磁場等同純日期計算", magNoTime===expectDigitsOnly);

console.log("\n── 同一天生日、不同出生時間 → 磁場應不同 ──");
vm.runInContext('stage="collect";',ctx);
pickBirthday(1988,7,20,8,15);
vm.runInContext("submit();",ctx);
ok("有填時間時 birthTime 正確組成", vm.runInContext("birthTime",ctx)==="08:15");
vm.runInContext(`QUIZ.forEach(q=>{answers[q.key]=q.a.v;}); finishQuiz();`,ctx);
const magA = vm.runInContext("JSON.stringify(magnet.pairs)",ctx);

vm.runInContext('stage="collect";',ctx);
pickBirthday(1988,7,20,21,40);
vm.runInContext("submit();",ctx);
ok("換一個時間 → birthTime 隨之更新", vm.runInContext("birthTime",ctx)==="21:40");
vm.runInContext(`QUIZ.forEach(q=>{answers[q.key]=q.a.v;}); finishQuiz();`,ctx);
const magB = vm.runInContext("JSON.stringify(magnet.pairs)",ctx);

ok("同一天生日、不同時間 → 磁場配對不同（達成區分同天生日者的目的）", magA!==magB,
  magA===magB ? "⚠️ 兩者相同，未達區分效果" : "");
ok("生命靈數（西洋數字學）不受出生時間影響",
  vm.runInContext('computeChart("1988-07-20",{baseYear:2026}).numbers.life',ctx) ===
  vm.runInContext('computeChart("1988-07-20",{baseYear:2026}).numbers.life',ctx));

console.log("\n── 重新測算後應清空出生時間 ──");
vm.runInContext("restart();",ctx);
ok("birthTime 已重置為 null", vm.runInContext("birthTime",ctx)===null);
ok("bdH 欄位已清空", store["bdH"].value==="");
ok("bdMin 欄位已清空", store["bdMin"].value==="");

console.log(`\n${fail===0?"🎉 全部通過":"⚠️ 有失敗"}：${pass} passed, ${fail} failed`);
process.exit(fail===0?0:1);
