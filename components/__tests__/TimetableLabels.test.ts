import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WeeklyTimetable } from "../WeeklyTimetable";
import { subjectShort } from "@/lib/subjectShort";
import type { PublishedSession } from "@/lib/publishedTimetable";

const base: PublishedSession = {
  entry_id: "S3A-09", branch: "CSE-AI", semester: "3", section: "A", batch: "A2",
  day: "Wed", start_time: "08:00", end_time: "10:00",
  course_code: "26ECAC204", course_name: "Algorithms Lab", session_type: "lab",
  faculty_id: "MP;PK", faculty_name: "Mr Maheshgouda P; Mr Pavan", room_id: "LHC201", expected_students: 0,
};
const partner: PublishedSession = { ...base, entry_id: "S3A-10", batch: "A1", course_code: "26ECAC202",
  course_name: "Database Applications Lab", faculty_id: "JP;AN", faculty_name: "Ms. Jyothi Patil; Ms Aishwarya N", room_id: "LAB6" };

describe("subject short names", () => {
  it("uses the department's abbreviations", () => {
    expect(subjectShort({ course_name: "Deep Learning", session_type: "theory" })).toBe("DL");
    expect(subjectShort({ course_name: "Deep Learning Lab", session_type: "lab" })).toBe("DL Lab");
    expect(subjectShort({ course_name: "Database Management System" })).toBe("DBMS");
    expect(subjectShort({ course_name: "Discrete Mathematical Structures" })).toBe("DMS");
    expect(subjectShort({ course_name: "Algorithms Lab", session_type: "lab" })).toBe("DAA Lab");
    expect(subjectShort({ course_name: "Mini Project" })).toBe("Mini Project");
  });
  it("falls back to initials, keeping acronyms", () => {
    expect(subjectShort({ course_name: "Natural Language Processing" })).toBe("NLP");
    expect(subjectShort({ course_name: "Applied AI Systems" })).toBe("AAIS");
  });
});

describe("weekly timetable cells", () => {
  for (const expandable of [false, true]) it(`puts parallel batches in one cell without course codes (expandable=${expandable})`, () => {
    const html = renderToStaticMarkup(createElement(WeeklyTimetable, { rows: [base, partner], expandable }));
    expect(html).not.toContain("26ECAC");
    expect(html.match(/weekly-session/g)).toHaveLength(1);
    expect(html.match(/<tr>/g)).toHaveLength(1 + 6);
    const a1 = html.indexOf("A1 · DBA Lab"), a2 = html.indexOf("A2 · DAA Lab");
    expect(a1).toBeGreaterThan(-1);
    expect(a2).toBeGreaterThan(a1);
    expect(html).toContain(" / ");
  });
  it("keeps sessions with different times on separate rows", () => {
    const html = renderToStaticMarkup(createElement(WeeklyTimetable, { rows: [base, { ...partner, end_time: "09:00" }] }));
    expect(html.match(/weekly-session/g)).toHaveLength(2);
  });
});
