# Credentials and incident response

## Google Drive credential exposed on 7 December 2026

A live Google Drive API key was embedded as a Docker Compose default. The literal
has been removed. It remains in Git history, so removal does not revoke it.
A minimal read of the configured public Drive folder returned HTTP 200 during the
review. The old credential must be replaced and revoked in Google Cloud.

The backend reads `GOOGLE_DRIVE_API_KEY` only from its private environment. Docker
injects `APP-GYM-BE/.env`; Compose no longer provides a fallback or overrides that
file with an embedded credential. Do not place this variable in a `VITE_*` variable,
frontend code, build arguments, images, examples or GitHub Actions logs.

## Rotation procedure

1. In Google Cloud Console → APIs & Services → Credentials, select the project that
   owns the Drive key. Create a replacement API key with access limited to Google
   Drive API. Apply server IP restrictions when the backend has stable egress IPs.
2. Store the replacement in the backend's secret environment or
   `APP-GYM-BE/.env`, which is excluded from Git. Recreate the backend:
   `docker compose up -d --force-recreate backend`.
3. Confirm backend health and a Drive catalog read using the replacement, then
   delete/revoke the old key in Google Cloud. Confirm the old key is rejected.
4. Check Google Cloud usage, quotas and logs for unexpected consumption. Never
   paste credentials or provider response bodies into issues or support chats.

Cloud rotation and the deployed backend environment require an authenticated
administrator; repository changes alone do not perform those steps.

## Netlify

This repository currently describes a Docker backend, not a Netlify backend.
If a deployment uses Netlify Functions, set the replacement only as a server-side
runtime secret and redeploy the functions. A static Vite build cannot keep API
keys private. Do not configure `VITE_GOOGLE_DRIVE_API_KEY`.

## Automated checks

`python3 scripts/check-secrets.py` scans tracked files for high-confidence literal
credentials and prints only path, line and rule. CI runs this on pushes and pull
requests. It explicitly detects keys embedded inside `${VAR:-...}` defaults.
This targeted check supplements a full Gitleaks scan; it is not a guarantee that
no secrets exist, and it does not revoke credentials or purge Git history.

## Validation

The three new Drive credential-handling tests and the existing video-sync tests
pass. The backend suite has two pre-existing routine-generator failures; both were
reproduced from the unchanged parent revision. Five database tests are skipped
without a test database. These are unrelated to the credential changes.
