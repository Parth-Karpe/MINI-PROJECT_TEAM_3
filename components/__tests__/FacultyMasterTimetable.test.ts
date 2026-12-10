import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { FacultyMasterTimetable } from "../FacultyMasterTimetable";
import type { PublishedSession } from "@/lib/publishedTimetable";

const row = (id: string, semester: string, section: string, day: string, start: string, end: string): PublishedSession => ({
  entry_id: id, branch: "CSE-AI", semester, section, batch: "", day, start_time: start, end_time: end,
  course_code: "X", course_name: "Deep Learning", session_type: "theory", faculty_id: "DK", faculty_name: "Dheeraj Kumar",
  room_id: "LHC307", expected_students: 0,
});

it("shows every class in one grid, coloured per class and shaded by status", () => {
  // Wednesday 2026-12-16, 10:30
  const html = renderToStaticMarkup(createElement(FacultyMasterTimetable, { clock: "2026-12-16T10:30", rows: [
    row("a", "5", "A", "Mon", "09:00", "10:00"), row("b", "5", "B", "Wed", "10:15", "11:15"), row("c", "3", "A", "Fri", "09:00", "10:00"),
  ] }));
  expect(html.match(/fm-session/g)).toHaveLength(3);
  expect(html).toContain("fm-completed"); expect(html).toContain("fm-running"); expect(html).toContain("fm-upcoming");
  expect(new Set(html.match(/--fm-h:\d+/g)).size).toBe(3);
  expect(html.indexOf("Sem 3 · Div A")).toBeLessThan(html.indexOf("Sem 5 · Div A"));
});
