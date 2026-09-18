function expectedCategory(exercise) {
  return exercise.category || "main";
}

function occurrenceScore(day, section, exercise) {
  if (section.id === expectedCategory(exercise)) return 3;
  if (String(exercise.id || "").startsWith(`auto-${day.id}-${section.id}-`)) return 2;
  return 0;
}

function recalculateSection(day, section, exercises, repaired) {
  const estimatedMinutes = exercises.reduce(
    (total, exercise) => total + (Number(exercise.estimatedMinutes) || 0),
    0,
  );
  const generatedIdsAreConsistent =
    section.id !== "main" &&
    exercises.length > 0 &&
    exercises.every((exercise) =>
      String(exercise.id || "").startsWith(`auto-${day.id}-${section.id}-`),
    );
  return {
    ...section,
    exercises,
    estimatedMinutes,
    durationIsEstimated: exercises.length > 0,
    ...(repaired && generatedIdsAreConsistent
      ? {
          generation: {
            ...section.generation,
            mode: "automatic",
            targetCount: section.generation?.targetCount || exercises.length,
            signature: "",
          },
        }
      : {}),
  };
}

export function repairDaySectionIntegrity(day) {
  const occurrences = new Map();
  const duplicateSectionIndexes = new Set();
  day.sections.forEach((section, sectionIndex) => {
    section.exercises.forEach((exercise, exerciseIndex) => {
      if (!exercise.id) return;
      const candidate = { section, sectionIndex, exercise, exerciseIndex };
      const current = occurrences.get(exercise.id);
      if (
        !current ||
        occurrenceScore(day, section, exercise) > occurrenceScore(day, current.section, current.exercise)
      ) {
        if (current) duplicateSectionIndexes.add(current.sectionIndex);
        occurrences.set(exercise.id, candidate);
      } else if (current) {
        duplicateSectionIndexes.add(sectionIndex);
      }
    });
  });

  let repaired = false;
  const sections = day.sections.map((section, sectionIndex) => {
    const exercises = section.exercises.filter((exercise, exerciseIndex) => {
      if (!exercise.id) return true;
      const keeper = occurrences.get(exercise.id);
      const copiedIntoWrongPreparationSection =
        duplicateSectionIndexes.has(sectionIndex) &&
        section.id !== "main" &&
        section.id !== expectedCategory(exercise) &&
        !String(exercise.id).startsWith(`auto-${day.id}-${section.id}-`);
      const keep =
        keeper.sectionIndex === sectionIndex &&
        keeper.exerciseIndex === exerciseIndex &&
        !copiedIntoWrongPreparationSection;
      if (!keep) repaired = true;
      return keep;
    });
    return recalculateSection(day, section, exercises, exercises.length !== section.exercises.length);
  });

  if (!repaired) return day;
  const exercises = sections.flatMap((section) => section.exercises);
  const mainExercises = sections.find((section) => section.id === "main")?.exercises || [];
  return {
    ...day,
    sections,
    estimatedMinutes: sections.reduce((total, section) => total + section.estimatedMinutes, 0),
    durationIsEstimated: exercises.length > 0,
    muscles: [...new Set(mainExercises.flatMap((exercise) => exercise.muscles || []))],
    material: [...new Set(exercises.flatMap((exercise) => exercise.material || []))],
  };
}

export function repairPlanSectionIntegrity(data) {
  return {
    ...data,
    plans: data.plans.map((plan) => ({
      ...plan,
      days: plan.days.map(repairDaySectionIntegrity),
    })),
  };
}
