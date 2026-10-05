# Personalized routines and durable exercise history

Implemented in `APP-GYM-BE/src/services/routine-generator.service.js` and exposed through authenticated `POST /api/v1/routines/generate` with `{ "weeks": 4 }`. The endpoint reads the signed-in user's saved profile, injuries, catalog and history. It returns a preview; the existing workspace save endpoint persists the chosen plan.

In the app: **Perfil → save physical data, equipment and sport preferences → Mis rutinas → Generar vista previa → Guardar y usar esta rutina**. Muscle gain, recomposition, tone, weight loss, strength and home training remain available. Volleyball is an additional athletic goal; reducing body fat is optional and can coexist with it.

## Selection and programming

1. Validate age, weight, height, experience, 1–7 available days and 1–12 weeks. This version targets adults aged 18–100. Rehabilitation goals and severe unresolved injuries require an individually prescribed plan.
2. Filter a curated exercise library by actual equipment and unresolved injury regions. Joint-related injury descriptions expand exclusions. Warmup and cooldown pass the same restrictions. Missing essential equipment produces an actionable error; omitted movement patterns are reported explicitly.
3. Rank suitable machines by availability and stable support, then consider free weights, bands and bodyweight. This is a product selection rule, not a claim that machines outperform other equipment. Exercise instructions explain positioning, alignment, execution and common loss-of-control conditions. Height informs equipment fit; weight informs equipment capacity. Neither estimates a safe absolute lifting load.
4. One or two available days use full-body sessions. Three days alternate upper/lower/upper and lower/upper/lower across successive weeks; four strength days use upper/lower twice. Additional available days use easy aerobic activity. Split and full-body routines have similar outcomes when weekly volume is matched, so this schedule is an adherence and recovery choice, not a claim that split training is universally superior. Prescription varies with experience and goal. Every fourth week reduces sets.
5. Volleyball adds low-volume jumps **before strength** and lateral court conditioning afterward. Jumps are spaced within the week and excluded near recorded sport days. Unresolved injuries, BMI ≥30 or age ≥65 suppress impact pending individual readiness assessment. These conservative impact gates are not diagnostic thresholds or validated return-to-sport criteria. Training days use a suggested Monday–Sunday schedule; weekly availability currently means a count, not an exact calendar constraint.
6. Recomposition or an explicit fat-reduction goal adds conversational-intensity aerobic work. Body fat is never inferred from BMI, and exercise alone does not guarantee fat reduction. This initial plan is a starting volume, not a complete nutrition or activity prescription.
7. Preserve generator version, profile/injury snapshot, evidence review date, sources, warnings, weekly sets by movement pattern and progression guidance in plan metadata. Previous loads are displayed as references; increasing load requires completing the prescribed range with reserve and stable technique. No automatic 1RM testing or load increase.

## Evidence and technique governance

Evidence reviewed **2026-09-16**, rules version **1.2.0**. The research supports general programming decisions; it does not clinically validate this application's exact prescriptions or injury filters.

