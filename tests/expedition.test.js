import { describe, it, expect } from "vitest";
import { bossChoices, bossWords, completedStages, stagesFor } from "../src/lib/expedition";

describe("chặng thám hiểm", () => {
  it("vùng nhiều từ có nhiều chặng hơn, luôn kết thúc bằng trùm cuối", () => {
    const small = stagesFor("events", 62);
    const big = stagesFor("general", 328);
    expect(small.map((s) => s.kind)).toEqual(["stop", "stop", "stop", "boss"]);
    expect(big.length).toBe(15);
    expect(big.filter((s) => s.kind === "mini").length).toBe(2);
    expect(big.at(-1).kind).toBe("boss");
    expect(new Set(big.map((s) => s.name)).size).toBe(big.length);
  });

  it("giữ vùng đã chinh phục và quy đổi tiến độ kiểu cũ", () => {
    const stages = stagesFor("office", 172);
    expect(completedStages({ conqueredRegions: { office: {} } }, "office", stages)).toHaveLength(stages.length);
    const old = completedStages({ completedLocations: { office: [0, 1] } }, "office", stages);
    expect(old.map((i) => stages[i].id)).toEqual(["s0", "s1", "s2"]);
    expect(completedStages({ completedStages: { office: ["s0", "m0"] } }, "office", stages)).toEqual([0, 4]);
  });

  it("trùm lấy đủ số từ không trùng; đáp án có đúng một nghĩa đúng", () => {
    const pool = Array.from({ length: 30 }, (_, i) => ({ id: i, meaning: `n${i}` }));
    expect(new Set(bossWords(pool, {}, 12).map((w) => w.id)).size).toBe(12);
    const c = bossChoices(pool[3], pool);
    expect(new Set(c).size).toBe(4);
    expect(c).toContain("n3");
  });
});
