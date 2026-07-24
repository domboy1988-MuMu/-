
/* ══════════════════════════════════════════════════════════
   解鎖狀態
   免費與付費不再是兩個檔案，而是同一份程式的兩種執行狀態。
   使用者按下解鎖後，unlocked 由 false 轉為 true，
   報告會就地重建並從第一頁重新展開，各章節先前隱藏的段落隨之顯現。

   ⚠️ DEV_UNLOCK_OPEN 為開發／自審模式：
      設為 true 時，按下解鎖會照常顯示付費提示，
      但確認後直接解鎖，方便反覆檢視付費版內容。
      正式上線前必須改為 false，並接上平台的內購驗證。
   ══════════════════════════════════════════════════════════ */
let unlocked = false;
const DEV_UNLOCK_OPEN = true;

/* 解鎖後的高亮。
   ⚠️ 不用計時器控制——使用者翻閱速度差異很大，
      固定秒數要嘛太短（還沒翻到就熄了）、要嘛太長（一直閃）。
      改以「翻頁次數」為準：解鎖後翻過整本一輪就自然收起。 */
let justUnlocked = false;

/* ══════════════════════════════════════════════════════════
   音訊
   ⚠️ 兩個曾經出錯的地方，改動前請先讀：

   1. 音樂不播
      舊版 bgmStart() 開頭是 if(!bgmReady) return;——
      音樂檔 3.3MB，若使用者在載入完成前就點了水晶球，
      函式直接放棄且不再重試，整場都不會有聲音。
      現在改為記住「使用者要聽」的意圖，載好即自動補播。

   2. 音量打架
      影片本身帶有環境音效，與背景音樂同時播放會互相干擾。
      解法不是調整音量比例，而是分離時序：
        影片播放期間（開場→揭曉→v4 收尾）由影片音效主導，音樂不出聲；
        v4 播完後才淡入音樂，作為閱讀報告時的背景。
      使用者點擊水晶球是為了解除瀏覽器的自動播放限制並記住意圖，
      實際播放時機則延後到 v4 結束。
   ══════════════════════════════════════════════════════════ */
const BGM_SRC    = "assets/audio/bgm.mp3";
/* 音量。
   四支影片音軌已用 EBU R128 正規化至 -18 LUFS，彼此差距 0.6 dB 內，
   因此單一數值即可控制全部，不需個別調整。
   （正規化前 v1 為 -36.7 LUFS、v3 為 -21.1 LUFS，相差 15.6 dB，
     當時無論怎麼調 volume 都無法讓 v1 聽得清楚。）

   BGM 素材為 -14.7 LUFS，比影片響 3.3 dB。
   設定 BGM 0.85、影片 0.55 後，換算：
     BGM   -14.7 + 20log10(0.85) = -16.1 dB  ← 主導
     影片   -18.0 + 20log10(0.55) = -23.2 dB  低於音樂 7.1 dB
   音效因此只作點綴，不會蓋過音樂。 */
const BGM_VOLUME = 0.85;   // 背景音樂（主導，已調大）
const VID_VOLUME = 0.55;   // 影片音效（點綴，不得蓋過音樂）

const bgmEl = document.getElementById("bgm");
let bgmReady = false, bgmMuted = false, bgmWanted = false, bgmStarted = false, bgmFading = null;

bgmEl.src = BGM_SRC;
bgmEl.volume = 0;
bgmEl.loop = true;

bgmEl.addEventListener("canplay", ()=>{
  bgmReady = true;
  // 若 v4 已經播完、只是當時音樂還沒載好 → 立刻補播
  if(stage==="result" || stage==="sales") bgmBegin();
});
bgmEl.addEventListener("error", ()=>{
  bgmReady = false;
  document.getElementById("mute").style.display = "none";
});

function bgmPlay(){
  bgmEl.volume = 0;               // 一律從無聲開始，避免突然出現
  const p = bgmEl.play();
  if(p) p.catch(()=>{});          // 自動播放被擋時靜默失敗，不中斷流程
  // 慢速淡入：4 秒讓音樂自然浮現，而非「啪」一聲進來
  bgmFade(BGM_VOLUME, 4000);
  document.getElementById("mute").style.display = "flex";
}

/**
 * 由使用者互動觸發（點擊水晶球）。
 * 此處只記住意圖並解除瀏覽器的自動播放限制，不立即播放——
 * 音樂要等 v4 播完、進入閱讀報告階段才淡入。
 */
function bgmStart(){
  bgmWanted = true;
}

/** v4 播完後才真正開始播放音樂 */
function bgmBegin(){
  if(!bgmWanted || bgmMuted || bgmStarted) return;
  if(!bgmReady) return;      // 尚未載好，canplay 會接手
  bgmStarted = true;
  bgmPlay();
}

/* v4 播完 → 進入閱讀報告階段，音樂接手 */
document.getElementById("v4").addEventListener("ended", bgmBegin);

/* v3 播完 → 立即轉場至報告，讓 v4 接續而非中途切斷 */
document.getElementById("v3").addEventListener("ended", ()=>{
  if(stage==="reveal") go("result");
});

/* 平滑調整音量，避免忽大忽小 */
/**
 * 平滑調整音量。
 * 音量漸強採二次曲線（緩起），前段幾乎聽不出來，
 * 比線性淡入自然許多——線性淡入在中段會顯得突然變大。
 */
function bgmFade(target, ms=1200){
  clearInterval(bgmFading);
  const from = bgmEl.volume, steps = 40, dt = ms/steps;
  const rising = target > from;
  let i = 0;
  bgmFading = setInterval(()=>{
    i++;
    const t = i/steps;
    const eased = rising ? t*t : t;   // 漸強緩起、漸弱維持線性
    bgmEl.volume = Math.max(0, Math.min(1, from + (target-from)*eased));
    if(i>=steps) clearInterval(bgmFading);
  }, dt);
}

document.getElementById("mute").addEventListener("click", ()=>{
  bgmMuted = !bgmMuted;
  document.getElementById("mute").classList.toggle("off", bgmMuted);
  if(bgmMuted){
    bgmFade(0, 320); setTimeout(()=>bgmEl.pause(), 340);
  }else{
    // 僅在音樂原本已開始播放的階段才恢復，避免影片還在播就出聲
    if(bgmStarted && bgmReady){ bgmEl.play().catch(()=>{}); bgmFade(BGM_VOLUME); }
  }
  // 影片音軌一併靜音，靜音鈕代表「全部靜音」而非只關音樂
  ["v1","v2","v3","v4"].forEach(id=>{
    const el=document.getElementById(id);
    if(el) el.muted = bgmMuted || !soundOn;
  });
});

/* ══════════════════════════════════════════════════════════
   熱區座標設定 ── 你要調的就是這裡
   x,y = 佔畫面寬/高的百分比（圓心位置）
   size = 直徑佔畫面寬度的百分比
   按鍵盤 C 開啟校準模式，會顯示熱區範圍，對準水晶球後改數字即可
   ══════════════════════════════════════════════════════════ */
const HOTSPOTS = {
  // 以下座標已依實際影片校準（v1 亮度核心分析 + 目視確認），可直接使用。
  // 若日後更換影片，按鍵盤 C 開啟校準模式重新對位即可。
  // 球體實測：中心 x 50.0% / y 65.2%，直徑約 18% 畫面寬（亮度剖面量測）。
  // 熱區設 22% 使光環恰好落在球體外緣，而非罩住整個人物。
  intro:   { x: 50, y: 65, size: 22 },   // v1 水晶球
  collect: { x: 50, y: 65, size: 22 },   // 同上（沿用 v1 停格畫面）
  result:  { x: 79, y: 11, size: 17 },   // v4 天空日／月（預設未啟用）
};

/* 揭曉數字的位置。
   ⚠️ 不可沿用水晶球座標——v3 的光是往上竄的，
      爆光中心在 y=48%，比 v1 水晶球的 y=66% 高出許多，
      數字放在球體位置會落在光團下方的暗處。 */
/* 揭曉數字的位置。
   ⚠️ 不可沿用水晶球座標——v3 的光是往上竄的，
      爆光中心在 y=48%，比水晶球的 y=66% 高出許多，
      數字放在球體位置會落在光團下方的暗處。 */
const REVEAL_POS = { x: 50, y: 48 };

/* 生日輸入完成後自動送出的等待時間。
   保留約 1 秒是為了讓使用者有機會發現打錯並修正——
   期間只要再有任何輸入，計時就會取消重數。 */
const AUTO_SUBMIT_MS = 1000;

/* ══════════════════════════════════════════════════════════
   輸入生日後的三道題
   每題兩選一，答案會實際影響報告，不是裝飾：
     concern → 決定報告先講哪個面向
     mode    → 決定用直覺語言還是分析語言鋪陳
     tone    → 決定提醒的語氣是溫和還是直白
   ══════════════════════════════════════════════════════════ */
const QUIZ = [
  { key:"concern", q:"此刻你最想弄清楚的是",
    a:{ v:"love", label:"感情",   sub:"關係、正緣、該不該繼續" },
    b:{ v:"work", label:"事業",   sub:"方向、收入、要不要換跑道" } },
  { key:"mode", q:"面臨選擇的時候，你更相信",
    a:{ v:"gut",  label:"直覺",   sub:"說不出理由，但就是知道" },
    b:{ v:"logic",label:"分析",   sub:"列清楚了才敢決定" } },
  { key:"tone", q:"接下來的內容，你希望",
    a:{ v:"soft", label:"溫和一點", sub:"提醒就好，別太尖銳" },
    b:{ v:"blunt",label:"直說無妨", sub:"不用顧慮，講重點" } },
];
let quizIdx = 0;
const answers = {};

