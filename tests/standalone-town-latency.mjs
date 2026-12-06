// Opt-in live measurement: two real game clients, a unique room, no artificial delay.
// All instrumentation is injected into test responses, never into shipped code.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = new URL("../", import.meta.url);
const label = process.argv.find(value => value.startsWith("--label="))?.slice(8) ?? "current";
assert.match(label, /^[a-z0-9-]+$/);
const directory = new URL("test-results/town/", root);
await mkdir(directory, { recursive: true });
const config = JSON.parse(await readFile(new URL("ro-survivors-frontend-2026-12-02/standalone-town-config.json", root), "utf8"));
config.room += "-latency-" + crypto.randomUUID().slice(0, 8);
const [main, network] = await Promise.all([
  readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", root), "utf8"),
  readFile(new URL("ro-survivors-frontend-2026-12-02/standalone-town-network.js", root), "utf8"),
]);
const hook = `
window.__latencyHarness = {
 lobby: () => ce,
 make(name) {
  const c = {...OI('swordsman'), id:crypto.randomUUID(), name, slot:0, job:'swordsman',
   look:{gender:'m',hair:1,hairColor:0,cloth:0}, record:II(), createdAt:Date.now(), level:1, jobLevel:1};
  io(c); window.dispatchEvent(new Event('ro-local-save-imported'));
 }
};`;
const instrumentedNetwork = network.replace("export async function createTownNetwork(", "async function nativeCreateTownNetwork(") + `
export async function createTownNetwork(options) {
 const net = await nativeCreateTownNetwork({...options, onMotion(id, motion) {
  window.__latency.log('receive', {id, ...motion});
  options.onMotion(id, motion);
 }});
 return {...net, get online() {return net.online;}, sendMotion(motion) {
  window.__latency.log('send', motion);
  return net.sendMotion(motion).then(ok => {window.__latency.log('ack', {seq:motion.seq,ok});return ok;});
 }};
}`;
assert.notEqual(instrumentedNetwork, network);
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: fileURLToPath(root) });
const url = await new Promise((resolve, reject) => {
  let output = "";
  const timer = setTimeout(() => reject(Error("Local latency server did not start")), 10000);
  server.stdout.on("data", chunk => {
    output += chunk;
    const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
    if (match) { clearTimeout(timer); resolve(match[0]); }
  });
  server.once("error", reject);
});
const report = { label, measuredAt: new Date().toISOString(), service: config.supabaseUrl, errors: [] };
let browser;
function distribution(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const at = fraction => Math.round(sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] * 10) / 10;
  return sorted.length ? { count: sorted.length, min: at(0), p50: at(.5), p95: at(.95), max: at(1) } : null;
}
async function participant(name) {
  const context = await browser.newContext({ viewport: { width: 960, height: 720 }, serviceWorkers: "block" });
  await context.addInitScript(() => {
    const now = () => performance.timeOrigin + performance.now();
    window.__latency = { events: [], frames: [], record: false,
      log(phase, data) { if (this.record) this.events.push({ ...data, phase, time: now() }); } };
    const decode = (phase, data, time) => {
      try {
        let message;
        if (data instanceof ArrayBuffer) {
          // Realtime v2 sends JSON user broadcasts inside a binary envelope.
          const bytes = new Uint8Array(data), outgoing = bytes[0] === 3;
          const fields = outgoing ? 5 : 3, header = outgoing ? 7 : 5;
          if (bytes[0] !== 3 && bytes[0] !== 4 || bytes[header - 1] !== 1) return;
          const offset = header + [...bytes.slice(1, fields + 1)].reduce((sum, size) => sum + size, 0);
          message = JSON.parse(new TextDecoder().decode(bytes.slice(offset)));
        } else {
          const raw = JSON.parse(data), frame = Array.isArray(raw) ? {event:raw[3],payload:raw[4]} : raw;
          if (frame.event === "broadcast") message = frame.payload?.payload;
        }
        if (message?.kind === "motion" && window.__latency.record) window.__latency.events.push({...message.payload, id:message.id, phase, time});
      } catch {}
    };
    const NativeWebSocket = WebSocket, send = NativeWebSocket.prototype.send;
    NativeWebSocket.prototype.send = function(data) {
      decode("wire", data, now());
      return send.call(this, data);
    };
    window.WebSocket = class extends NativeWebSocket {
      constructor(...args) { super(...args); this.addEventListener("message", event => decode("inbound", event.data, now())); }
    };
    const held = new Set();
    for (const type of ["keydown", "keyup"]) window.addEventListener(type, event => {
      if (!event.key.startsWith("Arrow")) return;
      if (type === "keydown") held.add(event.key); else held.delete(event.key);
      window.__latency.log("input", { type, key: event.key, held: [...held] });
    }, true);
    const frame = () => {
      const lobby = window.__latencyHarness?.lobby();
      if (window.__latency.record && lobby?.player) window.__latency.frames.push({ time: now(),
        own: { x: lobby.player.x, y: lobby.player.y },
        peers: [...lobby.others.values()].map(peer => ({id:peer.id,x:peer.x,y:peer.y})) });
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  const page = await context.newPage();
  page.on("pageerror", error => report.errors.push(error.message));
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
  await page.route("**/standalone-town-network.js", route => route.fulfill({ contentType: "text/javascript", body: instrumentedNetwork }));
  await page.route("**/standalone-town-config.json", route => route.fulfill({ json: config }));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__latencyHarness && !document.querySelector("#sp-play").disabled, null, { timeout: 120000 });
  await page.locator("#sp-play").click();
  await page.locator("#charselect:not(.hidden)").waitFor();
  await page.evaluate(name => window.__latencyHarness.make(name), name);
  await page.locator("#btn-town").click();
  await page.locator('#south-gate-town[data-connection="online"]').waitFor({ timeout: 120000 });
  await page.locator("#loading").waitFor({ state: "hidden", timeout: 120000 });
  console.log(`${label}: ${name} connected`);
  return page;
}
try {
  const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true,
    args: ["--enable-unsafe-swiftshader", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
  const sender = await participant("延遲測試甲"), receiver = await participant("延遲測試乙");
  for (const page of [sender, receiver]) {
    await page.locator('#south-gate-town[data-players="2"]').waitFor({ timeout: 30000 });
    await page.waitForFunction(() => [...window.__latencyHarness.lobby().others.values()].every(peer => peer.player), null, { timeout: 30000 });
  }
  const id = await sender.evaluate(() => window.__latencyHarness.lobby().myId);
  await sender.waitForTimeout(1500);
  for (const page of [sender, receiver]) await page.evaluate(() => { window.__latency.record = true; });
  await sender.locator("#chat-input").evaluate(input => input.blur());
  for (let index = 0; index < 6; index++) {
    const key = index % 2 ? "ArrowLeft" : "ArrowRight";
    await sender.keyboard.down(key);
    await sender.waitForTimeout(350);
    await sender.keyboard.up(key);
    await sender.waitForTimeout(2000);
  }
  // Quick direction changes expose sender-side throttling separately from transit.
  for (const key of ["ArrowRight", "ArrowUp", "ArrowLeft", "ArrowDown"]) {
    await sender.keyboard.down(key);
    await sender.waitForTimeout(100);
    await sender.keyboard.up(key);
  }
  await sender.waitForTimeout(2000);
  const [a, b] = await Promise.all([sender, receiver].map(page => page.evaluate(() => {
    window.__latency.record = false;
    return {events:window.__latency.events,frames:window.__latency.frames};
  })));
  const sends = a.events.filter(event => event.phase === "send");
  const wire = new Map(a.events.filter(event => event.phase === "wire").map(event => [event.seq, event]));
  const received = new Map(b.events.filter(event => event.phase === "receive" && event.id === id).map(event => [event.seq, event]));
  const inbound = new Map(b.events.filter(event => event.phase === "inbound" && event.id === id).map(event => [event.seq, event]));
  const detail = [];
  for (const input of a.events.filter(event => event.phase === "input").slice(0, 12)) {
    const stop = input.type === "keyup";
    const sent = sends.find(event => event.time >= input.time && (event.type === "stop") === stop);
    if (!sent || sent.time - input.time > 1000) continue;
    const arrival = received.get(sent.seq), transmitted = wire.get(sent.seq);
    if (!arrival || !transmitted) continue;
    const startingFrame = a.frames.findLast(frame => frame.time <= input.time) ?? a.frames[0];
    const finalFrame = a.frames.find(frame => frame.time >= input.time + 200) ?? a.frames.at(-1);
    const target = stop ? finalFrame.own : startingFrame.own;
    const remoteFrames = b.frames.filter(frame => frame.time >= arrival.time);
    const distance = frame => { const peer = frame.peers.find(peer => peer.id === id); return peer ? Math.hypot(peer.x - target.x, peer.y - target.y) : Infinity; };
    const shown = remoteFrames.find((frame, index) => stop
      ? distance(frame) < 2 && remoteFrames.slice(index, index + 8).length === 8 && remoteFrames.slice(index, index + 8).every(next => distance(next) < 2)
      : distance(frame) > 1);
    detail.push({ type: stop ? "stop" : "start", seq: sent.seq, senderMs: sent.time - input.time,
      toWireMs: transmitted.time - sent.time, transitMs: (inbound.get(sent.seq)?.time ?? arrival.time) - transmitted.time,
      displayMs: shown ? shown.time - arrival.time : null, totalMs: shown ? shown.time - input.time : null });
  }
  const transit = [...inbound].map(([seq, arrival]) => wire.has(seq) ? arrival.time - wire.get(seq).time : NaN);
  const rapidInputs = a.events.filter(event => event.phase === "input").slice(12).filter(event => event.type === "keydown");
  report.rapidTurns = rapidInputs.map((input, index) => {
    const next = rapidInputs[index + 1]?.time ?? Infinity;
    const sent = sends.find(event => event.type === "velocity" && event.time >= input.time && event.time < next);
    return {key:input.key, inputToSendMs:sent ? Math.round((sent.time - input.time) * 10) / 10 : null};
  });
  report.summary = { sent: sends.length, received: received.size, inputToSendMs: distribution(detail.map(row => row.senderMs)),
    sendToWireMs: distribution(detail.map(row => row.toWireMs)), wireToReceiveMs: distribution(transit),
    receiveHandlerMs: distribution([...received].map(([seq, arrival]) => inbound.has(seq) ? arrival.time - inbound.get(seq).time : NaN)),
    receiveToStartMs: distribution(detail.filter(row => row.type === "start").map(row => row.displayMs)),
    receiveToSettledStopMs: distribution(detail.filter(row => row.type === "stop").map(row => row.displayMs)),
    inputToStartMs: distribution(detail.filter(row => row.type === "start").map(row => row.totalMs)),
    inputToSettledStopMs: distribution(detail.filter(row => row.type === "stop").map(row => row.totalMs)),
    senderFrameMs: distribution(a.frames.slice(1).map((frame,index) => frame.time-a.frames[index].time)),
    receiverFrameMs: distribution(b.frames.slice(1).map((frame,index) => frame.time-b.frames[index].time)) };
  report.detail = detail;
  await writeFile(new URL(`latency-${label}-raw.json`, directory), JSON.stringify({sender:a,receiver:b}));
  assert.ok(detail.filter(row => row.type === "start").length >= 5, "measure at least five starts");
  assert.ok(detail.filter(row => row.type === "stop").length >= 5, "measure at least five stops");
  assert.ok(detail.every(row => Number.isFinite(row.displayMs)), "every measured pose must reach the displayed character");
  assert.equal(received.size, sends.length, "every sent movement packet must arrive in this isolated sample");
  assert.deepEqual(report.errors, []);
  report.ok = true;
} catch (error) {
  report.ok = false; report.error = error.stack; process.exitCode = 1;
} finally {
  let timer;
  await Promise.race([browser?.close(), new Promise(resolve => { timer = setTimeout(resolve, 10000); })]);
  clearTimeout(timer); server.kill("SIGKILL");
  await writeFile(new URL(`latency-${label}.json`, directory), JSON.stringify(report, null, 2));
}
console.log(JSON.stringify(report, null, 2));
process.exit(process.exitCode ?? 0);
