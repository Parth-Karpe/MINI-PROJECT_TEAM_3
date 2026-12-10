import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ScheduleImports } from "../ScheduleImports";
import { reviewDataset, sectionFromFilename, type PublishedSession, type Submission } from "@/lib/publishedTimetable";

const row = (entry_id: string, semester: string, section: string): PublishedSession => ({
  entry_id, day: "Mon", start_time: "09:00", end_time: "10:00", branch: "CSE-AI", semester, section, batch: "",
  course_code: "C1", course_name: "Course", session_type: "theory", faculty_id: entry_id, faculty_name: entry_id, room_id: "R" + entry_id, expected_students: 0,
});

describe("Admin section upload panel", () => {
  it("shows uploaded and pending sections and the draft review", () => {
    const rows = [row("A1", "3", "A"), row("B1", "5", "B")];
    const draft: Submission = { id: "d", filename: "Section-wise timetable", uploadedAt: "2026-12-10T00:00:00Z", rows, findings: [],
      sections: { "3-A": { filename: "semester_3_division_A.csv", uploadedAt: "2026-12-10T00:00:00Z", sessions: 1 } } };
    const html = renderToStaticMarkup(createElement(ScheduleImports, { draft, approved: null, busy: false, submit: async () => {},
      review: reviewDataset(rows, { faculty: [{ id: "A1", name: "A" }] }), references: { faculty: [{ id: "A1", name: "A" }] }, ltp: null }));
    for (const label of ["III-A", "III-B", "V-A", "V-B", "VII-A", "VII-B"]) expect(html).toContain(`<td>${label}</td>`);
    expect(html.match(/<td>Uploaded<\/td>/g)).toHaveLength(2);
    expect(html.match(/<td>Pending<\/td>/g)).toHaveLength(4);
    expect(html).toContain("semester_3_division_A.csv");
    expect(html).toContain("2 checked · 1 unknown faculty ID(s)");
    expect(html).toContain("B1 (B1)");
  });

  it("reads semester and division from the agreed file names", () => {
    expect(sectionFromFilename("semester_7_division_B.csv")).toEqual({ semester: 7, division: "B" });
    expect(sectionFromFilename("timetable.csv")).toBeNull();
  });
});
