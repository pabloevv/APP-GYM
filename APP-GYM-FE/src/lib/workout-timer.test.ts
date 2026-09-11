import { describe, expect, it } from "vitest";
import { elapsedSeconds, remainingSeconds } from "./workout-timer";

describe("workout timer", () => {
  it("derives elapsed time from wall clock", () => {
    expect(elapsedSeconds(1_000, 10_900)).toBe(9);
  });

  it("does not lose rest time while updates are suspended", () => {
    expect(remainingSeconds(91_000, 31_100)).toBe(60);
    expect(remainingSeconds(91_000, 91_000)).toBe(0);
  });
});
