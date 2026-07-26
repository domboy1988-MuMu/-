/**
 * 生日送出行為回歸測試｜node tests/autosubmit.test.js
 *
 * ⚠️ 原本填妥生日後會在 1 秒後自動送出，但出生時間是選填欄位，
 *    使用者填完生日、還沒選時辰就被提前送出計算，因此改成完全手動：
 *    使用者要自己輕觸水晶球，或在欄位上按 Enter，才會送出。
 *
 * 這支測試改驗證：
 *   1. 填妥生日不會自己送出（不會建立任何送出計時器）
 *   2. 輕觸水晶球 / 按 Enter 才會真的送出
 *   3.「不知道自己的出生時辰」打勾後，時/分選單會停用並清空
 */
const fs=require("fs"),vm=require("vm"),path=require("path");
process.chdir(path.join(__dirname,".."));

const store={}, timers=[];
const mk=id=>{
  if(store[id])return store[id];
  const L={};
  const e={id,style:{},dataset:{},value:"",checked:false,disabled:false,
    innerHTML:"",textContent:"",scrollTop:0,selectionStart:0,
    _cls:new Set(),
    classList:{toggle(c,f){f===undefined?(e._cls.has(c)?e._cls.delete(c):e._cls.add(c)):(f?e._cls.add(c):e._cls.delete(c))},
      add(c){e._cls.add(c)},remove(c){e._cls.delete(c)},contains(c){return e._cls.has(c)}},
    addEventListener(ev,fn){(L[ev]=L[ev]||[]).push(fn)},
    _fire(ev,a){(L[ev]||[]).forEach(f=>f(a||{target:e}))},
    play(){return Promise.resolve()},pause(){},focus(){},blur(){},scrollIntoView(){},
    offsetWidth:0,querySelectorAll(){return[]},querySelector(){return e},closest(){return null},onclick:null};
  store[id]=e;return e;
};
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

// 模擬在年／月／日三個下拉選單中選擇，觸發 change 事件
function pick(y,m,d){
  if(y!==undefined){ store["bdY"].value=String(y); store["bdY"]._fire("change",{target:store["bdY"]}); }
  if(m!==undefined){ store["bdM"].value=String(m); store["bdM"]._fire("change",{target:store["bdM"]}); }
  if(d!==undefined){ store["bdD"].value=String(d); store["bdD"]._fire("change",{target:store["bdD"]}); }
}
const submitTimers=()=>timers.filter(t=>!t.cancelled&&t.f.toString().includes("submit"));

vm.runInContext('stage="collect";',ctx);
let pass=0,fail=0;
const ok=(l,c,x="")=>{c?pass++:fail++;console.log(`${c?"✅":"❌"} ${l}${x?"  "+x:""}`)};

console.log("── 填妥生日不會自動送出 ──");
pick(1990);
ok("選擇未完成 → 仍是 collect", vm.runInContext("stage",ctx)==="collect");
pick(1990,1,1);
ok("年月日選妥 → 不會建立送出計時器", submitTimers().length===0, `${submitTimers().length} 個`);
ok("年月日選妥 → 仍停留在 collect（不會自己跑掉）", vm.runInContext("stage",ctx)==="collect");

console.log("\n── 輕觸水晶球才會送出 ──");
store["hotBall"]._fire("click");
ok("點擊水晶球後進入 quiz", vm.runInContext("stage",ctx)==="quiz", "stage="+vm.runInContext("stage",ctx));
ok("生日已正確記錄", vm.runInContext("birthday",ctx)==="1990-01-01");

console.log("\n── 在欄位按 Enter 也可以送出 ──");
vm.runInContext('stage="collect";',ctx);
pick(1988,7,20);
store["bdD"]._fire("keydown",{key:"Enter"});
ok("按 Enter 後進入 quiz", vm.runInContext("stage",ctx)==="quiz", "stage="+vm.runInContext("stage",ctx));
ok("生日已更新為新選擇", vm.runInContext("birthday",ctx)==="1988-07-20");

console.log("\n── 「不知道自己的出生時辰」打勾 ──");
vm.runInContext('stage="collect";',ctx);
store["bdH"].value="8"; store["bdH"]._fire("change",{target:store["bdH"]});
store["bdMin"].value="15"; store["bdMin"]._fire("change",{target:store["bdMin"]});
ok("勾選前，時間欄位維持使用者選擇", store["bdH"].value==="8" && store["bdMin"].value==="15");

store["bdNoTime"].checked=true;
store["bdNoTime"]._fire("change",{target:store["bdNoTime"]});
ok("勾選後，時欄位被清空", store["bdH"].value==="");
ok("勾選後，分欄位被清空", store["bdMin"].value==="");
ok("勾選後，時欄位停用", store["bdH"].disabled===true);
ok("勾選後，分欄位停用", store["bdMin"].disabled===true);

pick(1988,7,20);
store["hotBall"]._fire("click");
ok("勾選「不知道時辰」後送出，birthTime 為 null", vm.runInContext("birthTime",ctx)===null,
   "實際="+vm.runInContext("birthTime",ctx));

console.log("\n── 取消勾選後，時間欄位恢復可用 ──");
vm.runInContext('stage="collect";',ctx);
store["bdNoTime"].checked=false;
store["bdNoTime"]._fire("change",{target:store["bdNoTime"]});
ok("取消勾選後，時欄位恢復啟用", store["bdH"].disabled===false);
ok("取消勾選後，分欄位恢復啟用", store["bdMin"].disabled===false);

console.log(`\n${fail===0?"🎉 全部通過":"⚠️ 有失敗"}：${pass} passed, ${fail} failed`);
process.exit(fail===0?0:1);
