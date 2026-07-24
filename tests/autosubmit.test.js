/**
 * 自動送出回歸測試｜node tests/autosubmit.test.js
 *
 * 為何需要：生日填妥後會在 1 秒後自動送出。此機制若失效，
 * 可能出現兩種災難——(a) 使用者修改到一半就被送出，
 * (b) 離開該頁後計時器仍觸發，把人硬拉回計算畫面。
 * 這支測試以假計時器精準驗證排程、取消與階段防護。
 */
const fs=require("fs"),vm=require("vm"),path=require("path");
process.chdir(path.join(__dirname,".."));
const store={},timers=[];
const mk=id=>{if(store[id])return store[id];const L={};const e={id,style:{},dataset:{},value:"",innerHTML:"",textContent:"",scrollTop:0,selectionStart:0,
  _cls:new Set(),
  classList:{toggle(c,f){f===undefined?(e._cls.has(c)?e._cls.delete(c):e._cls.add(c)):(f?e._cls.add(c):e._cls.delete(c))},add(c){e._cls.add(c)},remove(c){e._cls.delete(c)},contains(c){return e._cls.has(c)}},
  addEventListener(ev,fn){L[ev]=fn},_fire(ev,a){L[ev]&&L[ev](a||{target:e})},
  play(){return Promise.resolve()},pause(){},focus(){},blur(){},scrollIntoView(){},
  offsetWidth:0,querySelectorAll(){return[]},querySelector(){return e},closest(){return null},onclick:null};
  store[id]=e;return e};
const ctx={console:{log(){},warn(){},error(){}},Math,Date,JSON,String,Number,Object,Array,RegExp,Promise,Error,parseInt,parseFloat,isNaN,
  setTimeout:(f,ms)=>{const t={f,ms,cancelled:false};timers.push(t);return timers.length;},
  clearTimeout:(i)=>{if(timers[i-1])timers[i-1].cancelled=true;},
  setInterval:()=>0,clearInterval(){}};
ctx.document={getElementById:mk,querySelectorAll:()=>[],querySelector:()=>mk("q"),body:{classList:{toggle(){}}},addEventListener(){}};
ctx.addEventListener=()=>{};ctx.window=ctx;ctx.location={protocol:"http:"};
vm.createContext(ctx);
["src/engine.js","src/content.js","src/magnetic.js","src/magnetic-content.js"].forEach(f=>vm.runInContext(fs.readFileSync(f,"utf8"),ctx));
vm.runInContext(fs.readFileSync("src/app.js","utf8"),ctx);

// 模擬在年／月／日三個下拉選單中選擇，觸發 change 事件
function pick(y,m,d){
  if(y!==undefined){ store["bdY"].value=String(y); store["bdY"]._fire("change",{target:store["bdY"]}); }
  if(m!==undefined){ store["bdM"].value=String(m); store["bdM"]._fire("change",{target:store["bdM"]}); }
  if(d!==undefined){ store["bdD"].value=String(d); store["bdD"]._fire("change",{target:store["bdD"]}); }
}
function clearBirthday(){ pick("","",""); }
const pending=()=>timers.filter(t=>!t.cancelled&&t.f.toString().includes("submit")).length;

vm.runInContext('stage="collect";',ctx);
let pass=0,fail=0;
const ok=(l,c,x="")=>{c?pass++:fail++;console.log(`${c?"✅":"❌"} ${l}${x?"  "+x:""}`)};

console.log("── 自動送出行為 ──");
pick(1990);
ok("選擇未完成 → 不排程", pending()===0);
ok("選擇未完成 → 無倒數樣式", !store["bdBar"]._cls.has("counting"));

pick(1990,1,1);
ok("年月日選妥 → 已排程", pending()===1);
ok("年月日選妥 → 顯示倒數", store["bdBar"]._cls.has("counting"));

clearBirthday();
pick(1990,1,2);    // 改成另一個合法日期
ok("改正後 → 重新排程", pending()>=1, "");

pick(1990,13);    // 不合法月份（選單雖固定 1–12，仍保留防呆測試）
ok("日期不合法 → 不排程", pending()===0, "月份 13");
ok("日期不合法 → 無倒數樣式", !store["bdBar"]._cls.has("counting"));

console.log("\n── 觸發後確認 ──");
clearBirthday();
pick(1988,7,20);
const t=timers.filter(x=>!x.cancelled).pop();
ok("計時器等待約 1 秒", t.ms===1000, `實際 ${t.ms}ms`);
// 模擬計時到期
try{ t.f(); }catch(e){ console.log("  執行錯誤:",e.message); }
ok("到期後進入問答階段", vm.runInContext("stage",ctx)==="quiz", "stage="+vm.runInContext("stage",ctx));
// 命盤在三道題答完後才算，此時尚未產生
ok("生日已暫存待算", vm.runInContext("birthday",ctx)==="1988-07-20", vm.runInContext("birthday||'無'",ctx));

console.log("\n── 選擇效能：狀態未變時不重複處理 ──");
{
  vm.runInContext('stage="collect";',ctx);   // 前段測試已推進到 calc，先回到輸入階段
  clearBirthday();
  const before = timers.length;
  pick(1990); pick(undefined,1);   // 都還不合法，狀態沒翻轉
  ok("未就緒期間不排程", timers.length === before, `新增 ${timers.length-before} 個計時器`);
  pick(undefined,undefined,1);     // 翻轉為就緒
  ok("翻轉為就緒時才排程", timers.length > before);
  const after = timers.length;
  pick(1990,1,1);                  // 內容微調但仍就緒，狀態未翻轉
  ok("持續就緒時不重複排程", timers.length === after, `新增 ${timers.length-after} 個`);
}

console.log("\n── 離開頁面後不應誤觸發 ──");
vm.runInContext('stage="collect";',ctx);
// 先清空讓狀態翻回「未就緒」，再選妥——否則狀態快取會判定沒變化而不重新排程
clearBirthday();
pick(1990,1,1);
const t2=timers.filter(x=>!x.cancelled).pop();
vm.runInContext('stage="result";',ctx);   // 使用者已離開
const stageBefore=vm.runInContext("stage",ctx);
t2.f();
ok("階段已改變 → 不執行送出", vm.runInContext("stage",ctx)===stageBefore);

console.log(`\n${fail===0?"🎉 全部通過":"⚠️ 有失敗"}：${pass} passed, ${fail} failed`);
process.exit(fail===0?0:1);
