import { describe, expect, it } from '@jest/globals';
import { routinesForToday, trainingDayAt, trainingDayLabels } from './training-schedule';

describe('agenda semanal', () => {
  it('calcula o dia no fuso da consultoria na virada de meia-noite', () => {
    const at = new Date('2026-12-14T01:00:00Z');
    expect(trainingDayAt(at, 'America/Sao_Paulo')).toBe(7);
    expect(trainingDayAt(at, 'UTC')).toBe(1);
  });
  it('mantém múltiplas fichas no dia em ordem estável e omite fichas sem dias', () => {
    const rows = [
      { routineId: 'b', title: 'Treino B', days: [1], timezone: 'UTC' },
      { routineId: 'c', title: 'Treino C', days: [], timezone: 'UTC' },
      { routineId: 'a', title: 'Treino A', days: [1, 3], timezone: 'UTC' },
    ];
    expect(routinesForToday(rows, new Date('2026-12-14T12:00:00Z')).map(r => r.routineId)).toEqual(['a','b']);
    expect(trainingDayLabels([])).toBe('Sem dia marcado');
    expect(trainingDayLabels([7, 1])).toBe('Seg, Dom');
  });
});
