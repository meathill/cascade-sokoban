import type { CommandType } from '../src/types/game.ts';

export const COMMAND_LABEL: Record<CommandType, string> = {
  UP: '上',
  DOWN: '下',
  LEFT: '左',
  RIGHT: '右',
  WAIT: '等',
  DASH: '冲',
  LOOP_2: '环',
};

export function commandLabel(command: CommandType): string {
  return COMMAND_LABEL[command];
}
