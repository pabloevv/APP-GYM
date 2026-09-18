import pg from "pg";

const [username, planQuery] = process.argv.slice(2);
if (!username || !planQuery) {
  throw new Error("Uso: node scripts/audit-user-plan.js <usuario> <nombre-plan>");
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || undefined,
  ssl: process.env.PGSSL === "require" ? { rejectUnauthorized: false } : undefined,
});

try {
  const result = await pool.query(
    `SELECT s.payload
       FROM user_app_state s
       JOIN app_users u ON u.id = s.user_id
      WHERE lower(u.username) = lower($1)`,
    [username],
  );
  const plans = (result.rows[0]?.payload?.plans || []).filter((plan) =>
    plan.name.toLowerCase().includes(planQuery.toLowerCase()),
  );
  console.log(JSON.stringify(plans.map((plan) => {
    const days = plan.days.map((day) => {
      const owners = new Map();
      for (const section of day.sections) {
        for (const exercise of section.exercises) {
          const entries = owners.get(exercise.id) || [];
          entries.push(section.id);
          owners.set(exercise.id, entries);
        }
      }
      const repeatedIds = [...owners.entries()]
        .filter(([, sectionIds]) => new Set(sectionIds).size > 1)
        .map(([id, sectionIds]) => ({ id, sectionIds }));
      const wrongSections = day.sections.flatMap((section) =>
        section.exercises
          .filter((exercise) => (exercise.category || "main") !== section.id)
          .map((exercise) => ({
            section: section.id,
            id: exercise.id,
            name: exercise.name,
            category: exercise.category || "main",
          })),
      );
      return {
        day: day.day,
        id: day.id,
        counts: Object.fromEntries(day.sections.map((section) => [section.id, section.exercises.length])),
        repeatedIds,
        wrongSections,
        sections: day.sections.map((section) => ({
          id: section.id,
          exercises: section.exercises.map((exercise) => exercise.name),
          generation: section.generation,
        })),
      };
    });
    return {
      id: plan.id,
      name: plan.name,
      dayCount: plan.days.length,
      issueCount: days.filter((day) => day.repeatedIds.length || day.wrongSections.length).length,
      issues: days.filter((day) => day.repeatedIds.length || day.wrongSections.length),
    };
  }), null, 2));
} finally {
  await pool.end();
}
