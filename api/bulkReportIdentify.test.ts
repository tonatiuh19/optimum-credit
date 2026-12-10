import { describe, expect, it } from "vitest";
import { bulkReportDateIso, bulkReportFileNameHints, bulkReportTextHints, scoreBulkReportCandidate } from "./index";

const pdf = (header: string) => {
  const h = bulkReportTextHints(header);
  return { ...h, fullText: header };
};

describe("bulk report upload — file name hints", () => {
  it("reads round and name from Lika's naming", () => {
    expect(bulkReportFileNameHints("R3_Jeffrey Carl Lewis_Ultra 4K 3B Report.pdf")).toEqual({ round: 3, tokens: ["jeffrey", "carl", "lewis"], before: false });
    expect(bulkReportFileNameHints("R10_ KAREN CHIHUAHUA_Ultra 4K 3B Report.pdf").round).toBe(10);
    expect(bulkReportFileNameHints("Round 2 - Ana López.pdf")).toEqual({ round: 2, tokens: ["ana", "lopez"], before: false });
  });
  it("no round when the file name has none", () => {
    expect(bulkReportFileNameHints("fernando_ramos.pdf")).toEqual({ round: null, tokens: ["fernando", "ramos"], before: false });
  });
});

describe("bulk report upload — client scoring", () => {
  const smartCredit = "Credit Scores\nPersonal Information\nCredit Report Date\nName\n12/03/2026 \t12/03/2026\nJEFFREY C LEWIS \tJEFFREY LEWIS\n1975 \t1975\nCOSTA MESA CA 92626";

  it("middle name stored in last name still matches the PDF name (sure)", () => {
    const r = scoreBulkReportCandidate({ first_name: "Jeffrey", last_name: "Carl Lewis" }, pdf(smartCredit), { tokens: [] });
    expect(r.reasons).toContain("name_in_pdf");
    expect(r.strong).toBe(true);
  });

  it("ZIP and birth year add confidence", () => {
    const r = scoreBulkReportCandidate(
      { first_name: "Jeffrey", last_name: "Lewis", zip: "92626", date_of_birth: "1975-06-01" },
      pdf(smartCredit),
      bulkReportFileNameHints("R3_Jeffrey Lewis.pdf"),
    );
    expect(r.reasons).toEqual(expect.arrayContaining(["name_in_pdf", "name_in_file", "zip", "birth_year"]));
    expect(r.score).toBe(100);
  });

  it("same last name, different first name is weak (never sure)", () => {
    const r = scoreBulkReportCandidate({ first_name: "Jason", last_name: "Hall" }, pdf("Name\nKAILAN C HALL"), bulkReportFileNameHints("R4_Kailan Halll.pdf"));
    expect(r.strong).toBe(false);
    expect(r.score).toBeLessThan(40);
  });

  it("file name typo is tolerated (one letter)", () => {
    const r = scoreBulkReportCandidate({ first_name: "Kailan", last_name: "Hall" }, pdf(""), bulkReportFileNameHints("R4_Kailann Hall.pdf"));
    expect(r.reasons).toContain("name_in_file");
    // File name alone (no PDF text, no ZIP / birth year) is a suggestion, not a sure match.
    expect(r.strong).toBe(false);
  });

  it("two-word last names printed joined still match", () => {
    const r = scoreBulkReportCandidate({ first_name: "Nitzia", last_name: "Chama Villa" }, pdf("Name\nNITZIA ANAHI CHAMAVILLA"), { tokens: [] });
    expect(r.reasons).toContain("name_in_pdf");
  });
});

