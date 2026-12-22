import { describe, expect, it } from "vitest";
import { shuffle } from "./shuffle";

describe("shuffle", () => {
  it("returns a shuffled copy containing every item exactly once", () => {
    const items = [1, 2, 3, 4];
    const shuffled = shuffle(items, () => 0);

    expect(shuffled).toEqual([2, 3, 4, 1]);
    expect([...shuffled].sort()).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4]);
  });
});
