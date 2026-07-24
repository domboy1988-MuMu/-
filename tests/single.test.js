/**
 * 單頁報告與付費牆｜node tests/single.test.js
 *
 * 驗證三件事：
 *   1. 報告為單一連續頁面，翻頁機制已完全移除
 *      （左右滑動在手機上常被誤判成點擊，輕觸就退回上一頁）
 *   2. 付費內容確實鎖住——具體數值、星等、斷語都不可出現在免費區
 *   3. 解鎖後全部展開
 *
 * 為何需要：內容分配散落在多個區塊，很容易在改文案時
 * 不小心把付費結論寫進免費段落，而且不會有任何錯誤提示。
 */
const fs=require("fs"),vm=require("vm"),path=require("path");
process.chdir(path.join(__dirname,".."));
const store={};
const mk=id=>{ if(store[id])return store[id]; const L={};
  const e={id,style:{},value:"",innerHTML:"",textContent:"",scrollTop:0,offsetHeight:40,duration:10.1,_cls:new Set(),
    classList:{toggle(c,f){f===undefined?(e._cls.has(c)?e._cls.delete(c):e._cls.add(c)):(f?e._cls.add(c):e._cls.delete(c))},add(c){e._cls.add(c)},remove(c){e._cls.delete(c)},contains(c){return e._cls.has(c)}},
    addEventListener(ev,fn){(L[ev]=L[ev]||[]).push(fn)},_fire(ev){(L[ev]||[]).forEach(f=>f({target:e}))},
    play(){return Promise.resolve()},pause(){},focus(){},blur(){},scrollIntoView(){},
    querySelectorAll(){return[]},querySelector(){return null},closest(){return null},appendChild(){},onclick:null};
  store[id]=e;return e;};
const ctx={console:{log(){}},Math,Date,JSON,String,Number,Object,Array,RegExp,Promise,Error,parseInt,parseFloat,isNaN,isFinite,Set,
  setTimeout:f=>{if(f)f();return 1},clearTimeout(){},setInterval:()=>1,clearInterval(){},
  alert(){},confirm(){return true},requestAnimationFrame:f=>f()};
ctx.document={getElementById:mk,querySelectorAll:()=>[],querySelector:()=>mk("q"),createElement:()=>mk("t"),
  documentElement:{style:{setProperty(){}}},body:{classList:{add(){},remove(){},toggle(){},contains(){return false}}},
  fonts:{ready:Promise.resolve()},addEventListener(){}};
ctx.addEventListener=()=>{};ctx.window=ctx;ctx.location={protocol:"http:"};
vm.createContext(ctx);
["src/engine.js","src/content.js","src/magnetic.js","src/magnetic-content.js"].forEach(f=>vm.runInContext(fs.readFileSync(f,"utf8"),ctx));
vm.runInContext(fs.readFileSync("src/app.js","utf8"),ctx);
vm.runInContext('chart=computeChart("1988-07-20",{baseYear:2026,concern:"love",tone:"blunt"});report=generateReport(chart);magnet=analyzeNumber("19880720");magRep=generateMagneticReport(magnet,chart);',ctx);

let pass=0,fail=0;
const ok=(l,c,x="")=>{c?pass++:fail++;console.log(`${c?"✅":"❌"} ${l}${x?"  "+x:""}`)};

console.log("\n── 未解鎖：單頁結構 ──");
vm.runInContext("unlocked=false;",ctx);
const free=vm.runInContext("buildReport()",ctx);
ok("是單一 HTML 字串", typeof free==="string" && free.length>2000, `${free.length} 字元`);
const secs=(free.match(/<section class="sec/g)||[]).length;
const locked=(free.match(/class="sec locked"/g)||[]).length;
ok("未解鎖時無鎖定章節（內容濃縮進解鎖確認訊息）", locked===0, `${locked} 個上鎖 / ${secs} 個區塊`);
ok("有付費牆", /class="wall"/.test(free));
ok("顯示價格 999", /<b>999<\/b>/.test(free));
ok("有購買按鈕", /id="buyNow"/.test(free));
ok("免費區有生命靈數", /class="crown"/.test(free));
ok("免費區有九宮格", /ninegrid/.test(free));

console.log("\n── 重要資訊必須鎖住 ──");
/* 只檢查「結論性內容」是否外洩。
   付費牆的項目清單與上鎖區塊的勾引文字本來就會提到主題名稱
   （那正是吸引付費的用意），不算外洩——
   真正不能出現的是具體的數值、星等與斷語。 */
[["陰影面斷語",/你容易用成果衡量人/],
 ["人生課題內容",/學會失敗/],
 ["桃花元素名稱",/磁引型桃花/],
 ["桃花指數數值",/桃花指數 \d/],
 ["爛桃花警訊",/警訊 1/],
 ["創業星等",/★★|☆/],
 ["流年名稱",/啟動年|收成運|綻放運/],
 ["大運區塊",/dyhero/],
 ["檢測表單",/toolRun/],
 ["完整總表",/class="items"/]].forEach(([n,re])=>
  ok(`${n}未外洩`, !re.test(free), re.test(free)?"⚠️ 免費就看得到":""));

console.log("\n── 解鎖後全部展開 ──");
vm.runInContext("unlocked=true;",ctx);
const paid=vm.runInContext("buildReport()",ctx);
ok("無上鎖區塊", !/class="sec locked"/.test(paid));
ok("無付費牆", !/class="wall"/.test(paid));
ok("內容量大增", paid.length > free.length*2, `${free.length} → ${paid.length} 字元`);
[["陰影面",/你容易用成果衡量人/],["桃花",/磁引型桃花/],["警訊",/警訊 1/],
 ["大運",/dyhero/],["檢測工具",/toolRun/],["總表",/class="items"/]].forEach(([n,re])=>
  ok(`${n}已呈現`, re.test(paid)));
ok("無破圖", !/undefined|NaN|\[object Object\]/.test(paid));

console.log("\n── 翻頁機制已完全移除 ──");
const src=fs.readFileSync("src/app.js","utf8");
["showPage","pageIdx","buildPages","unlockedPages"].forEach(n=>
  ok(`無 ${n}`, !new RegExp("\\b"+n+"\\b").test(src)));
ok("無左右滑動處理", !/touchstart[\s\S]{0,300}clientX/.test(src));
ok("無方向鍵翻頁", !/ArrowRight|ArrowLeft/.test(src));

console.log(`\n${fail===0?"🎉 全部通過":"⚠️ 有失敗"}：${pass} passed, ${fail} failed`);
process.exit(fail===0?0:1);
