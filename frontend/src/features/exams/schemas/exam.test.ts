import { describe, expect, it } from "vitest";
import { EXAM_CODE_PATTERN, suggestExamCode } from "./exam";

describe("suggestExamCode", () => {
  it("abbreviates the exam name", () => {
    expect(suggestExamCode("UTS Rekayasa Data 2026")).toBe("utsrekdat2026");
    expect(suggestExamCode("Ujian Basis Data")).toBe("ujibasdat");
    expect(suggestExamCode("UAS  Pemrograman Web - 2026/2027")).toBe("uaspemweb20262027");
    expect(suggestExamCode("Rékayasa_Perangkat Lunak")).toBe("rekperlun");
  });

  it("produces codes the API accepts", () => {
    for (const name of ["UTS Rekayasa Data 2026", "Kuis 1", "Ujian Akhir Semester Komputasi Awan Kelas IF-5A 2026"]) {
      expect(suggestExamCode(name)).toMatch(EXAM_CODE_PATTERN);
    }
  });
});
