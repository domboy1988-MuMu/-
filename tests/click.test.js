/**
 * 可點擊性測試｜node tests/click.test.js
 *
 * 為何需要：.panel 設有 pointer-events:none（避免整片蓋住水晶球熱區），
 * 內部的互動元件必須逐一開放。曾因漏掉 button 而讓三道題完全點不動——
 * 畫面正常、沒有任何錯誤訊息，只是按了沒反應，極難察覺。
 *
 * 本測試同時檢查 CSS 規則與實際的點擊流程。
 */
const fs=require("fs"),vm=require("vm"),path=require("path");
process.chdir(path.join(__dirname,".."));
let pass=0,fail=0;
const ok=(l,c,x="")=>{c?pass++:fail++;console.log(`${c?"✅":"❌"} ${l}${x?"  "+x:""}`)};

console.log("\n── CSS：可互動元件不可被 pointer-events 擋住 ──");
{
  const css=fs.readFileSync("src/app.css","utf8");
  // 找出所有設定 pointer-events:none 的選擇器
  const blockers=[...css.matchAll(/([^{}]+)\{[^}]*pointer-events:\s*none[^}]*\}/g)].map(m=>m[1].trim());
  console.log("  設為 none 的選擇器：", blockers.join(" / "));
  // .panel 被擋住時，內部的互動元件必須有對應的 auto 規則
  if(blockers.some(b=>b.includes(".panel"))){
    ["input","button"].forEach(tag=>{
      const re=new RegExp("\\.panel "+tag+"[,{][^}]*pointer-events:\\s*auto","s");
      const re2=new RegExp("\\.panel "+tag+"[\\s,][\\s\\S]{0,200}pointer-events:auto");
      ok(`.panel ${tag} 已開放點擊`, re.test(css)||re2.test(css));
    });
  }
}

console.log("\n── 問答選項可實際點擊 ──");
{
  const store={}, mk=id=>{ if(store[id])return store[id]; const L={};
    const nodes=[];
    const e={id,style:{},value:"",innerHTML:"",_nodes:nodes,_cls:new Set(),
      classList:{toggle(){},add(c){e._cls.add(c)},remove(c){e._cls.delete(c)},contains(c){return e._cls.has(c)}},
      addEventListener(ev,fn){(L[ev]=L[ev]||[]).push(fn)},
      play(){return Promise.resolve()},pause(){},focus(){},blur(){},scrollIntoView(){},
      querySelectorAll(sel){ return sel===".qopt" ? e._opts||[] : []; },
      querySelector(){return null},closest(){return null},appendChild(){},onclick:null,
      set _html(v){}, duration:10.1};
    store[id]=e;return e;};
  const ctx={console:{log(){}},Math,Date,JSON,String,Number,Object,Array,RegExp,Promise,Error,
    parseInt,parseFloat,isNaN,isFinite,Set,setTimeout:f=>{if(f)f();return 1},clearTimeout(){},
    setInterval:()=>1,clearInterval(){},alert(){},confirm(){return true},requestAnimationFrame:f=>f()};
  ctx.document={getElementById:mk,querySelectorAll:()=>[],querySelector:()=>mk("q"),
    createElement:()=>mk("t"),documentElement:{style:{setProperty(){}}},
    body:{classList:{add(){},remove(){},toggle(){},contains(){return false}}},
    fonts:{ready:Promise.resolve()},addEventListener(){}};
  ctx.addEventListener=()=>{};ctx.window=ctx;ctx.location={protocol:"http:"};
  vm.createContext(ctx);
  ["src/engine.js","src/content.js","src/magnetic.js","src/magnetic-content.js"]
    .forEach(f=>vm.runInContext(fs.readFileSync(f,"utf8"),ctx));
  vm.runInContext(fs.readFileSync("src/app.js","utf8"),ctx);

  // 模擬 renderQuiz 產生的選項節點
  const panel=mk("pQuiz");
  panel._opts=[
    {dataset:{k:"a"},classList:{add(){}},onclick:null},
    {dataset:{k:"b"},classList:{add(){}},onclick:null},
  ];
  vm.runInContext("birthday='1988-07-20'; quizIdx=0;",ctx);
  vm.runInContext("renderQuiz();",ctx);
  ok("選項已綁定 onclick", typeof panel._opts[0].onclick === "function");

  // 依序點完三題
  let steps=0;
  for(let i=0;i<3 && panel._opts[0].onclick;i++){
    panel._opts[0].onclick(); steps++;
  }
  const ans=vm.runInContext("answers",ctx);
  ok("三題都能點選", steps===3, `完成 ${steps} 題`);
  ok("答案已記錄", Object.keys(ans).length===3, JSON.stringify(ans));
  /* 測試環境的 setTimeout 立即執行，因此會一路跑完 calc→reveal→result。
     真實瀏覽器會停在 calc 等待動畫。此處只驗證「已離開問答且命盤已產生」。 */
  ok("答完離開問答階段", vm.runInContext("stage",ctx)!=="quiz", vm.runInContext("stage",ctx));
  ok("命盤已依生日算出", vm.runInContext("chart && chart.numbers.life",ctx)===8,
     "生命靈數="+vm.runInContext("chart?chart.numbers.life:'無'",ctx));
  ok("答案已寫入命盤（僅影響敘述）", vm.runInContext("chart.input.concern",ctx)==="love");
}

console.log(`\n${fail===0?"🎉 全部通過":"⚠️ 有失敗"}：${pass} passed, ${fail} failed`);
process.exit(fail===0?0:1);
