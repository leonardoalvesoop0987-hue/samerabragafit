import { router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  Text as NativeText,
  View,
  type StyleProp,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, radius, spacing } from '@/constants/theme';
import { effortLabels } from '@/features/training/effort-scale';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const brandLogo = require('../../../assets/images/brand-logo.png');

function Text({ style, ...props }: TextProps) {
  const weight = StyleSheet.flatten(style)?.fontWeight;
  const fontFamily = weight === '700'
    ? 'InstrumentSans_700Bold'
    : weight === '600'
      ? 'InstrumentSans_600SemiBold'
      : weight === '500'
        ? 'InstrumentSans_500Medium'
        : 'InstrumentSans_400Regular';

  return <NativeText {...props} style={[{ fontFamily }, style]} />;
}

type ActionProps = { href: Href; label: string; secondary?: boolean };

function Action({ href, label, secondary = false }: ActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(href)}
      style={({ pressed }) => [
        styles.action,
        secondary ? styles.actionSecondary : styles.actionPrimary,
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.actionText, secondary && styles.actionSecondaryText]}>{label}</Text>
    </Pressable>
  );
}

function Screen({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

function DemoLabel() {
  return <Text style={styles.demoLabel}>AMBIENTE DE DEMONSTRAÇÃO</Text>;
}

function Header({ name, subtitle }: { name: string; subtitle: string }) {
  return (
    <View style={styles.header}>
      <View>
        <Text style={styles.eyebrow}>{subtitle}</Text>
        <Text style={styles.pageTitle}>{name}</Text>
      </View>
      <View style={styles.avatar} accessibilityLabel="Perfil de demonstração">
        <Text style={styles.avatarText}>SB</Text>
      </View>
    </View>
  );
}

function SectionTitle({ children, detail }: { children: string; detail?: string }) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{children}</Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
    </View>
  );
}

function Surface({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.surface, style]}>{children}</View>;
}

export function WelcomeScreen() {
  return (
    <Screen>
      <View style={styles.welcomeTop}>
        <Image source={brandLogo} resizeMode="cover" style={styles.logo} alt="Sâmera Braga, profissional de educação física" accessibilityLabel="Sâmera Braga, profissional de educação física" />
        <Text style={styles.welcomeTitle}>Seu treino, com acompanhamento de perto.</Text>
        <Text style={styles.body}>Entre na sua área para consultar ou acompanhar as rotinas da Sâmera.</Text>
      </View>
      <View style={styles.roleList}>
        <SectionTitle>Escolha seu acesso</SectionTitle>
        <Surface style={styles.roleCard}>
          <View style={styles.roleIcon}><Text style={styles.roleIconText}>A</Text></View>
          <View style={styles.roleCopy}>
            <Text style={styles.cardTitle}>Sou aluno</Text>
            <Text style={styles.bodySmall}>Treinos, evolução e contato com a Sâmera.</Text>
          </View>
          <Action href="/demo/student" label="Ver demonstração" />
        </Surface>
        <Surface style={styles.roleCard}>
          <View style={[styles.roleIcon, styles.coachIcon]}><Text style={styles.roleIconText}>S</Text></View>
          <View style={styles.roleCopy}>
            <Text style={styles.cardTitle}>Área da Sâmera</Text>
            <Text style={styles.bodySmall}>Alunos, rotinas e acompanhamento.</Text>
          </View>
          <Action href="/demo/coach" label="Ver demonstração" secondary />
        </Surface>
        <Action href="/login" label="Entrar com e-mail" secondary />
      </View>
      <DemoLabel />
      <Text style={styles.footerNote}>Versão de protótipo · dados fictícios</Text>
    </Screen>
  );
}

