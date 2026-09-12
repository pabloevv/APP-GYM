import { describe, expect, it } from "vitest";
import { regionColor, regionGroups, regionsForView } from "./model";

describe("anatomical muscle mapping", () => {
  const regions = [...regionsForView("anterior"), ...regionsForView("posterior")];

  it("maps every supported exercise group to existing anatomical regions", () => {
    for (const prefixes of Object.values(regionGroups)) {
      for (const prefix of prefixes) {
        expect(regions.some(({ id }) => id.startsWith(prefix)), prefix).toBe(true);
      }
    }
  });

  it("replaces the original head regions while keeping detailed anatomy", () => {
    expect(regionsForView("anterior")).toHaveLength(38);
    expect(regionsForView("posterior")).toHaveLength(48);
    expect(regions.some(({ id }) => ["head", "face", "head-back"].includes(id))).toBe(false);
  });

  it("keeps focus colors stable when other focus levels are absent", () => {
    expect(regionColor("chest-upper-left", [], [{ code: "chest", focus: "secondary", emphasis: 1 }])).toBe("#91b56b");
    expect(regionColor("chest-lower-right", [], [{ code: "chest", focus: "primary", emphasis: 1 }])).toBe("#bbf57a");
    expect(regionColor("lats-mid-left", [], [{ code: "back", focus: "stabilizer", emphasis: 1 }])).toBe("#718061");
  });

  it("uses strongest overlapping focus without coloring unrelated tissue", () => {
    expect(regionColor("gluteus-medius-left", [], [
      { code: "glutes", focus: "secondary", emphasis: 1 },
      { code: "abductors", focus: "primary", emphasis: 1 },
    ])).toBe("#bbf57a");
    expect(regionColor("knee-left", ["quads"], [])).toBe("#373c3d");
    expect(regionColor("tibialis-anterior-left", ["calves"], [])).toBe("#373c3d");
    expect(regionColor("calves-soleus-left", ["calves"], [])).toBe("#bbf57a");
  });
});
