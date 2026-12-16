export const goals = [
  ['strength', 'Força'], ['mass', 'Ganho de massa'], ['conditioning', 'Condicionamento'],
  ['mobility', 'Mobilidade'], ['return', 'Retomar atividade'], ['other', 'Outro'],
] as const;
export const experiences = [['beginner', 'Iniciante'], ['intermediate', 'Intermediária'], ['advanced', 'Avançada']] as const;
export const locations = [['home', 'Casa'], ['gym', 'Academia'], ['other', 'Outro']] as const;
export const equipmentOptions = [
  ['bodyweight', 'Peso corporal'], ['dumbbells', 'Halteres'], ['barbell', 'Barras e anilhas'],
  ['machines', 'Máquinas'], ['bands', 'Elásticos'], ['kettlebell', 'Kettlebell'], ['cardio', 'Aparelhos de cardio'], ['other', 'Outros'],
] as const;

export type IntakeValues = {
  weight_kg: string; height_cm: string; age_years: string; goal: string; goal_detail: string;
  experience: string; days_per_week: string; minutes_per_session: string; location: string;
  equipment: string[]; preferences: string;
};
export type IntakeRow = {
  student_id: string; workspace_id: string; weight_kg: number | null; height_cm: number | null;
  age_years: number | null; age_recorded_at: string | null; goal: string | null; goal_detail: string | null;
  experience: string | null; days_per_week: number | null; minutes_per_session: number | null;
  location: string | null; equipment: string[]; preferences: string | null; version: number; updated_at: string;
};
export const emptyIntake = (): IntakeValues => ({
  weight_kg: '', height_cm: '', age_years: '', goal: '', goal_detail: '', experience: '',
  days_per_week: '', minutes_per_session: '', location: '', equipment: [], preferences: '',
});
export function intakeToValues(row: IntakeRow | null): IntakeValues {
  if (!row) return emptyIntake();
  const number = (value: number | null) => value == null ? '' : String(value).replace('.', ',');
  return {
    weight_kg: number(row.weight_kg), height_cm: number(row.height_cm), age_years: number(row.age_years),
    goal: row.goal ?? '', goal_detail: row.goal_detail ?? '', experience: row.experience ?? '',
    days_per_week: number(row.days_per_week), minutes_per_session: number(row.minutes_per_session),
    location: row.location ?? '', equipment: row.equipment ?? [], preferences: row.preferences ?? '',
  };
}
export function validateIntake(values: IntakeValues) {
  const errors: Partial<Record<keyof IntakeValues, string>> = {};
  const number = (key: 'weight_kg' | 'height_cm' | 'age_years' | 'days_per_week' | 'minutes_per_session', min: number, max: number, unit: string, decimal = false) => {
    const raw = values[key].trim();
    if (!raw) return null;
    const pattern = decimal ? /^\d+(?:[.,]\d{1,2})?$/ : /^\d+$/;
    const value = Number(raw.replace(',', '.'));
    if (!pattern.test(raw) || !Number.isFinite(value) || value < min || value > max) {
      errors[key] = `Informe ${unit} entre ${min} e ${max}${decimal ? ', com até duas casas decimais' : ', em número inteiro'}.`;
      return null;
    }
    return value;
  };
  const choice = (key: 'goal' | 'experience' | 'location', options: readonly (readonly [string, string])[]) => {
    if (values[key] && !options.some(([id]) => id === values[key])) errors[key] = 'Escolha uma opção da lista.';
    return values[key] || null;
  };
  if (values.goal_detail.length > 160) errors.goal_detail = 'Use até 160 caracteres.';
  if (values.preferences.length > 240) errors.preferences = 'Use até 240 caracteres.';
  if (values.equipment.length > 8 || values.equipment.some((id) => !equipmentOptions.some(([key]) => key === id))) errors.equipment = 'Escolha equipamentos da lista.';
  const payload = {
    weight_kg: number('weight_kg', 1, 500, 'o peso em kg', true),
    height_cm: number('height_cm', 50, 260, 'a altura em cm'),
    age_years: number('age_years', 18, 120, 'a idade em anos para maiores de 18 anos'),
    goal: choice('goal', goals), goal_detail: values.goal === 'other' ? values.goal_detail.trim() || null : null,
    experience: choice('experience', experiences), days_per_week: number('days_per_week', 1, 7, 'os dias por semana'),
    minutes_per_session: number('minutes_per_session', 5, 360, 'os minutos por treino'),
    location: choice('location', locations), equipment: [...new Set(values.equipment)],
    preferences: values.preferences.trim() || null,
  };
  return { errors, payload, valid: Object.keys(errors).length === 0 };
}
export function optionLabel(options: readonly (readonly [string, string])[], value: string | null) {
  return options.find(([id]) => id === value)?.[1] ?? '';
}