/* 結果頁的「日／月」熱區開關。
   只有當 v4 影片右上角真的有太陽或月亮時才設為 true，
   否則會變成一個懸空的神祕圓圈，使用者不知道那是什麼。
   關閉時改用結果頁下方的文字連結返回。 */
const SUN_HOTSPOT_ENABLED = false;

const CALC_MS = 9000;          // 計算動畫長度（v2 全長 10 秒，播 9 秒不會循環到接縫）

/* 揭曉時間點。

   數字必須騎著爆光那一刻出現，太早會在水晶球尚未發光時就跳出來。
   但爆光的秒數取決於 v3 的剪法，換一支影片就得跟著改——
   因此改為依影片實際長度自動選定，換檔案不必動程式。

   assets/video/ 內備有三種長度，改名為 v3-reveal.mp4 即可切換：
     v3-reveal-original.mp4  10.0 秒（原始完整版，爆光 5.0 秒）
     v3-reveal-5s.mp4         5.2 秒（剪去前段鋪陳，爆光 3.0 秒）
     v3-reveal-2s.mp4         2.2 秒（只保留爆光前後，節奏最快）

   若換上其他影片，在下表補一列即可；
   找不到對應長度時，會以「片長的 50%」估算爆光位置。 */
const REVEAL_BURST = [
  { dur: 10.0, num: 4850 },
  { dur:  5.2, num: 2850 },
  { dur:  2.2, num: 1350 },
];
let REVEAL_NUM_MS = 4850;      // 由 v3 的 loadedmetadata 事件覆寫
let REVEAL_END_MS = 10500;     // 保險用；正常情況由下列兩個條件先觸發

/* 數字浮現後停留多久才切到結果頁。
   v3 後段是爆光之後的餘韻，不需要播完——
   數字看清楚了就讓 v4 接手，動畫節奏與操作感才一致。
   影片較短時 ended 事件會更早觸發，兩者取先到者。 */
const REVEAL_HOLD_MS = 1800;

document.getElementById("v3").addEventListener("loadedmetadata", ()=>{
  const d = document.getElementById("v3").duration;
  if(!d || !isFinite(d)) return;
  // 取最接近的已知長度；差距超過 0.4 秒視為未知影片，改用比例估算
  const hit = REVEAL_BURST.reduce((a,b)=>
    Math.abs(b.dur-d) < Math.abs(a.dur-d) ? b : a);
  REVEAL_NUM_MS = Math.abs(hit.dur-d) <= 0.4 ? hit.num : Math.round(d*1000*0.5);
  REVEAL_END_MS = Math.round(d*1000) + 500;
});

const PROGRESS = ["正在讀取你的出生密碼","正在比對五行與靈數的共鳴","正在推算流年軌跡","就快好了，請稍等"];

/* ── 影片載入 ── */
const V = { v1:"assets/video/v1-intro.mp4", v2:"assets/video/v2-casting.mp4",
            v3:"assets/video/v3-reveal.mp4", v4:"assets/video/v4-outro.mp4" };
const vidStatus = {}, vidErr = {};
// MediaError 代碼對照：這是判斷「找不到檔案」還是「解不開」的關鍵
const ERR_MEAN = {
  1: "載入被中斷",
  2: "讀取失敗（權限或協定限制）",
  3: "解碼失敗 — 檔案讀得到，但瀏覽器不支援這個編碼（多半是 H.265/HEVC）",
  4: "來源不支援 — 找不到檔案，或格式無法播放（多半是 H.265/HEVC 或副檔名不符）",
};
Object.entries(V).forEach(([id,src])=>{
  const el = document.getElementById(id);
  vidStatus[id] = "載入中";
  el.addEventListener("loadeddata", ()=>{ vidStatus[id]="ok"; paintDiag(); });
  el.addEventListener("error", ()=>{
    vidStatus[id]="fail";
    const e = el.error;
    vidErr[id] = e ? (e.code + "：" + (ERR_MEAN[e.code]||"未知")) : "未知錯誤";
    paintDiag();
  });
  el.src = src;
});
function paintDiag(){
  const bad = Object.entries(vidStatus).filter(([,v])=>v==="fail");
  document.body.classList.toggle("novideo", bad.length===4);
  const box = document.getElementById("missing");
  if(!bad.length){ box.classList.remove("on"); return; }
  const proto = location.protocol;
  document.getElementById("missingBody").innerHTML =
    `影片讀不到（錯誤碼 ${bad.map(([id])=>(vidErr[id]||"?").split("：")[0]).join(" / ")}）<br><br>` +
    bad.map(([id])=>
      `<code class="bad">${id}</code><br><span style="font-size:11px;color:#8896B0">${vidErr[id]||"未知"}</span>`
    ).join("<br><br>") +
    `<br><br><span style="font-size:11px;color:#6B7A99">
      目前協定：<code>${proto}</code><br><br>
      錯誤碼 3 或 4 → 影片編碼問題，需轉成 H.264<br>
      錯誤碼 2 → 請改用本機伺服器開啟<br><br>
      仍可繼續操作，畫面以純色代替。
     </span>`;
  box.classList.add("on");
}

/* ── 熱區定位 ── */
const hotBall = document.getElementById("hotBall");
const hotSun  = document.getElementById("hotSun");
function place(el, cfg){
  const w = document.getElementById("stage").clientWidth;
  const d = w * cfg.size / 100;
  el.style.left = cfg.x + "%";
  el.style.top  = cfg.y + "%";
  el.style.width = d + "px";
  el.style.height = d + "px";
}
function layout(){
  place(hotBall, stage==="collect" ? HOTSPOTS.collect : HOTSPOTS.intro);
  place(hotSun, HOTSPOTS.result);
}
addEventListener("resize", layout);

/* ── 校準模式 ── */
addEventListener("keydown", e=>{
  if(e.key==="c"||e.key==="C"){
    document.body.classList.toggle("calib");
    setHots();
  }
});

/* ── 狀態機 ── */
let stage = "intro";
let soundOn = false;
let chart = null, report = null, magnet = null, magRep = null;

const P = { intro:"pIntro", collect:"pCollect", quiz:"pQuiz", calc:"pCalc", reveal:"pReveal" };
function showPanel(name){
  Object.values(P).forEach(id=>document.getElementById(id).classList.remove("on"));
  if(P[name]) document.getElementById(P[name]).classList.add("on");
  document.getElementById("book").classList.toggle("on", name==="result");
  document.getElementById("sales").classList.toggle("on", name==="sales");
}
/**
 * 切換顯示中的影片。
 * @param {boolean} cut 為 true 時直接硬切，不走 CSS 交叉淡入。
 *   進入報告頁時使用硬切：v3 結尾已自帶淡出，
 *   若再疊 0.6 秒的交叉淡入，會出現兩支影片同時半透明的殘影。
 */
function showVid(id, cut=false){
  const stage=document.getElementById("stage");
  if(cut) stage.classList.add("nofade");
  ["v1","v2","v3","v4"].forEach(v=>{
    const el=document.getElementById(v);
    el.classList.toggle("on", v===id);
    if(v!==id){ el.pause(); }
  });
  if(cut) setTimeout(()=>stage.classList.remove("nofade"), 60);
}
function playVid(id,{loop=false,cut=false}={}){
  const el=document.getElementById(id);
  el.loop=loop;
  el.muted = !soundOn || bgmMuted;
  el.volume = VID_VOLUME;      // 影片音效襯底，音樂為主
  el.currentTime=0;
  const p=el.play();
  if(p) p.catch(()=>{ /* 被瀏覽器擋下時靜音重播 */ el.muted=true; el.play().catch(()=>{}); });
  showVid(id, cut);
}

/* 熱區顯示規則：只有該用的時候才出現 */
function setHots(){
  hotBall.style.display = (stage==="intro"||stage==="collect") ? "block":"none";
  hotSun.style.display  = (stage==="result" && SUN_HOTSPOT_ENABLED) ? "block":"none";
  const ready = stage==="collect" && validBirthday();
  hotBall.classList.toggle("idle", stage==="collect" && !ready);
  hotBall.classList.toggle("armed", ready);
  // 提示文字與熱區狀態連動，避免「球暗著但字在閃」的矛盾
  const ch = document.getElementById("collectHint");
  if(ch){
    ch.classList.toggle("waiting", stage==="collect" && !ready);
    ch.textContent = ready ? "正 在 為 你 占 卜 …" : "輸 入 完 成 後 自 動 開 始";
  }
}

function go(next){
  stage = next; showPanel(next); layout(); setHots();

  if(next==="intro"){
    playVid("v1");
    document.getElementById("introHint").style.bottom = "12%";
  }
  if(next==="collect"){
    // 停在 v1 最後一幀，讓場景延續
    const el=document.getElementById("v1");
    el.pause();

    positionAsk();
    setTimeout(()=>document.getElementById("bdY").focus(),350);
  }
  if(next==="quiz"){ quizIdx=0; renderQuiz(); playVid("v2",{loop:true}); }
  if(next==="calc"){ runCalc(); }
  if(next==="reveal"){ playVid("v3"); runReveal(); }
  if(next!=="reveal") clearTimeout(revealTimer);
  if(next==="result"){
    // 硬切至 v4：v3 已淡出，直接接上比交叉淡入乾淨
    playVid("v4",{cut:true}); renderBook(false);
    // 保險：v4 播放失敗或已結束時，仍要讓音樂在合理時間內出現
    setTimeout(bgmBegin, 11000);
  }
  if(next==="sales"){ renderSales(); }   // 沿用 v4 畫面，不重播
}

/* 輸入區避開水晶球：放在熱區上方 */
function positionAsk(){
  const box=document.getElementById("askBox");
  box.style.top = (HOTSPOTS.collect.y - HOTSPOTS.collect.size/2 - 26) + "%";
  const h=document.getElementById("collectHint");
  h.style.bottom = "9%";
}

