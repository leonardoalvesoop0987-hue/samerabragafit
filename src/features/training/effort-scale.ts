export const effortLabels = [
  'Muito leve',
  'Leve',
  'Leve a moderado',
  'Moderado',
  'Moderado a intenso',
  'Intenso',
  'Muito intenso',
  'Máximo',
] as const;

export type EffortLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export function effortLabel(level: number): string | undefined {
  if (!Number.isInteger(level) || level < 1 || level > effortLabels.length) return undefined;
  return effortLabels[level - 1];
}
