import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, radius, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { ProtectedArea } from '@/features/auth/protected-area';
import { getSupabaseClient } from '@/lib/supabase';
import { emptyIntake, equipmentOptions, experiences, goals, intakeToValues, locations, validateIntake, type IntakeValues } from './intake-model';
import { loadMyIntake, saveMyIntake } from './intake-service';

function IntakeForm({ preview }: { preview?: 'empty' | 'filled' | 'error' }) {
  const { session } = useAuth();
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const { width } = useWindowDimensions();
  const sideBySide = width >= 420;
  const [values, setValues] = useState<IntakeValues>(emptyIntake);
  const [version, setVersion] = useState<number | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof IntakeValues, string>>>({});
  const [message, setMessage] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [conflict, setConflict] = useState(false);
  const inputs = useRef<Partial<Record<keyof IntakeValues, ComponentRef<typeof TextInput> | null>>>({});

  async function reload() {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) return;
    setLoading(true); setMessage(''); setConflict(false); setErrors({});
    try {
      const result = await loadMyIntake(client, session.user.id);
      setValues(intakeToValues(result.row)); setVersion(result.row?.version ?? null); setEnabled(result.enabled);
      setAdultConfirmed(Boolean(result.row));
    } catch { setMessage('Não foi possível carregar sua ficha. Confira a conexão e tente novamente.'); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    if (preview) {
      setEnabled(true); setLoading(false);
      setAdultConfirmed(preview !== 'empty');
      setValues(preview === 'empty' ? emptyIntake() : {
        ...emptyIntake(), weight_kg: preview === 'error' ? '-2' : '68,5', height_cm: '165', age_years: '29',
        goal: 'strength', experience: 'beginner', days_per_week: '3', minutes_per_session: '45',
        location: 'gym', equipment: ['dumbbells', 'machines'], preferences: 'Prefiro treinar pela manhã.',
      });
      if (preview === 'error') setErrors({ weight_kg: 'Informe o peso em kg entre 1 e 500, com até duas casas decimais.' });
      return;
    }
    void reload();
    // This screen is keyed by the signed-in account.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, preview]);

  function change<K extends keyof IntakeValues>(key: K, value: IntakeValues[K]) {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  }
  function finish() {
    if (preview) router.replace('/');
    else router.replace(onboarding === '1' ? '/(student)/training' : '/(student)/profile');
  }

  async function save(remove = false) {
    const client = getSupabaseClient();
    if (busy) return;
    const result = validateIntake(values);
    if (!remove && !result.valid) {
      setErrors(result.errors);
      const first = Object.keys(result.errors)[0] as keyof IntakeValues;
      inputs.current[first]?.focus();
      setMessage('Confira os campos indicados.');
      return;
    }
    if (!remove && !Object.values(result.payload).some((value) => Array.isArray(value) ? value.length : value != null)) {
      setMessage('Preencha algum campo ou siga para seus treinos. Para apagar uma ficha salva, use Limpar ficha.');
      return;
    }
    if (!remove && !adultConfirmed) { setMessage('Esta ficha está disponível para pessoas com 18 anos ou mais. Confirme sua idade antes de salvar.'); return; }
    if (preview) {
      setVersion(remove ? null : 1);
      if (remove) { setValues(emptyIntake()); setConfirmRemove(false); setAdultConfirmed(false); }
      setMessage(remove ? 'Ficha limpa no exemplo.' : 'Ficha salva no exemplo.');
      return;
    }
    if (!client) return;
    setBusy(true); setMessage(''); setConflict(false);
    try {
      const row = await saveMyIntake(client, remove ? null : result.payload, version, remove);
      setVersion(row?.version ?? null);
      if (remove) { setValues(emptyIntake()); setConfirmRemove(false); }
      setMessage(remove ? 'Ficha limpa. Sua conta continua ativa.' : 'Ficha salva.');
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === '40001') {
        setConflict(true); setMessage('A ficha mudou em outra sessão. Recarregue para conferir a versão atual antes de salvar.');
      } else setMessage('Não foi possível salvar. Suas respostas continuam nesta tela para uma nova tentativa.');
    } finally { setBusy(false); }
  }

  function field(key: 'weight_kg' | 'height_cm' | 'age_years' | 'days_per_week' | 'minutes_per_session' | 'goal_detail' | 'preferences', label: string, numeric = false) {
    const paired = ['weight_kg', 'height_cm', 'days_per_week', 'minutes_per_session'].includes(key);
    return <View style={[styles.field, paired && sideBySide && styles.half]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput ref={(input) => { inputs.current[key] = input; }} accessibilityLabel={label}
        value={values[key]} onChangeText={(value) => change(key, value)}
        keyboardType={numeric ? 'decimal-pad' : 'default'} maxLength={key === 'preferences' ? 240 : key === 'goal_detail' ? 160 : 12}
        multiline={key === 'preferences'} style={[styles.input, key === 'preferences' && styles.multiline, errors[key] && styles.invalid]} />
      {errors[key] ? <Text accessibilityRole="alert" style={styles.error}>{errors[key]}</Text> : null}
    </View>;
  }
  function choices(key: 'goal' | 'experience' | 'location', label: string, options: readonly (readonly [string, string])[]) {
    return <View style={styles.field}><Text style={styles.label}>{label}</Text><View style={styles.chips}>
      {[['', 'Em branco'] as const, ...options].map(([id, title]) => <Pressable key={id} accessibilityRole="button"
        accessibilityState={{ selected: values[key] === id }} onPress={() => change(key, id)}
        style={[styles.chip, values[key] === id && styles.selected]}><Text style={styles.chipText}>{title}</Text></Pressable>)}
    </View>{errors[key] ? <Text style={styles.error}>{errors[key]}</Text> : null}</View>;
  }
  return <SafeAreaView style={styles.page}>
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>Sua ficha inicial</Text>
        {preview ? <Text style={styles.body}>Exemplo com dados fictícios</Text> : null}
        <Text style={styles.body}>Se quiser, conte à Sâmera como você treina hoje. Você pode completar ou editar depois.</Text>
        {loading ? <Text style={styles.body}>Carregando ficha…</Text> : <>
          {enabled ? <>
            <View style={styles.panel}>
              <Text accessibilityRole="header" style={styles.heading}>Medidas</Text>
              <Text style={styles.body}>Todos os campos são opcionais. Para converter metros em centímetros, multiplique por 100.</Text>
              <View style={[styles.fields, sideBySide && styles.twoColumns]}>
                {field('weight_kg', 'Peso atual (kg)', true)}{field('height_cm', 'Altura (cm)', true)}
              </View>
              {field('age_years', 'Idade (anos completos)', true)}
            </View>
            <View style={styles.panel}>
              <Text accessibilityRole="header" style={styles.heading}>Sua rotina de treino</Text>
              {choices('goal', 'Objetivo principal', goals)}
              {values.goal === 'other' ? field('goal_detail', 'Outro objetivo') : null}
              {choices('experience', 'Experiência', experiences)}
              <View style={[styles.fields, sideBySide && styles.twoColumns]}>
                {field('days_per_week', 'Dias por semana', true)}{field('minutes_per_session', 'Minutos por treino', true)}
              </View>
              {choices('location', 'Local', locations)}
              <View style={styles.field}><Text style={styles.label}>Equipamentos disponíveis</Text><View style={styles.chips}>
                {equipmentOptions.map(([id, label]) => <Pressable key={id} accessibilityRole="button"
                  accessibilityState={{ selected: values.equipment.includes(id) }}
                  onPress={() => change('equipment', values.equipment.includes(id) ? values.equipment.filter((item) => item !== id) : [...values.equipment, id])}
                  style={[styles.chip, values.equipment.includes(id) && styles.selected]}><Text style={styles.chipText}>{label}</Text></Pressable>)}
              </View></View>
              {field('preferences', 'Preferências e rotina')}
              <Text style={styles.body}>Informe questões de saúde diretamente à Sâmera pelo canal de atendimento.</Text>
            </View>
          </> : <Text style={styles.body}>A ficha ainda não está disponível para coleta nesta consultoria. Seus treinos continuam disponíveis.</Text>}
          {enabled && version === null ? <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: adultConfirmed }}
            onPress={() => setAdultConfirmed(!adultConfirmed)} style={styles.chip}>
            <Text style={styles.chipText}>{adultConfirmed ? 'Marcado' : 'Marcar'} · Tenho 18 anos ou mais</Text>
          </Pressable> : null}
          {message ? <Text accessibilityRole="alert" style={styles.notice}>{message}</Text> : null}
          {conflict ? <Action label="Recarregar e descartar alterações locais" secondary onPress={() => void reload()} /> : null}
          {!enabled ? <Action label="Tentar carregar novamente" secondary onPress={() => void reload()} /> : null}
          {enabled ? <Action label={busy ? 'Salvando…' : 'Salvar ficha'} disabled={busy || conflict} onPress={() => void save()} /> : null}
          {version !== null ? confirmRemove ? <View style={styles.panel}>
            <Text style={styles.body}>Apagar os dados da ficha? Sua conta e seus treinos serão mantidos.</Text>
            <Action label="Confirmar limpeza" disabled={busy} onPress={() => void save(true)} />
            <Action label="Cancelar" secondary onPress={() => setConfirmRemove(false)} />
          </View> : <Action label="Limpar ficha" secondary onPress={() => setConfirmRemove(true)} /> : null}
          {onboarding === '1' && version === null ? <Action label="Pular por enquanto" secondary onPress={finish} /> : null}
          <Action label={onboarding === '1' ? 'Ir para meus treinos' : 'Voltar ao perfil'} secondary onPress={finish} />
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
function Action({ label, onPress, secondary, disabled }: { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.action, secondary && styles.secondary, disabled && styles.disabled]}>
    <Text style={[styles.actionText, secondary && styles.secondaryText]}>{label}</Text>
  </Pressable>;
}
export default function StudentIntakeScreen() {
  const { session } = useAuth();
  return <ProtectedArea expected="student"><IntakeForm key={session?.user.id ?? 'none'} /></ProtectedArea>;
}
export function StudentIntakePreview() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  const preview = state === 'filled' || state === 'error' ? state : 'empty';
  return <IntakeForm key={preview} preview={preview} />;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas }, flex: { flex: 1 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  title: { color: colors.ink, fontSize: 30, fontFamily: 'InstrumentSans_700Bold' }, heading: { color: colors.ink, fontSize: 21, fontFamily: 'InstrumentSans_700Bold' },
  body: { color: colors.muted, fontSize: 15, lineHeight: 22, fontFamily: 'InstrumentSans_400Regular' }, label: { color: colors.ink, fontSize: 14, fontFamily: 'InstrumentSans_600SemiBold' },
  panel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: spacing.md, gap: spacing.md },
  field: { gap: spacing.xs }, half: { flex: 1 }, fields: { gap: spacing.md }, twoColumns: { flexDirection: 'row' },
  input: { minHeight: 48, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, color: colors.ink, fontSize: 16, fontFamily: 'InstrumentSans_400Regular', backgroundColor: colors.surface },
  multiline: { minHeight: 86, textAlignVertical: 'top', paddingTop: spacing.sm }, invalid: { borderColor: colors.danger },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm },
  selected: { borderColor: colors.purple, backgroundColor: '#F1E9FA' }, chipText: { color: colors.ink, fontSize: 14, fontFamily: 'InstrumentSans_400Regular' },
  action: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.sm, backgroundColor: colors.purple },
  secondary: { backgroundColor: '#F1E9FA' }, actionText: { color: colors.surface, fontSize: 16, fontWeight: '700' },
  secondaryText: { color: colors.purpleDark }, disabled: { opacity: 0.55 },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 }, notice: { color: colors.ink, fontSize: 15, lineHeight: 22 },
});
