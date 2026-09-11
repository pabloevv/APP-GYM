/** Calculations use wall-clock time so background timer throttling cannot lose time. */
export function elapsedSeconds(startedAt: number, now = Date.now()) {
  return Math.max(0, Math.floor((now - startedAt) / 1_000));
}

export function remainingSeconds(endsAt: number, now = Date.now()) {
  return Math.max(0, Math.ceil((endsAt - now) / 1_000));
}
