import { router, useLocalSearchParams, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  Text as NativeText,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/brand-logo';
import { colors, radius, spacing } from '@/constants/theme';
import { effortLabels } from '@/features/training/effort-scale';
import { demoExtraExercise, demoRoutine, formatDemoExercise, type DemoWorkout } from './demo-routine';
import { ExerciseDemonstration } from '@/features/training/exercise-demonstration';
import { ExerciseCatalogBrowser } from '@/features/training/exercise-catalog-browser';
import type { CatalogExercise } from '@/features/training/exercise-gif-catalog';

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

type ActionProps = { href: Href; label: string; secondary?: boolean; fullWidth?: boolean };

function Action({ href, label, secondary = false, fullWidth = false }: ActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(href)}
      style={({ pressed }) => [
        styles.action,
        secondary ? styles.actionSecondary : styles.actionPrimary,
        fullWidth && styles.actionFullWidth,
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.actionText, secondary && styles.actionSecondaryText]}>{label}</Text>
    </Pressable>
  );
}

function Screen({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

function DemoLabel() {
  return <Text style={styles.demoLabel}>Exemplo com dados fictícios</Text>;
}

function Header({ name, subtitle }: { name: string; subtitle: string }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerCopy}>
        <Text style={styles.pageTitle}>{name}</Text>
        <Text style={styles.eyebrow}>{subtitle}</Text>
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
  const { width } = useWindowDimensions();
  const compact = width < 420;

  return (
    <Screen>
      <View style={styles.welcomeTop}>
        <BrandLogo />
        <Text style={styles.welcomeTitle}>Seu treino, com acompanhamento de perto.</Text>
        <Text style={styles.body}>Entre na sua área para consultar ou acompanhar as rotinas da Sâmera.</Text>
      </View>
      <View style={styles.roleList}>
        <SectionTitle>Escolha seu acesso</SectionTitle>
        <Surface style={[styles.roleCard, compact && styles.roleCardCompact]}>
          <View style={styles.roleIdentity}>
            <View style={styles.roleIcon}><Text style={styles.roleIconText}>A</Text></View>
            <View style={styles.roleCopy}>
              <Text style={styles.cardTitle}>Sou aluno</Text>
              <Text style={styles.bodySmall}>Treinos, evolução e contato com a Sâmera.</Text>
            </View>
          </View>
          <Action href="/demo/student/training" label="Ver um treino de exemplo" fullWidth={compact} />
        </Surface>
        <Surface style={[styles.roleCard, compact && styles.roleCardCompact]}>
          <View style={styles.roleIdentity}>
            <View style={[styles.roleIcon, styles.coachIcon]}><Text style={styles.roleIconText}>S</Text></View>
            <View style={styles.roleCopy}>
              <Text style={styles.cardTitle}>Área da Sâmera</Text>
              <Text style={styles.bodySmall}>Alunos, rotinas e acompanhamento.</Text>
            </View>
          </View>
          <Action href="/demo/coach" label="Ver a área da Sâmera" secondary fullWidth={compact} />
        </Surface>
        <Text style={styles.demoDisclosure}>As duas áreas de demonstração usam dados fictícios.</Text>
        <Action href="/login" label="Entrar com e-mail" secondary fullWidth />
        <Action href="/student-registration" label="Criar conta de aluna" fullWidth />
        {Platform.OS === 'web' && (
          <Surface style={[styles.roleCard, compact && styles.roleCardCompact]}>
            <Text style={styles.cardTitle}>Instale no iPhone</Text>
            <Text style={styles.bodySmall}>No Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”.</Text>
          </Surface>
        )}
      </View>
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
        <View style={styles.messageCopy}><Text style={styles.cardTitle}>Uma série de cada vez</Text><Text style={styles.bodySmall}>Mantenha o ritmo confortável. A técnica vem primeiro.</Text></View>
      </Surface>
    </Screen>
  );
}

export function StudentTrainingScreen() {
  const [started, setStarted] = useState(false);
  const [completed, setCompleted] = useState<number[]>([]);
  const [effort, setEffort] = useState<number | null>(null);
  const [previewId, setPreviewId] = useState('');
  const workout = demoRoutine.workouts[1];

  return (
    <Screen>
      <DemoLabel />
      <Header name={started ? 'Treino em andamento' : workout.label} subtitle={workout.focus} />
      <Surface style={styles.trainingSummary}>
        {started ? <Text style={styles.sessionStatus}>Sessão ativa</Text> : null}
        <Text style={styles.trainingMeta}>{workout.exercises.length} exercícios · {workout.minutes} min estimados</Text>
        <Text style={styles.bodySmall}>{demoRoutine.title} · válida até {demoRoutine.validUntil}</Text>
        {!started ? (
          <Pressable accessibilityRole="button" style={[styles.action, styles.actionPrimary, styles.actionFullWidth]} onPress={() => { setCompleted([]); setEffort(null); setStarted(true); }}>
            <Text style={styles.actionText}>Iniciar treino</Text>
          </Pressable>
        ) : null}
      </Surface>
      <SectionTitle>Exercícios</SectionTitle>
      <View style={styles.exerciseList}>
      {workout.exercises.map((exercise, index) => {
        const done = completed.includes(index);
        return (
          <View key={exercise.id} style={index < workout.exercises.length - 1 && styles.exerciseDivider}>
            <Pressable accessibilityRole="checkbox" accessibilityLabel={`${exercise.name}, ${done ? 'concluído' : 'pendente'}`} aria-checked={done} onPress={() => setCompleted(done ? completed.filter((item) => item !== index) : [...completed, index])} style={styles.exerciseRow}>
              <View style={[styles.exerciseNumber, done && styles.exerciseDone]}><Text style={[styles.exerciseNumberText, done && styles.exerciseDoneText]}>{done ? '✓' : `${index + 1}`}</Text></View>
              <View style={styles.exerciseCopy}>
                <Text style={styles.cardTitle}>{exercise.name}</Text>
                <Text style={styles.bodySmall}>{formatDemoExercise(exercise)}</Text>
                {done ? <Text style={styles.completedLabel}>Concluído</Text> : null}
              </View>
              {exercise.load ? <Text style={styles.exerciseLoad}>{exercise.load}</Text> : null}
            </Pressable>
            <View style={styles.exercisePreview}>
              <ExerciseDemonstration
                name={exercise.name}
                expanded={previewId === exercise.id}
                onToggle={() => setPreviewId(previewId === exercise.id ? '' : exercise.id)}
              />
            </View>
          </View>
        );
      })}
      </View>
      {started && completed.length < workout.exercises.length ? <Pressable accessibilityRole="button" style={styles.action} onPress={() => setCompleted(workout.exercises.map((_, index) => index))}><Text style={styles.actionText}>Marcar todos como feitos</Text></Pressable> : null}
      {started && completed.length === workout.exercises.length ? (
        <Surface style={styles.closeout}>
          <Text style={styles.cardTitle}>Como foi o esforço?</Text>
          <Text style={styles.bodySmall}>Escolha um nível para fechar seu treino.</Text>
          <View style={styles.effortList}>
            {effortLabels.map((label, index) => <Pressable accessibilityRole="radio" accessibilityState={{ selected: effort === index }} key={label} onPress={() => setEffort(index)} style={[styles.effortOption, effort === index && styles.effortSelected]}><Text style={[styles.effortText, effort === index && styles.effortSelectedText]}>{label}</Text></Pressable>)}
          </View>
          <Pressable disabled={effort === null} accessibilityRole="button" style={[styles.action, effort === null && styles.actionDisabled]} onPress={() => setStarted(false)}><Text style={styles.actionText}>Concluir treino</Text></Pressable>
        </Surface>
      ) : null}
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
  const [selectedItem, setSelectedItem] = useState<string | null>(null);
  const items = [
    { label: 'Dados pessoais', detail: 'Edite seu nome, telefone, e-mail, senha e preferências da conta.' },
    { label: 'Avaliações', detail: 'Responda solicitações da consultoria e consulte os pareceres liberados.' },
    { label: 'Arquivos', detail: 'Envie e consulte documentos privados associados à sua conta.' },
    { label: 'Faturas', detail: 'Consulte cobranças, vencimentos e pagamentos registrados pela consultoria.' },
  ];
  if (selectedItem) {
    const item = items.find(({ label }) => label === selectedItem);
    return <Screen>
      <DemoLabel />
      <Header name={selectedItem} subtitle="Área da conta" />
      <Surface style={styles.infoSurface}><Text style={styles.bodySmall}>{item?.detail}</Text></Surface>
      <Action href="/login" label="Entrar na minha conta" />
      <Pressable accessibilityRole="button" onPress={() => setSelectedItem(null)} style={({ pressed }) => [styles.action, styles.actionSecondary, styles.actionPrimary, pressed && styles.pressed]}>
        <Text style={[styles.actionText, styles.actionSecondaryText]}>Voltar ao Perfil</Text>
      </Pressable>
    </Screen>;
  }
  return (
    <Screen>
      <DemoLabel />
      <Header name="Seu perfil" subtitle="Conta de demonstração" />
      <Surface style={styles.profileCard}><View style={styles.largeAvatar}><Text style={styles.largeAvatarText}>MC</Text></View><Text style={styles.cardTitle}>Marina Costa</Text><Text style={styles.bodySmall}>Aluna desde outubro de 2026</Text></Surface>
      {items.map(({ label }) => <Pressable key={label} accessibilityRole="button" onPress={() => setSelectedItem(label)} style={styles.profileMenuPressable}><Surface style={styles.menuRow}><Text style={styles.cardTitle}>{label}</Text><Text style={styles.bodySmall}>Ver informações</Text></Surface></Pressable>)}
      <Pressable accessibilityRole="button" onPress={() => router.push('/help')} style={styles.profileMenuPressable}><Surface style={styles.menuRow}><Text style={styles.cardTitle}>Falar com a Sâmera</Text><Text style={styles.bodySmall}>Abrir ajuda e canais liberados</Text></Surface></Pressable>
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
    { name: 'Marina Costa', detail: 'Treino B · hoje' },
    { name: 'Paula Nunes', detail: 'Último treino · ontem' },
    { name: 'Bruna Lima', detail: 'Rotina termina em 5 dias', attention: true },
  ];
  const filteredStudents = students.filter(({ name }) => name.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')));

  return (
    <Screen>
      <DemoLabel />
      <Header name="Alunos" subtitle="Consultoria" />
      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel="Buscar alunos pelo nome"
          onChangeText={setQuery}
          placeholder="Buscar pelo nome"
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
          value={query}
        />
        {query ? <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" onPress={() => setQuery('')} style={styles.clearSearch}><Text style={styles.clearSearchText}>Limpar</Text></Pressable> : null}
      </View>
      <SectionTitle detail={`${filteredStudents.length} alunos`}>Acompanhamento</SectionTitle>
      {filteredStudents.length ? (
        <View style={styles.studentList}>
          {filteredStudents.map((student, index) => (
            <View key={student.name} style={[styles.studentRow, index < filteredStudents.length - 1 && styles.studentDivider]}>
              <Text style={styles.studentName}>{student.name}</Text>
              <Text style={[styles.studentStatus, student.attention && styles.studentStatusAttention]}>{student.detail}</Text>
            </View>
          ))}
        </View>
      ) : <Text style={styles.emptyStudents}>Nenhum exemplo corresponde à busca.</Text>}
      <Action href="/demo/routine" label="Nova rotina" />
    </Screen>
  );
}

export function CoachLibraryScreen() {
  return (
    <Screen>
      <DemoLabel />
      <Header name="Biblioteca de exercícios" subtitle="Área da Sâmera" />
      <Action href="/demo/routine" label="Montar uma rotina" />
      <Surface><ExerciseCatalogBrowser /></Surface>
    </Screen>
  );
}

export function CoachMoreScreen() {
  const params = useLocalSearchParams<{ module?: string | string[] }>();
  const [focusedModule, setFocusedModule] = useState<string | null>(null);
  const requestedModule = typeof params.module === 'string' ? params.module : null;
  const selectedModule = demoMoreModules.find((item) => item.id === requestedModule);

  useEffect(() => {
    if (params.module !== undefined && !selectedModule) router.replace('/demo/coach/more');
  }, [params.module, selectedModule]);

  if (selectedModule) return <CoachMoreDetailScreen module={selectedModule} />;

  return (
    <Screen>
      <DemoLabel />
      <Header name="Mais" subtitle="Área da Sâmera" />
      {demoMoreModules.map((item, index) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityHint={`Abre o exemplo de ${item.label}`}
          onFocus={() => setFocusedModule(item.id)}
          onBlur={() => setFocusedModule((current) => current === item.id ? null : current)}
          onPress={() => router.push({ pathname: '/demo/coach/more', params: { module: item.id } })}
          style={({ pressed }) => [
            styles.surface,
            styles.menuRow,
            pressed && styles.pressed,
            focusedModule === item.id && styles.menuRowFocused,
          ]}>
          <View style={[styles.menuIndex, index === 0 && styles.menuIndexAccent]}><Text style={styles.menuIndexText}>{index + 1}</Text></View>
          <Text style={styles.taskCopyText}>{item.label}</Text>
          <Text style={styles.menuChevron} aria-hidden>›</Text>
        </Pressable>
      ))}
      <Action href="/" label="Voltar à escolha de acesso" secondary />
    </Screen>
  );
}

type DemoMoreModule = (typeof demoMoreModules)[number];

const demoMoreModules = [
  {
    id: 'finance',
    label: 'Financeiro',
    destination: '/finance',
    summary: 'Consulte planos, faturas e pagamentos em um só lugar.',
    examples: [
      { title: 'A receber', detail: 'R$ 480,00 em duas cobranças fictícias.' },
      { title: 'Próximo vencimento', detail: 'Mensalidade de Marina Costa, em 20 de dezembro.' },
    ],
  },
  {
    id: 'assessments',
    label: 'Avaliações',
    destination: '/assessments',
    summary: 'Envie questionários, acompanhe respostas e compartilhe um parecer.',
    examples: [
      { title: 'Aguardando resposta', detail: 'Avaliação inicial de Marina Costa.' },
      { title: 'Modelo publicado', detail: 'Avaliação física, versão 2.' },
    ],
  },
  {
    id: 'files',
    label: 'Arquivos',
    destination: '/files',
    summary: 'Encontre documentos e imagens enviados pela consultoria e pelos alunos.',
    examples: [
      { title: 'Ficha de saúde', detail: 'PDF de exemplo, enviado por Marina Costa.' },
      { title: 'Evolução', detail: 'Imagem fictícia na categoria Progresso.' },
    ],
  },
  {
    id: 'notifications',
    label: 'Avisos',
    destination: '/notifications',
    summary: 'Veja novidades da conta e escolha quais avisos receber.',
    examples: [
      { title: 'Avaliação respondida', detail: 'Marina Costa enviou respostas para revisão.' },
      { title: 'Preferências', detail: 'Avisos de faturas, avaliações e treinos.' },
    ],
  },
  {
    id: 'team',
    label: 'Equipe e permissões',
    destination: '/team',
    summary: 'Convide colaboradoras e escolha quais partes da consultoria podem acessar.',
    examples: [
      { title: 'Equipe de exemplo', detail: 'Sâmera, titular · Camila, assistente.' },
      { title: 'Acesso', detail: 'Permissões definidas pela titular da consultoria.' },
    ],
  },
  {
    id: 'settings',
    label: 'Configurações',
    destination: '/coach-settings',
    summary: 'Atualize a apresentação, os contatos e o fuso da consultoria.',
    examples: [
      { title: 'Apresentação', detail: 'Informações mostradas aos alunos vinculados.' },
      { title: 'Contato e fuso', detail: 'Canais e horário usados pela consultoria.' },
    ],
  },
] as const;

function CoachMoreDetailScreen({ module }: { module: DemoMoreModule }) {
  const loginHref: Href = { pathname: '/login', params: { returnTo: module.destination } };

  return (
    <Screen>
      <DemoLabel />
      <Header name={module.label} subtitle="Área da Sâmera" />
      <Text style={styles.demoModuleSummary}>{module.summary}</Text>
      <SectionTitle>Exemplo deste módulo</SectionTitle>
      <Surface style={styles.demoModuleExamples}>
        {module.examples.map((example, index) => (
          <View key={example.title} style={[styles.demoModuleExampleRow, index < module.examples.length - 1 && styles.routineExerciseDivider]}>
            <Text style={styles.cardTitle}>{example.title}</Text>
            <Text style={styles.bodySmall}>{example.detail}</Text>
          </View>
        ))}
      </Surface>
      <Text style={styles.demoModuleNote}>Este exemplo usa dados fictícios. Entre na sua conta para consultar as informações do seu perfil.</Text>
      <Action href={loginHref} label="Entrar na minha conta" fullWidth />
      <Action href="/demo/coach/more" label="Voltar a Mais" secondary fullWidth />
    </Screen>
  );
}

export function CoachRoutineScreen() {
  const [published, setPublished] = useState(false);
  const [days, setDays] = useState(3);
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<DemoWorkout['id']>('A');
  const [previewId, setPreviewId] = useState('');
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [workouts, setWorkouts] = useState<DemoWorkout[]>(() => demoRoutine.workouts.map((workout) => ({ ...workout, exercises: workout.exercises.map((exercise) => ({ ...exercise })) })));
  const visibleWorkouts = workouts.slice(0, days);
  const selectedWorkout = visibleWorkouts.find((workout) => workout.id === selectedWorkoutId) ?? visibleWorkouts[0] ?? demoRoutine.workouts[0];
  const canAddExercise = selectedWorkout.exercises.length < 8;

  function selectDays(count: number) {
    setDays(count);
    setSelectedWorkoutId((current) => workouts.slice(0, count).some((workout) => workout.id === current) ? current : workouts[0]?.id ?? 'A');
  }

  function addDemoExercise(exercise: typeof demoExtraExercise) {
    setWorkouts((current) => current.map((workout) => workout.id === selectedWorkout.id
      ? { ...workout, exercises: [...workout.exercises, { ...exercise, id: `${workout.id}-${workout.exercises.length}` }] }
      : workout));
  }

  function addFromCatalog(exercise: CatalogExercise) {
    addDemoExercise({ id: exercise.name, name: exercise.name, sets: 3, target: '10–12 repetições', restSeconds: 60 });
    setCatalogOpen(false);
  }

  return (
    <Screen>
      <DemoLabel />
      <Header name={published ? 'Rotina publicada' : 'Nova rotina'} subtitle="Editor de demonstração" />
      <Surface style={styles.trainingSummary}><Text style={styles.cardTitle}>Força e movimento</Text><Text style={styles.bodySmall}>Rotina de Marina Costa · Objetivo: força · Nível intermediário</Text></Surface>
      <SectionTitle>Organização da semana</SectionTitle>
      <View style={styles.dayPicker}>{[2, 3, 4].map((count) => <Pressable key={count} accessibilityRole="radio" accessibilityState={{ selected: days === count }} onPress={() => selectDays(count)} style={[styles.dayChoice, days === count && styles.dayChoiceSelected]}><Text style={[styles.dayChoiceText, days === count && styles.dayChoiceTextSelected]}>{count} dias</Text></Pressable>)}</View>
      <SectionTitle detail={`${selectedWorkout.label} · ${selectedWorkout.focus.toLocaleLowerCase('pt-BR')}`}>Treinos</SectionTitle>
      <View style={styles.workoutPicker}>{visibleWorkouts.map((workout) => <Pressable key={workout.id} accessibilityRole="radio" accessibilityLabel={`Selecionar ${workout.label}`} accessibilityState={{ selected: selectedWorkout.id === workout.id }} onPress={() => setSelectedWorkoutId(workout.id)} style={[styles.workoutChoice, selectedWorkout.id === workout.id && styles.workoutChoiceSelected]}><Text style={[styles.workoutChoiceText, selectedWorkout.id === workout.id && styles.workoutChoiceTextSelected]}>{workout.label}</Text></Pressable>)}</View>
      <View style={styles.routineExerciseList}>
        {selectedWorkout.exercises.map((exercise, index) => (
          <View key={exercise.id} style={index < selectedWorkout.exercises.length - 1 && styles.routineExerciseDivider}>
            <View style={styles.routineExerciseRow}>
              <View style={styles.exerciseNumber}><Text style={styles.exerciseNumberText}>{index + 1}</Text></View>
              <View style={styles.exerciseCopy}>
                <Text style={styles.cardTitle}>{exercise.name}</Text>
                <Text style={styles.bodySmall}>{formatDemoExercise(exercise)}{exercise.load ? ` · ${exercise.load}` : ''}</Text>
              </View>
            </View>
            <ExerciseDemonstration
              name={exercise.name}
              expanded={previewId === exercise.id}
              onToggle={() => setPreviewId(previewId === exercise.id ? '' : exercise.id)}
            />
          </View>
        ))}
      </View>
      <Pressable accessibilityRole="button" disabled={!canAddExercise} onPress={() => addDemoExercise(demoExtraExercise)} style={[styles.addExercise, !canAddExercise && styles.addExerciseDisabled]}><Text style={styles.addExerciseText}>{canAddExercise ? 'Adicionar exercício de exemplo' : 'Limite de exemplos atingido'}</Text></Pressable>
      {canAddExercise && (
        <Pressable accessibilityRole="button" aria-expanded={catalogOpen} onPress={() => setCatalogOpen(!catalogOpen)} style={styles.addExercise}>
          <Text style={styles.addExerciseText}>{catalogOpen ? 'Fechar catálogo' : 'Adicionar do catálogo'}</Text>
        </Pressable>
      )}
      {catalogOpen && canAddExercise ? <Surface><ExerciseCatalogBrowser onSelect={addFromCatalog} /></Surface> : null}
      <Surface style={styles.publishNote}><Text style={styles.cardTitle}>{published ? 'Versão de demonstração liberada' : 'Prévia para o aluno'}</Text><Text style={styles.bodySmall}>{published ? 'A publicação real exige servidor, autenticação e histórico de versões.' : `${days} dias por semana · ${selectedWorkout.exercises.length} exercícios em ${selectedWorkout.label}`}</Text></Surface>
      <Pressable disabled={published} accessibilityRole="button" style={[styles.action, published && styles.actionDisabled]} onPress={() => setPublished(true)}><Text style={styles.actionText}>{published ? 'Rotina publicada' : 'Publicar demonstração'}</Text></Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  page: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: 42, gap: spacing.md },
  welcomeTop: { paddingTop: spacing.xl, gap: spacing.md },
  welcomeTitle: { color: colors.ink, fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.8, maxWidth: 390 },
  body: { color: colors.muted, fontSize: 16, lineHeight: 24, maxWidth: 480 },
  bodySmall: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  roleList: { gap: spacing.md, marginTop: spacing.md },
  roleCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  roleCardCompact: { flexDirection: 'column', alignItems: 'stretch', gap: spacing.md },
  roleIdentity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1, minWidth: 0 },
  roleIcon: { width: 42, height: 42, borderRadius: radius.sm, backgroundColor: colors.purple, alignItems: 'center', justifyContent: 'center' },
  coachIcon: { backgroundColor: colors.ink },
  roleIconText: { color: colors.surface, fontWeight: '700', fontSize: 18 },
  roleCopy: { flex: 1, gap: 3, minWidth: 0 },
  demoDisclosure: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  sectionHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: spacing.lg },
  sectionTitle: { color: colors.ink, fontSize: 18, fontWeight: '700', letterSpacing: -0.25 },
  detail: { color: colors.muted, fontSize: 13 },
  surface: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: spacing.md },
  action: { minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, paddingVertical: 12, backgroundColor: colors.purple, borderRadius: radius.sm, marginTop: spacing.sm },
  actionPrimary: { minHeight: 42, paddingHorizontal: 16, marginTop: 0 },
  actionSecondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, marginTop: 0 },
  actionFullWidth: { width: '100%' },
  actionDisabled: { backgroundColor: '#A875DD' },
  actionText: { color: colors.surface, fontSize: 15, fontWeight: '700' },
  actionSecondaryText: { color: colors.ink },
  pressed: { opacity: 0.78 },
  demoLabel: { color: colors.purpleDark, fontSize: 12, fontWeight: '600' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm, marginBottom: spacing.sm },
  headerCopy: { flex: 1, gap: 3 },
  eyebrow: { color: colors.muted, fontSize: 12 },
  pageTitle: { color: colors.ink, fontSize: 27, fontWeight: '700', letterSpacing: -0.6 },
  avatar: { width: 42, height: 42, borderRadius: radius.pill, backgroundColor: colors.brandGray, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.ink, fontWeight: '700', fontSize: 13 },
  weekRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.surface, padding: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md },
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
  messageSurface: { gap: 4 },
  messageCopy: { flex: 1, gap: 4 },
  trainingSummary: { gap: 7, backgroundColor: '#F1EAF8', borderColor: '#D9C8E9' },
  trainingMeta: { color: colors.ink, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  sessionStatus: { color: colors.success, fontSize: 13, fontWeight: '700' },
  exerciseList: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, overflow: 'hidden' },
  exerciseRow: { minHeight: 74, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: 14 },
  exercisePreview: { paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  exerciseDivider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  exerciseNumber: { width: 30, height: 30, borderRadius: radius.pill, backgroundColor: colors.brandGray, alignItems: 'center', justifyContent: 'center' },
  exerciseNumberText: { color: colors.ink, fontWeight: '700', fontSize: 13 },
  exerciseDone: { backgroundColor: colors.success },
  exerciseDoneText: { color: colors.surface },
  exerciseCopy: { flex: 1, gap: 3, minWidth: 0 },
  cardTitle: { color: colors.ink, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  exerciseLoad: { color: colors.muted, fontSize: 13, lineHeight: 18, fontWeight: '600', marginLeft: 4 },
  completedLabel: { color: colors.success, fontSize: 12, lineHeight: 16, fontWeight: '700' },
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
  menuRowFocused: { borderColor: colors.purple, borderWidth: 2 },
  demoModuleSummary: { color: colors.ink, fontSize: 16, lineHeight: 23, marginVertical: spacing.sm },
  demoModuleExamples: { paddingVertical: spacing.xs },
  demoModuleExampleRow: { gap: 4, paddingVertical: spacing.md },
  demoModuleNote: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: spacing.sm },
  profileMenuPressable: { width: '100%' },
  menuChevron: { color: colors.muted, fontSize: 24 },
  coachMetrics: { flexDirection: 'row', gap: spacing.md },
  metricCard: { flex: 1, gap: 3 },
  coachHero: { backgroundColor: colors.purpleDark, padding: spacing.lg, borderRadius: radius.lg, gap: 10, marginVertical: spacing.sm },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  taskDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.purple },
  taskDotMuted: { backgroundColor: colors.warning },
  taskCopy: { flex: 1, gap: 3 },
  searchRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.md, paddingRight: 4, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.surface },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, paddingVertical: 8, color: colors.ink, fontSize: 16 },
  clearSearch: { minWidth: 54, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 },
  clearSearchText: { color: colors.purpleDark, fontSize: 13, fontWeight: '600' },
  studentList: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: spacing.md, overflow: 'hidden' },
  studentRow: { minHeight: 70, justifyContent: 'center', gap: 4, paddingVertical: 13 },
  studentDivider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  studentName: { color: colors.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  studentStatus: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  studentStatusAttention: { alignSelf: 'flex-start', marginTop: 2, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: '#FFF0DA', color: colors.warning, fontWeight: '600' },
  emptyStudents: { color: colors.muted, fontSize: 14, lineHeight: 20, paddingVertical: spacing.xs },
  taskCopyText: { flex: 1, color: colors.ink, fontWeight: '600', fontSize: 15 },
  menuIndex: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.brandGray, alignItems: 'center', justifyContent: 'center' },
  menuIndexAccent: { backgroundColor: '#F0E5FF' },
  menuIndexText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  dayPicker: { flexDirection: 'row', gap: spacing.sm },
  dayChoice: { flex: 1, minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, justifyContent: 'center', alignItems: 'center' },
  dayChoiceSelected: { borderColor: colors.purple, backgroundColor: '#F5ECFF' },
  dayChoiceText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  dayChoiceTextSelected: { color: colors.purpleDark },
  workoutPicker: { flexDirection: 'row', gap: 6 },
  workoutChoice: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: colors.surface },
  workoutChoiceSelected: { borderColor: colors.purpleDark, backgroundColor: '#F5ECFF' },
  workoutChoiceText: { color: colors.ink, fontSize: 12, lineHeight: 16, fontWeight: '600', textAlign: 'center' },
  workoutChoiceTextSelected: { color: colors.purpleDark },
  routineExerciseList: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: spacing.md, overflow: 'hidden' },
  routineExerciseRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 13 },
  routineExerciseDivider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  addExercise: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.purple, backgroundColor: colors.surface },
  addExerciseDisabled: { borderColor: colors.line },
  addExerciseText: { color: colors.purpleDark, fontWeight: '700', fontSize: 14, textAlign: 'center', paddingHorizontal: spacing.sm },
  publishNote: { gap: 5, backgroundColor: '#F0EDF3' },
});
