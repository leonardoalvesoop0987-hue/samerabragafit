import type { PropsWithChildren } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';

export function AccountPage({ title, subtitle, children }: PropsWithChildren<{ title: string; subtitle?: string }>) {
  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.heading}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function AccountPanel({ title, children }: PropsWithChildren<{ title?: string }>) {
  return (
    <View style={styles.panel}>
      {title ? <Text style={styles.panelTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

export function AccountField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  multiline = false,
  autoCapitalize = 'sentences',
  maxLength,
  secureTextEntry = false,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  maxLength?: number;
  secureTextEntry?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={autoCapitalize}
        keyboardType={keyboardType}
        maxLength={maxLength}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        secureTextEntry={secureTextEntry}
        style={[styles.input, multiline && styles.multiline]}
        value={value}
      />
    </View>
  );
}

export function AccountButton({ label, onPress, disabled = false, secondary = false }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, secondary && styles.secondaryButton, disabled && styles.disabledButton]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{label}</Text>
    </Pressable>
  );
}

export function AccountAction({ label, detail, onPress, disabled = false }: {
  label: string;
  detail?: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={styles.action}>
      <View style={styles.actionCopy}>
        <Text style={styles.actionLabel}>{label}</Text>
        {detail ? <Text style={styles.actionDetail}>{detail}</Text> : null}
      </View>
      <Text aria-hidden style={styles.chevron}>›</Text>
    </Pressable>
  );
}

export function AccountToggle({ label, detail, value, onChange }: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={styles.toggleRow}
    >
      <View style={styles.actionCopy}>
        <Text style={styles.actionLabel}>{label}</Text>
        {detail ? <Text style={styles.actionDetail}>{detail}</Text> : null}
      </View>
      <View style={[styles.switchTrack, value && styles.switchOn]}><View style={[styles.switchThumb, value && styles.switchThumbOn]} /></View>
    </Pressable>
  );
}

export function AccountMessage({ kind, children }: PropsWithChildren<{ kind: 'error' | 'success' | 'muted' }>) {
  if (!children) return null;
  return <Text accessibilityRole={kind === 'error' ? 'alert' : kind === 'success' ? 'status' : undefined} style={[styles.message, kind === 'error' && styles.error, kind === 'success' && styles.success]}>{children}</Text>;
}

export function AccountLoader({ label = 'Carregando…' }: { label?: string }) {
  return <View style={styles.loader}><ActivityIndicator accessibilityLabel={label} color={colors.purple} /><Text style={styles.actionDetail}>{label}</Text></View>;
}

export const accountStyles = StyleSheet.create({
  body: { color: colors.ink, fontSize: 14, lineHeight: 21 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  strong: { color: colors.ink, fontSize: 15, lineHeight: 22, fontWeight: '700' },
  divider: { height: 1, backgroundColor: colors.line },
});

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: spacing.lg },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingTop: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  heading: { gap: spacing.xs, paddingBottom: spacing.xs },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  subtitle: { maxWidth: 580, color: colors.muted, fontSize: 14, lineHeight: 21 },
  panel: { gap: spacing.md, padding: spacing.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md },
  panelTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  field: { gap: spacing.xs },
  fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  input: { minHeight: 46, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: colors.surface, color: colors.ink, fontSize: 14 },
  multiline: { minHeight: 94, paddingTop: spacing.md, textAlignVertical: 'top' },
  button: { minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.sm, backgroundColor: colors.purple },
  secondaryButton: { backgroundColor: '#F1E9FA' },
  disabledButton: { opacity: 0.55 },
  buttonText: { color: colors.surface, fontSize: 14, fontWeight: '700' },
  secondaryButtonText: { color: colors.purpleDark },
  action: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: spacing.sm },
  actionCopy: { flex: 1, gap: 3 },
  actionLabel: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  actionDetail: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  chevron: { color: colors.muted, fontSize: 25, lineHeight: 27 },
  toggleRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: spacing.sm },
  switchTrack: { width: 42, height: 25, justifyContent: 'center', padding: 3, borderRadius: radius.pill, backgroundColor: colors.line },
  switchOn: { backgroundColor: colors.purple },
  switchThumb: { width: 19, height: 19, borderRadius: radius.pill, backgroundColor: colors.surface },
  switchThumbOn: { alignSelf: 'flex-end' },
  message: { fontSize: 13, lineHeight: 20, color: colors.muted },
  error: { color: colors.danger },
  success: { color: colors.success, fontWeight: '600' },
  loader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
});