export function StudentHomeScreen() {
  return (
    <Screen>
      <DemoLabel />
      <Header name="Bom dia, Marina" subtitle="Sâmera Braga Treinos" />
      <View style={styles.weekRow}>
        <View><Text style={styles.metricValue}>3 de 4</Text><Text style={styles.bodySmall}>treinos nesta semana</Text></View>
        <View style={styles.weekDots} accessibilityLabel="Três treinos concluídos de quatro">
          {[true, true, true, false].map((done, index) => <View key={index} style={[styles.weekDot, done && styles.weekDotDone]} />)}
        </View>
      </View>
      <View style={styles.heroTraining}>
        <Text style={styles.heroEyebrow}>PRÓXIMO TREINO · HOJE</Text>
        <Text style={styles.heroTitle}>Treino B</Text>
        <Text style={styles.heroDescription}>Inferiores e estabilidade</Text>
        <View style={styles.heroMeta}><Text style={styles.heroMetaText}>6 exercícios</Text><Text style={styles.heroMetaText}>·</Text><Text style={styles.heroMetaText}>45 min</Text></View>
        <Action href="/(student)/training" label="Ver treino" />
      </View>
      <SectionTitle detail="3 de 4 concluídos">Sua semana</SectionTitle>
      <Surface style={styles.weekSurface}>
        <View style={styles.weekday}><Text style={styles.weekdayName}>SEG</Text><Text style={styles.weekdayMark}>✓</Text></View>
        <View style={styles.weekday}><Text style={styles.weekdayName}>TER</Text><Text style={styles.weekdayMark}>✓</Text></View>
        <View style={styles.weekday}><Text style={styles.weekdayName}>QUA</Text><Text style={styles.weekdayMark}>B</Text></View>
        <View style={styles.weekday}><Text style={styles.weekdayName}>QUI</Text><Text style={styles.weekdayEmpty}>—</Text></View>
        <View style={styles.weekday}><Text style={styles.weekdayName}>SEX</Text><Text style={styles.weekdayEmpty}>—</Text></View>
      </Surface>
      <SectionTitle>Da Sâmera</SectionTitle>
      <Surface style={styles.messageSurface}>
        <View style={styles.messageAccent} />
        <View style={styles.messageCopy}><Text style={styles.cardTitle}>Uma série de cada vez</Text><Text style={styles.bodySmall}>Mantenha o ritmo confortável. A técnica vem primeiro.</Text></View>
      </Surface>
    </Screen>
  );
}

export function StudentTrainingScreen() {
  const [started, setStarted] = useState(false);
  const [completed, setCompleted] = useState<number[]>([]);
  const [effort, setEffort] = useState<number | null>(null);

  return (
    <Screen>
      <DemoLabel />
      <Header name={started ? 'Treino em andamento' : 'Treino B'} subtitle="Inferiores e estabilidade" />
      <Surface style={styles.trainingSummary}>
        <Text style={styles.eyebrow}>ROTINA ATIVA</Text>
        <Text style={styles.cardTitle}>Força e movimento</Text>
        <Text style={styles.bodySmall}>Válida até 30 de dezembro · 6 exercícios</Text>
      </Surface>
      <SectionTitle detail="45 min estimados">Exercícios</SectionTitle>
      {['Agachamento goblet', 'Levantamento terra romeno', 'Avanço alternado', 'Elevação pélvica', 'Mesa flexora', 'Prancha lateral'].map((exercise, index) => {
        const done = completed.includes(index);
        return (
          <Pressable key={exercise} accessibilityRole="checkbox" accessibilityState={{ checked: done }} onPress={() => setCompleted(done ? completed.filter((item) => item !== index) : [...completed, index])}>
            <Surface style={styles.exerciseRow}>
              <View style={[styles.exerciseNumber, done && styles.exerciseDone]}><Text style={[styles.exerciseNumberText, done && styles.exerciseDoneText]}>{done ? '✓' : `${index + 1}`}</Text></View>
              <View style={styles.exerciseCopy}><Text style={styles.cardTitle}>{exercise}</Text><Text style={styles.bodySmall}>3 séries · 10–12 repetições</Text></View>
              <Text style={styles.exerciseLoad}>12 kg</Text>
            </Surface>
          </Pressable>
        );
      })}
      {started && completed.length < 6 ? <Pressable accessibilityRole="button" style={styles.action} onPress={() => setCompleted([0, 1, 2, 3, 4, 5])}><Text style={styles.actionText}>Marcar todos como feitos</Text></Pressable> : null}
      {started && completed.length === 6 ? (
        <Surface style={styles.closeout}>
          <Text style={styles.cardTitle}>Como foi o esforço?</Text>
          <Text style={styles.bodySmall}>Escolha um nível para fechar seu treino.</Text>
          <View style={styles.effortList}>
            {effortLabels.map((label, index) => <Pressable accessibilityRole="radio" accessibilityState={{ selected: effort === index }} key={label} onPress={() => setEffort(index)} style={[styles.effortOption, effort === index && styles.effortSelected]}><Text style={[styles.effortText, effort === index && styles.effortSelectedText]}>{label}</Text></Pressable>)}
          </View>
          <Pressable disabled={effort === null} accessibilityRole="button" style={[styles.action, effort === null && styles.actionDisabled]} onPress={() => setStarted(false)}><Text style={styles.actionText}>Concluir treino</Text></Pressable>
        </Surface>
      ) : null}
      {!started ? <Pressable accessibilityRole="button" style={styles.action} onPress={() => { setCompleted([]); setEffort(null); setStarted(true); }}><Text style={styles.actionText}>Iniciar treino</Text></Pressable> : null}
      <Text style={styles.pendingSync}>Este protótipo não envia os dados para um servidor.</Text>
    </Screen>
  );
}

