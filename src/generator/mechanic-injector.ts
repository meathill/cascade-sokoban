import type { LevelDraft } from './spatial-carver.ts';

function carveColumn(
  draft: LevelDraft,
  x: number,
  fromY: number,
  toY: number,
): void {
  for (let y = fromY; y <= toY; y += 1) draft.carve(x, y, 'FLOOR');
}

export function placeGateSqueeze(draft: LevelDraft, id: string): void {
  draft.ensureSpace(3, 4);
  const x = draft.px;
  const y = draft.py;
  draft.carve(x, y + 1, 'FLOOR');
  draft.carve(x, y + 2, 'FLOOR');
  draft.carve(x + 2, y + 1, 'FLOOR');
  draft.addCrate({ id, type: 'RESOURCE', x: x + 2, y: y + 1, drops: [] });
  draft.addMechanism({
    id: draft.mechanismId('gate'),
    trigger: { type: 'HOLD_BUTTON', x, y: y + 1 },
    actuator: { type: 'GATE', x: x + 2, y: y + 1 },
  });
  draft.walk('DOWN');
  draft.walk('DOWN');
  draft.recordDestruction(id, true);
}

export function placePiston(
  draft: LevelDraft,
  id: string,
  isLast: boolean,
): void {
  draft.ensureSpace(isLast ? 2 : 3, 6);
  const x = draft.px;
  const y = draft.py;
  draft.carve(x, y + 1, 'FLOOR');
  if (!isLast) draft.carve(x, y + 2, 'FLOOR');
  draft.carve(x + 3, y + 1, 'FLOOR');
  draft.carve(x + 4, y + 1, 'TARGET_CRUSH');
  draft.addCrate({ id, type: 'RESOURCE', x: x + 3, y: y + 1, drops: [] });
  draft.addMechanism({
    id: draft.mechanismId('piston'),
    trigger: { type: 'ONCE_PLATE', x, y: y + 1 },
    actuator: { type: 'PISTON', x: x + 3, y: y + 1, pushDirection: 'RIGHT' },
  });
  draft.walk('DOWN');
  draft.recordDestruction(id, true);
  if (!isLast) draft.walk('DOWN');
}

export function placeCrusher(
  draft: LevelDraft,
  id: string,
  isLast: boolean,
): void {
  draft.ensureSpace(isLast ? 2 : 3, 5);
  const x = draft.px;
  const y = draft.py;
  draft.carve(x, y + 1, 'FLOOR');
  if (!isLast) draft.carve(x, y + 2, 'FLOOR');
  draft.carve(x + 3, y + 1, 'FLOOR');
  draft.addCrate({ id, type: 'RESOURCE', x: x + 3, y: y + 1, drops: [] });
  draft.addMechanism({
    id: draft.mechanismId('crusher'),
    trigger: { type: 'ONCE_PLATE', x, y: y + 1 },
    actuator: { type: 'REMOTE_CRUSHER', x: x + 3, y: y + 1 },
  });
  draft.walk('DOWN');
  draft.recordDestruction(id, true);
  if (!isLast) draft.walk('DOWN');
}

/**
 * 深度 2：踩板推动石箱压住开关，下一步才震碎资源箱。
 * 深度 3：中间再串一只活塞，所以要多等一步。扫描发生在执行器之前，上升沿会晚一拍。
 */
export function placeChain(
  draft: LevelDraft,
  id: string,
  depth: number,
  isLast: boolean,
): void {
  const layers = depth >= 3 ? 3 : 2;
  const exitRow = isLast ? 0 : layers === 3 ? 3 : 1;
  draft.ensureSpace(2 + exitRow, 8);
  const x = draft.px;
  const y = draft.py;
  carveColumn(draft, x, y + 1, y + 1 + exitRow);
  draft.carve(x + 3, y + 1, 'FLOOR');
  draft.carve(x + 4, y + 1, 'FLOOR');
  draft.addCrate({
    id: `stone-${id}-a`,
    type: 'STONE',
    x: x + 3,
    y: y + 1,
    drops: [],
  });
  draft.addMechanism({
    id: draft.mechanismId('piston'),
    trigger: { type: 'ONCE_PLATE', x, y: y + 1 },
    actuator: { type: 'PISTON', x: x + 3, y: y + 1, pushDirection: 'RIGHT' },
  });

  const crateY = layers === 3 ? y + 3 : y + 1;
  if (layers === 3) {
    draft.carve(x + 3, crateY, 'FLOOR');
    draft.carve(x + 4, crateY, 'FLOOR');
    draft.addCrate({
      id: `stone-${id}-b`,
      type: 'STONE',
      x: x + 3,
      y: crateY,
      drops: [],
    });
    draft.addMechanism({
      id: draft.mechanismId('piston'),
      trigger: { type: 'HOLD_BUTTON', x: x + 4, y: y + 1 },
      actuator: { type: 'PISTON', x: x + 3, y: crateY, pushDirection: 'RIGHT' },
    });
  }
  draft.carve(x + 6, crateY, 'FLOOR');
  draft.addCrate({ id, type: 'RESOURCE', x: x + 6, y: crateY, drops: [] });
  draft.addMechanism({
    id: draft.mechanismId('crusher'),
    trigger: { type: 'HOLD_BUTTON', x: x + 4, y: crateY },
    actuator: { type: 'REMOTE_CRUSHER', x: x + 6, y: crateY },
  });

  draft.walk('DOWN');
  draft.wait();
  if (layers === 3) draft.wait();
  draft.recordDestruction(id, true);
  for (let step = 0; step < exitRow; step += 1) draft.walk('DOWN');
}
