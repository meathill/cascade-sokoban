import type { GameState, MechanismLink } from '../src/types/game.ts';

export interface ViewBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function viewBox(state: GameState): ViewBox {
  let minX = state.width;
  let minY = state.height;
  let maxX = 0;
  let maxY = 0;
  let found = false;
  function mark(x: number, y: number): void {
    if (x < 0 || y < 0 || x >= state.width || y >= state.height) return;
    found = true;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  for (let y = 0; y < state.height; y += 1) {
    for (let x = 0; x < state.width; x += 1) {
      const tile = state.grid[y][x];
      if (tile !== 'WALL' && tile !== 'VOID') mark(x, y);
    }
  }
  mark(state.player.x, state.player.y);
  for (const crate of state.crates) mark(crate.x, crate.y);
  for (const mechanism of state.mechanisms) {
    mark(mechanism.trigger.x, mechanism.trigger.y);
    mark(mechanism.actuator.x, mechanism.actuator.y);
  }
  if (!found) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  return {
    x0: Math.max(0, minX - 1),
    y0: Math.max(0, minY - 1),
    x1: Math.min(state.width - 1, maxX + 1),
    y1: Math.min(state.height - 1, maxY + 1),
  };
}

function mechanismsAt(state: GameState, x: number, y: number): MechanismLink[] {
  return state.mechanisms.filter((mechanism) => {
    const onTrigger = mechanism.trigger.x === x && mechanism.trigger.y === y;
    const onActuator = mechanism.actuator.x === x && mechanism.actuator.y === y;
    return onTrigger || onActuator;
  });
}

export function renderBoard(host: HTMLElement, state: GameState): void {
  const box = viewBox(state);
  host.replaceChildren();
  host.style.gridTemplateColumns = `repeat(${box.x1 - box.x0 + 1}, 40px)`;
  for (let y = box.y0; y <= box.y1; y += 1) {
    for (let x = box.x0; x <= box.x1; x += 1) {
      host.append(renderCell(state, x, y));
    }
  }
}

function renderCell(state: GameState, x: number, y: number): HTMLElement {
  const tile = state.grid[y][x] ?? 'VOID';
  const cell = document.createElement('div');
  cell.className = `cell tile-${tile.toLowerCase()}`;
  const here = mechanismsAt(state, x, y);

  const gate = here.find((mechanism) => mechanism.actuator.type === 'GATE');
  if (gate && gate.actuator.x === x && gate.actuator.y === y) {
    cell.classList.add(
      state.mechanismActive[gate.id] ? 'gate-open' : 'gate-closed',
    );
  }
  for (const mechanism of here) {
    if (mechanism.trigger.x !== x || mechanism.trigger.y !== y) continue;
    const plate = document.createElement('span');
    const kind = mechanism.trigger.type === 'HOLD_BUTTON' ? 'hold' : 'once';
    plate.className = `plate ${kind}`;
    if (state.mechanismActive[mechanism.id]) plate.classList.add('on');
    cell.append(plate);
  }
  const piston = here.find(
    (mechanism) =>
      mechanism.actuator.type === 'PISTON' &&
      mechanism.actuator.x === x &&
      mechanism.actuator.y === y,
  );
  if (piston) {
    const mark = document.createElement('span');
    mark.className = `piston face-${(piston.actuator.pushDirection ?? 'RIGHT').toLowerCase()}`;
    cell.append(mark);
  }
  const crusher = here.find(
    (mechanism) =>
      mechanism.actuator.type === 'REMOTE_CRUSHER' &&
      mechanism.actuator.x === x &&
      mechanism.actuator.y === y,
  );
  if (crusher) {
    const mark = document.createElement('span');
    mark.className = 'crusher';
    cell.append(mark);
  }

  const crate = state.crates.find((item) => item.x === x && item.y === y);
  if (crate) {
    const mark = document.createElement('span');
    mark.className = `piece crate-${crate.type.toLowerCase()}`;
    mark.textContent =
      crate.type === 'STONE' ? '石' : crate.type === 'BONUS' ? '奖' : '箱';
    cell.append(mark);
  }
  if (state.player.x === x && state.player.y === y) {
    const player = document.createElement('span');
    player.className = `piece player face-${state.player.facing.toLowerCase()}`;
    cell.append(player);
  }
  return cell;
}
