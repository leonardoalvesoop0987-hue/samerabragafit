export type AssessmentField = { key: string; label: string; required: boolean };
export type AssessmentDraftField = { id: string; label: string; required: boolean };

export function normalizeAssessmentTemplateName(value: string) {
  const name = value.trim();
  if (name.length < 1 || name.length > 120) throw new Error('O nome do modelo precisa ter de 1 a 120 caracteres.');
  return name;
}

function fieldKey(label: string, index: number, used: Set<string>) {
  const slug = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
  const base = `q_${slug || index + 1}`;
  let key = base;
  let suffix = 2;
  while (used.has(key)) {
    const ending = `_${suffix}`;
    key = `${base.slice(0, 40 - ending.length)}${ending}`;
    suffix += 1;
  }
  return key;
}

export function prepareAssessmentFields(fields: AssessmentDraftField[]): AssessmentField[] {
  if (fields.length < 1 || fields.length > 12) throw new Error('O modelo precisa ter de 1 a 12 campos.');
  const used = new Set<string>();
  return fields.map((field, index) => {
    const label = field.label.trim();
    if (label.length < 1 || label.length > 100) throw new Error('Cada pergunta precisa ter de 1 a 100 caracteres.');
    const key = fieldKey(label, index, used);
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(key) || used.has(key)) throw new Error('O identificador de uma pergunta não é válido.');
    used.add(key);
    return { key, label, required: field.required };
  });
}
