import type { CommandType } from '../src/types/game.ts';

export const COMMAND_LABEL: Record<CommandType, string> = {
  UP: '上',
  DOWN: '下',
  LEFT: '左',
  RIGHT: '右',
  WAIT: '等',
  DASH: '冲',
  LOOP_2: '环',
  POWER: '力',
};

export const COMMAND_NAME: Record<CommandType, string> = {
  UP: '向上',
  DOWN: '向下',
  LEFT: '向左',
  RIGHT: '向右',
  WAIT: '原地等待',
  DASH: '冲刺',
  LOOP_2: '二重循环',
  POWER: '大力',
};

export function commandLabel(command: CommandType): string {
  return COMMAND_LABEL[command];
}

export function commandName(command: CommandType): string {
  return COMMAND_NAME[command];
}
