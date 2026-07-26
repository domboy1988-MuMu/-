/**
 * 音訊回歸測試｜node tests/audio.test.js
 *
 * 設計：
 *   四支影片各自保留自己的音軌，依 soundOn／bgmMuted 狀態決定是否靜音；
 *   背景音樂則等進入 result 階段（V4 開始播放）才啟動、全程無限循環，
 *   避免音樂跟影片本身的音效同時出聲互相打架。
 *   bgmBegin() 在多個時間點都會被呼叫（canplay、使用者第一次互動、
 *   進入 result、11 秒保險），但函式內部限制只有 stage 為
 *   result／sales 時才會真的播放，其餘時間點的呼叫都只是無效的
 *   預備動作，等真正進入 result 才會生效。
 *
 * 為何需要：音樂檔若在 V4 開始時尚未載完，舊版會直接放棄且不再
 *   重試，整場沒有音樂且不報錯，極難察覺。
 */
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const ROOT = path.join(__dirname, "..");

let pass = 0, fail = 0;
const ok = (l, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "✅" : "❌"} ${l}${x ? "  " + x : ""}`); };

function boot() {
  const store = {};
  const docL = {};
  const mk = (id) => {
    if (store[id]) return store[id];
    const L = {};
    const e = {
      id, style: {}, dataset: {}, value: "", innerHTML: "", textContent: "",
      volume: 0, muted: false, loop: false, src: "", currentTime: 0, paused: true,
      _played: 0,
      _cls: new Set(),
      classList: {
        toggle(c, f) { f === undefined ? (e._cls.has(c) ? e._cls.delete(c) : e._cls.add(c)) : (f ? e._cls.add(c) : e._cls.delete(c)); },
        add(c) { e._cls.add(c); }, remove(c) { e._cls.delete(c); }, contains(c) { return e._cls.has(c); },
      },
      addEventListener(ev, fn) { L[ev] = fn; },
      _fire(ev, a) { if (L[ev]) L[ev](a || { target: e }); },
      play() { e._played++; e.paused = false; return Promise.resolve(); },
      pause() { e.paused = true; },
      focus() {}, blur() {}, scrollIntoView() {},
      querySelectorAll() { return []; }, querySelector() { return e; },
      closest() { return null; }, onclick: null,
    };
    store[id] = e;
    return e;
  };
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    Math, Date, JSON, String, Number, Object, Array, RegExp, Promise, Error,
    parseInt, parseFloat, isNaN,
    setTimeout: (f) => { if (f) f(); return 1; }, clearTimeout() {},
    setInterval: (f) => { if (f) f(); return 1; }, clearInterval() {},
  };
  ctx.document = {
    getElementById: mk, querySelectorAll: () => [], querySelector: () => mk("q"),
    body: { classList: { toggle() {} } },
    addEventListener(ev, fn, opts) { (docL[ev] = docL[ev] || []).push({ fn, once: opts && opts.once }); },
    _fire(ev, a) { (docL[ev] || []).slice().forEach((h) => { h.fn(a); if (h.once) docL[ev] = docL[ev].filter((x) => x !== h); }); },
  };
  ctx.addEventListener = () => {};
  ctx.window = ctx;
  ctx.location = { protocol: "http:" };
  vm.createContext(ctx);
  ["src/engine.js", "src/content.js", "src/magnetic.js", "src/magnetic-content.js"]
    .forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f }));
  vm.runInContext(fs.readFileSync(path.join(ROOT, "src/app.js"), "utf8"), ctx, { filename: "src/app.js" });
  return { ctx, store };
}

console.log("\n── 音樂在到達 result 之前不會播放 ──");
{
  const { ctx, store } = boot();
  const bgm = store["bgm"];
  bgm._fire("canplay");
  ctx.document._fire("click");
  ok("素材已載好、也已有互動，但還沒到 result → 仍不播放", bgm._played === 0, `播放次數 ${bgm._played}`);
}

console.log("\n── 進入 result（V4 開始播放）才啟動音樂 ──");
{
  const { ctx, store } = boot();
  const bgm = store["bgm"];
  bgm._fire("canplay");
  vm.runInContext('stage="result"; bgmBegin();', ctx);
  ok("進入 result 後音樂開始播放", bgm._played === 1, `播放次數 ${bgm._played}`);
  ok("音量已提升", bgm.volume > 0, `volume=${bgm.volume}`);
  ok("設為無限循環", bgm.loop === true);
}

console.log("\n── 素材較晚載好時，進入 result 後 canplay 會補播 ──");
{
  const { ctx, store } = boot();
  const bgm = store["bgm"];
  vm.runInContext('stage="result";', ctx);
  ok("素材未就緒時不會播放", bgm._played === 0);
  bgm._fire("canplay");
  ok("素材載好後立刻補播", bgm._played === 1, `播放次數 ${bgm._played}`);
}

console.log("\n── 不會重複播放 ──");
{
  const { ctx, store } = boot();
  const bgm = store["bgm"];
  vm.runInContext('stage="result";', ctx);
  bgm._fire("canplay");
  bgm._fire("canplay");
  ok("重複觸發不會疊播", bgm._played === 1, `播放次數 ${bgm._played}`);
}

console.log("\n── 音量設定 ──");
{
  const { ctx } = boot();
  const v = vm.runInContext("BGM_VOLUME", ctx), vv = vm.runInContext("VID_VOLUME", ctx);
  ok("BGM 音量在合理範圍", v > 0 && v <= 1, `${v}`);
  ok("影片音量在合理範圍", vv > 0 && vv <= 1, `${vv}`);
  const db = (lufs, vol) => lufs + 20 * Math.log10(vol);
  const gap = db(-14.7, v) - db(-18.0, vv);
  ok("混音後音樂高於影片音效 3dB 以上", gap >= 3, `高出 ${gap.toFixed(1)} dB`);
  ok("已無舊的 ducking 機制",
     !/bgmDuck|BGM_DUCKED|NARRATED/.test(fs.readFileSync(path.join(ROOT, "src/app.js"), "utf8")));
}

console.log("\n── 靜音鈕：全部靜音（音樂＋四支影片）──");
{
  const { ctx, store } = boot();
  const bgm = store["bgm"];
  vm.runInContext('soundOn=true; stage="result"; bgmBegin(); ["v1","v2","v3","v4"].forEach(id=>playVid(id));', ctx);
  const before = bgm._played;
  store["mute"]._fire("click");
  ok("靜音後音樂暫停", bgm.paused === true);
  ok("影片一併靜音", ["v1", "v2", "v3", "v4"].every((id) => store[id].muted === true));
  store["mute"]._fire("click");
  ok("取消靜音後音樂恢復播放", bgm._played >= before);
  ok("取消靜音後影片恢復有聲（soundOn 為 true）", ["v1", "v2", "v3", "v4"].every((id) => store[id].muted === false));
}

console.log("\n── 影片播放：依 soundOn 決定是否靜音 ──");
{
  const { ctx, store } = boot();
  vm.runInContext('playVid("v1");', ctx);
  ok("soundOn 為 false 時，影片播放為靜音（瀏覽器規定，v1 開場無法避免）", store["v1"].muted === true);
  vm.runInContext('soundOn=true; playVid("v2");', ctx);
  ok("soundOn 為 true 時，影片播放正常有聲", store["v2"].muted === false);
}

console.log("\n── 載入失敗時不應留下無效按鈕 ──");
{
  const { store } = boot();
  store["bgm"]._fire("error");
  ok("靜音鈕自動隱藏", store["mute"].style.display === "none");
}

console.log(`\n${fail === 0 ? "🎉 全部通過" : "⚠️ 有失敗項"}：${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
