/* eslint @typescript-eslint/no-require-imports: off */
import { additionalExercises } from './exercise-catalog-assets';

type Credit = { label: string; url: string; note?: string };

export type ExerciseGif = {
  asset: number;
  portrait?: true;
  caption?: string;
  credit?: Credit;
};

export const muscleGroups = [
  'Peito', 'Costas', 'Ombros', 'Bíceps', 'Tríceps', 'Antebraços', 'Trapézio', 'Abdômen', 'Lombar',
  'Glúteos', 'Quadríceps', 'Posteriores de coxa', 'Adutores', 'Abdutores', 'Panturrilhas',
  'Corpo inteiro', 'Mobilidade',
] as const;

export type MuscleGroup = typeof muscleGroups[number];
export type CatalogExercise = ExerciseGif & { name: string; equipment: string; group: MuscleGroup; aliases?: string[] };

const yourMove = {
  label: 'Exercise video by Your Move',
  url: 'https://ymove.app/exercise-api',
};

function wger(exerciseId: number): Credit {
  return { label: 'Goulart / wger · CC BY-SA 4.0', url: `https://wger.de/en/exercise/${exerciseId}/view/` };
}

function dvids(path: string): Credit {
  return {
    label: 'Capt. Matthew Holfinger / DVIDS',
    url: `https://www.dvidshub.net/video/${path}`,
    note: 'The appearance of U.S. Department of War (DoW) visual information does not imply or constitute DoW endorsement.',
  };
}

const gifs = new Map<string, ExerciseGif>([
  ['supino com halteres', { asset: require('../../../assets/exercise-gifs/supino-halteres.gif') }],
  ['remada baixa', { asset: require('../../../assets/exercise-gifs/remada-baixa.gif'), portrait: true, credit: yourMove }],
  ['desenvolvimento sentado', { asset: require('../../../assets/exercise-gifs/desenvolvimento-sentado.gif'), credit: wger(567) }],
  ['agachamento goblet', { asset: require('../../../assets/exercise-gifs/agachamento-goblet.gif'), portrait: true, credit: yourMove }],
  ['levantamento terra romeno', { asset: require('../../../assets/exercise-gifs/levantamento-terra-romeno.gif'), credit: wger(507) }],
  ['avanco alternado', { asset: require('../../../assets/exercise-gifs/avanco-alternado.gif'), credit: dvids('549334/dumbbell-lunge') }],
  ['elevacao pelvica', { asset: require('../../../assets/exercise-gifs/elevacao-pelvica.gif') }],
  ['mesa flexora', { asset: require('../../../assets/exercise-gifs/mesa-flexora.gif'), credit: wger(365) }],
  ['prancha lateral', { asset: require('../../../assets/exercise-gifs/prancha-lateral.gif'), credit: dvids('640254/side-plank') }],
  ['puxada na frente', { asset: require('../../../assets/exercise-gifs/puxada-frente.gif'), portrait: true, credit: yourMove }],
  ['remada unilateral', { asset: require('../../../assets/exercise-gifs/remada-unilateral.gif'), portrait: true, credit: yourMove }],
  ['face pull', { asset: require('../../../assets/exercise-gifs/face-pull.gif'), portrait: true, credit: yourMove }],
  ['dead bug', { asset: require('../../../assets/exercise-gifs/dead-bug.gif') }],
  ['leg press', { asset: require('../../../assets/exercise-gifs/leg-press.gif'), portrait: true, credit: yourMove }],
  ['passada reversa', {
    asset: require('../../../assets/exercise-gifs/passada-reversa.gif'),
    caption: 'Demonstração com peso corporal.',
    credit: dvids('551833/stationary-reverse-lunge'),
  }],
  ['elevacao de panturrilha', { asset: require('../../../assets/exercise-gifs/elevacao-panturrilha.gif'), credit: wger(622) }],
  ['bird dog', { asset: require('../../../assets/exercise-gifs/bird-dog.gif') }],
  ['rosca direta', { asset: require('../../../assets/exercise-gifs/rosca-direta.gif') }],
]);

export function normalizeExerciseName(name: string) {
  return name.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s-]+/g, ' ')
    .trim();
}

const originalExercises: Array<[string, MuscleGroup, string, string[]?]> = [
  ['Supino com halteres', 'Peito', 'Halteres e banco', ['Supino reto com halteres']],
  ['Remada baixa', 'Costas', 'Polia', ['Remada sentada na polia']],
  ['Desenvolvimento sentado', 'Ombros', 'Halteres e banco', ['Desenvolvimento sentado com halteres']],
  ['Agachamento goblet', 'Quadríceps', 'Halter'],
  ['Levantamento terra romeno', 'Posteriores de coxa', 'Halteres', ['Terra romeno', 'RDL']],
  ['Avanço alternado', 'Quadríceps', 'Halteres', ['Afundo alternado']],
  ['Elevação pélvica', 'Glúteos', 'Barra e banco', ['Hip thrust']],
  ['Mesa flexora', 'Posteriores de coxa', 'Máquina'],
  ['Prancha lateral', 'Abdômen', 'Peso corporal'],
  ['Puxada na frente', 'Costas', 'Polia', ['Puxada frontal', 'Lat pulldown']],
  ['Remada unilateral', 'Costas', 'Halter', ['Remada serrote']],
  ['Face pull', 'Ombros', 'Polia', ['Puxada para o rosto']],
  ['Dead bug', 'Abdômen', 'Peso corporal'],
  ['Leg press', 'Quadríceps', 'Máquina'],
  ['Passada reversa', 'Quadríceps', 'Peso corporal', ['Avanço reverso', 'Afundo reverso']],
  ['Elevação de panturrilha', 'Panturrilhas', 'Máquina'],
  ['Bird dog', 'Lombar', 'Peso corporal'],
  ['Rosca direta', 'Bíceps', 'Barra', ['Rosca direta com barra']],
];

export const exerciseCatalog: CatalogExercise[] = [
  ...originalExercises.map(([name, group, equipment, aliases]) => ({
    ...gifs.get(normalizeExerciseName(name))!, name, group, equipment, aliases,
  })),
  ...additionalExercises,
].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

const catalogByName = new Map(exerciseCatalog.map((exercise) => [normalizeExerciseName(exercise.name), exercise]));
const aliasesByName = new Map<string, CatalogExercise | null>();
for (const exercise of exerciseCatalog) {
  for (const alias of exercise.aliases ?? []) {
    const key = normalizeExerciseName(alias);
    if (!catalogByName.has(key)) aliasesByName.set(key, aliasesByName.has(key) ? null : exercise);
  }
}

export function findExerciseGif(name: string) {
  const key = normalizeExerciseName(name);
  return catalogByName.get(key) ?? aliasesByName.get(key) ?? undefined;
}

export function searchExerciseCatalog(query: string, group?: MuscleGroup) {
  const words = normalizeExerciseName(query).split(' ').filter(Boolean);
  return exerciseCatalog.filter((exercise) => {
    if (group && exercise.group !== group) return false;
    const searchable = normalizeExerciseName([exercise.name, exercise.group, exercise.equipment, ...(exercise.aliases ?? [])].join(' '));
    return words.every((word) => searchable.includes(word));
  });
}
