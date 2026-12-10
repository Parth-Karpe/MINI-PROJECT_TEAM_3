/**
 * End to end: the real /api/publication and /api/workflow route handlers talking to a real
 * workflow engine over HTTP. Only sign-in and the local JSON store are replaced.
 *
 * Run (engine on a throwaway SQLite folder, never Supabase):
 *   CAMPUS_GATEWAY_SECRET=e2e python scripts/run_test_engine.py 8765 <empty scratch folder>
 *   ENGINE_E2E_URL=http://127.0.0.1:8765 CAMPUS_GATEWAY_SECRET=e2e npx vitest run lib/__tests__/sectionWorkflow.e2e.test.ts
 * Skipped when ENGINE_E2E_URL is not set. Each run needs a fresh engine folder.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../publicationStore", () => {
  let saved: unknown = null;
  return {
    readPublication: () => structuredClone(saved ?? { draft: null, approved: null, studentSection: "A", studentBatch: "A1" }),
    savePublication: (state: unknown) => { saved = structuredClone(state); },
  };
});
vi.mock("../localAuth", () => ({
  identityFromCookie: (cookie: string) => (cookie ? JSON.parse(cookie) : null),
  authConfig: () => ({ secret: process.env.CAMPUS_GATEWAY_SECRET, accounts: [] }),
  provisionStaff: vi.fn(), mapStudents: vi.fn(),
}));

import { GET, POST } from "../../app/api/publication/route";
import { POST as WORKFLOW } from "../../app/api/workflow/route";
import type { PublishedSession } from "../publishedTimetable";

const ENGINE = process.env.ENGINE_E2E_URL;
type Actor = Record<string, unknown>;
const ADMIN: Actor = { id: "ADMIN", name: "Admin", role: "admin" };
const HOD: Actor = { id: "HOD-CSAI", name: "HOD", role: "hod" };
const faculty = (id: string): Actor => ({ id, name: id, role: "faculty", facultyId: id });
const STUDENT: Actor = { id: "01FE24BCI062", name: "Student", role: "student", semester: 5, section: "A", batch: "A1" };

const call = async (actor: Actor, body: Record<string, unknown>) => {
  const res = await POST(new Request("http://localhost/api/publication", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", cookie: JSON.stringify(actor) } }));
  return { status: res.status, body: await res.json() };
};
const read = async (actor: Actor) => (await GET(new Request("http://localhost/api/publication", { headers: { cookie: JSON.stringify(actor) } }))).json();
const workflow = async (actor: Actor, action: string, payload: Record<string, unknown> = {}) => {
  const res = await WORKFLOW(new Request("http://localhost/api/workflow", { method: "POST", body: JSON.stringify({ action, payload }), headers: { "Content-Type": "application/json", cookie: JSON.stringify(actor) } }));
  return { status: res.status, body: await res.json() };
};

// The full 20-column contract.
const HEADER = "entry_id,day,start_time,end_time,branch,semester,section,batch,course_code,course_name,session_type,faculty_id,faculty_name,room_id,expected_students,division,subgroup,source_faculty_codes,co_faculty_ids,source_course_abbreviation";
type Spec = [id: string, day: string, start: string, end: string, batch: string, course: string, kind: string, faculty: string, room: string, students: number, co?: string];
function section(sem: number, div: string, edit: (rows: Spec[]) => Spec[] = rows => rows): string {
  const p = `${sem}${div}`, F = (n: number) => `F${p}${n}`;
  const rows: Spec[] = [
    [`${p}-01`, "Mon", "09:00", "10:00", "", `C${sem}01`, "theory", F(1), `CR${p}`, 60],
    [`${p}-02`, "Tue", "10:00", "11:00", "", `C${sem}02`, "theory", F(2), `CR${p}`, 60],
    [`${p}-03`, "Wed", "11:15", "13:15", `${div}1`, `C${sem}01`, "lab", F(1), `LAB${p}1`, 30, F(3)],
    [`${p}-04`, "Wed", "11:15", "13:15", `${div}2`, `C${sem}01`, "lab", F(2), `LAB${p}2`, 30],
    [`${p}-05`, "Thu", "14:00", "15:00", "", `C${sem}02`, "tutorial", F(2), `CR${p}`, 60],
    [`${p}-06`, "Fri", "15:00", "17:00", "", `C${sem}03`, "project", F(3), `CR${p}`, 60],
  ];
  return [HEADER, ...edit(rows).map(([id, day, s, e, batch, course, kind, fac, room, n, co]) =>
    [id, day, s, e, "CSE-AI", sem, div, batch, course, `Course ${course}`, kind, fac, fac, room, n, div, batch, fac, co || "", course].join(","))].join("\n");
}
const SECTIONS = [3, 5, 7].flatMap(sem => ["A", "B"].map(div => ({ sem, div, key: `${sem}-${div}` })));
const facultyIds = SECTIONS.flatMap(({ sem, div }) => [1, 2, 3].map(n => `F${sem}${div}${n}`));
const facultyCsv = ["id,name", ...facultyIds.map(id => `${id},Faculty ${id}`)].join("\n");
const resourcesCsv = ["room_id,name,type,capacity,building,exclusive_use", ...SECTIONS.flatMap(({ sem, div }) =>
  [`CR${sem}${div},Classroom ${sem}${div},classroom,70,Main,yes`, `LAB${sem}${div}1,Lab ${sem}${div}1,lab,35,Main,yes`, `LAB${sem}${div}2,Lab ${sem}${div}2,lab,35,Main,yes`])].join("\n");
const mappingCsv = ["faculty_id,course_code,course_name,semester,section,batch,session_type", ...SECTIONS.flatMap(({ sem, div }) => {
  const F = (n: number) => `F${sem}${div}${n}`, c = (n: number) => `C${sem}0${n}`;
  return [`${F(1)},${c(1)},,${sem},${div},,theory`, `${F(2)},${c(2)},,${sem},${div},,theory`, `${F(1)},${c(1)},,${sem},${div},${div}1,lab`, `${F(3)},${c(1)},,${sem},${div},${div}1,lab`,
    `${F(2)},${c(1)},,${sem},${div},${div}2,lab`, `${F(2)},${c(2)},,${sem},${div},,tutorial`, `${F(3)},${c(3)},,${sem},${div},,project`];
})].join("\n");
// C301 for III-A: 1 h lecture, 0 tutorial, 2 h practical per batch.
const goodLtp = "semester,section,course_code,l_hours,t_hours,p_hours\n3,A,C301,1,0,2";
const badLtp = "semester,section,course_code,l_hours,t_hours,p_hours\n3,A,C301,1,0,4";

const upload = (sem: number, div: string, csv: string, filename = `semester_${sem}_division_${div}.csv`) =>
  call(ADMIN, { action: "upload-section", semester: sem, division: div, filename, csv });
const draftRows = async (): Promise<PublishedSession[]> => (await read(ADMIN)).draft?.rows || [];
const bySection = (rows: PublishedSession[]) => {
  const map: Record<string, PublishedSession[]> = {};
  for (const r of rows) (map[`${r.semester}-${r.section}`] ||= []).push(r);
  return map;
};
const nextMonday = () => { const d = new Date(); d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7 || 7)); return d.toISOString().slice(0, 10); };

describe.skipIf(!ENGINE)("Section-wise timetable workflow against the real engine", () => {
  beforeAll(async () => {
    process.env.ALGORITHM_ENGINE_URL = ENGINE;
    const fresh = await workflow(ADMIN, "view");
    if (fresh.body.publication || fresh.body.draft) throw new Error("Start the engine on an empty scratch folder for each run.");
    for (const [action, csv] of [["faculty-master", facultyCsv], ["import-resources", resourcesCsv], ["subject-mapping", mappingCsv], ["import-ltp", goodLtp]])
      expect((await call(ADMIN, { action, csv })).status, action).toBe(200);
  });

  it("Test 1: uploading III-A stores III-A", async () => {
    const res = await upload(3, "A", section(3, "A"));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ section: "III-A", imported: 6, totalSessions: 6 });
    const state = await read(ADMIN);
    expect(Object.keys(bySection(state.draft.rows))).toEqual(["3-A"]);
    expect(state.draft.sections["3-A"].filename).toBe("semester_3_division_A.csv");
  });

  it("Test 2: uploading III-B keeps III-A", async () => {
    const before = bySection(await draftRows())["3-A"];
    expect((await upload(3, "B", section(3, "B"))).status).toBe(200);
    const after = bySection(await draftRows());
    expect(Object.keys(after).sort()).toEqual(["3-A", "3-B"]);
    expect(after["3-A"]).toEqual(before);
  });

  it("Test 3: uploading V-A and V-B keeps all four sections", async () => {
    expect((await upload(5, "A", section(5, "A"))).status).toBe(200);
    expect((await upload(5, "B", section(5, "B"))).status).toBe(200);
    expect(Object.keys(bySection(await draftRows())).sort()).toEqual(["3-A", "3-B", "5-A", "5-B"]);
  });

  it("Test 4: uploading VII-A and VII-B keeps all six sections, with no findings", async () => {
    expect((await upload(7, "A", section(7, "A"))).status).toBe(200);
    expect((await upload(7, "B", section(7, "B"))).status).toBe(200);
    const state = await read(ADMIN);
    expect(Object.keys(bySection(state.draft.rows)).sort()).toEqual(SECTIONS.map(s => s.key).sort());
    expect(state.draft.rows).toHaveLength(36);
    expect(Object.keys(state.draft.sections).sort()).toEqual(SECTIONS.map(s => s.key).sort());
    expect(state.draft.findings).toEqual([]);
    expect(state.draft.warnings).toEqual([]);
    expect(state.review).toMatchObject({ sessions: 36, faculty: { checked: true, missing: [] }, rooms: { checked: true, missing: [] } });
    expect(state.review.faculty.references).toBe(42); // 36 rows + 6 co-faculty on the A1/B1 labs
    expect(state.ltp.violations).toEqual([]);
  });

  it("Test 5: re-uploading V-A replaces only V-A", async () => {
    const before = bySection(await draftRows());
    const changed = section(5, "A", rows => rows.filter(r => r[0] !== "5A-06").map(r => r[0] === "5A-02" ? [r[0], r[1], "11:15", "12:15", ...r.slice(4)] as unknown as Spec : r));
    const res = await upload(5, "A", changed, "semester_5_division_A_v2.csv");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ imported: 5, totalSessions: 35 });
    const state = await read(ADMIN), after = bySection(state.draft.rows);
    expect(after["5-A"].map(r => r.entry_id)).toEqual(["5A-01", "5A-02", "5A-03", "5A-04", "5A-05"]);
    expect(after["5-A"].find(r => r.entry_id === "5A-02")!.start_time).toBe("11:15");
    for (const key of ["3-A", "3-B", "5-B", "7-A", "7-B"]) expect(after[key], key).toEqual(before[key]);
    expect(state.draft.sections["5-A"].filename).toBe("semester_5_division_A_v2.csv");
    expect(state.draft.sections["3-A"].filename).toBe("semester_3_division_A.csv");
    expect((await upload(5, "A", section(5, "A"))).status).toBe(200); // restore
  });

  it("Test 6: a faculty clash between III-A and VII-B (different files) is detected", async () => {
    const clash = section(7, "B", rows => rows.map(r => r[0] === "7B-01" ? [...r.slice(0, 7), "F3A1", ...r.slice(8)] as Spec : r));
    const res = await upload(7, "B", clash);
    expect(res.status).toBe(200);
    const state = await read(ADMIN);
    const finding = state.draft.findings.find((f: string) => f.includes("faculty overlaps"));
    expect(finding).toBe("3A-01 / 7B-01 (Mon): faculty overlaps (F3A1) — 3A-01 [III-A] and 7B-01 [VII-B].");
    expect(state.draft.warnings).toContain("7B-01: F3A1 is not mapped to C701 for VII-B (theory).");
    const approve = await call(HOD, { action: "approve", draftId: state.draft.id, termStart: "2026-09-07", termEnd: "2027-06-30" });
    expect(approve.status).toBe(400);
    expect(approve.body.error).toContain("F3A1");
    expect((await upload(7, "B", section(7, "B"))).status).toBe(200);
    expect((await read(ADMIN)).draft.findings).toEqual([]);
  });

  it("Test 7: a room clash between V-A and VII-B (different files) is detected", async () => {
    const clash = section(7, "B", rows => rows.map(r => r[0] === "7B-02" ? [...r.slice(0, 8), "CR5A", r[9]] as unknown as Spec : r));
    expect((await upload(7, "B", clash)).status).toBe(200);
    const findings: string[] = (await read(ADMIN)).draft.findings;
    expect(findings).toContain("5A-02 / 7B-02 (Tue): room CR5A overlaps — 5A-02 [V-A] and 7B-02 [VII-B].");
    expect((await upload(7, "B", section(7, "B"))).status).toBe(200);
  });

  it("Test 8: an unknown faculty ID gives the Admin a clear error and blocks approval", async () => {
    const bad = section(3, "A", rows => rows.map(r => r[0] === "3A-02" ? [...r.slice(0, 7), "ZZ99", ...r.slice(8)] as Spec : r));
    const res = await upload(3, "A", bad);
    expect(res.status).toBe(200);
    expect(res.body.review.faculty.missing).toEqual(["ZZ99 (3A-02)"]);
    const state = await read(ADMIN);
    expect(state.draft.findings).toContain("Faculty ID ZZ99 (3A-02) is not in the faculty master.");
    const approve = await call(HOD, { action: "approve", draftId: state.draft.id });
    expect(approve.status).toBe(400);
    expect(approve.body.error).toContain("Faculty ID ZZ99 (3A-02) is not in the faculty master.");
    // Rows outside the chosen section, and bad times, are rejected at upload with every row listed.
    const wrong = await upload(3, "A", section(3, "B"));
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toContain("III-A: 6 invalid row(s), nothing was imported.");
    const times = await upload(3, "A", section(3, "A").replace("09:00,10:00", "9am,10:00").replace("10:00,11:00", "10:00,25:00"));
    expect(times.body.error).toMatch(/2 invalid row\(s\).*Row 2: start_time must be 24-hour HH:MM.*Row 3: end_time must be 24-hour HH:MM/);
    expect((await upload(3, "A", section(3, "A"))).status).toBe(200);
    expect((await read(ADMIN)).draft.findings).toEqual([]);
  });

  let published: { id: string; rows: PublishedSession[]; sections?: Record<string, unknown> };
  it("Test 9: a failed publication leaves the published timetable unchanged", async () => {
    const draft = (await read(ADMIN)).draft;
    const ok = await call(HOD, { action: "approve", draftId: draft.id, termStart: "2026-09-07", termEnd: "2027-06-30" });
    expect(ok.status).toBe(200);
    published = (await workflow(HOD, "view")).body.publication;
    expect(published.rows).toHaveLength(36);
    expect(Object.keys(published.sections || {})).toHaveLength(6);

    // (a) Conflicting re-upload: blocked by the approval check.
    const clash = section(5, "A", rows => rows.map(r => r[0] === "5A-02" ? [r[0], "Mon", "09:00", "10:00", ...r.slice(4)] as unknown as Spec : r));
    expect((await upload(5, "A", clash)).status).toBe(200);
    let state = await read(ADMIN);
    expect(Object.keys(bySection(state.draft.rows))).toHaveLength(6); // built on the published sections
    expect(state.draft.findings.some((f: string) => f.includes("section/batch overlaps"))).toBe(true);
    expect((await call(HOD, { action: "approve", draftId: state.draft.id })).status).toBe(400);
    expect((await workflow(HOD, "view")).body.publication).toEqual(published);

    // (b) Clean rows but wrong L:T:P rule: rejected by the engine's own publish check.
    expect((await upload(5, "A", section(5, "A"))).status).toBe(200);
    expect((await call(ADMIN, { action: "import-ltp", csv: badLtp })).status).toBe(200);
    state = await read(ADMIN);
    expect([...state.draft.findings].sort()).toEqual(["L:T:P S3 A/A1 C301: required [1, 0, 4], scheduled [1.0, 0, 2.0]", "L:T:P S3 A/A2 C301: required [1, 0, 4], scheduled [1.0, 0, 2.0]"]);
    const rejected = await POST(new Request("http://localhost/api/publication", { method: "POST", headers: { cookie: JSON.stringify(HOD) },
      body: JSON.stringify({ action: "approve", draftId: state.draft.id, termStart: "2026-09-07", termEnd: "2027-06-30" }) }));
    expect(rejected.status).toBe(400);
    expect((await rejected.json()).error).toContain("L:T:P");
    expect((await workflow(HOD, "view")).body.publication).toEqual(published);

    expect((await call(ADMIN, { action: "import-ltp", csv: goodLtp })).status).toBe(200);
    expect((await call(HOD, { action: "approve", draftId: state.draft.id, termStart: "2026-09-07", termEnd: "2027-06-30" })).status).toBe(200);
    published = (await workflow(HOD, "view")).body.publication;
  });

  it("Test 10: student timetable, faculty booking, HOD approval and waitlist still work", async () => {
    const student = await read(STUDENT);
    expect(student.draft).toBeNull();
    expect(student.approved.rows.map((r: PublishedSession) => r.entry_id).sort()).toEqual(["5A-01", "5A-02", "5A-03", "5A-05", "5A-06"]);
    const teacher = await read(faculty("F5A2"));
    expect(teacher.approved.rows.map((r: PublishedSession) => r.entry_id).sort()).toEqual(["5A-02", "5A-04", "5A-05"]);

    const date = nextMonday();
    const booking = (who: string, source: string) => workflow(faculty(who), "request", { kind: "booking", source_id: source, date, start: "16:00", end: "17:00", room_id: "CR3B", reason: "Department seminar", expected_students: 40 });
    const first = await booking("F5A1", "5A-01"), second = await booking("F7B1", "7B-01");
    expect(first.status).toBe(200); expect(second.status).toBe(200);
    expect(first.body.validation).toBe("Currently feasible");
    expect((await workflow(HOD, "resolve")).status).toBe(200);
    const requests = (await workflow(HOD, "view", { date })).body.requests;
    const status = (id: string) => requests.find((r: { id: string }) => r.id === id).status;
    expect([status(first.body.id), status(second.body.id)].sort()).toEqual(["approved", "waitlisted"]);
    const winner = status(first.body.id) === "approved" ? "F5A1" : "F7B1", loser = winner === "F5A1" ? "F7B1" : "F5A1";
    const booked = async (who: string) => (await workflow(faculty(who), "view", { date })).body.rows.some((r: PublishedSession) => r.room_id === "CR3B" && r.start_time === "16:00");
    expect(await booked(winner)).toBe(true);
    expect(await booked(loser)).toBe(false);
    // The published base timetable itself is not altered by the booking.
    expect((await workflow(HOD, "view")).body.publication).toEqual(published);
  });
});
