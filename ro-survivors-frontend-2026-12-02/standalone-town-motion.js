import { sampleMotion } from "./standalone-town-protocol.js";

const PLAYBACK_DELAY = 100;
const CORRECTION_TIME = 0.12;

// Sender clocks have arbitrary offsets. Map their relative timestamps onto a
// local monotonic timeline, then blend corrections instead of replacing x/y.
export function createRemoteMotion(initial, area, receivedAt = performance.now()) {
  let originAt = initial.at, originNow = receivedAt;
  let packets = [{ motion: initial, start: receivedAt }];
  let newestSeq = initial.seq, lastRender = receivedAt - PLAYBACK_DELAY;
  let x = initial.x, y = initial.y;
  return {
    receive(motion, now = performance.now()) {
      if (motion.seq <= newestSeq) return false;
      newestSeq = motion.seq;
      let start = originNow + motion.at - originAt;
      // An actual clock adjustment or a long interruption starts a new time
      // mapping, while retaining the rendered position for smooth recovery.
      if (Math.abs(start - now) > 2000) {
        originAt = motion.at; originNow = now; start = now; packets = [];
      }
      start = Math.max(start, packets.at(-1)?.start ?? start);
      packets.push({ motion, start });
      if (packets.length > 32) packets.shift();
      return true;
    },
    step(now = performance.now(), elapsed = 1 / 60) {
      const dt = Math.max(0, Math.min(0.05, elapsed));
      const time = now - PLAYBACK_DELAY;
      while (packets.length > 1 && packets[1].start <= time) packets.shift();
      const active = packets[0];
      const target = sampleMotion(active.motion, (time - active.start) / 1000, area);
      const before = sampleMotion(active.motion, (Math.max(lastRender, time - dt * 1000) - active.start) / 1000, area);
      let dx = target.x - before.x, dy = target.y - before.y;
      const ex = target.x - (x + dx), ey = target.y - (y + dy), error = Math.hypot(ex, ey);
      const correction = Math.min(error * (1 - Math.exp(-dt / CORRECTION_TIME)), area.speed * dt * 0.5);
      if (error > 0) { dx += ex / error * correction; dy += ey / error * correction; }
      const distance = Math.hypot(dx, dy), limit = area.speed * dt * 1.5;
      if (distance > limit) { dx *= limit / distance; dy *= limit / distance; }
      const oldX = x, oldY = y;
      // Resolve short steps so a correction cannot tunnel across collision cells.
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (area.cellSize * 0.25)));
      for (let index = 0; index < steps; index++) ({ x, y } = area.resolve(x, y, x + dx / steps, y + dy / steps));
      lastRender = time;
      return { x, y, dx: x - oldX, dy: y - oldY, facing: active.motion.f };
    },
  };
}
