import { describe, expect, it } from '@jest/globals';

import { demoExtraExercise, demoRoutine } from '../prototype/demo-routine';
import { exerciseCatalog, findExerciseGif, muscleGroups, normalizeExerciseName, searchExerciseCatalog } from './exercise-gif-catalog';

describe('exercise GIF catalog', () => {
  it('covers every exercise offered by the demo routines', () => {
    const exercises = [...demoRoutine.workouts.flatMap((workout) => workout.exercises), demoExtraExercise];
    for (const { name } of exercises) {
      expect(findExerciseGif(name)).toBeDefined();
    }
  });

  it('accepts spelling differences without matching a different variation', () => {
    expect(findExerciseGif('  ELEVAÇÃO  PÉLVICA  ')).toBe(findExerciseGif('elevacao pelvica'));
    expect(findExerciseGif('Bird-Dog')).toBe(findExerciseGif('Bird dog'));
    expect(findExerciseGif('Prancha lateral com rotação')).toBeUndefined();
  });

  it('has a distinct and directly playable entry for each catalog exercise', () => {
    expect(exerciseCatalog.length).toBeGreaterThan(100);
    expect(new Set(exerciseCatalog.map(({ name }) => normalizeExerciseName(name))).size).toBe(exerciseCatalog.length);
    for (const exercise of exerciseCatalog) {
      expect(findExerciseGif(exercise.name)).toBe(exercise);
      expect(exercise.asset).toBeDefined();
    }
    for (const group of muscleGroups) {
      expect(searchExerciseCatalog('', group).length).toBeGreaterThan(0);
    }
  });

  it('searches Portuguese names, metadata and synonyms without mixing muscle groups', () => {
    const results = searchExerciseCatalog('elevacao lateral', 'Ombros');
    expect(results.length).toBeGreaterThan(1);
    expect(results.every(({ group }) => group === 'Ombros')).toBe(true);
    expect(searchExerciseCatalog('hip thrust').map(({ name }) => name)).toContain('Elevação pélvica');
    expect(searchExerciseCatalog('barra banco', 'Peito').map(({ name }) => name)).toContain('Supino inclinado com barra');
  });
});
