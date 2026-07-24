/**
 * 解鎖流程回歸測試｜node tests/unlock.test.js
 *
 * 免費與付費已合併為同一份程式的兩種執行狀態，
 * 因此必須驗證狀態切換的每個環節：
 *   未解鎖 8 頁且各章節有隱藏段落 → 解鎖 → 14 頁、段落展開、
 *   橫幅出現、回到第一頁 → 重新測算時完全重置。
 */
const fs=require("fs"),vm=require("vm"),path=require("path");
process.chdir(path.join(__dirname,".."));
const store={}; let rows=[];
const mk=id=>{
  if(store[id])return store[id];
  const L={};
  const e={id,style:{},dataset:{},value:"",innerHTML:"",textContent:"",scrollTop:0,duration:10,
    _cls:new Set(),
    classList:{toggle(c,f){f===undefined?(e._cls.has(c)?e._cls.delete(c):e._cls.add(c)):(f?e._cls.add(c):e._cls.delete(c))},add(c){e._cls.add(c)},remove(c){e._cls.delete(c)},contains(c){return e._cls.has(c)}},
    addEventListener(ev,fn){(L[ev]=L[ev]||[]).push(fn)},_fire(ev,a){(L[ev]||[]).forEach(f=>f(a||{target:e}))},
    play(){return Promise.resolve()},pause(){},focus(){},blur(){},scrollIntoView(){},
    querySelectorAll(){return id==="toolRows"?rows:[]},querySelector(){return null},
    closest(){return null},appendChild(n){rows.push(n)},onclick:null};
  store[id]=e;return e;
};
let confirmAnswer=true;
const ctx={console:{log(){}},Math,Date,JSON,String,Number,Object,Array,RegExp,Promise,Error,parseInt,parseFloat,isNaN,isFinite,Set,
  setTimeout:f=>{if(f)f();return 1},clearTimeout(){},setInterval:f=>{if(f)f();return 1},clearInterval(){},
  alert(){},confirm(){return confirmAnswer},open(){}};
ctx.document={getElementById:mk,querySelectorAll:()=>[],querySelector:()=>mk("q"),
  createElement:()=>({className:"",innerHTML:"",querySelector:()=>({value:"",style:{},focus(){}}),querySelectorAll:()=>[],get firstElementChild(){return this}}),
  body:{_cls:new Set(),classList:{toggle(){},add(c){ctx.document.body._cls.add(c)},remove(c){ctx.document.body._cls.delete(c)},contains(c){return ctx.document.body._cls.has(c)}}},addEventListener(){}};
ctx.addEventListener=()=>{};ctx.window=ctx;ctx.location={protocol:"http:",href:""};
vm.createContext(ctx);
["src/engine.js","src/content.js","src/magnetic.js","src/magnetic-content.js"].forEach(f=>vm.runInContext(fs.readFileSync(f,"utf8"),ctx));
vm.runInContext(fs.readFileSync("src/app.js","utf8"),ctx);

let pass=0,fail=0;
const ok=(l,c,x="")=>{c?pass++:fail++;console.log(`${c?"✅":"❌"} ${l}${x?"  "+x:""}`)};

vm.runInContext('chart=computeChart("1988-07-20",{baseYear:2026});report=generateReport(chart);magnet=analyzeNumber("19880720");magRep=generateMagneticReport(magnet,chart);',ctx);

