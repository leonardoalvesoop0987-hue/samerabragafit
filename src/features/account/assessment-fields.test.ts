import { describe, expect, it } from '@jest/globals';

import { normalizeAssessmentTemplateName, prepareAssessmentFields } from './assessment-fields';

describe('assessment template fields', () => {
  it('creates unique server-compatible identifiers from editable labels', () => {
    expect(prepareAssessmentFields([
      { id: '1', label: 'Medidas e observações', required: true },
      { id: '2', label: 'Medidas e observações', required: false },
    ])).toEqual([
      { key: 'q_medidas_e_observacoes', label: 'Medidas e observações', required: true },
      { key: 'q_medidas_e_observacoes_2', label: 'Medidas e observações', required: false },
    ]);
  });

  it('enforces the field count and label contract', () => {
    expect(() => prepareAssessmentFields([])).toThrow('1 a 12');
    expect(() => prepareAssessmentFields([{ id: '1', label: ' ', required: true }])).toThrow('1 a 100');
    expect(() => prepareAssessmentFields(Array.from({ length: 13 }, (_, index) => ({ id: String(index), label: 'Campo', required: false })))).toThrow('1 a 12');
  });

  it('trims template names and enforces the server limit', () => {
    expect(normalizeAssessmentTemplateName('  Avaliação inicial  ')).toBe('Avaliação inicial');
    expect(() => normalizeAssessmentTemplateName('  ')).toThrow('1 a 120');
    expect(() => normalizeAssessmentTemplateName('a'.repeat(121))).toThrow('1 a 120');
  });
});
