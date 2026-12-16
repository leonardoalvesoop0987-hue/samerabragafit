import { describe, expect, it } from '@jest/globals';
import { emptyIntake, intakeToValues, validateIntake } from './intake-model';

describe('ficha inicial', () => {
  it('aceita campos vazios e peso com vírgula ou ponto', () => {
    expect(validateIntake(emptyIntake()).valid).toBe(true);
    for (const weight of ['62,35', '62.35']) {
      const result = validateIntake({ ...emptyIntake(), weight_kg: weight, height_cm: '168' });
      expect(result.valid).toBe(true);
      expect(result.payload.weight_kg).toBe(62.35);
      expect(result.payload.height_cm).toBe(168);
      expect(result.payload.age_years).toBeNull();
    }
  });
  it('recusa formatos inválidos, valores fora dos limites e opções desconhecidas', () => {
    const result = validateIntake({ ...emptyIntake(), weight_kg: '-1', height_cm: '1,7', age_years: '15',
      days_per_week: '8', minutes_per_session: 'texto', goal: 'invalid', equipment: ['invalid'] });
    expect(result.valid).toBe(false);
    expect(Object.keys(result.errors)).toEqual(expect.arrayContaining([
      'weight_kg', 'height_cm', 'age_years', 'days_per_week', 'minutes_per_session', 'goal', 'equipment',
    ]));
  });
  it('formata o peso salvo e remove detalhes quando o objetivo muda', () => {
    const values = intakeToValues({ student_id: 's', workspace_id: 'w', weight_kg: 70.25, height_cm: null,
      age_years: null, age_recorded_at: null, goal: 'strength', goal_detail: null, experience: null,
      days_per_week: null, minutes_per_session: null, location: null, equipment: [], preferences: null,
      version: 1, updated_at: '2026-12-15' });
    expect(values.weight_kg).toBe('70,25');
    expect(validateIntake({ ...values, goal_detail: 'texto anterior' }).payload.goal_detail).toBeNull();
  });
});
