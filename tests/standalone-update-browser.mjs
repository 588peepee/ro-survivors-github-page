import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { updateControllerSource } from "./helpers/update-controller.mjs";

const results = new URL("../test-results/updates/", import.meta.url);
await mkdir(results, { recursive: true });
const source = await updateControllerSource();
let version = 1, browser;
const report = { errors: [] };
const controller = `
const NC=false,y4=false;let W=null,ce={};window.notices=[];
const d=value=>value;
function qe(title,text,choices){
  window.notices.push({title,text});
  const dialog=document.querySelector('#npc-dialog');
  dialog.querySelector('h2').textContent=title;
  dialog.querySelector('p').textContent=text;
  const actions=dialog.querySelector('nav');actions.replaceChildren();
  for(const choice of choices){const button=document.createElement('button');button.textContent=choice.label;button.onclick=()=>{dialog.classList.add('hidden');choice.run?.();};actions.append(button);}
  dialog.classList.remove('hidden');
}
${source}
window.setScene=scene=>{W=scene==='battle'?{}:null;ce=scene==='town'?{}:null;};
window.workerVersion=kind=>new Promise(resolve=>{
  const worker=kind==='waiting'?window.registration.waiting:navigator.serviceWorker.controller;
  if(!worker){resolve(null);return;}
  const channel=new MessageChannel();
  const timer=setTimeout(()=>{channel.port1.close();resolve(null);},500);
  channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();resolve(event.data);};
  worker.postMessage('version',[channel.port2]);
});
window.updateReady=__pwa.register().then(registration=>window.registration=registration);
`;
const server = createServer((request, response) => {
  response.setHeader("Cache-Control", "no-store");
  if (request.url === "/sw.js") {
    response.setHeader("Content-Type", "text/javascript; charset=utf-8");
    response.end(`const version=${version};self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));self.addEventListener('message',event=>{if(event.data==='skip-waiting')self.skipWaiting();if(event.data==='version')event.ports[0].postMessage(version);});`);
  } else if (request.url === "/controller.js") {
    response.setHeader("Content-Type", "text/javascript; charset=utf-8"); response.end(controller);
  } else {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end('<!doctype html><html><head><style>.hidden{display:none}</style></head><body><div id="npc-dialog" class="hidden"><h2></h2><p></p><nav></nav></div><script src="controller.js"></script></body></html>');
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
async function currentVersion(page) {
  return page.evaluate(() => window.workerVersion("controller"));
}
try {
  const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true });
  const page = await browser.newPage();
  let navigations = 0;
  page.on("framenavigated", frame => { if (frame === page.mainFrame()) navigations++; });
  page.on("pageerror", error => report.errors.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  assert.equal(await currentVersion(page), 1);
  version = 2;
  await page.evaluate(() => window.registration.update());
  await page.locator("#npc-dialog:not(.hidden)").waitFor();
  assert.equal(await page.locator("#npc-dialog h2").textContent(), "Versión nueva");
  assert.equal(await currentVersion(page), 1, "the town must retain its active version until the user confirms");
  assert.equal(navigations, 1, "a ready update must not reload a connected town");
  report.townNotifiedWithoutReload = true;
  await page.getByRole("button", { name: "Más tarde" }).click();
  await page.evaluate(() => window.setScene("battle"));
  version = 3;
  await page.evaluate(() => window.registration.update());
  await page.waitForFunction(() => window.workerVersion("waiting").then(value => value === 3));
  assert.equal(await page.locator("#npc-dialog").isVisible(), false);
  assert.equal(await currentVersion(page), 1);
  await page.evaluate(() => window.setScene("town"));
  await page.locator("#npc-dialog:not(.hidden)").waitFor({ timeout: 10000 });
  assert.equal(await page.evaluate(() => window.notices.length), 2);
  report.battleDeferredUntilTown = true;
  await page.getByRole("button", { name: "Más tarde" }).click();
  await page.evaluate(() => window.setScene("title"));
  version = 4;
  const navigation = page.waitForNavigation();
  await page.evaluate(() => window.registration.update());
  await navigation;
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  assert.equal(await currentVersion(page), 4);
  report.quietTitleActivates = true;
  assert.deepEqual(report.errors, []);
  report.ok = true;
} catch (error) {
  report.ok = false; report.error = error.stack; process.exitCode = 1;
} finally {
  let timer;
  await Promise.race([browser?.close(), new Promise(resolve => { timer = setTimeout(resolve, 10000); })]);
  clearTimeout(timer); server.closeAllConnections(); server.close();
  await writeFile(new URL("report.json", results), JSON.stringify(report, null, 2));
}
process.stdout.write(JSON.stringify(report, null, 2) + "\n", () => process.exit(process.exitCode ?? 0));