- [ACSM resistance-training update, 2026](https://acsm.org/resistance-training-guidelines-update-2026/): individualized resistance training, goal-specific loading and volume, and no consistent universal advantage of machines over free weights for average healthy adults.
- [Ramos-Campo et al., 2024](https://pubmed.ncbi.nlm.nih.gov/38595233/): split and full-body routines produce similar strength and hypertrophy when weekly volume is equated. The generator uses availability-based splits to make sessions more focused, not because one split is universally superior.
- [Iranpour et al., volleyball plyometric RCT, 2025](https://pubmed.ncbi.nlm.nih.gov/40014606/): sport-specific power training evidence in volleyball players. Findings do not establish injury rehabilitation guidance.
- [Motor imagery/action observation plyometric RCT, 2026](https://pubmed.ncbi.nlm.nih.gov/42099095/): recent volleyball evidence retained for review; no imagery protocol or universal jump dose is inferred from it.
- [ACSM activity and adiposity consensus, 2024](https://pubmed.ncbi.nlm.nih.gov/39277776/): physical activity's role in weight management.
- [ACE exercise library](https://www.acefitness.org/resources/everyone/exercise-library/): general technique reference. Local exercise cues are editorial descriptions, not verbatim instructions or individually reviewed medical advice.

Sources live in `training-library.js`; plans retain their source snapshot. There is **no live literature search at generation time**. Updating evidence requires reviewing population, outcomes and applicability, changing the version/date and associated rules, then rerunning tests. Existing plans remain reproducible. Manual/imported routines are not retroactively certified as evidence-based. Unknown exercises are not automatically assigned invented technique.

## Database changes

Migration **9**, `APP-GYM-BE/db/training-history.sql`, adds athletic goal, optional fat reduction, equipment inventory and sport weekdays to `user_profiles`.

```mermaid
erDiagram
    app_users ||--o{ user_exercise_history : owns
    exercises ||--o{ user_exercise_history : identifies
    app_users ||--o| user_profiles : configures
    plans ||--o{ workout_days : schedules
    workout_days ||--o{ workout_sections : contains
    workout_sections ||--o{ routine_exercises : prescribes
    exercises ||--o{ routine_exercises : references
```

`user_exercise_history` stores one completed set event with `user_id`, canonical `exercise_id`, set number, reps, weight/unit, RIR, repetition time, total set duration and completion timestamp. Source plan/day/occurrence and session keys are descriptive context; **no foreign key from durable history to a plan, day or occurrence**. Deleting a plan cannot cascade into this history. Deleting a user deletes their personal history; deleting a referenced canonical exercise is restricted.

The unique key is `(user_id, event_key)`. Event keys encode source plan/day/occurrence, set number and ISO completion time. Repeating a session with new completion times creates new events. Saving unchanged events does not duplicate them; correcting values while keeping the same event key updates that event. This is completed-set history, not an audit trail of every edit. An index on `(user_id, exercise_id, completed_at DESC, id DESC)` supports user/exercise lookup.

Migration backfills existing relational completed logs. On first workspace access, a locked transaction also recovers completed sets still present only in the authoritative JSON snapshot, then marks that user's backfill complete. Every subsequent save captures both the prior and incoming snapshot in the same transaction as the workspace save, before background plan projection can delete occurrences. The history array supplied by a client is ignored by PostgreSQL persistence; authenticated user scope comes from the session. JSON-only fallback also retains history when plans disappear, but profile-based generation requires PostgreSQL, as does existing authentication.

`GET /app-data` includes `exerciseHistory`. The frontend combines this with optimistic completed sets, using event keys to avoid double counting. Canonical IDs survive renames; two distinct known catalog IDs never merge just because names match. Legacy data without IDs uses name fallback. PR comparison converts pounds to kilograms; stored values retain their entered units. The player prefills one **real personal-record event per set number** and leaves it uncompleted: reps, weight and RIR always come from the same completed set instead of independent maxima. A set without its own history stays empty. Strength charts include exercises from removed plans. Canceling a session clears its plan progress but keeps already completed history events.

## Applying and verifying

`ensureSchema()` applies migration 9 automatically on first database use. An existing installation with migrations 1–8 runs only the new SQL. The configured database at `127.0.0.1:5433` was offline during implementation, so that database has **not** been migrated. Once available, start the updated backend and access the app/health endpoint. No existing application data was reset.

Verification used a temporary PostgreSQL 18 cluster, separate from application data:

```text
APP-GYM-BE: npm test                  # unit tests; DB tests require TEST_DATABASE_URL
APP-GYM-BE: npm run test:database      # isolated databases; connection needs CREATE DATABASE
APP-GYM-FE: npm test
APP-GYM-FE: npm run build
APP-GYM-FE: npx playwright test tests/generated-routines.spec.ts
```

Coverage includes old-schema migration, snapshot-only backfill, idempotency, deleted plans, independent users, recurring sessions, mixed units, injury filtering, equipment fallback, 1–7 day scheduling, preservation of generated technique, profile persistence and browser-based preview/save/history recall.
