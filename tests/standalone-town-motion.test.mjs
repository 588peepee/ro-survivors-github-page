import test from "node:test";
import assert from "node:assert/strict";
import { createRemoteMotion } from "../ro-survivors-frontend-2026-12-02/standalone-town-motion.js";
import { createTownArea } from "../ro-survivors-frontend-2026-12-02/standalone-town-protocol.js";

const area = createTownArea({ w: 100, h: 60, mask: new Uint8Array(6000).fill(1) }, 10,
  { x0: 1, y0: 1, x1: 99, y1: 59 }, { x: 20, y: 20 });
const pose = (type, x, y, seq, at, more = {}) => ({ type, x, y, seq, at, f: 192, ...more });

function jitteredWalk(clockOffset) {
  const actor = createRemoteMotion(pose("stop", 200, 200, 0, clockOffset), area, 0);
  const packets = [
    [180, pose("velocity", 200, 200, 1, clockOffset + 100, { vx: 90, vy: 0 })],
    [1020, pose("velocity", 272, 200, 2, clockOffset + 900, { vx: 90, vy: 0 })],
    [1390, pose("velocity", 299, 200, 3, clockOffset + 1200, { vx: 0, vy: 90 })],
    [1820, pose("stop", 299, 236, 4, clockOffset + 1600)],
  ];
  const frames = [];
  for (let frame = 0; frame <= 210; frame++) {
    const now = frame * 1000 / 60;
    while (packets.length && packets[0][0] <= now) { const [received, packet] = packets.shift(); actor.receive(packet, received); }
    const value = actor.step(now, 1 / 60);
    assert.ok(area.contains(value.x, value.y));
    assert.ok(Math.hypot(value.dx, value.dy) <= area.speed * 1.5 / 60 + 1e-8, "a new packet must not teleport the rendered avatar");
    frames.push(value);
  }
  return frames;
}

test("clock skew and jittered start, turn and stop packets produce the same continuous walk", () => {
  const behind = jitteredWalk(-60000), ahead = jitteredWalk(3600000);
  assert.deepEqual(behind, ahead, "absolute sender wall-clock offset must not alter playback");
  const last = behind.at(-1);
  assert.ok(Math.hypot(last.x - 299, last.y - 236) < 0.1, "a stopped player settles at its actual endpoint");
  for (let frame = 1; frame < 70; frame++) assert.ok(behind[frame].x >= behind[frame - 1].x, "steady walking must not rubber-band backwards");
});

test("out-of-order packets and an in-session wall-clock adjustment cannot cause a large step", () => {
  const actor = createRemoteMotion(pose("velocity", 200, 200, 1, 10000, { vx: 90, vy: 0 }), area, 0);
  let value;
  for (let frame = 0; frame < 60; frame++) value = actor.step(frame * 1000 / 60, 1 / 60);
  assert.equal(actor.receive(pose("stop", 100, 100, 0, 9000), 1000), false);
  actor.receive(pose("stop", value.x, value.y, 2, 71000), 1000);
  for (let frame = 60; frame < 90; frame++) {
    value = actor.step(frame * 1000 / 60, 1 / 60);
    assert.ok(Math.hypot(value.dx, value.dy) <= area.speed * 1.5 / 60 + 1e-8);
  }
});

test("smoothed path following and corrections stay inside the collision map around a corner", () => {
  const mask = new Uint8Array(80 * 40).fill(1);
  for (let y = 0; y < 40; y++) if (y !== 20) mask[y * 80 + 30] = 0;
  const corner = createTownArea({ w: 80, h: 40, mask }, 10, { x0: 1, y0: 1, x1: 79, y1: 39 }, { x: 25, y: 16 });
  const points = [{ x: 295, y: 165 }, { x: 295, y: 205 }, { x: 345, y: 205 }, { x: 345, y: 265 }];
  const actor = createRemoteMotion(pose("path", 255, 165, 1, -50000, { points }), corner, 0);
  let value;
  for (let frame = 0; frame < 300; frame++) {
    value = actor.step(frame * 1000 / 60, 1 / 60);
    assert.ok(corner.contains(value.x, value.y), "rendering corrections may not cross a wall or closed range");
  }
  assert.ok(Math.hypot(value.x - 345, value.y - 265) < 0.1);
});