export function StudentProgressScreen() {
  return (
    <Screen>
      <DemoLabel />
      <Header name="Sua evolução" subtitle="Acompanhamento" />
      <View style={styles.progressHighlight}><Text style={styles.heroEyebrow}>FREQUÊNCIA NO MÊS</Text><Text style={styles.progressBig}>12<Text style={styles.progressUnit}> treinos</Text></Text><Text style={styles.heroMetaText}>4 a mais que no mês passado</Text></View>
      <SectionTitle>Atividade recente</SectionTitle>
      {['Treino A · Superiores', 'Treino B · Inferiores', 'Treino A · Superiores'].map((label, index) => <Surface key={label + index} style={styles.historyRow}><View style={styles.historyMark}><Text style={styles.historyMarkText}>✓</Text></View><View><Text style={styles.cardTitle}>{label}</Text><Text style={styles.bodySmall}>{['Hoje, 09:15', 'Segunda, 18:30', 'Sábado, 10:05'][index]}</Text></View></Surface>)}
      <Surface style={styles.infoSurface}><Text style={styles.cardTitle}>O que vem depois</Text><Text style={styles.bodySmall}>Seus registros de carga e medidas aparecem aqui quando estiverem disponíveis.</Text></Surface>
    </Screen>
  );
}

export function StudentProfileScreen() {
  return (
    <Screen>
      <DemoLabel />
      <Header name="Seu perfil" subtitle="Conta de demonstração" />
      <Surface style={styles.profileCard}><View style={styles.largeAvatar}><Text style={styles.largeAvatarText}>MC</Text></View><Text style={styles.cardTitle}>Marina Costa</Text><Text style={styles.bodySmall}>Aluna desde outubro de 2026</Text></Surface>
      {['Dados pessoais', 'Avaliações', 'Arquivos', 'Faturas', 'Falar com a Sâmera'].map((item) => <Surface key={item} style={styles.menuRow}><Text style={styles.cardTitle}>{item}</Text></Surface>)}
      <Action href="/" label="Sair da demonstração" secondary />
    </Screen>
  );
}

