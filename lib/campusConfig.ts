/**
 * Department-wide settings in one place. Change them here instead of in the
 * screens that show them. The Python engine keeps its own copy of the term
 * dates in src/algorithm_engine/campus_workflow.py (DEFAULT_TERM_START/END).
 */

/** Shown in the sidebar, timetable headings and stats page. */
export const DEPARTMENT_LABEL = "CSE (AI)";

/** Branch codes accepted in timetable CSVs (letters only, upper case). */
export const ALLOWED_BRANCHES = ["CSEAI", "CSAI", "CSE"];

/** Teaching term the HOD publishes for unless they pick other dates. */
export const DEFAULT_TERM = { start: "2026-09-07", end: "2026-12-29" };

/** Class group every student USN signs in with until Admin maps another. */
export const DEFAULT_STUDENT_GROUP = { semester: 5, section: "A", batch: "A1" };

/** Python engine address used when ALGORITHM_ENGINE_URL is not set (local development). */
export const LOCAL_ENGINE_URL = "http://127.0.0.1:8000";
