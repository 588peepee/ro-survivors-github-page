import {
  TOWN_MAP, TOWN_VERSION, MAX_CHAT_LENGTH, MAX_PATH_POINTS,
  createTownArea, cleanText, sampleMotion, validateMotion,
} from "./standalone-town-protocol.js";
import { createTownNetwork } from "./standalone-town-network.js";

export function prepareSouthGateMap(source, cellSize, tileSize) {
  const area = createTownArea(source.walk, cellSize);
  const x = area.spawn.x, y = area.spawn.y;
  const map = {
    ...source,
    // The archived south-gate ambient WAV files are absent. Keep the field BGM
    // while avoiding repeated missing-file requests from positional emitters.
    ambient: source.ambient ? { ...source.ambient, emitters: [] } : source.ambient,
    walk: { ...source.walk, mask: area.mask },
    center: [(x / tileSize - source.width / 2) * source.zoom, (source.height / 2 - y / tileSize) * source.zoom],
  };
  return { map, area };
}

function createUI(lobby, area, onExit, onRetry) {
  const root = document.createElement("div");
  root.id = "south-gate-town";
  root.lang = "zh-Hant";
  root.innerHTML = `
    <div class="town-heading ro-window">
      <div class="ro-title" role="heading" aria-level="1">普隆德拉南門</div>
      <div class="town-place-body"><strong>南門入口廣場</strong><span id="town-connection" role="status">正在連線…</span></div>
    </div>
    <div class="town-actions"><button class="ro-btn" id="town-exit" type="button">離開廣場</button></div>
    <aside class="town-minimap ro-window" aria-label="南門活動範圍小地圖">
      <div class="ro-title">活動範圍 <span id="town-count">0 人</span></div>
      <div class="town-minimap-image"><img src="assets/maps/prt_fild08/minimap.png" alt="普隆德拉南門地圖" draggable="false"><span class="town-map-bounds"></span><i class="town-map-self"></i></div>
      <span id="town-coordinates" class="town-coordinates"></span>
    </aside>
    <svg class="town-boundary" aria-hidden="true"><path class="town-boundary-shadow"></path><path class="town-boundary-line"></path></svg>
    <section class="town-chat ro-window" aria-label="南門聊天室">
      <div class="ro-title town-chat-title"><span>廣場聊天</span><button type="button" id="town-chat-toggle" aria-expanded="true" aria-controls="town-chat-log">收合紀錄</button></div>
      <div id="town-chat-log" role="log" aria-live="polite" aria-relevant="additions" aria-label="聊天紀錄"></div>
      <form id="town-chat-form" autocomplete="off">
        <label class="town-sr-only" for="town-chat-input">聊天訊息</label>
        <input id="town-chat-input" type="text" maxlength="${MAX_CHAT_LENGTH}" enterkeyhint="send" placeholder="Enter 聊天，寫下想說的話…" disabled>
        <button class="ro-btn" id="town-chat-send" type="submit" disabled>傳送</button>
      </form>
      <div class="town-chat-footer"><span id="town-chat-hint" role="status">點地或 WASD 移動，Enter 聊天</span><button class="ro-btn small" id="town-retry" type="button" hidden>重新連線</button></div>
    </section>`;
  document.getElementById("lobby-ui").append(root);
  const $ = selector => root.querySelector(selector);
  const input = $("#town-chat-input"), send = $("#town-chat-send"), log = $("#town-chat-log");
  let connected = false, sending = false, composing = false, lastPath = "";
  const refresh = () => { input.disabled = !connected; send.disabled = !connected || sending || !cleanText(input.value); };
  $("#town-exit").addEventListener("click", onExit);
  $("#town-retry").addEventListener("click", onRetry);
  input.addEventListener("input", refresh);
  input.addEventListener("compositionstart", () => { composing = true; });
  input.addEventListener("compositionend", () => { composing = false; });
  input.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); input.blur(); }
  });
  $("#town-chat-toggle").addEventListener("click", () => {
    const collapsed = root.classList.toggle("town-chat-collapsed");
    $("#town-chat-toggle").setAttribute("aria-expanded", String(!collapsed));
    $("#town-chat-toggle").textContent = collapsed ? "展開紀錄" : "收合紀錄";
  });
  const rect = $(".town-map-bounds");
  const viewport = window.visualViewport;
  const resize = () => root.style.setProperty("--town-keyboard-bottom", `${viewport ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop) : 0}px`);
  viewport?.addEventListener("resize", resize);
  viewport?.addEventListener("scroll", resize);
  resize();
  Object.assign(rect.style, {
    left: `${area.bounds.x0 / area.w * 100}%`, top: `${area.bounds.y0 / area.h * 100}%`,
    width: `${(area.bounds.x1 - area.bounds.x0) / area.w * 100}%`, height: `${(area.bounds.y1 - area.bounds.y0) / area.h * 100}%`,
  });
  return {
    root, input,
    get composing() { return composing; },
    form: $("#town-chat-form"),
    hint(text) { $("#town-chat-hint").textContent = text; },
    busy(value) { sending = value; refresh(); },
    clearDraft(original) { if (input.value === original) input.value = ""; refresh(); },
    status(value) {
      connected = value === "online";
      root.dataset.connection = value;
      $("#town-connection").textContent = ({ online: "已連線", connecting: "正在連線…", reconnecting: "連線中斷，正在重連…", error: "暫時無法連線" })[value] ?? "已離線";
      $("#town-retry").hidden = !["error", "reconnecting"].includes(value);
      refresh();
    },
    count(number) { $("#town-count").textContent = `${number} 人`; root.dataset.players = String(number); },
    message({ name, text, self = false, system = false }) {
      const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 36;
      const line = document.createElement("div");
      line.className = `town-message${self ? " self" : ""}${system ? " system" : ""}`;
      if (name) { const who = document.createElement("b"); who.textContent = name; line.append(who, document.createTextNode("：")); }
      const body = document.createElement("span"); body.textContent = text; line.append(body); log.append(line);
      while (log.childElementCount > 80) log.firstElementChild.remove();
      if (nearBottom || self) log.scrollTop = log.scrollHeight;
    },
    frame() {
      const x = lobby.player.x, y = lobby.player.y;
      const point = $(".town-map-self");
      point.style.left = `${x / (area.w * area.cellSize) * 100}%`;
      point.style.top = `${y / (area.h * area.cellSize) * 100}%`;
      const coordinates = `${Math.floor(x / area.cellSize)}, ${area.h - 1 - Math.floor(y / area.cellSize)}`;
      $("#town-coordinates").textContent = coordinates;
      root.dataset.x = String(Math.round(x)); root.dataset.y = String(Math.round(y));
      const b = area.bounds, s = area.cellSize;
      const points = [[b.x0 * s, b.y0 * s], [b.x1 * s, b.y0 * s], [b.x1 * s, b.y1 * s], [b.x0 * s, b.y1 * s]].map(([px, py]) => lobby.world3d.project(px, py));
      if (points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) {
        const path = points.map((p, index) => `${index ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ") + " Z";
        if (path !== lastPath) { for (const line of root.querySelectorAll(".town-boundary path")) line.setAttribute("d", path); lastPath = path; }
      }
    },
    destroy() { viewport?.removeEventListener("resize", resize); viewport?.removeEventListener("scroll", resize); root.remove(); },
  };
}

export function mountSouthGateTown({ lobby, area, name, look, jobs, equipment, encodeFacing, applyPeerPose, onExit, configLoader }) {
  const id = crypto.randomUUID(), remote = new Map();
  let disposed = false, network = null, bootGeneration = 0;
  let seq = 0, lastSentKey = "", lastSentAt = -Infinity, lastMoving = false;
  let previous = { x: lobby.player.x, y: lobby.player.y }, velocity = { x: 0, y: 0 };
  let frameMotion = { type: "stop", x: previous.x, y: previous.y, seq, at: Date.now(), f: encodeFacing(lobby.player) };
  lobby.myId = id;
  lobby.classDef = { ...lobby.classDef, speed: lobby.classDef.speed };
  lobby.nameLabel.classList.remove("guest");
  document.body.classList.add("in-south-gate-town");
  const ui = createUI(lobby, area, onExit, () => void boot());
  ui.message({ system: true, text: "歡迎來到南門入口廣場。請在小地圖標示的範圍內活動。" });
  const makeMotion = () => {
    const p = lobby.player;
    const base = { x: p.x, y: p.y, at: Date.now(), seq, f: encodeFacing(p) };
    const points = lobby.movePath?.slice(0, MAX_PATH_POINTS).map(point => ({ x: point.x, y: point.y }));
    if (lobby.menuOpen() || document.hidden) return { ...base, type: "stop" };
    if (points?.length && lobby.movePath.length <= MAX_PATH_POINTS) {
      const motion = validateMotion({ ...base, type: "path", points }, area);
      if (motion) return motion;
    }
    if (Math.hypot(velocity.x, velocity.y) > 0.01) return { ...base, type: "velocity", vx: velocity.x, vy: velocity.y };
    return { ...base, type: "stop" };
  };
  const metadata = () => ({ v: TOWN_VERSION, map: TOWN_MAP, id, name, look, motion: makeMotion() });
  function setMotion(peerId, motion) {
    const peer = remote.get(peerId);
    if (!peer) return;
    peer.motion = motion;
    peer.started = performance.now() - Math.max(0, Math.min(motion.type === "velocity" ? 6000 : 60000, Date.now() - motion.at));
  }
  function addPeer(peer) {
    lobby.others.get(peer.id)?.destroy();
    lobby.others.delete(peer.id);
    lobby.addOther({ id: peer.id, name: peer.name, look: peer.look, x: peer.motion.x, y: peer.motion.y, f: peer.motion.f });
    const avatar = lobby.others.get(peer.id);
    remote.set(peer.id, { motion: peer.motion, started: performance.now() });
    setMotion(peer.id, peer.motion);
    avatar.update = dt => {
      const state = remote.get(peer.id);
      if (!state) return;
      const position = sampleMotion(state.motion, (performance.now() - state.started) / 1000, area);
      const dx = position.x - avatar.x, dy = position.y - avatar.y;
      avatar.x = position.x; avatar.y = position.y;
      if (avatar.player) applyPeerPose(avatar.player, position, state.motion.f, dx, dy, dt);
    };
  }
  function leave(peerId) {
    remote.delete(peerId);
    lobby.others.get(peerId)?.destroy();
    lobby.others.delete(peerId);
    const bubble = lobby.bubbles.get(peerId);
    if (bubble) { bubble.el.remove(); lobby.bubbles.delete(peerId); }
  }
  async function boot() {
    const generation = ++bootGeneration;
    ui.status("connecting");
    const old = network; network = null;
    await old?.close();
    for (const peerId of [...remote.keys()]) leave(peerId);
    ui.count(0);
    if (disposed || generation !== bootGeneration) return;
    try {
      const config = await (configLoader ? configLoader() : fetch(new URL("./standalone-town-config.json", import.meta.url)).then(response => {
        if (!response.ok) throw new Error("Configuration unavailable"); return response.json();
      }));
      if (disposed || generation !== bootGeneration) return;
      if (!config.supabaseUrl?.startsWith("https://") || !config.publishableKey?.startsWith("sb_publishable_") || !/^[a-z0-9-]{1,80}$/.test(config.room)) throw new Error("Invalid town configuration");
      const next = await createTownNetwork({ config, id, metadata, area, jobs, equipment, onPeer: addPeer, onMotion: setMotion, onLeave: leave,
        onStatus: value => { if (!disposed && generation === bootGeneration) ui.status(value); },
        onCount: number => { if (!disposed && generation === bootGeneration) ui.count(number); },
        onChat: message => { if (!disposed) { ui.message(message); lobby.bubble(message.id, message.text); } },
      });
      if (disposed || generation !== bootGeneration) { await next.close(); return; }
      network = next;
      lastSentKey = ""; lastSentAt = -Infinity;
    } catch (error) {
      if (disposed || generation !== bootGeneration) return;
      ui.status("error"); ui.hint("無法加入廣場，請按「重新連線」再試一次。");
      console.warn("[south-gate] Could not connect", error.name);
    }
  }
  lobby.sendPosition = dt => {
    if (disposed) return;
    const p = lobby.player, duration = Math.max(0.001, dt);
    velocity = { x: (p.x - previous.x) / duration, y: (p.y - previous.y) / duration };
    const speed = Math.hypot(velocity.x, velocity.y);
    if (speed > area.speed) { velocity.x *= area.speed / speed; velocity.y *= area.speed / speed; }
    previous = { x: p.x, y: p.y };
    frameMotion = makeMotion();
    const target = frameMotion.type === "path" ? frameMotion.points.at(-1) : null;
    const key = frameMotion.type === "path" ? `path:${target.x},${target.y}`
      : frameMotion.type === "velocity" ? `velocity:${Math.round(frameMotion.vx / area.speed * 16)},${Math.round(frameMotion.vy / area.speed * 16)}`
        : `stop:${Math.round(p.x)},${Math.round(p.y)},${frameMotion.f}`;
    const now = performance.now(), moving = frameMotion.type !== "stop";
    const correction = frameMotion.type === "velocity" && now - lastSentAt > 4000;
    if (network?.online && (key !== lastSentKey || correction) && (!moving && lastMoving || now - lastSentAt >= 160)) {
      seq++; frameMotion.seq = seq;
      lastSentKey = key; lastSentAt = now; lastMoving = moving;
      void network.sendMotion(frameMotion).catch(() => {});
    }
  };
  const render = lobby.render.bind(lobby);
  lobby.render = () => { render(); if (!disposed) ui.frame(); };
  // The original player menu offers trading/party actions that belong to the old server.
  lobby.pickPlayer = () => false;
  lobby.openMenu = () => {};
  lobby.onlineEl.onclick = null;
  lobby.onlineEl.classList.remove("pick");
  lobby.chat = { focus() { if (!ui.input.disabled) ui.input.focus(); }, destroy() {} };
  ui.form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!network?.online || disposed || ui.composing) return;
    const draft = ui.input.value;
    if (lobby.command(draft)) { ui.clearDraft(draft); lastSentKey = ""; return; }
    if (!cleanText(draft)) return;
    ui.busy(true);
    try {
      const result = await network.sendChat(draft);
      if (disposed) return;
      if (result.ok) {
        ui.clearDraft(draft); ui.message({ id, name, text: result.text, self: true }); lobby.bubble(id, result.text);
        ui.hint("點地或 WASD 移動，Enter 聊天");
      } else ui.hint(result.reason === "wait" ? "請稍候片刻再傳送。" : "訊息尚未送出，請重新連線後再試。");
    } catch { if (!disposed) ui.hint("訊息尚未送出，請稍後重試。"); }
    finally { if (!disposed) ui.busy(false); }
  });
  const stop = () => { lobby.keys.clear(); lobby.movePath = null; velocity = { x: 0, y: 0 }; lastSentKey = ""; };
  const visibility = () => { if (document.hidden) { stop(); lobby.sendPosition(0.016); } else network?.resync(); };
  const escape = event => {
    if (event.key !== "Escape" || document.querySelector(".overlay:not(.hidden)")) return;
    event.preventDefault(); event.stopImmediatePropagation();
    ui.input.blur(); stop();
  };
  const pageHide = () => { bootGeneration++; void network?.close(); network = null; };
  const pageShow = event => { if (event.persisted && !disposed) void boot(); };
  const offline = () => {
    bootGeneration++; ui.status("reconnecting");
    void network?.close(); network = null;
    for (const peerId of [...remote.keys()]) leave(peerId);
    ui.count(0);
  };
  const online = () => { if (!disposed) void boot(); };
  window.addEventListener("blur", stop);
  window.addEventListener("keydown", escape, true);
  window.addEventListener("pagehide", pageHide);
  window.addEventListener("pageshow", pageShow);
  window.addEventListener("offline", offline);
  window.addEventListener("online", online);
  document.addEventListener("visibilitychange", visibility);
  const originalDestroy = lobby.destroy.bind(lobby);
  lobby.destroy = () => {
    if (!disposed) {
      disposed = true; bootGeneration++;
      window.removeEventListener("blur", stop); document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("keydown", escape, true); window.removeEventListener("pagehide", pageHide); window.removeEventListener("pageshow", pageShow);
      window.removeEventListener("offline", offline); window.removeEventListener("online", online);
      void network?.close(); network = null;
      remote.clear(); ui.destroy(); document.body.classList.remove("in-south-gate-town");
    }
    originalDestroy();
  };
  void boot();
  return Object.freeze({ id, area, dispose: () => lobby.destroy() });
}