/* ── 生日輸入（年／月／日下拉選單） ──
   ⚠️ 原本是單一文字框逐字輸入，每按一鍵都要跑正規表示式、
      重寫 value、判斷游標位置，中低階手機上仍有使用者反映卡頓。
      改用下拉選單後，使用者只需「拉」不需要「打字」，
      也不再需要每個按鍵都觸發一次驗證。 */
function daysInMonth(y,m){
  if(!y||!m) return 31;
  const isLeap=(y%4===0 && y%100!==0) || y%400===0;
  return [31,isLeap?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
}
/* 依目前選到的年／月，重新產生「日」的選項，
   讓使用者永遠選不到不存在的日期（例如 2 月 30 日）。
   若原本選的日期在新範圍內仍有效，保留原選擇。 */
function fillDays(){
  const bdD=document.getElementById("bdD");
  const y=+document.getElementById("bdY").value||0;
  const m=+document.getElementById("bdM").value||0;
  const max=daysInMonth(y,m);
  const cur=+bdD.value||0;
  let out="<option value=\"\">日</option>";
  for(let d=1;d<=max;d++) out+=`<option value="${d}">${d}</option>`;
  bdD.innerHTML=out;
  if(cur && cur<=max) bdD.value=String(cur);
}
/* 頁面載入時建立年／月選單。年份區間 1900 至今年，由近至遠排列。 */
function populateBirthdaySelects(){
  const bdY=document.getElementById("bdY"), bdM=document.getElementById("bdM");
  const curYear=new Date().getFullYear();
  let y="<option value=\"\">年</option>";
  for(let n=curYear;n>=1900;n--) y+=`<option value="${n}">${n}</option>`;
  bdY.innerHTML=y;
  let m="<option value=\"\">月</option>";
  for(let n=1;n<=12;n++) m+=`<option value="${n}">${n}</option>`;
  bdM.innerHTML=m;
  fillDays();
}
populateBirthdaySelects();

/* 出生時間（選填）：時 0–23、分 0–59。
   不強制填寫，只用來讓「同一天出生的人」在磁場分析上多一層區隔。 */
function populateTimeSelects(){
  const bdH=document.getElementById("bdH"), bdMin=document.getElementById("bdMin");
  let h="<option value=\"\">時</option>";
  for(let n=0;n<=23;n++) h+=`<option value="${n}">${String(n).padStart(2,"0")}</option>`;
  bdH.innerHTML=h;
  let m="<option value=\"\">分</option>";
  for(let n=0;n<=59;n++) m+=`<option value="${n}">${String(n).padStart(2,"0")}</option>`;
  bdMin.innerHTML=m;
}
populateTimeSelects();

/* 選填欄位不影響是否可送出，但變動時仍要重新倒數，
   避免使用者正在選時間，卻被舊的倒數計時器搶先送出。 */
["bdH","bdMin"].forEach(id=>{
  document.getElementById(id).addEventListener("change", ()=>{
    if(stage==="collect" && validBirthday()) scheduleAutoSubmit();
  });
  document.getElementById(id).addEventListener("keydown", e=>{
    if(e.key==="Enter" && validBirthday()) submit();
  });
});
function currentBirthTimeStr(){
  const h=document.getElementById("bdH").value, m=document.getElementById("bdMin").value;
  if(h==="" || m==="") return null;
  return String(h).padStart(2,"0")+":"+String(m).padStart(2,"0");
}

function currentBirthdayStr(){
  const y=+document.getElementById("bdY").value||0;
  const m=+document.getElementById("bdM").value||0;
  const d=+document.getElementById("bdD").value||0;
  if(!y||!m||!d) return null;
  return `${String(y).padStart(4,"0")}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
}
function validBirthday(){
  const d=currentBirthdayStr();
  return d ? validateDate(d).ok : false;
}
let lastReady = null, lastErr = "";
["bdY","bdM","bdD"].forEach(id=>{
  document.getElementById(id).addEventListener("change", (ev)=>{
    // 年或月變動時，日的選項要跟著重算（天數可能變化）
    if(ev.target.id!=="bdD") fillDays();

    const d=currentBirthdayStr();
    const v=d ? validateDate(d) : null;
    const ready=!!(v && v.ok);

    let msg="";
    if(d && v && !v.ok) msg=v.reason;
    if(msg!==lastErr){
      document.getElementById("err").textContent=msg;
      lastErr=msg;
    }

    if(ready!==lastReady){
      lastReady=ready;
      setHots();
      scheduleAutoSubmit();
    }
  });
  document.getElementById(id).addEventListener("keydown", e=>{
    if(e.key==="Enter" && validBirthday()) submit();
  });
});

/* ── 自動送出 ──
   八碼填妥且日期合法時，短暫等待後自動進入計算，
   使用者不必再找按鈕。任何新的輸入都會取消並重新計時。 */
let autoTimer = null;
function cancelAutoSubmit(){
  // ⚠️ 用 !== null 而非真值判斷：計時器 ID 若為 0 會被當成 false，
  //    導致舊計時沒被取消，使用者修改中的日期仍會被送出。
  if(autoTimer !== null){ clearTimeout(autoTimer); autoTimer=null; }
  const bar=document.getElementById("bdBar");
  if(bar) bar.classList.remove("counting");
}
function scheduleAutoSubmit(){
  cancelAutoSubmit();
  if(stage!=="collect" || !validBirthday()) return;
  const bar=document.getElementById("bdBar");
  /* 重啟 CSS 倒數動畫。
     ⚠️ 用 animation 屬性歸零、下一影格再套回 class 來重新觸發，
        不要用 void el.offsetWidth 強制重排，
        避免在中低階手機上造成延遲。 */
  bar.classList.remove("counting");
  bar.style.animation = "none";
  const restart = ()=>{ bar.style.animation = ""; bar.classList.add("counting"); };
  if(typeof requestAnimationFrame === "function") requestAnimationFrame(restart);
  else restart();
  autoTimer = setTimeout(()=>{
    autoTimer=null;
    // 再確認一次：這段期間使用者可能已改動或離開此頁
    if(stage==="collect" && validBirthday()) submit();
  }, AUTO_SUBMIT_MS);
}

/* ── 熱區行為 ── */
hotBall.addEventListener("click", ()=>{
  if(stage==="intro"){
    // skill：一次點擊 = 開聲 + 進入下一步，不可拆成兩步
    soundOn = true;
    bgmStart();                      // 與開聲同一個動作，不另外要求操作
    go("collect");
  } else if(stage==="collect" && validBirthday()){
    submit();
  }
});
hotSun.addEventListener("click", restart);

function submit(){
  cancelAutoSubmit();
  const d=currentBirthdayStr();
  try{
    // 先驗證日期可用，但命盤等三道題答完再算——
    // 因為答案會影響報告的編排與語氣
    const v = validateDate(d);
    if(!v.ok) throw new Error(v.reason);
    birthday = d;
    birthTime = currentBirthTimeStr();   // 選填，沒選就是 null
  }catch(e){
    document.getElementById("err").textContent=e.message; return;
  }
  go("quiz");
}

let birthday = null;
let birthTime = null;   // "HH:MM" 或 null（使用者可略過不填）

/* ── 三道題 ── */
function renderQuiz(){
  const q = QUIZ[quizIdx];
  const box = document.getElementById("pQuiz");
  box.innerHTML = `
    <div class="quizbox">
      <div class="qstep">${quizIdx+1} / ${QUIZ.length}</div>
      <div class="qdots">${QUIZ.map((_,i)=>
        `<span class="${i<quizIdx?"done":i===quizIdx?"now":""}"></span>`).join("")}</div>
      <h2 class="qtitle">${q.q}</h2>
      <div class="qopts">
        ${["a","b"].map(k=>`
          <button class="qopt" data-k="${k}">
            <b>${q[k].label}</b>
            <i>${q[k].sub}</i>
          </button>`).join("")}
      </div>
    </div>`;
  box.querySelectorAll(".qopt").forEach(btn=>{
    btn.onclick = ()=>{
      answers[q.key] = q[btn.dataset.k].v;
      btn.classList.add("picked");
      // 給一點回饋時間再進下一題，避免點完瞬間跳走
      setTimeout(()=>{
        quizIdx++;
        if(quizIdx < QUIZ.length) renderQuiz();
        else finishQuiz();
      }, 260);
    };
  });
}

function finishQuiz(){
  try{
    chart  = computeChart(birthday, { baseYear:new Date().getFullYear(), ...answers });
    report = generateReport(chart);
    // 生命靈數（西洋數字學）本身只認年月日，不動它的方法論；
    // 出生時間選填時，併入「八星磁場」這套本來就吃任意數字的系統，
    // 讓同一天出生的人在磁場分析上能多一層區隔。
    const magDigits = birthday.replace(/-/g,"") + (birthTime ? birthTime.replace(":","") : "");
    magnet = analyzeNumber(magDigits);
    magRep = generateMagneticReport(magnet, chart);
  }catch(e){
    document.getElementById("err").textContent = e.message;
    go("collect"); return;
  }
  go("calc");
}

/* ── 計算動畫（skill：進度文字單向推進，不可重播）── */
let calcTimers=[];
function runCalc(){
  calcTimers.forEach(clearTimeout); calcTimers=[];
  const el=document.getElementById("prog");
  el.textContent=PROGRESS[0];                    // 第 0 步不排 timer
  const step=CALC_MS/PROGRESS.length;
  for(let i=1;i<PROGRESS.length;i++){
    calcTimers.push(setTimeout(()=>el.textContent=PROGRESS[i], step*i));
  }
  calcTimers.push(setTimeout(()=>go("reveal"), CALC_MS));
}

/* ── 揭曉 ── */
let revealTimer = null;
function runReveal(){
  const n=document.getElementById("num");
  // 對齊 v3 的爆光中心，讓數字自光團中浮現
  n.style.left=REVEAL_POS.x+"%"; n.style.top=REVEAL_POS.y+"%";
  n.innerHTML=""; n.classList.remove("on");
  setTimeout(()=>{
    n.innerHTML = `<span class="lead">你 的 生 命 靈 數</span>` +
                  `<span class="digit">${chart.numbers.life}</span>`;
    n.classList.add("on");
  }, REVEAL_NUM_MS);
  // 影片自然播完即轉場，確保 v3 與 v4 無縫銜接
  // 數字停留足夠時間後即切換，不等 v3 播完；
  // 若影片較短先播完，ended 事件會提前觸發，兩者取先到者。
  clearTimeout(revealTimer);
  const cut = Math.min(REVEAL_NUM_MS + REVEAL_HOLD_MS, REVEAL_END_MS);
  revealTimer = setTimeout(()=>{ if(stage==="reveal") go("result"); }, cut);
}




/* ── 五行雷達圖（SVG，數據驅動）── */
const EL_COLOR={木:"#5FA46A",火:"#C7614A",土:"#C79A4A",金:"#B5A24A",水:"#5A82AD"};
function radarSVG(pct){
  const keys=["木","火","土","金","水"], S=250, C=S/2, R=88;
  const max=Math.max(...keys.map(k=>pct[k]));
  const pt=(i,r)=>{ const a=-Math.PI/2 + i*2*Math.PI/5;
    return [C+Math.cos(a)*r, C+Math.sin(a)*r]; };
  let grid="";
  [.25,.5,.75,1].forEach(f=>{
    grid+=`<polygon points="${keys.map((_,i)=>pt(i,R*f).join(",")).join(" ")}" fill="none" stroke="rgba(201,162,39,.16)" stroke-width="1"/>`;
  });
  keys.forEach((_,i)=>{ const [x,y]=pt(i,R);
    grid+=`<line x1="${C}" y1="${C}" x2="${x}" y2="${y}" stroke="rgba(201,162,39,.16)" stroke-width="1"/>`; });
  const poly=keys.map((k,i)=>pt(i,R*(pct[k]/max)).join(",")).join(" ");
  let labels="";
  keys.forEach((k,i)=>{ const [x,y]=pt(i,R+21);
    labels+=`<text x="${x}" y="${y+5}" text-anchor="middle" font-size="13" font-family="var(--serif)" fill="${EL_COLOR[k]}">${k}</text>`; });
  return `<svg id="radar" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${grid}
    <polygon points="${poly}" fill="rgba(201,162,39,.2)" stroke="#C9A227" stroke-width="1.6"
      style="transform-origin:${C}px ${C}px;animation:pop .9s cubic-bezier(.2,.8,.3,1) both"/>
    ${labels}</svg>
  <style>@keyframes pop{from{transform:scale(0)}to{transform:scale(1)}}</style>`;
}


/* ══════════════════════════════════════════════════════════
   付費解鎖後才出現的章節
   免費版的鉤子（桃花元素、爛桃花、理想型、五年流年、健康開運、
   106 項總表）在此完整揭曉。
   ══════════════════════════════════════════════════════════ */

/* ══════════════════════════════════════════════════════════
   報告（單頁連續捲動）

   內容分配原則：
     免費 — 讓人確認「這真的是在算我」：數字、命格名、五行、
            九宮格圖、正面的性格描述。看得到、有共鳴，但不夠用。
     付費 — 所有「能改變決定」的內容：陰影面、人生課題、
            感情、事業、流年、大運、補救方法、檢測工具。

   ⚠️ 免費段落刻意不放「陰影面」與任何提醒——
      那些才是使用者真正想看的，也是付費的理由。
   ══════════════════════════════════════════════════════════ */
const PRICE = 999;
/* 上鎖章節數。用於解鎖後的說明文字；
   數量須與下方 lock() 的呼叫次數一致，由 promise 測試把關。 */
const LOCK_COUNT = 10;

/* ── 九宮格 SVG ──
   3×3 格線，有的數字實心、缺的虛線；成形的連線以金色貫穿。

   ⚠️ 漸層必須用 gradientUnits="userSpaceOnUse"。
      預設的 objectBoundingBox 以元素邊界框為座標系，
      而「直線」的邊界框寬或高為 0（垂直線寬 0、水平線高 0），
      漸層無法計算，瀏覽器會整條不渲染——
      實際發生過：只有兩條對角線畫得出來，2-5-8 等直線全部消失。 */
function gridSVG(gr){
  const S=250, PAD=34, CELL=(S-PAD*2)/2;
  const pos=n=>{ const i=n-1; return [PAD+(i%3)*CELL, PAD+Math.floor(i/3)*CELL]; };
  let out=`<svg class="ninegrid" viewBox="0 0 ${S} ${S}" xmlns="http://www.w3.org/2000/svg">`;
  out+=`<defs><linearGradient id="lg" gradientUnits="userSpaceOnUse"
      x1="0" y1="0" x2="${S}" y2="${S}">
    <stop offset="0" stop-color="#F2D877"/><stop offset="1" stop-color="#C9A227"/>
  </linearGradient></defs>`;
  for(let i=0;i<3;i++){
    const p=PAD+i*CELL;
    out+=`<line x1="${PAD-16}" y1="${p}" x2="${S-PAD+16}" y2="${p}" stroke="rgba(201,162,39,.14)" stroke-width="1"/>`;
    out+=`<line x1="${p}" y1="${PAD-16}" x2="${p}" y2="${S-PAD+16}" stroke="rgba(201,162,39,.14)" stroke-width="1"/>`;
  }
  gr.on.forEach((L,i)=>{
    const [x1,y1]=pos(L.nums[0]), [x2,y2]=pos(L.nums[2]);
    const len=Math.hypot(x2-x1,y2-y1);
    out+=`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
      stroke="url(#lg)" stroke-width="3.5" stroke-linecap="round" opacity=".9"
      stroke-dasharray="${len}" stroke-dashoffset="${len}">
      <animate attributeName="stroke-dashoffset" from="${len}" to="0" dur=".9s"
        begin="${i*0.18}s" fill="freeze"/></line>`;
  });
  for(let n=1;n<=9;n++){
    const [x,y]=pos(n), c=gr.count[n];
    if(c){
      out+=`<circle cx="${x}" cy="${y}" r="17" fill="rgba(201,162,39,.2)" stroke="#C9A227" stroke-width="1.5"/>`;
      out+=`<text x="${x}" y="${y+6}" text-anchor="middle" font-size="17" font-family="var(--magic)" fill="#FFF3D6">${n}</text>`;
    }else{
      out+=`<circle cx="${x}" cy="${y}" r="17" fill="none" stroke="rgba(240,235,224,.18)" stroke-width="1.5" stroke-dasharray="3 3"/>`;
      out+=`<text x="${x}" y="${y+6}" text-anchor="middle" font-size="16" font-family="var(--sans)" fill="rgba(240,235,224,.22)">${n}</text>`;
    }
  }
  return out+`</svg>`;
}

/* 付款。DEV_UNLOCK_OPEN 為 true 時直接解鎖，方便自我審核。 */
function tryUnlock(){
  if(unlocked) return;
  const ok = confirm(
    `解鎖完整報告　NT$${PRICE}\n\n` +
    "陰影面・人生課題・桃花正緣・爛桃花警訊・\n" +
    "事業財運・流年五年・大運0–120歲・缺補建議・\n" +
    `數字檢測・完整總表，共 ${report.highlights.total} 項。\n\n` +
    "一次付費，永久觀看。確認要購買嗎？"
  );
  if(!ok) return;
  /* 正式上線時改為呼叫平台內購（StoreKit / Play Billing），
     驗證成功後才呼叫 doUnlock()。 */
  if(DEV_UNLOCK_OPEN) doUnlock();
  else alert("此處接平台內購。上線前請串接 StoreKit / Play Billing。");
}



/**
 * 上鎖區塊。
 * 未解鎖：完全不顯示（標題、勾引文字、模糊條都收起來）——
 *   這些內容改成濃縮版，統一放在按下解鎖後跳出的確認訊息裡。
 * 已解鎖：顯示完整內容，並在標題掛上「已解鎖」徽章。
 *
 * ⚠️ 徽章不可省略——沒有它，付費後的畫面看起來就像本來就長那樣，
 *    使用者感受不到自己買到了什麼。
 */
function lock(title, tease, content){
  if(unlocked){
    return `<section class="sec open${justUnlocked?" fresh":""}">
      <h3><span class="badge ok">已解鎖</span>${title}</h3>
      ${content}
    </section>`;
  }
  return "";
}

/** 免費區塊 */
function open_(title, content){
  return `<section class="sec"><h3>${title}</h3>${content}</section>`;
}

function buildReport(){
  const r=report, c=chart, io=r.innerOuter, nm=r.numerology,
        mt=r.match, mg=magRep, gd=r.gridReading, dy=r.dayun;
  const chips=(arr,cls="")=>`<div class="chips">${arr.map(n=>`<div class="chip ${cls}">${n}</div>`).join("")}</div>`;
  const kindCls=k=>k==="吉"?"good":k==="凶"?"bad":"mid";

  let h = "";

  // 解鎖後於報告開頭說明已展開的範圍
  if(unlocked){
    h += `<div class="unlocked-note">
      <div class="un-k">完 整 報 告 已 解 鎖</div>
      <p>以下 ${LOCK_COUNT} 個章節已全部展開，
         標示「已解鎖」的區塊即為原本需付費才能閱讀的內容。</p>
    </div>`;
  }

  /* ───── 免費：夠真實，但不夠用 ───── */

  h += `<div class="crown">
      <div class="lbl">你 的 生 命 靈 數</div>
      <div class="big">${c.numbers.life}</div>
      <div class="ttl">${r.summary.title}</div>
      <div class="sub">五行屬${c.element}　·　${r.summary.keywords.join("　")}</div>
    </div>`;

  if(r.summary.lead) h += `<p class="lead">${r.summary.lead}</p>`;

  h += open_("你 的 輪 廓", `
    <p>${r.personality.desc}</p>
    <div class="pc">
      <div class="good"><div class="k">你 的 優 勢</div>
        <ul>${r.prosCons.pros.map(x=>`<li>${x}</li>`).join("")}</ul></div>
    </div>
    <p class="dim">以上是你天生順手的部分。真正決定人生走向的，
       往往是另一半——那些你不順手、卻一再遇到的事。</p>`);

  h += open_("你 的 九 宮 格", `
    ${gridSVG(gd)}
    <div class="gmeta">
      <span>連線 <b>${gd.onCount}</b> 條</span>
      <span>連線能量 <b>${gd.energy}</b></span>
    </div>
    ${gd.on.length?`<div class="lines">${gd.on.map(l=>
      `<div class="ln"><span class="no">${l.nums.join("-")}</span>
       <b>${l.title}</b><i>${l.key}</i></div>`).join("")}</div>`:
      `<p class="dim">你的九宮格沒有形成連線。</p>`}
    <p>${gd.verdict}</p>
    <div class="io">
      <div class="col"><div class="k">內 在</div><div class="n">${io.inner}</div><div class="t">${io.innerLabel}</div></div>
      <div class="gapbox">落差<b>${io.gap}</b></div>
      <div class="col"><div class="k">外 在</div><div class="n">${io.outer}</div><div class="t">${io.outerLabel}</div></div>
    </div>
    <p class="dim">數字算出來了，但它們對你的人生代表什麼——那才是重點。</p>`);

  /* ───── 付費牆 ───── */
  if(!unlocked){
    h += `<div class="wall" id="wall">
      <div class="wall-k">以 下 為 完 整 命 盤</div>
      <h2 class="wall-h">你真正想知道的，都在這裡</h2>
      <p class="wall-brief">陰影面、桃花與爛桃花、事業財運、流年大運，
        以及總表 ${r.highlights.total} 項、分 ${r.highlights.categories.length} 大類的完整分析——
        按下解鎖後為你完整說明。</p>
      <div class="price">
        <span class="cur">NT$</span><b>${PRICE}</b>
        <i>一次付費，永久觀看</i>
      </div>
      <button class="cta big" id="buyNow">立 即 解 鎖 完 整 報 告</button>
      <p class="wall-n">同一組出生年月日，全世界只有一份這樣的報告。</p>
    </div>`;
  }

  /* ───── 以下全部上鎖 ───── */

  h += lock("你 的 陰 影 面",
    "每個人都有一個自己看不見、別人卻很清楚的面向。它不是缺點，是你用力過頭的地方——也是你一再卡住的原因。",
    `<p>${r.personality.shadow}</p>
     <p class="q">五行分布</p>
     ${radarSVG(c.elementPct)}
     <div class="legend">${["木","火","土","金","水"].map(k=>
       `<span><i style="background:${EL_COLOR[k]}"></i>${k} ${c.elementPct[k]}%</span>`).join("")}</div>
     <p class="dim">${r.personality.balanceNote}</p>
     <p class="q">內外落差的真正影響</p>
     <p>${io.verdict}</p>
     ${io.misread?`<p class="dim">${io.misread}</p>`:""}
     <p class="tip"><b>相處建議</b>${io.advice}</p>`);

  h += lock("你 這 輩 子 的 課 題",
    "有些情境會在你人生中反覆出現，換了工作、換了對象，還是遇到同一種困境。那不是運氣差，是有一件事你還沒學會。",
    `<p class="q">${r.lesson.title}</p>
     <p>${r.lesson.body}</p>
     <p class="dim">這是你會反覆遇到的主題。同樣的情境會換上不同面貌出現，直到你真正學會為止。</p>
     <p class="q">你需要留意的傾向</p>
     <div class="pc">
       <div class="bad"><div class="k">要 注 意</div>
         <ul>${r.prosCons.cons.map(x=>`<li>${x}</li>`).join("")}</ul></div>
     </div>`);

  h += lock("桃 花 與 正 緣",
    `你的桃花指數已經算出來了，但你會遇到什麼樣的人、在哪裡遇到、多久會定下來——這些才是能用的答案。`,
    `<div class="crown"><div class="lbl">桃 花 指 數</div>
       <div class="big" style="font-size:52px">${r.peachBlossom.score}</div>
       <div class="sub">${r.peachBlossom.name}</div></div>
     <p>${r.peachBlossom.desc}</p>
     <p class="q">你會遇到的類型</p>
     <p>${r.peachBlossom.meetType}</p>
     <p class="dim">最容易遇見的場域：${r.peachBlossom.where}<br>
        推進節奏：${r.peachBlossom.speed}</p>
     <p class="q">而你真正需要的（態度數 ${r.idealType.number}）</p>
     <p>${r.idealType.type}——${r.idealType.why}</p>
     <p class="dim">應該避開：${r.idealType.avoid}</p>
     <p class="q">戀人數字</p>
     ${chips(mt.lover)}
     <p class="dim">${mt.loverWhy}</p>`);

  h += lock("如 何 認 出 爛 桃 花",
    `多數人不是看不出來，是看出來了還說服自己沒事。你命中最容易踏進的那個陷阱，有 ${r.avoidBadPeach.signs.length} 個具體的辨識訊號。`,
    `<p class="q">你最大的感情風險</p>
     <p>${r.avoidBadPeach.risk}</p>
     <p class="dim">${r.avoidBadPeach.riskSource}</p>
     <p class="q">出現這些訊號要警覺</p>
     ${r.avoidBadPeach.signs.map((x,i)=>
       `<div class="res no"><div class="h">警訊 ${i+1}</div><p>${x}</p></div>`).join("")}
     <p class="q">核心守則</p>
     <p>${r.avoidBadPeach.rule}</p>`);

  h += lock("事 業 與 財 運",
    "同樣的努力放在不同位置，結果差很多。你適合的工作型態、賺錢的方式、以及該不該自己當老闆——命盤裡都寫著。",
    `<p class="q">適合什麼工作</p>
     <p>${r.career.desc}</p>
     <p class="dim">適合領域：${r.career.fit.join("、")}</p>
     <p class="q">你的生財天賦</p>
     <p>${r.money.talent}</p>
     <p class="q">適不適合當老闆</p>
     <div class="stars">${"★".repeat(r.money.biz.star)}${"☆".repeat(5-r.money.biz.star)}</div>
     <p>${r.money.biz.verdict}——${r.money.biz.why}</p>
     <p class="q">事業夥伴數字</p>
     ${chips(mt.partner)}
     <p class="dim">${mt.partnerWhy}</p>
     <p class="q">需要留意的人</p>
     ${chips(mt.avoid,"bad")}
     <p class="dim">${mt.avoidWhy}</p>`);

  h += lock(`${c.baseYear} 流 年 與 未 來 五 年`,
    "今年該衝還是該守？未來五年裡，哪一年是你翻身的機會、哪一年該按兵不動？知道節奏，比努力更重要。",
    `<p class="q">流年數 ${c.numbers.personalYear}　·　${r.yearFortune.current.name}</p>
     <p>${r.yearFortune.current.desc}</p>
     <p class="dim">感情：${r.yearFortune.current.love}<br>工作：${r.yearFortune.current.work}</p>
     <p class="tip"><b>今年怎麼過</b>${r.yearFortune.current.tip}</p>
     <p class="q">未來五年</p>
     ${r.yearFortune.timeline.map(t=>
       `<div class="cross"><div class="h">${t.year}　流年 ${t.number}　${t.name}</div>
        <p>主題：${t.theme}　·　運勢指數 ${t.score}</p>
        <p class="dim" style="margin-top:6px">${t.brief}</p></div>`).join("")}
     <p class="q">逢凶化吉的方向</p>
     <p>能量最強的是 <b>${[...r.yearFortune.timeline].sort((a,b)=>b.score-a.score)[0].year} 年</b>，
        最需保守的是 <b>${[...r.yearFortune.timeline].sort((a,b)=>a.score-b.score)[0].year} 年</b>。
        指數偏低不是壞年，是節奏不同——在該沉潛的年份硬推，才是真正的耗損。</p>`);

  h += lock("大 運 · 0 到 120 歲",
    `人生不是一條直線，是每九年換一次氣候。你今年 ${dy.currentAge} 歲，正走在其中一段——哪一步遇貴人、哪一步要防車關，都能提前知道。`,
    `<p>${dy.overview}</p>
     ${dy.current?`
       <div class="dyhero">
         <div class="dyage">${dy.current.from}–${dy.current.to} 歲</div>
         <div class="dyname">${dy.current.name}</div>
         <div class="dysub">${dy.current.phase}　·　西元 ${dy.current.years[0]}–${dy.current.years[1]}</div>
       </div>
       <p>${dy.current.desc}</p>
       <p class="tip"><b>要注意</b>${dy.current.watch}</p>
       <p class="tip"><b>適合做</b>${dy.current.good}</p>
       ${dy.current.events.map(e=>
         `<div class="dyev"><span>${e.kind}</span><p>${e.text}</p></div>`).join("")}`:""}
     <p class="q">一生 ${dy.steps.length} 步大運</p>
     <div class="dylist">${dy.steps.map(x=>`
       <div class="dyrow ${x.current?"now":""} ${x.past?"past":""}">
         <div class="dyr1"><b>${x.from}–${x.to} 歲</b>
           <span class="dyr-name">${x.name}</span><i>${x.phase}</i></div>
         <div class="dyr2">${x.years[0]}–${x.years[1]}　·　${x.theme}</div>
         ${x.events.length?`<div class="dyr3">${x.events.map(e=>
           `<span class="dytag">${e.kind}</span>`).join("")}</div>`:""}
       </div>`).join("")}</div>`);

  h += lock("你 缺 什 麼 · 該 怎 麼 補",
    "先天缺的數字不是宿命，是提醒。知道缺在哪，就知道該把力氣花在哪——以及用哪組數字補回來。",
    `<p>${nm.missingNote}</p>
     ${nm.primary?`
       <div class="chips">${nm.missing.map(n=>
         `<div class="chip miss ${n===nm.primary.num?"key":""}">${n}</div>`).join("")}</div>
       <p class="q">其中最重要的是 ${nm.primary.num}</p>
       <p>在你的命盤裡，${nm.primary.num} 屬${nm.primary.el}——${nm.primary.reason}</p>
       <p>${nm.primary.desc}</p>
       <p class="tip"><b>建議</b>${nm.primary.fill}</p>
       ${nm.missingDetail.filter(m=>m.num!==nm.primary.num).map(m=>`
         <p class="q">缺 ${m.num}：${m.lack}</p>
         <p>${m.desc}</p>
         <p class="tip"><b>建議</b>${m.fill}</p>`).join("")}`:""}
     <p class="q">八星磁場的化解</p>
     ${birthTime?`<p class="dim">（已將你填寫的出生時間 ${birthTime} 一併納入磁場計算，
        同一天出生的人會因此有不同結果。）</p>`:""}
     <p>${mg.resolve.summary}</p>
     ${mg.resolve.unresolved.map(x=>`
       <div class="res no"><div class="h">${x.field}　尚未化解</div>
       <p>${x.info.resolveNote||""}你的命盤中缺少${x.missing.join("、")}。</p></div>`).join("")}
     ${mg.recommend.length?`
       <p class="q">可以補強的數字組合</p>
       ${mg.recommend.map(x=>`
         <p class="dim" style="margin-bottom:6px">補「${x.field}」（${x.reason}）：${x.info.short}</p>
         <div class="pairs">${x.sample.map(pp=>`<div class="pr good"><b>${pp}</b></div>`).join("")}</div>`).join("")}`:""}`);

  h += lock("數 字 檢 測",
    "手機、身分證、車牌——這些每天在用的數字，正在悄悄影響你。輸入號碼，立刻知道它們合不合你、該補什麼。",
    toolHTML(c, mg));

  h += lock("完 整 分 析 總 表",
    `你命盤中所有可歸納的要點，共 ${r.highlights.total} 項，分 ${r.highlights.categories.length} 大類，一次全部攤開。`,
    `${r.highlights.categories.map(cat=>`
      <p class="q">${cat}</p>
      <ul class="items">${r.highlights.items.filter(i=>i.category===cat)
        .map(i=>`<li>${i.text}</li>`).join("")}</ul>`).join("")}`);

  /* ───── 收尾 ───── */
  if(unlocked){
    h += `<section class="sec"><h3>報 告 完 結</h3>
      <p class="dim">數字看得見輪廓，看不見選擇。
         命盤告訴你哪條路走起來省力、哪條路要花更多力氣，
         但要走哪一條，從來都是你自己決定的。</p>
      <button class="backlink" id="restart">重新測算</button></section>`;
  }else{
    // 只留重新測算連結，購買入口只在上方付費牆出現一次，不重複推銷
    h += `<div class="footend">
      <button class="backlink" id="restart">重新測算</button>
    </div>`;
  }
  return h;
}

/** 數字檢測的表單（抽出以便在上鎖區塊內重用） */
function toolHTML(c, mg){
  return `
    <div class="tfix">
      <div class="tfix-k">你 的 主 體 · 不 可 更 動</div>
      <div class="tfix-b">
        <div class="tfix-d">${c.input.date.replace(/-/g," / ")}</div>
        <div class="tfix-n">
          <span>生命靈數 <b>${c.numbers.life}</b></span>
          <span>五行 <b>${c.element}</b></span>
          <span>磁場 <b>${mg.dominant?mg.dominant.field:"空盤"}</b></span>
        </div>
      </div>
      <p class="tfix-p">${mg.resolve.unresolved.length
        ? `你的本命有「${mg.resolve.unresolved.map(u=>u.field).join("、")}」尚未化解，
           需要補上 ${[...new Set(mg.resolve.unresolved.flatMap(u=>u.missing))].join("、")}。
           以下的後天數字，就是用來補這個缺口的。`
        : `你的本命凶星都已化解，後天數字只要維持不扣分即可。`}</p>
    </div>

    <p class="q">可以填什麼</p>
    <p>只要是會反覆出現在你生活中的數字，都帶著它自己的磁場。</p>
    <div class="texs">
      ${TOOL_EXAMPLES.map(e=>`
        <div class="tex">
          <span class="tex-l">${e.label}${e.note?`<em>${e.note}</em>`:""}</span>
          <div><b>${e.title}</b><i>${e.desc}</i></div>
        </div>`).join("")}
    </div>

    <p class="q">系統會算出什麼</p>
    <div class="tguide">
      <div class="tg"><span>1</span><p>把每組號碼拆成相鄰兩位數，對照出各自帶了哪些磁場</p></div>
      <div class="tg"><span>2</span><p>比對這些磁場與你本命的關係——是補足、是重疊，還是相沖</p></div>
      <div class="tg"><span>3</span><p>統計所有號碼合起來，你補到了什麼、還缺什麼</p></div>
      <div class="tg"><span>4</span><p>若某組號碼反而帶進凶星，會直接指出並建議更換</p></div>
    </div>

    <p class="q">填入你的號碼</p>
    <p class="dim">左邊自己命名，右邊填號碼（可含英文）。
       不需要全部填滿，填幾項就算幾項。</p>
    <div class="tform">
      <div id="toolRows">
        ${Array.from({length: TOOL_ROWS_INIT}, (_,i)=>toolRowHTML(i)).join("")}
      </div>
      <button class="taddbtn" id="toolAdd">＋ 新增一列（最多 ${TOOL_ROWS_MAX} 列）</button>
    </div>

    <button class="cta" id="toolRun">開 始 測 算</button>

    <div class="tsafe">
      <div class="tsafe-i">＊</div>
      <p><b>僅供測算</b><br>
      本程式不會留下任何記錄。你輸入的號碼只在你自己的裝置上即時運算，
      算完立即清除，不會上傳、不會儲存，也不會傳送到任何伺服器，
      因此沒有個資外洩的問題。<br>
      若仍有疑慮，身分證只填<b>首字母＋後四碼</b>也能得到結果。</p>
    </div>

    <div id="toolOut"></div>`;
}

/**
 * 渲染報告（單頁連續捲動）。
 *
 * ⚠️ 已移除翻頁機制。原本的左右滑動在手機上常被誤判成點擊，
 *    使用者輕觸畫面就會退回上一頁，體驗很差；
 *    改為單頁向下捲動後，這類誤觸完全不存在。
 *
 * @param keepScroll 解鎖後重繪時保留捲動位置，避免視線被彈回頂端
 */
function renderBook(keepScroll=false){
  const book = document.getElementById("book");
  const prev = keepScroll ? book.scrollTop : 0;
  document.getElementById("pages").innerHTML = buildReport();
  bindReport();
  book.scrollTop = prev;
}

/** 報告內的按鈕綁定。內容為動態產生，每次重繪都要重新綁。 */
function bindReport(){
  const buy = document.getElementById("buyNow");
  if(buy) buy.onclick = tryUnlock;
  const rs = document.getElementById("restart");
  if(rs) rs.onclick = restart;
  bindTool();
}

/* ══════════════════════════════════════════════════════════
   數字檢測工具
   全部欄位皆為自由填寫：左欄自行輸入名稱、右欄輸入數字。
   預設給 5 列，不足時可自行新增至上限。
   ⚠️ 不預設項目名稱，是因為每個人手上的數字組合差異很大
      （有人有三支門號、有人有多個帳戶），固定選項反而綁手綁腳。
   ══════════════════════════════════════════════════════════ */
/* 可填項目的範例。每則一個標題與一句說明，
   用來提示使用者「什麼樣的數字值得算」。 */
const TOOL_EXAMPLES = [
  { label:"手機號碼", title:"你的手機號碼藏著什麼磁場",
    desc:"看感情、人際與財運正在被哪種能量放大。" },
  { label:"身分證字號", note:"可只填後 4 碼",
    ph:"身分證字號（可填後 4 碼）",
    title:"身分證數字揭露你的隱藏命格",
    desc:"解析你不容易被看見的天賦與人生課題。" },
  { label:"車牌", note:"可只填後 4 碼",
    ph:"車牌號碼（可只填後 4 碼）",
    title:"你的車牌正在帶你往哪裡走",
    desc:"看行動運、工作運與外出能量是否順行。" },
  { label:"工號／學號", title:"編號透露你的團體角色",
    desc:"看你在職場或群體中，最容易成為哪一種人。" },
  { label:"特殊日期", title:"這個重要日期會帶來什麼結果",
    desc:"解析一段關係、工作或人生事件的未來走向。" },
];

const TOOL_ROWS_INIT = 5;    // 初始空白列數
const TOOL_ROWS_MAX  = 10;   // 上限，避免一次算太多導致頁面過長

/** 產生一列輸入欄（name 與 number） */
/* 產生一列輸入欄。
   ⚠️ 數字欄不可用 inputmode="numeric"——身分證與車牌都含英文，
      限制成純數字鍵盤會讓人打不出 A、M 等字母。
      改用一般文字鍵盤，並以 autocapitalize 自動轉大寫，
      省去使用者切換大小寫的麻煩。 */
/* hint=false 時不帶提示文字。
   初始的五列用範例名稱引導，之後使用者自行新增的列一律留白——
   已經填過幾列的人不需要再被提示，空白反而乾淨。 */
function toolRowHTML(i, hint=true){
  const ex = hint ? TOOL_EXAMPLES[i % TOOL_EXAMPLES.length] : null;
  return `<div class="trow" data-i="${i}">
      <input class="tname" placeholder="${ex ? (ex.ph || ex.label) : ""}" maxlength="18">
      <input class="tnum" type="text" inputmode="text"
             autocapitalize="characters" autocomplete="off" spellcheck="false"
             placeholder="${ex ? "數字或含英文" : ""}">
      <button class="tdel" title="刪除這一列">×</button>
    </div>`;
}

/* 綁定檢測頁的互動。頁面為動態產生，每次顯示都要重新綁定。 */
function bindTool(){
  const runBtn = document.getElementById("toolRun");
  if(!runBtn) return;                 // 免費版沒有這一頁
  const box = document.getElementById("toolRows");
  const addBtn = document.getElementById("toolAdd");

  const refresh = ()=>{
    const n = box.querySelectorAll(".trow").length;
    if(addBtn) addBtn.style.display = n >= TOOL_ROWS_MAX ? "none" : "block";
    // 至少保留一列，避免全部刪光後無從輸入
    box.querySelectorAll(".tdel").forEach(b=>{
      b.style.visibility = n <= 1 ? "hidden" : "visible";
    });
  };

  const bindRow = (row)=>{
    const del = row.querySelector(".tdel");
    if(del) del.onclick = ()=>{
      if(box.querySelectorAll(".trow").length <= 1) return;
      row.remove(); refresh();
    };
  };

  box.querySelectorAll(".trow").forEach(bindRow);
  refresh();

  if(addBtn){
    addBtn.onclick = ()=>{
      const n = box.querySelectorAll(".trow").length;
      if(n >= TOOL_ROWS_MAX) return;
      const tmp = document.createElement("div");
      tmp.innerHTML = toolRowHTML(n, false);   // 自行新增的列不帶提示
      const row = tmp.firstElementChild;
      box.appendChild(row);
      bindRow(row);
      refresh();
      const nameEl = row.querySelector(".tname");
      if(nameEl) nameEl.focus();
    };
  }
  runBtn.onclick = runTool;
}

/* 執行檢測：彙整所有欄位 → 逐項分析 → 底部總結 */
function runTool(){
  const out = document.getElementById("toolOut");
  if(!out) return;

  // 收集所有自由填寫的欄位。
  // 只取數字，英文字母（如身分證開頭的 M）會被忽略——
  // 數字易經只看 1–9，字母不入卦。
  const entries = [];
  document.querySelectorAll("#toolRows .trow").forEach((row,i)=>{
    const nameEl = row.querySelector(".tname"), numEl = row.querySelector(".tnum");
    const nm  = nameEl ? nameEl.value.trim() : "";
    const raw = numEl ? String(numEl.value).trim() : "";
    // 英文字母轉成官方對應的兩位數（A→10 等）後再逐位拆解
    const v = normalizeDigits(raw);
    if(v.length >= 2) entries.push({ label: nm || `項目 ${i+1}`, digits: v, raw });
  });

  if(!entries.length){
    out.innerHTML = `<p class="dim" style="text-align:center;margin-top:18px">
      請至少填入一組數字（2 位以上）再開始測算。</p>`;
    return;
  }

  const kindCls = k => k==="吉" ? "good" : k==="凶" ? "bad" : "mid";

  // 逐項分析
  const results = entries.map(e=>{
    const a = analyzeNumber(e.digits, e.label);
    const m = matchScore(magnet, a);
    return { ...e, a, m };
  });

  // 全體統計：把所有後天數字合起來看整體補了什麼、還缺什麼
  const totalCounts = {};
  FIELDS.forEach(f => totalCounts[f] = 0);
  results.forEach(r => FIELDS.forEach(f => totalCounts[f] += r.a.counts[f]));
  const haveGood = GOOD_FIELDS.filter(f => totalCounts[f] > 0);
  const lackGood = GOOD_FIELDS.filter(f => totalCounts[f] === 0);
  // 本命未化解的凶星，是否已被後天數字補上
  const fixed = magRep.resolve.unresolved.filter(u =>
    u.missing.every(f => totalCounts[f] > 0));
  const stillBad = magRep.resolve.unresolved.filter(u =>
    !u.missing.every(f => totalCounts[f] > 0));

  const avg = Math.round(results.reduce((s,r)=>s+r.a.score,0)/results.length);
  const best = results.reduce((a,b)=> b.a.score > a.a.score ? b : a);
  const worst = results.reduce((a,b)=> b.a.score < a.a.score ? b : a);

  out.innerHTML = `
    <p class="q">逐項結果</p>
    ${results.map(r=>{
      const col = r.a.score>=75 ? "#8FC79A" : r.a.score>=55 ? "var(--kin)" : "#E58B7B";
      return `
      <div class="tres">
        <div class="tres-h">
          <b>${r.label}</b>
          <span style="color:${col}">${r.a.score}</span>
        </div>
        ${r.a.total ? `
          <div class="pairs">${r.a.pairs.map(p=>
            `<div class="pr ${kindCls(FIELD_INFO[p.field].kind)}"><b>${p.pair}</b><span>${p.field}</span></div>`).join("")}</div>
          <div class="ratio"><i class="g" style="width:${r.a.goodRatio}%"></i><i class="b" style="width:${100-r.a.goodRatio}%"></i></div>
          <p class="dim" style="margin:6px 0 0">
            吉星 ${r.a.goodRatio}%　·　與本命契合度 ${r.m.score}
            ${r.m.rescue.length?`　·　可化解你的${r.m.rescue.join("、")}`:""}
            ${r.m.complement.length?`　·　補上${r.m.complement.join("、")}`:""}
          </p>`
        : `<p class="dim" style="margin:0">這組數字幾乎都是 0 與 5，未形成明顯磁場，屬中性。</p>`}
      </div>`;
    }).join("")}

    <p class="q">整體統計</p>
    <div class="tsum">
      <div class="tsum-row"><span>平均分數</span><b>${avg}</b></div>
      <div class="tsum-row"><span>最相合</span><b>${best.label}（${best.a.score}）</b></div>
      <div class="tsum-row"><span>最需調整</span><b>${worst.label}（${worst.a.score}）</b></div>
    </div>

    <p class="q">你補到了什麼</p>
    ${haveGood.length ? `
      <div class="pairs">${haveGood.map(f=>
        `<div class="pr good"><b>${totalCounts[f]}</b><span>${f}</span></div>`).join("")}</div>
      <p class="dim">這些吉星已經出現在你的後天數字中。</p>` :
      `<p class="dim">目前的號碼中沒有吉星組合，補強空間很大。</p>`}

    ${lackGood.length ? `
      <p class="q">還缺什麼</p>
      <div class="pairs">${lackGood.map(f=>
        `<div class="pr mid"><b>—</b><span>${f}</span></div>`).join("")}</div>
      ${lackGood.map(f=>`
        <p class="tip"><b>補${f}</b>${FIELD_INFO[f].short}。
          可用的組合：${PAIR_MAP[f].slice(0,6).join("、")}</p>`).join("")}` : `
      <p class="q">還缺什麼</p>
      <p class="dim">四顆吉星你都有了，後天數字的配置相當完整。</p>`}

    <p class="q">本命凶星的化解狀況</p>
    ${!magRep.resolve.unresolved.length ? `
      <p class="dim">你的本命沒有未化解的凶星，後天數字只需維持現況即可。</p>` : `
      ${fixed.map(u=>`
        <div class="res ok"><div class="h">${u.field}　已被後天數字化解</div>
        <p>你的號碼中已具備${u.need.join("、")}，補上了本命缺少的部分。</p></div>`).join("")}
      ${stillBad.map(u=>`
        <div class="res no"><div class="h">${u.field}　仍未化解</div>
        <p>需要${u.missing.join("、")}才能化解。建議優先從<b>手機號碼</b>著手——
           換號成本最低，引動強度又最高。可用組合：${
             u.missing.map(f=>PAIR_MAP[f].slice(0,4).join("、")).join("；")}</p></div>`).join("")}`}

    <p class="q">給你的行動建議</p>
    <p>${
      worst.a.score < 55
        ? `你的「${worst.label}」分數偏低（${worst.a.score}）。${
            "若這一項可以更換，優先處理它效益最大；若不易更動（例如身分證），" +
            "就用其他容易更換的號碼來平衡。"}`
        : avg >= 75
          ? "你目前的後天數字整體相當不錯，不需要大動作調整，維持即可。"
          : "你的後天數字沒有明顯問題，但仍有優化空間。換號碼時挑上面列出的組合即可。"
    }</p>
    <p class="dim">提醒：數字是輔助，不是保證。真正改變結果的是你的選擇與行動，
       這些組合只是讓路走起來順一些。</p>`;

  setTimeout(()=>out.scrollIntoView({behavior:"smooth",block:"start"}), 80);
}

/* ── 銷售頁 ── */
/* ══════════════════════════════════════════════════════════
   解鎖
   完成付款後：切換狀態 → 就地重建報告 → 回到第一頁 →
   頂端出現解鎖橫幅，各章節先前隱藏的段落隨之顯現並亮起。
   ══════════════════════════════════════════════════════════ */
function doUnlock(){
  if(unlocked) return;
  unlocked = true;
  justUnlocked = true;
  document.getElementById("book").classList.add("unlocked");
  go("result");                       // 重建並回到第一頁
  showBanner();
}

function showBanner(){
  const b = document.getElementById("unlockBar");
  if(!b) return;
  b.textContent = "完 整 報 告 已 解 鎖";
  b.classList.add("on");
  // 橫幅會蓋住音樂鈕與關於鈕，加上此類別讓它們一起下移
  document.body.classList.add("hasbar");
  measureBar();
}

/**
 * 量測橫幅的實際高度並寫進 CSS 變數。
 * ⚠️ 不可用固定估算值——橫幅高度會隨字型載入、瀏海高度、
 *    以及使用者的系統字級縮放而改變，估錯就會蓋住底下的按鈕。
 *    改為實際量測，並在字型載入與轉向時重新量。
 */
function measureBar(){
  const b = document.getElementById("unlockBar");
  if(!b || !b.classList.contains("on")) return;
  const h = b.offsetHeight || 0;
  if(h > 0) document.documentElement.style.setProperty("--bar-h", h + "px");
}
addEventListener("resize", measureBar);
addEventListener("orientationchange", ()=>setTimeout(measureBar, 250));
// 字型較晚載入會改變橫幅高度，載完後重新量一次
if(document.fonts && document.fonts.ready) document.fonts.ready.then(measureBar);

function renderSales(){
  const r=report, c=chart, mg=magRep;
  const teaser = mg.resolve.unresolved.length
    ? `你命中的「${mg.resolve.unresolved[0].field}」尚未化解`
    : mg.dominant ? `你的主導磁場是「${mg.dominant.field}」` : "你的命盤還藏著關鍵訊息";
  document.getElementById("sales").innerHTML=`
    <div class="salesbox">
      <div class="lbl">完 整 命 盤 報 告</div>
      <h2>生命靈數 ${c.numbers.life}　${r.summary.title}</h2>

      <p class="pitch">你的人格與數字，剛才已經完整看過了。<br>
        ${teaser}——<br>
        而<b>感情、命運與更深的解析</b>，才正要開始。</p>

      <div class="sellrow"><span>◆</span><div>
        <b>你會遇到什麼樣的人</b>桃花元素、對象的樣貌、以及最容易遇見的場合</div></div>
      <div class="sellrow"><span>◆</span><div>
        <b>如何一眼認出爛桃花</b>${r.avoidBadPeach.signs.length} 項具體警訊，
        避開你命中最容易踏進的感情陷阱</div></div>
      <div class="sellrow"><span>◆</span><div>
        <b>未來五年，哪一年會翻身</b>逐年吉凶、該衝該守，以及逢凶化吉的方向</div></div>
      <div class="sellrow highlight"><span>★</span><div>
        <b>我的一生命運走向</b>九年一輪的循環節奏、你正走在哪一段、
        哪幾年順哪幾年卡——不只看今年，看的是一整條路</div></div>
      <div class="sellrow highlight"><span>★</span><div>
        <b>大運：0 到 120 歲</b>每九年一步共 14 步，
        哪一步遇貴人、哪一步該防車關、哪一步適合成家立業——一生的地圖</div></div>
      <div class="sellrow"><span>◆</span><div>
        <b>數字檢測工具</b>電話、身分證號、車牌逐一檢查，
        還能自訂項目，算完直接告訴你該補哪些數字</div></div>
      <div class="sellrow"><span>◆</span><div>
        <b>更深層命盤解析</b>${r.highlights.total} 項要點完整攤開，
        分 ${r.highlights.categories.length} 大類</div></div>

      <div class="totalbox">
        <b>${r.highlights.total}</b>
        <span>項專屬分析　·　${r.highlights.categories.length} 大類</span>
      </div>

      <p class="guarantee">同一組出生年月日，全世界只有一份這樣的報告。<br>
        它不是通用的心理測驗，是<b>只屬於你</b>的命盤。</p>

      <button class="cta" id="buy">解 鎖 完 整 報 告</button>
      <button class="backlink" id="backFree">再看一次免費內容</button>
    </div>`;
  document.getElementById("sales").scrollTop=0;
  document.getElementById("buy").onclick = ()=>{
    /* 正式上線時改為呼叫平台內購（StoreKit / Play Billing），
       驗證成功後才呼叫 doUnlock()。
       DEV_UNLOCK_OPEN 為 true 時直接解鎖，方便自我審核付費內容。 */
    const ok = confirm(
      "解鎖完整報告\n\n" +
      "包含桃花與正緣、未來五年流年、一生命運走向、\n" +
      "大運 0–120 歲、數字檢測工具與完整分析總表。\n\n" +
      "確認要解鎖嗎？"
    );
    if(!ok) return;
    if(DEV_UNLOCK_OPEN){ doUnlock(); }
    else { alert("此處接平台內購。上線前請串接 StoreKit / Play Billing。"); }
  };
  document.getElementById("backFree").onclick = ()=>go("result");
}

function restart(){
  cancelAutoSubmit();
  // 重新測算視為新的一次占卜，解鎖狀態一併重置
  unlocked = false; justUnlocked = false;
  lastReady = null; lastErr = "";
  document.getElementById("book").classList.remove("unlocked");
  const bar = document.getElementById("unlockBar");
  if(bar) bar.classList.remove("on");
  document.body.classList.remove("hasbar");
  ["bdY","bdM","bdD","bdH","bdMin"].forEach(id=>document.getElementById(id).value="");
  fillDays();
  birthTime=null;
  document.getElementById("err").textContent="";
  chart=null; report=null; magnet=null; magRep=null;
  go("intro");
}


/* ══════════════════════════════════════════════════════════
   關於／設定面板
   上架 App Store 與 Google Play 的必備項目：
     · 隱私權政策（兩平台皆強制）
     · 服務條款
     · 免責聲明（占卜類 App 必須聲明僅供娛樂參考）
     · 客服聯繫方式（Apple 要求提供 Support URL）
     · 恢復購買（Apple 強制要求，否則審核不過）
     · 版本資訊
   ⚠️ 下方的 APP_INFO 內容須在上架前填入真實資料。
   ══════════════════════════════════════════════════════════ */
const APP_INFO = {
  name: "生命靈數占卜",
  version: "1.0.0",
  company: "（請填入公司或個人名稱）",
  email: "（請填入客服信箱）",
  privacyUrl: "（請填入隱私權政策網址）",
  termsUrl: "（請填入服務條款網址）",
};

function renderAbout(){
  const el = document.getElementById("about");
  el.innerHTML = `
    <div class="abox">
      <button class="aclose" id="aboutClose" aria-label="關閉">×</button>
      <div class="alogo">${APP_INFO.name}</div>
      <div class="aver">版本 ${APP_INFO.version}</div>

      <div class="asec">
        <h4>免責聲明</h4>
        <p>本程式所提供的內容，係依生命靈數與數字易經的推算規則產生，
           僅供自我探索與娛樂參考，<b>不構成醫療、法律、財務或投資上的建議</b>。
           任何重大決定請諮詢相關領域的專業人士。</p>
        <p>命理推算無法預測未來，也不保證任何結果。
           報告中提到的傾向與提醒，是統計性的參考，而非個人化的預言。</p>
      </div>

      <div class="asec">
        <h4>隱私與資料</h4>
        <p>本程式<b>不會儲存或上傳</b>你輸入的任何資料。
           出生日期與號碼僅在你的裝置上運算，
           關閉程式後即消失，我們的伺服器不會留下任何記錄。</p>
        <p>本程式不收集個人識別資訊、不使用追蹤器、不投放廣告。</p>
      </div>

      <div class="asec">
        <h4>購買與退款</h4>
        <p>完整報告為一次性解鎖，透過平台官方的應用程式內購買機制進行。
           如需恢復先前的購買，請點擊下方按鈕。</p>
        <button class="abtn" id="restorePurchase">恢 復 購 買</button>
        <p class="adim">退款請依 App Store 或 Google Play 的退款流程辦理。</p>
      </div>

      <div class="asec">
        <h4>聯繫客服</h4>
        <p>使用上有任何問題、發現錯誤，或對報告內容有疑問，
           歡迎來信，我們會在三個工作天內回覆。</p>
        <button class="abtn" id="contactSupport">寄 信 給 客 服</button>
        <p class="adim">${APP_INFO.email}</p>
      </div>

      <div class="asec alinks">
        <button class="alink" id="linkPrivacy">隱私權政策</button>
        <button class="alink" id="linkTerms">服務條款</button>
      </div>

      <p class="acopy">© ${new Date().getFullYear()} ${APP_INFO.company}</p>
    </div>`;

  document.getElementById("aboutClose").onclick = closeAbout;
  document.getElementById("restorePurchase").onclick = ()=>{
    // 上架時改為呼叫平台的恢復購買 API（StoreKit / Play Billing）
    alert("恢復購買\n\n上架後此處會連線至平台帳號，\n自動恢復你先前的購買記錄。");
  };
  document.getElementById("contactSupport").onclick = ()=>{
    const subject = encodeURIComponent(`${APP_INFO.name} 意見回饋（v${APP_INFO.version}）`);
    location.href = `mailto:${APP_INFO.email}?subject=${subject}`;
  };
  document.getElementById("linkPrivacy").onclick = ()=>{ window.open(APP_INFO.privacyUrl, "_blank"); };
  document.getElementById("linkTerms").onclick   = ()=>{ window.open(APP_INFO.termsUrl, "_blank"); };
}

function openAbout(){
  renderAbout();
  document.getElementById("about").classList.add("on");
}
function closeAbout(){
  document.getElementById("about").classList.remove("on");
}
document.getElementById("aboutBtn").addEventListener("click", openAbout);

/* ── 啟動 ── */
layout(); setHots(); go("intro");
