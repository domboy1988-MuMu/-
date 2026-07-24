/**
 * 承諾稽核｜node tests/promise.test.js
 *
 * 付費牆列出「解鎖後可看到什麼」。這支測試逐項比對解鎖後
 * 是否真的有對應內容，並檢查文案中的動態數字與實際相符。
 *
 * 為何需要：付費牆文案與報告內容分散在不同區塊，
 * 改了其中一邊很容易忘記另一邊——結果就是對付費者跳票，
 * 而且不會有任何錯誤訊息提醒。
 */
const fs = require("fs"), vm = require("vm"), path = require("path");
process.chdir(path.join(__dirname, ".."));

let pass = 0, fail = 0;
const ok = (l, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "✅" : "❌"} ${l}${x ? "  " + x : ""}`); };

function boot() {
  const ctx = {
    console: { log() {} }, Math, Date, JSON, String, Number, Object, Array, RegExp,
    Promise, Error, Set, parseInt, parseFloat, isNaN, isFinite,
    setTimeout: f => { if (f) f(); return 1; }, clearTimeout() {},
    setInterval: () => 1, clearInterval() {}, alert() {}, confirm() { return true; },
    requestAnimationFrame: f => f(),
  };
  const el = () => ({
    style: {}, value: "", innerHTML: "", scrollTop: 0, offsetHeight: 40, duration: 10,
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    addEventListener() {}, play() { return Promise.resolve(); }, pause() {}, load() {},
    querySelectorAll() { return []; }, querySelector() { return null; },
    closest() { return null; }, appendChild() {},
  });
  ctx.document = {
    getElementById: () => el(), querySelectorAll: () => [], querySelector: () => el(),
    createElement: () => el(), documentElement: { style: { setProperty() {} } },
    body: { classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } },
    fonts: { ready: Promise.resolve() }, addEventListener() {},
  };
  ctx.addEventListener = () => {}; ctx.window = ctx; ctx.location = { protocol: "http:" };
  vm.createContext(ctx);
  ["src/engine.js", "src/content.js", "src/magnetic.js", "src/magnetic-content.js"]
    .forEach(f => vm.runInContext(fs.readFileSync(f, "utf8"), ctx));
  vm.runInContext(fs.readFileSync("src/app.js", "utf8"), ctx);
  return ctx;
}

const ctx = boot();
const setup = d => vm.runInContext(
  `chart=computeChart("${d}",{baseYear:2026});report=generateReport(chart);` +
  `magnet=analyzeNumber("${d.replace(/-/g, "")}");magRep=generateMagneticReport(magnet,chart);`, ctx);
const render = u => { vm.runInContext(`unlocked=${u};`, ctx); return vm.runInContext("buildReport()", ctx); };

setup("1988-07-20");
const free = render(false);
const paid = render(true);
const r = vm.runInContext("report", ctx);

console.log("\n═══ 付費牆的每一項都必須有對應內容 ═══\n");
[
  ["你的陰影面與這輩子的人生課題", /你 的 陰 影 面/, /你 這 輩 子 的 課 題/],
  ["會遇到什麼樣的人、如何認出爛桃花", /桃 花 與 正 緣/, /如 何 認 出 爛 桃 花/],
  ["事業方向、生財天賦、適不適合創業", /事 業 與 財 運/, /生財天賦|當老闆/],
  ["今年流年、未來五年哪一年會翻身", /流 年 與 未 來 五 年/, /逢凶化吉/],
  ["大運 0–120 歲", /大 運 · 0 到 120 歲/, /dyrow/],
  ["你缺什麼、該怎麼補", /你 缺 什 麼/, /建議/],
  ["數字檢測工具", /數 字 檢 測/, /toolRun/],
  ["完整分析總表", /完 整 分 析 總 表/, /class="items"/],
].forEach(([promise, titleRe, contentRe]) => {
  const hasTitle = titleRe.test(paid), hasBody = contentRe.test(paid);
  ok(promise, hasTitle && hasBody, hasTitle ? (hasBody ? "" : "有標題但缺內容") : "缺標題");
});

console.log("\n═══ 付費牆文案的數字須與實際相符 ═══");
{
  const a = (free.match(/總表 (\d+) 項/) || [])[1];
  const b = (free.match(/分 (\d+) 大類/) || [])[1];
  ok("總表項數相符", +a === r.highlights.total, `文案 ${a} / 實際 ${r.highlights.total}`);
  ok("分類數相符", +b === r.highlights.categories.length, `文案 ${b} / 實際 ${r.highlights.categories.length}`);
  ok("警訊數與內容一致",
    (paid.match(/警訊 \d/g) || []).length === r.avoidBadPeach.signs.length,
    `畫面 ${(paid.match(/警訊 \d/g) || []).length} 項 / 資料 ${r.avoidBadPeach.signs.length} 項`);
}

console.log("\n═══ 多組生日：數字須隨命盤變動且一致 ═══");
["1988-07-20", "2000-01-01", "1955-05-05", "1935-12-31", "2010-06-15"].forEach(d => {
  setup(d);
  const f = render(false), p = render(true);
  const rr = vm.runInContext("report", ctx);
  const a = +(f.match(/總表 (\d+) 項/) || [])[1];
  const b = +(f.match(/分 (\d+) 大類/) || [])[1];
  const c = (p.match(/警訊 \d/g) || []).length;
  const good = a === rr.highlights.total && b === rr.highlights.categories.length && c === rr.avoidBadPeach.signs.length;
  if (!good) fail++; else pass++;
  console.log(`  ${good ? "✅" : "❌"} ${d}  總表${a}/${rr.highlights.total}  分類${b}/${rr.highlights.categories.length}  警訊${c}/${rr.avoidBadPeach.signs.length}`);
});

console.log("\n═══ 價格標示 ═══");
setup("1988-07-20");
{
  const f = render(false);
  const price = vm.runInContext("PRICE", ctx);
  ok("價格為 999", price === 999, `${price}`);
  ok("付費牆顯示價格", new RegExp(`<b>${price}</b>`).test(f));
  /* 價格只能出現一次。重複標價會像在推銷，
     而且日後改價時很容易只改到其中一處。 */
  ok("價格只出現一次",
     (f.match(new RegExp(`>${price}<`, "g")) || []).length === 1,
     `${(f.match(new RegExp(`>${price}<`, "g")) || []).length} 處`);
  ok("標示為一次付費", /一次付費/.test(f));
  ok("有購買按鈕", /id="buyNow"/.test(f));
  // 頁首與頁尾各一個購買點，捲到哪都能買
  ok("上下各有購買入口", (f.match(/id="buyNow"/g) || []).length >= 2,
     `${(f.match(/id="buyNow"/g) || []).length} 處`);
}

console.log(`\n${fail === 0 ? "🎉 全部相符" : `⚠️ ${fail} 項有問題`}：${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
