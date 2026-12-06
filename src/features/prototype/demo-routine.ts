export type DemoExercise = {
  id: string;
  name: string;
  sets: number;
  target: string;
  restSeconds: number;
  load?: string;
};

export type DemoWorkout = {
  id: 'A' | 'B' | 'C' | 'D';
  label: string;
  focus: string;
  minutes: number;
  exercises: DemoExercise[];
};

export const demoRoutine = {
  title: 'Força e movimento',
  validUntil: '30 de dezembro',
  workouts: [
    {
      id: 'A',
      label: 'Treino A',
      focus: 'Superiores',
      minutes: 40,
      exercises: [
        { id: 'supino-halteres', name: 'Supino com halteres', sets: 3, target: '10–12 repetições', restSeconds: 60, load: '8 kg' },
        { id: 'remada-baixa', name: 'Remada baixa', sets: 3, target: '10–12 repetições', restSeconds: 60, load: '20 kg' },
        { id: 'desenvolvimento-sentado', name: 'Desenvolvimento sentado', sets: 3, target: '10–12 repetições', restSeconds: 60, load: '6 kg' },
      ],
    },
    {
      id: 'B',
      label: 'Treino B',
      focus: 'Inferiores e estabilidade',
      minutes: 45,
      exercises: [
        { id: 'agachamento-goblet', name: 'Agachamento goblet', sets: 3, target: '10–12 repetições', restSeconds: 90, load: '12 kg' },
        { id: 'levantamento-terra-romeno', name: 'Levantamento terra romeno', sets: 3, target: '10–12 repetições', restSeconds: 90, load: '20 kg' },
        { id: 'avanco-alternado', name: 'Avanço alternado', sets: 3, target: '10 repetições por lado', restSeconds: 75, load: '8 kg' },
        { id: 'elevacao-pelvica', name: 'Elevação pélvica', sets: 4, target: '10–12 repetições', restSeconds: 75, load: '30 kg' },
        { id: 'mesa-flexora', name: 'Mesa flexora', sets: 3, target: '12 repetições', restSeconds: 60, load: '18 kg' },
        { id: 'prancha-lateral', name: 'Prancha lateral', sets: 3, target: '30 s por lado', restSeconds: 45 },
      ],
    },
    {
      id: 'C',
      label: 'Treino C',
      focus: 'Costas e postura',
      minutes: 35,
      exercises: [
        { id: 'puxada-frente', name: 'Puxada na frente', sets: 3, target: '10–12 repetições', restSeconds: 60, load: '20 kg' },
        { id: 'remada-unilateral', name: 'Remada unilateral', sets: 3, target: '10–12 por lado', restSeconds: 60, load: '10 kg' },
        { id: 'face-pull', name: 'Face pull', sets: 3, target: '12–15 repetições', restSeconds: 60, load: '7,5 kg' },
        { id: 'dead-bug', name: 'Dead bug', sets: 3, target: '10 por lado', restSeconds: 45 },
      ],
    },
    {
      id: 'D',
      label: 'Treino D',
      focus: 'Força geral',
      minutes: 40,
      exercises: [
        { id: 'leg-press', name: 'Leg press', sets: 3, target: '10–12 repetições', restSeconds: 90, load: '60 kg' },
        { id: 'passada-reversa', name: 'Passada reversa', sets: 3, target: '10 por lado', restSeconds: 75, load: '8 kg' },
        { id: 'elevacao-panturrilha', name: 'Elevação de panturrilha', sets: 3, target: '12–15 repetições', restSeconds: 60, load: '16 kg' },
        { id: 'bird-dog', name: 'Bird dog', sets: 3, target: '10 por lado', restSeconds: 45 },
      ],
    },
  ] satisfies DemoWorkout[],
} as const;

export const demoExtraExercise: DemoExercise = {
  id: 'rosca-direta',
  name: 'Rosca direta',
  sets: 3,
  target: '10–12 repetições',
  restSeconds: 60,
  load: '6 kg',
};

export function formatDemoExercise(exercise: DemoExercise) {
  return `${exercise.sets} séries · ${exercise.target} · ${exercise.restSeconds} s de descanso`;
}
