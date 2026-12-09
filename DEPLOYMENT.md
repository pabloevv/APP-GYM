# Production image deployment

GitHub Actions publishes container images on each push to `main`. The frontend workflow builds only the frontend image and publishes both the full commit SHA and `main`; the backend workflow builds only the backend image and publishes the full commit SHA. Neither workflow deploys to the VM.

Both packages need VM pull access from GHCR. Preferred setup: set each package visibility to public after first publish. If packages must stay private, create a GitHub token with `read:packages`, then log in on the VM without putting the token in this repository or Compose:

```sh
printf '%s' "$GHCR_READ_TOKEN" | docker login ghcr.io -u GITHUB_USERNAME --password-stdin
```

Supply `GHCR_READ_TOKEN` through a secure terminal/secret manager. Do not put it in Git, `.env`, image build args, or shell history. Check pull access before deployment with `docker manifest inspect ghcr.io/pabloevv/app-gym-frontend:SHA` and the corresponding backend tag.

## Frontend deploy and rollback

After verifying the workflow published the intended SHA and that the package is pullable:

```sh
BACKEND_IMAGE_TAG=CURRENT_BACKEND_SHA FRONTEND_IMAGE_TAG=COMMIT_SHA docker compose pull frontend
BACKEND_IMAGE_TAG=CURRENT_BACKEND_SHA FRONTEND_IMAGE_TAG=COMMIT_SHA docker compose up -d --no-deps frontend
```

Rollback by setting `FRONTEND_IMAGE_TAG` to a previously published full commit SHA, then repeat those two commands. Keep `BACKEND_IMAGE_TAG` at its currently deployed SHA: Compose requires it even for frontend-only commands. These commands do not restart the backend or database. The `main` tag is convenient for inspection; production should use a SHA.

For the phone workout release, the previous frontend and unchanged backend SHA is `3a2be8e05f7915e5945414094a894e66d5d72123`. No migrations or backend fields are added; frontend rollback requires no schema rollback. New workout loads are converted to kg using the existing numeric precision; existing history is preserved. Recovery drafts contain only workout inputs and timers in per-tab `sessionStorage`, expire after 24 hours, and require explicit restore. They are not cross-device backups.

Before deploying, record `git status --short`, current image tags, container start times and health, then review build/tests and migration risk. Preserve the VM checkout, Compose modifications and private `.env` files. Do not pull Git changes over that checkout as part of an image-only deployment. Afterward, verify page/React routes, `/api/v1`, login and a read-only workspace load, plus unchanged backend/database start times. Retain the previous image for rollback.

## Backend deploy and rollback

Before a backend deploy, check DB/container health and `schema_migrations`, and take a PostgreSQL custom-format backup outside the database volume:

```sh
umask 077
docker exec pulso-training-db-1 sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$HOME/pulso-pre-backend.dump"
test -s "$HOME/pulso-pre-backend.dump"
```

The VM must retain `APP-GYM-BE/.env` as the backend `env_file`. `GOOGLE_DRIVE_API_KEY` is read at runtime from that file; Compose must not define a default or build arg for it. PostgreSQL data stays in the existing `pulso-training-postgres` volume. Never remove or recreate that volume as part of image deployment.

Use the full published SHA only after reviewing test results and migration impact:

```sh
BACKEND_IMAGE_TAG=COMMIT_SHA docker compose pull backend
BACKEND_IMAGE_TAG=COMMIT_SHA docker compose up -d --no-deps backend
```

Rollback by setting `BACKEND_IMAGE_TAG` to the prior deployed image SHA and repeating those commands, only if that code supports every migration already applied to the database. The current VM reports migrations 1–13; this code already recognizes migrations 1–9, 12, and 13 and should not execute DDL when those are present. This change adds no SQL migration, so the previously deployed backend remains schema-compatible. Recheck `schema_migrations` before any future rollback.