console.log("\n── 未解鎖狀態 ──");
ok("初始未解鎖", vm.runInContext("unlocked",ctx)===false);
let all=vm.runInContext("buildReport()",ctx);
ok("免費版為單一頁面", typeof all==="string" && all.length>2000, `${all.length} 字元`);
ok("未解鎖時完全不顯示鎖定章節（內容已濃縮進解鎖確認訊息）", !/class="sec locked"/.test(all));
ok("無已解鎖段落", !/class="sec open/.test(all));
ok("未解鎖時無模糊條", !/class="blur"/.test(all));
ok("無破圖", !/undefined|NaN|\[object Object\]/.test(all));

console.log("\n── 執行解鎖 ──");
vm.runInContext("doUnlock();",ctx);
ok("狀態已解鎖", vm.runInContext("unlocked",ctx)===true);
ok("book 加上 unlocked 類別", store["book"]._cls.has("unlocked"));
ok("橫幅已顯示", store["unlockBar"]._cls.has("on"));
ok("橫幅文字正確", /已\s*解\s*鎖/.test(store["unlockBar"].textContent), store["unlockBar"].textContent);
// 橫幅是全寬固定元素，會蓋住音樂鈕與關於鈕，需標記讓它們下移
ok("已標記 hasbar（頂部按鈕會讓開）", ctx.document.body._cls.has("hasbar"));


all=vm.runInContext("buildReport()",ctx);
const openCount=(all.match(/class="sec open/g)||[]).length;
ok("隱藏段落已展開", openCount>=6, `${openCount} 處`);
ok("無剩餘鎖定段落", !/class="sec locked"/.test(all));
ok("首次顯示帶高亮", /sec open fresh/.test(all));
ok("無破圖", !/undefined|NaN|\[object Object\]/.test(all));

console.log("\n── 重新測算應重置 ──");
vm.runInContext("restart();",ctx);
ok("解鎖狀態已重置", vm.runInContext("unlocked",ctx)===false);
ok("橫幅已收起", !store["unlockBar"]._cls.has("on"));
ok("hasbar 已移除（按鈕回到原位）", !ctx.document.body._cls.has("hasbar"));


console.log("\n── 橫幅高度量測（避免蓋住按鈕）──");
{
  // 橫幅高度會隨字型、瀏海與系統字級縮放而變，
  // 因此必須實際量測而非用固定估算值，否則會蓋住音效鈕與關於鈕。
  const rootStyle={}; const bodyCls=new Set();
  const st={};
  const mk2=id=>{ if(st[id])return st[id]; const L={};
    const e={id,style:{},value:"",innerHTML:"",textContent:"",offsetHeight:0,duration:10.1,_cls:new Set(),
      classList:{toggle(){},add(c){e._cls.add(c)},remove(c){e._cls.delete(c)},contains(c){return e._cls.has(c)}},
      addEventListener(ev,fn){(L[ev]=L[ev]||[]).push(fn)},
      play(){return Promise.resolve()},pause(){},focus(){},blur(){},scrollIntoView(){},
      querySelectorAll(){return[]},querySelector(){return null},closest(){return null},appendChild(){},onclick:null};
    st[id]=e;return e;};
  const c2={console:{log(){}},Math,Date,JSON,String,Number,Object,Array,RegExp,Promise,Error,
    parseInt,parseFloat,isNaN,isFinite,Set,setTimeout:f=>{if(f)f();return 1},clearTimeout(){},
    setInterval:()=>1,clearInterval(){},alert(){},confirm(){return true}};
  c2.document={getElementById:mk2,querySelectorAll:()=>[],querySelector:()=>mk2("q"),createElement:()=>mk2("t"),
    documentElement:{style:{setProperty(k,v){rootStyle[k]=v}}},
    body:{classList:{add(c){bodyCls.add(c)},remove(c){bodyCls.delete(c)},toggle(){},contains(c){return bodyCls.has(c)}}},
    fonts:{ready:Promise.resolve()},addEventListener(){}};
  c2.addEventListener=()=>{};c2.window=c2;c2.location={protocol:"http:"};
  vm.createContext(c2);
  ["src/engine.js","src/content.js","src/magnetic.js","src/magnetic-content.js"]
    .forEach(f=>vm.runInContext(fs.readFileSync(f,"utf8"),c2));
  vm.runInContext(fs.readFileSync("src/app.js","utf8"),c2);
  vm.runInContext('chart=computeChart("1988-07-20",{baseYear:2026});report=generateReport(chart);magnet=analyzeNumber("19880720");magRep=generateMagneticReport(magnet,chart);',c2);

  mk2("unlockBar").offsetHeight = 78;          // 含瀏海的高度
  vm.runInContext("doUnlock();",c2);
  ok("body 加上 hasbar（按鈕才會下移）", bodyCls.has("hasbar"));
  ok("--bar-h 依實際高度設定", rootStyle["--bar-h"]==="78px", rootStyle["--bar-h"]);

  mk2("unlockBar").offsetHeight = 31;          // 轉向或字型載入後變矮
  vm.runInContext("measureBar();",c2);
  ok("高度改變時重新量測", rootStyle["--bar-h"]==="31px", rootStyle["--bar-h"]);

  mk2("unlockBar").offsetHeight = 0;           // 量到 0 時不可覆寫
  vm.runInContext("measureBar();",c2);
  ok("量到 0 時保留前值（避免佈局崩掉）", rootStyle["--bar-h"]==="31px");

  vm.runInContext("restart();",c2);
  ok("重測時移除 hasbar", !bodyCls.has("hasbar"));
}


console.log("\n── 解鎖後必須看得出「買到了什麼」──");
{
  // 前段測試呼叫過 restart()，命盤已清空，此處重新建立
  vm.runInContext('chart=computeChart("1988-07-20",{baseYear:2026});' +
    'report=generateReport(chart);magnet=analyzeNumber("19880720");' +
    'magRep=generateMagneticReport(magnet,chart);', ctx);

  // 未解鎖：完全不顯示任何鎖定章節（內容已濃縮進解鎖確認訊息）
  vm.runInContext("unlocked=false;", ctx);
  const f = vm.runInContext("buildReport()", ctx);
  ok("未解鎖時無鎖定章節殘留", !/class="sec locked"/.test(f));
  ok("未解鎖時無模糊條", !/class="blur"/.test(f));
  ok("未解鎖時無已解鎖徽章", !/badge ok/.test(f));

  // 已解鎖：章節數須與 LOCK_COUNT 相符，且都掛上「已解鎖」徽章
  vm.runInContext("unlocked=true;", ctx);
  const p = vm.runInContext("buildReport()", ctx);
  const lockCount = vm.runInContext("LOCK_COUNT", ctx);
  const openSecs = (p.match(/class="sec open/g) || []).length;
  ok("解鎖章節數與 LOCK_COUNT 相符", openSecs === lockCount, `${openSecs} / ${lockCount}`);
  ok("展開章節都有已解鎖徽章",
     (p.match(/badge ok/g) || []).length === openSecs,
     `${(p.match(/badge ok/g) || []).length} / ${openSecs}`);
  ok("已解鎖時無未解鎖徽章", !/badge lk/.test(p));
  ok("報告開頭有解鎖說明", /unlocked-note/.test(p));
  ok("說明的章節數與實際相符",
     new RegExp(`以下 ${openSecs} 個章節`).test(p),
     (p.match(/以下 \d+ 個章節/) || ["找不到"])[0]);
  ok("內容確實變多", p.length > f.length * 2, `${f.length} → ${p.length} 字元`);
}

console.log(`\n${fail===0?"🎉 全部通過":"⚠️ 有失敗"}：${pass} passed, ${fail} failed`);
process.exit(fail===0?0:1);
