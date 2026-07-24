/**
 * 數字檢測工具與關於面板｜node tests/tool.test.js
 *
 * 檢測工具：初始 5 列自由欄位、自訂名稱、未命名的預設名、
 *          新增至上限 10 列、達上限隱藏按鈕、隱私警語存在。
 * 關於面板：上架必備的六個區塊（免責、隱私、購買、客服、政策連結）。
 *
 * 為何需要：此頁跨模組運算且欄位全為動態產生，
 * 任一環節取到 undefined 都會讓結果區空白且不報錯——
 * 使用者只會看到「按了沒反應」。
 */
const fs=require("fs"),vm=require("vm"),path=require("path");
process.chdir(path.join(__dirname,".."));
const store={}; let rows=[];
function makeRow(){
  const f={};
  const r={className:"trow",_html:"",
    set innerHTML(v){this._html=v},get innerHTML(){return this._html},
    querySelector(s){ return f[s]||(f[s]={value:"",style:{},focus(){},onclick:null}); },
    querySelectorAll(){return[]},remove(){rows=rows.filter(x=>x!==r)},
    get firstElementChild(){return r}};
  return r;
}
// 依選擇器回傳對應元素：.trow 給列本身、.tdel 給該列的刪除鈕
function pick(sel){
  if(sel.includes(".tdel")) return rows.map(r=>r.querySelector(".tdel"));
  return rows;
}
const mk=id=>{
  if(store[id])return store[id];
  const L={};
  const e={id,style:{},dataset:{},value:"",innerHTML:"",textContent:"",scrollTop:0,duration:10,
    classList:{toggle(){},add(){},remove(){},contains(){return false}},
    addEventListener(ev,fn){(L[ev]=L[ev]||[]).push(fn)},_fire(ev,a){(L[ev]||[]).forEach(f=>f(a||{target:e}))},
    play(){return Promise.resolve()},pause(){},focus(){},blur(){},scrollIntoView(){},
    querySelectorAll(sel){ return id==="toolRows" ? pick(sel) : []; },
    querySelector(){return null},closest(){return null},
    appendChild(n){ rows.push(n); },onclick:null};
  store[id]=e;return e;
};
const ctx={console:{log(){}},Math,Date,JSON,String,Number,Object,Array,RegExp,Promise,Error,parseInt,parseFloat,isNaN,isFinite,Set,
  setTimeout:f=>{if(f)f();return 1},clearTimeout(){},setInterval:f=>{if(f)f();return 1},clearInterval(){},alert(){},open(){}};
ctx.document={getElementById:mk,
  querySelectorAll:(sel)=> sel.includes("toolRows") ? pick(sel) : [],
  querySelector:()=>mk("q"),
  createElement:()=>makeRow(),
  body:{classList:{toggle(){}}},addEventListener(){}};
ctx.addEventListener=()=>{};ctx.window=ctx;ctx.location={protocol:"http:",href:""};
vm.createContext(ctx);
["src/engine.js","src/content.js","src/magnetic.js","src/magnetic-content.js"].forEach(f=>vm.runInContext(fs.readFileSync(f,"utf8"),ctx));
vm.runInContext(fs.readFileSync("src/app.js","utf8"),ctx);
// 檢測工具屬付費內容，先切到解鎖狀態
vm.runInContext("unlocked=true;",ctx);
vm.runInContext('chart=computeChart("1988-07-20",{baseYear:2026});report=generateReport(chart);magnet=analyzeNumber("19880720");magRep=generateMagneticReport(magnet,chart)',ctx);

let pass=0,fail=0;
const ok=(l,c,x="")=>{c?pass++:fail++;console.log(`${c?"✅":"❌"} ${l}${x?"  "+x:""}`)};

console.log("\n── 檢測頁結構 ──");
const tp={h:vm.runInContext("buildReport()",ctx)};
ok("報告已產生", tp.h.length>2000);
ok("初始 5 列空白欄位", (tp.h.match(/class="trow"/g)||[]).length===5, `${(tp.h.match(/class="trow"/g)||[]).length} 列`);
// 欄位本身不預設項目，但範例區會列出建議填什麼——兩者不衝突
ok("輸入列不預設固定項目", !/id="t_id"|id="t_phone"|id="t_bank"/.test(tp.h));
ok("範例區列出五則建議", (tp.h.match(/class="tex"/g)||[]).length===5);
// 範例區的兩則註記 + 車牌欄位的提示文字（身分證欄位用「可填後 4 碼」）
ok("身分證與車牌皆註明可只填後四碼",
   (tp.h.match(/可只填後 4 碼/g)||[]).length >= 2 &&
   /placeholder="身分證字號（可填後 4 碼）"/.test(tp.h) &&
   /placeholder="車牌號碼（可只填後 4 碼）"/.test(tp.h),
   `範例註記 ${(tp.h.match(/可只填後 4 碼/g)||[]).length} 處`);