describe("bulk report upload — report date (all report types)", () => {
  it("SmartCredit parser date (MM/DD/YYYY)", () => {
    expect(bulkReportDateIso("12/03/2026", "")).toBe("2026-12-03");
  });
  it("MyFreeScoreNow / Equifax 3B 'Report Date' row", () => {
    const text = "powered by\nThree Bureau Credit Report\nJane Doe\n-- 1 of 65 --\nReport Date September 16, 2026 September 16, 2026 September 16, 2026";
    expect(bulkReportDateIso(null, text)).toBe("2026-09-16");
  });
  it("falls back to a date alone in the header", () => {
    expect(bulkReportDateIso(null, "powered by\nThree Bureau Credit Report\nJane Doe\nNovember 13, 2026")).toBe("2026-11-13");
  });
  it("never invents a date", () => {
    expect(bulkReportDateIso(null, "Name\nJANE DOE\nBalance $1,234 opened 1999")).toBeNull();
    expect(bulkReportDateIso("13/45/2026", "")).toBeNull();
  });
});

describe("bulk report upload — file name edge cases", () => {
  it.each([
    ["r3_jane doe.pdf", 3],
    ["R03_Jane Doe.pdf", 3],
    ["Round 3 - Jane Doe.pdf", 3],
    ["Jane Doe R3.pdf", 3],
    ["Jane_Doe_R12_Ultra 4K 3B Report.pdf", 12],
    ["R3_Jane Doe", 3],
    ["Jane Doe.pdf", null],
    ["R0_Jane Doe.pdf", null],
    ["R99_Jane Doe.pdf", null],
    ["Report 2026-11-03.pdf", null],
    ["Ultra 4K 3B Report.pdf", null],
  ])("%s → round %s", (name, round) => {
    expect(bulkReportFileNameHints(name).round).toBe(round);
  });
  it("accents and punctuation are normalized; provider words are ignored", () => {
    expect(bulkReportFileNameHints("R2_José Peña-Núñez (copy).pdf").tokens).toEqual(["jose", "pena", "nunez"]);
    expect(bulkReportFileNameHints("R2_SmartCredit Ultra 4K 3B Report.pdf").tokens).toEqual([]);
  });
});

describe("bulk report upload — enrollment (Before) file names", () => {
  it.each([
    "Before_Jane Doe_Ultra 4K 3B Report.pdf",
    "before jane doe.pdf",
    "Jane Doe - Enrollment.pdf",
    "Jane_Doe_Baseline.pdf",
    "Antes_Jane Doe.pdf",
    "R0_Jane Doe.pdf",
    "Jane Doe (initial).pdf",
  ])("%s → Before (no round, name kept)", (name) => {
    const h = bulkReportFileNameHints(name);
    expect(h.before).toBe(true);
    expect(h.round).toBeNull();
    expect(h.tokens).toEqual(["jane", "doe"]);
  });
  it.each(["R1_Jane Doe.pdf", "Jane Beforeman R2.pdf", "R3_Antesana Ruiz.pdf"])("%s is not a Before", (name) => {
    expect(bulkReportFileNameHints(name).before).toBe(false);
  });
});

describe("bulk report upload — relatives with the same first and last name", () => {
  const zone = "Name\nJOSE A QUIROZ \tJOSE QUIROZ \tJOSE QUIROZ\n1980";
  const h = { ...bulkReportTextHints(zone), fullText: zone };
  it("the middle initial in the report ranks the right person first", () => {
    const antonio = scoreBulkReportCandidate({ first_name: "Jose Antonio", last_name: "Quiroz-Santos" }, h, { tokens: [] });
    const cristobal = scoreBulkReportCandidate({ first_name: "Jose Cristobal", last_name: "Quiroz Santos" }, h, { tokens: [] });
    expect(antonio.reasons).toContain("middle_initial");
    expect(antonio.score).toBeGreaterThan(cristobal.score);
    // Still close: the bulk screen never marks this "sure" (staff confirm).
    expect(antonio.score - cristobal.score).toBeLessThan(25);
  });
  it("a full middle name counts more than an initial", () => {
    const z = "Name\nJOSE ANTONIO QUIROZ";
    const r = scoreBulkReportCandidate({ first_name: "Jose Antonio", last_name: "Quiroz" }, { ...bulkReportTextHints(z), fullText: z }, { tokens: [] });
    expect(r.reasons).toContain("middle_name");
  });
});
