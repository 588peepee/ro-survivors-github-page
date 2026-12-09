// Central-plaza service NPCs repeated at the south gate. Each one opens the
// same panel as in Prontera and reads the same local save; the NPC itself is
// local map scenery like the captain, never a Presence participant.

// The city gate's four-cell passage is centred 4.5 collision cells west of
// the spawn.
export const TOWN_GATE_DX = -4.5;

// Like the fountain plaza, the NPCs stand in two mirrored arcs, here flanking
// the path from the gate: x is cells from the gate's centre line, y is cells
// from the spawn row (the gate is at -24). Each side keeps its Prontera
// company: captain, smith, jeweler, vendor and armory on the east; chronicle,
// petkeeper, stylist, presets and librarian on the west. The arcs start below
// the guard house and the trees beside the gate, leaving the gate path open;
// players arrive between them, as at the fountain. dir faces the path.
export const TOWN_PLAZA_LAYOUT = Object.freeze({
  chronicle: { x: -4, y: -15, dir: 7 },
  captain: { x: 4, y: -15, dir: 0 },
  petkeeper: { x: -9, y: -14, dir: 7 },
  smith: { x: 9, y: -14, dir: 1 },
  stylist: { x: -11, y: -9, dir: 6 },
  jeweler: { x: 11, y: -9, dir: 2 },
  presets: { x: -9, y: -4, dir: 5 },
  vendor: { x: 9, y: -4, dir: 3 },
  librarian: { x: -4, y: -1, dir: 5 },
  armory: { x: 4, y: -1, dir: 3 },
});
export const TOWN_SERVICE_LAYOUT = Object.freeze(Object.fromEntries(
  Object.entries(TOWN_PLAZA_LAYOUT).filter(([id]) => id !== "captain")));

export function townPlazaPosition(area, id) {
  const slot = TOWN_PLAZA_LAYOUT[id];
  if (!slot) return null;
  return area.nearest(area.spawn.x + area.cellSize * (TOWN_GATE_DX + slot.x), area.spawn.y + area.cellSize * slot.y);
}

// Players arrive on the gate path in the middle of the plaza, spread over a
// few cells so a crowd does not stack on one point.
export const TOWN_ARRIVAL = Object.freeze({ x: 0, y: -8, spreadX: 6, spreadY: 3 });
export function townArrivalPoint(area, random = Math.random) {
  const { x, y, spreadX, spreadY } = TOWN_ARRIVAL;
  return area.nearest(area.spawn.x + area.cellSize * (TOWN_GATE_DX + x + (random() - 0.5) * spreadX),
    area.spawn.y + area.cellSize * (y + (random() - 0.5) * spreadY));
}

export function townServicePosition(area, id) {
  return TOWN_SERVICE_LAYOUT[id] ? townPlazaPosition(area, id) : null;
}

export function mountTownServices({ lobby, area, services }) {
  let destroyed = false;
  const mounted = [];
  const stop = () => { lobby.keys.clear(); lobby.movePath = null; lobby.talkTo = null; lobby.closeMenu(); };
  for (const service of services ?? []) {
    const position = townServicePosition(area, service.id);
    if (!position || lobby.npcs.some(npc => npc.id === service.id)) continue;
    const talk = () => { if (!destroyed) { stop(); service.open(); } };
    lobby.addNpc(service.id, service.sheet, service.name, service.action,
      position.x - lobby.center.x, position.y - lobby.center.y, TOWN_SERVICE_LAYOUT[service.id].dir, talk);
    const npc = lobby.npcs.find(value => value.id === service.id);
    // addNpc skips a sprite sheet that failed to load; leave that service out.
    if (!npc) continue;
    const choose = event => {
      if (event.type === "keydown" && !["Enter", " "].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation(); lobby.moveTo(npc.x, npc.y);
    };
    npc.label.classList.add("town-service-name");
    npc.label.dataset.townService = service.id;
    npc.label.setAttribute("role", "button");
    npc.label.setAttribute("tabindex", "0");
    npc.label.setAttribute("aria-label", service.action);
    npc.label.addEventListener("click", choose);
    npc.label.addEventListener("keydown", choose);
    mounted.push({ service, npc, choose });
  }
  function refresh() {
    if (destroyed) return;
    for (const { service } of mounted) if (service.alert) lobby.setNpcAlert(service.id, !!service.alert());
  }
  refresh();
  return {
    ids: mounted.map(({ service }) => service.id),
    refresh,
    destroy() {
      destroyed = true;
      for (const { npc, choose } of mounted) {
        npc.label.removeEventListener("click", choose);
        npc.label.removeEventListener("keydown", choose);
      }
    },
  };
}