export function CoachHomeScreen() {
  return (
    <Screen>
      <DemoLabel />
      <Header name="Bom dia, Sâmera" subtitle="Painel da consultoria" />
      <View style={styles.coachMetrics}>
        <Surface style={styles.metricCard}><Text style={styles.metricValue}>18</Text><Text style={styles.bodySmall}>alunos ativos</Text></Surface>
        <Surface style={styles.metricCard}><Text style={styles.metricValue}>4</Text><Text style={styles.bodySmall}>treinos esta semana</Text></Surface>
      </View>
      <View style={styles.coachHero}><Text style={styles.heroEyebrow}>PRÓXIMA AÇÃO</Text><Text style={styles.heroTitle}>Revise a rotina da Marina</Text><Text style={styles.heroDescription}>Treino B · vence em 30 de dezembro</Text><Action href="/(coach)/students" label="Abrir aluna" /></View>
      <SectionTitle detail="3 pendentes">Acompanhar</SectionTitle>
      <Surface style={styles.taskRow}><View style={styles.taskDot} /><View style={styles.taskCopy}><Text style={styles.cardTitle}>Feedbacks de treino</Text><Text style={styles.bodySmall}>2 alunos aguardam retorno</Text></View></Surface>
      <Surface style={styles.taskRow}><View style={[styles.taskDot, styles.taskDotMuted]} /><View style={styles.taskCopy}><Text style={styles.cardTitle}>Rotinas a vencer</Text><Text style={styles.bodySmall}>Marina · nos próximos 7 dias</Text></View></Surface>
      <Action href="/demo/routine" label="Criar rotina de demonstração" secondary />
    </Screen>
  );
}

