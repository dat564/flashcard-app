import { describe, it, expect } from "vitest";
import { gradeTyped, suggestedRating, typoDistance } from "../src/lib/typing";

const words = ["adapt", "adopt", "employer", "employee", "approve (of)"].map((word, id) => ({ id, word }));
const g = (value, word, shown) => gradeTyped(value, { word, shown, words });

describe("gradeTyped", () => {
  it("bỏ qua hoa/thường, khoảng trắng, gạch nối, dấu", () => {
    expect(g("  Invoice ", "invoice")).toBe("exact");
    expect(g("make up", "make-up")).toBe("exact");
    expect(g("resume", "résumé")).toBe("exact");
    expect(g("o'clock", "o’clock")).toBe("exact");
  });

  it("chấp nhận các cách viết của mục từ đặc biệt", () => {
    for (const v of ["approve", "approve of"]) expect(g(v, "approve (of)")).toBe("exact");
    for (const v of ["actor", "actress"]) expect(g(v, "actor, actress")).toBe("exact");
    for (const v of ["in favor of", "in favour"]) expect(g(v, "in favour/favor (of)")).toBe("exact");
    expect(g("give up", "give (sth) up")).toBe("exact");
    expect(g("a lot of", "lot: a lot (of))")).toBe("exact");
    expect(g("first come", "first-come, first-served")).toBe("wrong");
  });

  it("lỗi chính tả nhẹ là gần đúng, nhưng từ ngắn phải đúng hẳn", () => {
    expect(g("recieve", "receive")).toBe("close");
    expect(g("accomodation", "accommodation")).toBe("close");
    expect(g("fea", "fee")).toBe("wrong");
    expect(g("banana", "invoice")).toBe("wrong");
    expect(g("  ", "invoice")).toBe("wrong");
  });

  it("nhầm sang một từ có thật là sai, không phải lỗi gõ", () => {
    expect(g("adopt", "adapt")).toBe("wrong");
    expect(g("employee", "employer")).toBe("wrong");
  });

  it("Điền câu: cần đúng dạng trong câu, từ gốc thì báo sai dạng", () => {
    expect(g("abandoned", "abandon", "abandoned")).toBe("exact");
    expect(g("abandon", "abandon", "abandoned")).toBe("form");
    expect(g("abandonned", "abandon", "abandoned")).toBe("close");
  });

  it("đảo hai chữ liền nhau tính một lỗi", () => expect(typoDistance("recieve", "receive")).toBe(1));

  it("gợi ý mức chấm", () => {
    expect(["exact", "form", "close", "wrong", "blank"].map(suggestedRating)).toEqual(["good", "good", "good", "again", "again"]);
  });
});
