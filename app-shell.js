/* 手機 App 外殼；不介入遊戲迴圈，也不會因偵測到更新而重載。 */
(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const guide = byId("app-guide"), install = byId("install-app");
  const isDrill = new URLSearchParams(location.search).get("practice") === "counter";
  // Canvas opens these sheets on pointerdown. Mobile browsers can deliver the
  // ensuing synthetic click to a *new* button now under the same finger.
  // A deliberate second tap, native keyboard or assistive action still works.
  for (const sheet of [guide, byId("counter-brief")]) {
    let armed = false;
    sheet.addEventListener("pointerdown", () => { armed = true; }, true);
    sheet.addEventListener("click", e => {
      if (e.detail > 0 && !armed) { e.preventDefault(); e.stopImmediatePropagation(); }
      armed = false;
    }, true);
    sheet.addEventListener("close", () => { armed = false; });
  }
  const isFile = location.protocol === "file:";
  const canCache = !isFile && window.isSecureContext && "serviceWorker" in navigator;
  const standalone = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let reg, installPrompt, installed = standalone(), offline = "preparing";
  function statusText() {
    if (isFile) return "這是電腦上的遊戲檔案。要用手機測試，請在 Mac 開啟 play_mobile.command，再用手機連到它顯示的網址。";
    if (!window.isSecureContext) return "目前是 HTTP 連線。區網試玩時，請讓手機和 Mac 保持同一個 Wi-Fi，並保持 Mac 的啟動器開著。這個網址無法離線啟動。";
    if (reg && reg.waiting && reg.active) return "新版已下載。結束這局後，關閉所有星塵防線視窗或分頁，再重開即可套用。";
    if (!canCache || offline === "unavailable") return "目前可以遊玩，但尚未確認離線資料。請保持連線，或在有網路時重新開啟。";
    if (offline === "ready") return "離線資料已備妥。這個瀏覽器現在可從同一網址離線開啟。";
    return "正在準備離線資料。第一次請保持連線，等這裡顯示「已備妥」再離線。";
  }
  function paint() {
    byId("app-status").textContent = statusText();
    install.hidden = !installPrompt || installed;
    byId("app-hint").textContent = installed ? "遊戲已以 App 模式開啟或安裝。"
      : isFile ? "從手機瀏覽器開啟遊戲網址後，再到這裡查看加入主畫面的方式。"
      : apple ? "在 Safari 點「分享」→「加入主畫面」。若有「打開為網頁 App」選項，將它開啟。"
      : !install.hidden ? "按下方「安裝遊戲」，再依瀏覽器提示操作。"
      : "在瀏覽器選單找「安裝應用程式」或「加入主畫面」。選項依瀏覽器而異；沒有這個選項也可以直接玩。";
  }
  function showGuide() {
    if (guide.open) return;
    window.dispatchEvent(new Event("starfall:interrupt"));
    paint(); guide.showModal();
    if (reg?.active) confirmReady();
  }
  window.StarfallShell = { showGuide, get guideOpen() { return guide.open; } };
  // 保留對話框的 Tab／Enter／Esc 預設行為，不把操作交給遊戲的視窗按鍵監聽器。
  for (const type of ["keydown", "keyup"]) guide.addEventListener(type, e => e.stopPropagation());
  byId("close-guide").onclick = () => guide.close();
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installPrompt = e; paint(); });
  window.addEventListener("appinstalled", () => { installPrompt = null; installed = true; paint(); });
  install.onclick = async () => {
    const prompt = installPrompt; if (!prompt) return;
    installPrompt = null; paint();
    try { await prompt.prompt(); await prompt.userChoice; } catch (_) { /* 提示可能已關閉 */ }
  };

  // 只在已啟用的遊戲 worker 回報完整快取後才標示可離線。LAN HTTP／file: 免註冊即可直接玩。
  function confirmReady() {
    if (!reg || !reg.active) return;
    const worker = reg.active, channel = new MessageChannel();
    let timer;
    channel.port1.onmessage = e => {
      clearTimeout(timer); channel.port1.close();
      if (worker === reg.active) { offline = e.data?.offline ? "ready" : "unavailable"; paint(); }
    };
    timer = setTimeout(() => {
      channel.port1.close();
      if (worker === reg.active && offline === "preparing") { offline = "unavailable"; paint(); }
    }, 3500);
    try { worker.postMessage({type: "starfall:offline-status"}, [channel.port2]); } catch (_) {
      clearTimeout(timer); channel.port1.close(); offline = "unavailable"; paint();
    }
  }
  if (canCache) window.addEventListener("load", async () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloaded = false;
    try {
      reg = await navigator.serviceWorker.register("./sw.js", {updateViaCache: "none"});
      reg.update().catch(() => {});
      function track(worker) {
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "activated") confirmReady();
          if (worker.state === "redundant" && !reg.active) offline = "unavailable";
          paint();
        });
      }
      track(reg.installing); reg.addEventListener("updatefound", () => track(reg.installing));
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        confirmReady();
        if (hadController && !reloaded) {
          reloaded = true;
          location.reload();
        }
      });
      navigator.serviceWorker.ready.then(confirmReady);
      paint();
    } catch (_) { offline = "unavailable"; paint(); }
  });
  const landscape = matchMedia("(orientation: landscape) and (max-height: 600px) and (max-width: 1100px) and (hover: none) and (pointer: coarse)");
  function orientation() {
    window.starfallOrientationBlocked = landscape.matches;
    window.dispatchEvent(new CustomEvent("starfall:orientation-block", {detail: {blocked: landscape.matches}}));
  }
  if (landscape.addEventListener) landscape.addEventListener("change", orientation);
  else landscape.addListener(orientation);
  orientation();
  if (isDrill) {
    const brief = byId("counter-brief"), start = byId("start-counter");
    const syncRotation = () => {
      start.disabled = !!window.starfallOrientationBlocked;
      brief.querySelector("[data-rotate]").hidden = !start.disabled;
    };
    const showBrief = () => { syncRotation(); if (!brief.open) brief.showModal(); };
    for (const type of ["keydown","keyup"]) brief.addEventListener(type, e => e.stopPropagation());
    brief.addEventListener("cancel", e => e.preventDefault());
    window.addEventListener("starfall:drill-menu", showBrief);
    window.addEventListener("starfall:orientation-block", syncRotation);
    start.onclick = () => {
      if (window.starfallOrientationBlocked) return;
      brief.close();
      window.dispatchEvent(new Event("starfall:drill-start"));
    };
    showBrief();
  } else if (new URLSearchParams(location.search).get("app") === "1") showGuide();
})();