export function CoachStudentsScreen() {
  const [query, setQuery] = useState('');
  const students = [
    ['Marina Costa', 'Treino B · hoje'],
    ['Paula Nunes', 'Último treino · ontem'],
    ['Bruna Lima', 'Rotina termina em 5 dias'],
  ];
  const filteredStudents = students.filter(([name]) => name.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')));

  return (
    <Screen>
      <DemoLabel />
      <Header name="Alunos" subtitle="Consultoria" />
      <TextInput
        accessibilityLabel="Buscar alunos pelo nome"
        onChangeText={setQuery}
        placeholder="Buscar pelo nome"
        placeholderTextColor={colors.muted}
        style={styles.searchInput}
        value={query}
      />
      <SectionTitle detail={`${filteredStudents.length} exemplos`}>Acompanhamento</SectionTitle>
      {filteredStudents.length ? filteredStudents.map(([name, detail], index) => <Surface key={name} style={styles.studentRow}><View style={[styles.avatar, styles.studentAvatar, index === 1 && styles.avatarAlt]}><Text style={styles.avatarText}>{name.split(' ').map((part) => part[0]).join('')}</Text></View><View style={styles.taskCopy}><Text style={styles.cardTitle}>{name}</Text><Text style={styles.bodySmall}>{detail}</Text></View></Surface>) : <Text style={styles.bodySmall}>Nenhum exemplo corresponde à busca.</Text>}
      <Action href="/demo/routine" label="Nova rotina" />
    </Screen>
  );
}

export function CoachLibraryScreen() {
  return (
    <Screen>
      <DemoLabel />
      <Header name="Biblioteca" subtitle="Conteúdo de treino" />
      <View style={styles.libraryIntro}><Text style={styles.heroTitle}>Exercícios e rotinas</Text><Text style={styles.body}>Organize o conteúdo usado nas prescrições.</Text></View>
      <Surface style={styles.libraryFeature}><View style={styles.librarySymbol}><Text style={styles.librarySymbolText}>↗</Text></View><View style={styles.taskCopy}><Text style={styles.cardTitle}>Exercícios</Text><Text style={styles.bodySmall}>Busca, vídeos e favoritos</Text></View></Surface>
      <Surface style={styles.libraryFeature}><View style={[styles.librarySymbol, styles.librarySymbolSoft]}><Text style={styles.librarySymbolText}>▤</Text></View><View style={styles.taskCopy}><Text style={styles.cardTitle}>Modelos de rotina</Text><Text style={styles.bodySmall}>Reaproveite uma base editável</Text></View></Surface>
      <Action href="/demo/routine" label="Montar uma rotina" />
      <Text style={styles.pendingSync}>Catálogo e vídeos reais serão adicionados após validação de origem e direitos.</Text>
    </Screen>
  );
}

export function CoachMoreScreen() {
  return (
    <Screen>
      <DemoLabel />
      <Header name="Mais" subtitle="Área da Sâmera" />
      {['Financeiro', 'Avaliações', 'Arquivos', 'Avisos', 'Equipe e permissões', 'Configurações'].map((item, index) => <Surface key={item} style={styles.menuRow}><View style={[styles.menuIndex, index === 0 && styles.menuIndexAccent]}><Text style={styles.menuIndexText}>{index + 1}</Text></View><Text style={styles.taskCopyText}>{item}</Text></Surface>)}
      <Action href="/" label="Voltar à escolha de acesso" secondary />
    </Screen>
  );
}

export function CoachRoutineScreen() {
  const [published, setPublished] = useState(false);
  const [days, setDays] = useState(3);
  const [exercises, setExercises] = useState(['Supino com halteres', 'Remada baixa', 'Desenvolvimento sentado']);
  const canAddExercise = exercises.length < 4;
  return (
    <Screen>
      <DemoLabel />
      <Header name={published ? 'Rotina publicada' : 'Nova rotina'} subtitle="Editor de demonstração" />
      <Surface style={styles.trainingSummary}><Text style={styles.eyebrow}>PARA MARINA COSTA</Text><Text style={styles.cardTitle}>Força e movimento</Text><Text style={styles.bodySmall}>Objetivo: força · Nível: intermediário</Text></Surface>
      <SectionTitle>Organização da semana</SectionTitle>
      <View style={styles.dayPicker}>{[2, 3, 4].map((count) => <Pressable key={count} accessibilityRole="radio" accessibilityState={{ selected: days === count }} onPress={() => setDays(count)} style={[styles.dayChoice, days === count && styles.dayChoiceSelected]}><Text style={[styles.dayChoiceText, days === count && styles.dayChoiceTextSelected]}>{count} dias</Text></Pressable>)}</View>
      <SectionTitle detail="Treino A · superiores">Treinos</SectionTitle>
      {exercises.map((exercise, index) => <Surface key={exercise} style={styles.exerciseRow}><View style={styles.exerciseNumber}><Text style={styles.exerciseNumberText}>{index + 1}</Text></View><View style={styles.exerciseCopy}><Text style={styles.cardTitle}>{exercise}</Text><Text style={styles.bodySmall}>3 séries · 10–12 repetições · 60 s</Text></View></Surface>)}
      <Pressable accessibilityRole="button" disabled={!canAddExercise} onPress={() => setExercises((current) => [...current, 'Agachamento goblet'])} style={[styles.addExercise, !canAddExercise && styles.addExerciseDisabled]}><Text style={styles.addExerciseText}>{canAddExercise ? '＋ Adicionar exercício de exemplo' : 'Exemplo adicionado'}</Text></Pressable>
      <Surface style={styles.publishNote}><Text style={styles.cardTitle}>{published ? 'Versão de demonstração liberada' : 'Prévia para o aluno'}</Text><Text style={styles.bodySmall}>{published ? 'A publicação real exige servidor, autenticação e histórico de versões.' : `${days} dias por semana · ${exercises.length} exercícios neste treino`}</Text></Surface>
      <Pressable disabled={published} accessibilityRole="button" style={[styles.action, published && styles.actionDisabled]} onPress={() => setPublished(true)}><Text style={styles.actionText}>{published ? 'Rotina publicada' : 'Publicar demonstração'}</Text></Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  page: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: 42, gap: spacing.md },
  welcomeTop: { paddingTop: spacing.xxl, gap: spacing.md },
  logo: { width: '100%', height: 148, alignSelf: 'center', marginBottom: spacing.md },
  welcomeTitle: { color: colors.ink, fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.8, maxWidth: 390 },
  body: { color: colors.muted, fontSize: 16, lineHeight: 24, maxWidth: 480 },
  bodySmall: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  roleList: { gap: spacing.md, marginTop: spacing.xl },
  roleCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  roleIcon: { width: 42, height: 42, borderRadius: radius.sm, backgroundColor: colors.purple, alignItems: 'center', justifyContent: 'center' },
  coachIcon: { backgroundColor: colors.ink },
  roleIconText: { color: colors.surface, fontWeight: '700', fontSize: 18 },
  roleCopy: { flex: 1, gap: 3 },
  sectionHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: spacing.lg },
  sectionTitle: { color: colors.ink, fontSize: 18, fontWeight: '700', letterSpacing: -0.25 },
  detail: { color: colors.muted, fontSize: 13 },
  surface: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: spacing.md },
  action: { minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, paddingVertical: 12, backgroundColor: colors.purple, borderRadius: radius.sm, marginTop: spacing.sm },
  actionPrimary: { minHeight: 42, paddingHorizontal: 16, marginTop: 0 },
  actionSecondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  actionDisabled: { backgroundColor: '#A875DD' },
  actionText: { color: colors.surface, fontSize: 15, fontWeight: '700' },
  actionSecondaryText: { color: colors.ink },
  pressed: { opacity: 0.78 },
  demoLabel: { color: colors.purpleDark, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  footerNote: { color: colors.muted, textAlign: 'center', fontSize: 12, marginTop: spacing.md },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm, marginBottom: spacing.sm },
  eyebrow: { color: colors.muted, fontSize: 12, marginBottom: 5 },
  pageTitle: { color: colors.ink, fontSize: 27, fontWeight: '700', letterSpacing: -0.6 },
  avatar: { width: 42, height: 42, borderRadius: radius.pill, backgroundColor: colors.brandGray, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.ink, fontWeight: '700', fontSize: 13 },
  weekRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.surface, padding: spacing.md, borderRadius: radius.md, borderLeftWidth: 3, borderLeftColor: colors.purple },
  metricValue: { color: colors.ink, fontSize: 25, lineHeight: 30, fontWeight: '700', fontVariant: ['tabular-nums'] },
  weekDots: { flexDirection: 'row', gap: 7 },
  weekDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: colors.brandGray },
  weekDotDone: { backgroundColor: colors.purple },
  heroTraining: { backgroundColor: colors.ink, padding: spacing.lg, borderRadius: radius.lg, gap: 9, marginVertical: spacing.sm },
  heroEyebrow: { color: '#D1A9FF', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  heroTitle: { color: colors.surface, fontSize: 25, lineHeight: 31, fontWeight: '700', letterSpacing: -0.4 },
  heroDescription: { color: '#D4D0D8', fontSize: 15, lineHeight: 22 },
  heroMeta: { flexDirection: 'row', gap: 9, marginTop: 2, marginBottom: 6 },
  heroMetaText: { color: '#D4D0D8', fontSize: 13 },
  weekSurface: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.md },
  weekday: { alignItems: 'center', gap: spacing.xs },
  weekdayName: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  weekdayMark: { width: 30, height: 30, borderRadius: 15, color: colors.surface, backgroundColor: colors.purple, textAlign: 'center', textAlignVertical: 'center', fontWeight: '700', overflow: 'hidden' },
  weekdayEmpty: { width: 30, height: 30, lineHeight: 30, textAlign: 'center', color: colors.muted, backgroundColor: colors.canvas, borderRadius: 15 },
  messageSurface: { flexDirection: 'row', padding: 0, overflow: 'hidden' },
  messageAccent: { width: 4, backgroundColor: colors.purple },
  messageCopy: { flex: 1, padding: spacing.md, gap: 4 },
  trainingSummary: { gap: 6, borderLeftWidth: 3, borderLeftColor: colors.purple },
  exerciseRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 13 },
  exerciseNumber: { width: 30, height: 30, borderRadius: radius.pill, backgroundColor: colors.brandGray, alignItems: 'center', justifyContent: 'center' },
  exerciseNumberText: { color: colors.ink, fontWeight: '700', fontSize: 13 },
  exerciseDone: { backgroundColor: colors.success },
  exerciseDoneText: { color: colors.surface },
  exerciseCopy: { flex: 1, gap: 3 },
  cardTitle: { color: colors.ink, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  exerciseLoad: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  closeout: { gap: spacing.sm, marginTop: spacing.md },
  effortList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: spacing.sm },
  effortOption: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line },
  effortSelected: { backgroundColor: colors.purple, borderColor: colors.purple },
  effortText: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  effortSelectedText: { color: colors.surface },
  pendingSync: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: spacing.sm },
  progressHighlight: { padding: spacing.lg, backgroundColor: colors.ink, borderRadius: radius.lg, gap: spacing.xs },
  progressBig: { color: colors.surface, fontSize: 45, fontWeight: '700', letterSpacing: -1.3 },
  progressUnit: { color: colors.surface, fontSize: 18, fontWeight: '500', letterSpacing: 0 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  historyMark: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#E9F5EF', alignItems: 'center', justifyContent: 'center' },
  historyMarkText: { color: colors.success, fontWeight: '700' },
  infoSurface: { gap: 6, backgroundColor: '#F0EDF3' },
  profileCard: { alignItems: 'center', gap: 5, paddingVertical: spacing.xl },
  largeAvatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brandGray, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  largeAvatarText: { color: colors.ink, fontSize: 21, fontWeight: '700' },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56 },
  menuChevron: { color: colors.muted, fontSize: 24 },
  coachMetrics: { flexDirection: 'row', gap: spacing.md },
  metricCard: { flex: 1, gap: 3, borderTopWidth: 3, borderTopColor: colors.purple },
  coachHero: { backgroundColor: colors.purpleDark, padding: spacing.lg, borderRadius: radius.lg, gap: 10, marginVertical: spacing.sm },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  taskDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.purple },
  taskDotMuted: { backgroundColor: colors.warning },
  taskCopy: { flex: 1, gap: 3 },
  searchInput: { minHeight: 48, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.ink, fontSize: 14 },
  studentRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  studentAvatar: { width: 40, height: 40 },
  avatarAlt: { backgroundColor: '#E8DDF4' },
  libraryIntro: { backgroundColor: colors.ink, padding: spacing.lg, borderRadius: radius.lg, gap: 7 },
  libraryFeature: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  librarySymbol: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: '#F0E5FF', alignItems: 'center', justifyContent: 'center' },
  librarySymbolSoft: { backgroundColor: colors.brandGray },
  librarySymbolText: { color: colors.purpleDark, fontSize: 20, fontWeight: '700' },
  taskCopyText: { flex: 1, color: colors.ink, fontWeight: '600', fontSize: 15 },
  menuIndex: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.brandGray, alignItems: 'center', justifyContent: 'center' },
  menuIndexAccent: { backgroundColor: '#F0E5FF' },
  menuIndexText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  dayPicker: { flexDirection: 'row', gap: spacing.sm },
  dayChoice: { flex: 1, minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, justifyContent: 'center', alignItems: 'center' },
  dayChoiceSelected: { borderColor: colors.purple, backgroundColor: '#F5ECFF' },
  dayChoiceText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  dayChoiceTextSelected: { color: colors.purpleDark },
  addExercise: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.purple, backgroundColor: colors.surface },
  addExerciseDisabled: { borderColor: colors.line },
  addExerciseText: { color: colors.purpleDark, fontWeight: '700', fontSize: 14 },
  publishNote: { gap: 5, backgroundColor: '#F0EDF3' },
});