ok("有可填什麼說明", /可以填什麼/.test(tp.h));
ok("有系統會算什麼說明", /系統會算出什麼/.test(tp.h));
// 字母轉換的技術說明已依需求移除，不對使用者呈現
ok("未對使用者說明字母轉換", !/含英文的號碼怎麼算|M 轉 21|官方編碼/.test(tp.h));
ok("有隱私警語", /不會留下任何記錄/.test(tp.h) && /個資/.test(tp.h));
ok("新增按鈕", /id="toolAdd"/.test(tp.h));
ok("測算按鈕", /id="toolRun"/.test(tp.h));

console.log("\n── 自由欄位運算 ──");
rows=[]; for(let i=0;i<5;i++) rows.push(makeRow());
vm.runInContext("bindTool();",ctx);
rows[0].querySelector(".tname").value="身分證";
rows[0].querySelector(".tnum").value="M121864569";   // 含英文
rows[1].querySelector(".tname").value="手機";
rows[1].querySelector(".tnum").value="0912345678";
rows[2].querySelector(".tname").value="";
rows[2].querySelector(".tnum").value="1978";
mk("toolOut").innerHTML="";
mk("toolRun").onclick();
const o=mk("toolOut").innerHTML;
ok("有產出", o.length>800, `${o.length} 字元`);
ok("自訂名稱顯示", o.includes("身分證")&&o.includes("手機"));
ok("未命名給預設名", /項目 3/.test(o));
ok("無破圖", !/undefined|NaN|\[object Object\]/.test(o));

console.log("\n── 含英文的號碼 ──");
{
  const M=require("../src/magnetic.js");
  ok("A 轉 10", M.normalizeDigits("A123")==="10123", M.normalizeDigits("A123"));
  ok("M 轉 21", M.normalizeDigits("M121864569")==="21121864569");
  ok("I 轉 34（非順序）", M.normalizeDigits("I1")==="341");
  ok("O 轉 35（非順序）", M.normalizeDigits("O1")==="351");
  ok("W 轉 32、X 轉 30", M.normalizeDigits("W")==="32" && M.normalizeDigits("X")==="30");
  ok("Y 轉 31、Z 轉 33", M.normalizeDigits("Y")==="31" && M.normalizeDigits("Z")==="33");
  ok("小寫也能轉", M.normalizeDigits("a123")==="10123");
  ok("符號被略去", M.normalizeDigits("ABC-1234")==="1011121234");
  ok("26 個字母皆有對應", Object.keys(M.LETTER_CODE).length===26);
  // 含英文的號碼要能真的算出磁場
  const a=M.analyzeNumber("M121864569");
  ok("含英文號碼可拆出磁場", a.total>0, `${a.total} 組`);
  ok("結果無破圖", !/undefined|NaN/.test(JSON.stringify(a)));
}

console.log("\n── 提示文字 ──");
{
  const withHint = vm.runInContext("toolRowHTML(0, true)", ctx);
  const noHint   = vm.runInContext("toolRowHTML(7, false)", ctx);
  ok("初始列帶範例提示", /placeholder="手機號碼"/.test(withHint), 
     (withHint.match(/placeholder="[^"]*"/g)||[]).join(" "));
  ok("新增列名稱欄留白", /class="tname" placeholder=""/.test(noHint));
  ok("新增列數字欄留白", /placeholder=""[^>]*>\s*<button|placeholder="">/.test(noHint) ||
     (noHint.match(/placeholder=""/g)||[]).length===2,
     `留白欄位 ${(noHint.match(/placeholder=""/g)||[]).length} 個`);
}

console.log("\n── 新增與上限 ──");
for(let i=0;i<10;i++) mk("toolAdd").onclick();
ok("上限 10 列", rows.length===10, `${rows.length} 列`);
ok("達上限隱藏按鈕", mk("toolAdd").style.display==="none");

console.log("\n── 關於面板 ──");
vm.runInContext("openAbout();",ctx);
const a=mk("about").innerHTML;
// 按鈕文字含全形空格（如「恢 復 購 買」），比對前先去除空白
const flat = a.replace(/\s/g,"");
["免責聲明","隱私與資料","購買與退款","聯繫客服","恢復購買","隱私權政策","服務條款",
 "不會儲存或上傳","不構成醫療"].forEach(k=>
  ok(`含「${k}」`, flat.includes(k)));
ok("有版本號", /版本 \d+\.\d+\.\d+/.test(a));

console.log(`\n${fail===0?"🎉 全部通過":"⚠️ 有失敗"}：${pass} passed, ${fail} failed`);
process.exit(fail===0?0:1);
