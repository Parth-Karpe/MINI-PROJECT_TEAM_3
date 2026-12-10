import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { parsePublicationCsv, validatePublication, parseResourceCsv, parseSectionCsv, mergeSection, reviewDataset, sectionKey, sectionLabel, parseSubjectMappingCsv, parseLtpCsv, type ReferenceData, type Submission } from "@/lib/publishedTimetable";
import { readPublication, savePublication } from "@/lib/publicationStore";
import { parseStaffCsv, mergeStaff } from "@/lib/staffRegistry";
import {identityFromCookie,provisionStaff,mapStudents} from '@/lib/localAuth';
import {workflowCall} from '@/lib/workflowBridge';
import { DEFAULT_STUDENT_GROUP, DEFAULT_TERM, DIVISIONS, SEMESTERS } from "@/lib/campusConfig";
// Reference lists saved in the workflow engine (absent from older engines, which then skip these checks).
const references = (view: Record<string, unknown>): ReferenceData => ({
  faculty: (view.faculty_master as ReferenceData["faculty"]) || [],
  resources: (view.resource_master as ReferenceData["resources"]) || [],
  mapping: (view.subject_mapping as ReferenceData["mapping"]) || [],
});
const csvText = (csv: unknown) => { if (typeof csv !== "string" || csv.length > 2_000_000) throw new Error("Upload a CSV smaller than 2 MB."); return csv; };
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Local demo role selection, not production authentication.
export async function GET(req: Request) {
  try {
    const actor=identityFromCookie(req.headers.get('cookie')||'');if(!actor)return NextResponse.json({error:'Sign in first'},{status:401});
    const role = actor.role; const state = readPublication();
    const backend=await workflowCall(actor,'view');
    state.approved=backend.published?{...backend.approved_info,rows:backend.weekly_rows}:null;
    state.draft=backend.draft||null;
    if (role === "admin" || role === "hod") {
      // Re-check the draft against the current reference lists, so findings never go stale.
      const refs = references(backend);
      const review = state.draft ? reviewDataset(state.draft.rows, refs) : null;
      const ltp: string[] = backend.draft_compliance?.violations || [];
      if (state.draft && review) state.draft = { ...state.draft, findings: [...review.blocking, ...ltp.map(v => `L:T:P ${v}`)], warnings: review.warnings };
      return NextResponse.json({ ...state, review, references: { faculty: refs.faculty, mapping: refs.mapping, resources: refs.resources }, ltp: backend.draft_compliance || null, resources: backend.resources.map((resource: { id: string; name?: string }) => ({ ...resource, name: resource.name || resource.id })) });
    }
    if (role !== "faculty" && role !== "student") return NextResponse.json({ error: "Choose a demo role." }, { status: 400 });
    const rows = state.approved?.rows || [];
    const personalRows = rows;
    return NextResponse.json({ ...state, staff: undefined, resources: backend.resources.map((r:{id:string;type:string|null;capacity:number|null;building?:string})=>({...r,name:r.id})), draft: null, approved: state.approved ? { ...state.approved, rows: personalRows } : null,
      occupancy: backend.weekly_occupancy });
  } catch { return NextResponse.json({ error: "Could not read the saved timetable." }, { status: 500 }); }
}
export async function POST(req: Request) {
  try {
    const actor=identityFromCookie(req.headers.get('cookie')||'');if(!actor)return NextResponse.json({error:'Sign in first'},{status:401});
    const body = await req.json(); body.role=actor.role; const state = readPublication();
    if(body.action==='staff-provision'&&actor.role==='admin'){
      const record=state.staff?.find(r=>r.id===body.id);if(!record)throw new Error('Import the staff ID first');
      return NextResponse.json(provisionStaff(record.id,record.name,record.role));
    }
    if ((body.action === "staff-preview" || body.action === "staff-import") && body.role === "admin") {
      if (process.env.CAMPUS_AUTH_CONFIG_JSON) throw new Error('Hosted staff accounts are configured by the deployment administrator');
      const records = parseStaffCsv(body.csv, body.staffRole);
      const merged = mergeStaff(state.staff || [], records);
      if (body.action === "staff-preview") return NextResponse.json({ records, totalAfterImport: merged.length });
      state.staff = merged;
    } else if (body.action === "upload-section" && actor.role === "admin") {
      // One section file (e.g. Semester III Division A): replaces only that section and keeps the others.
      const semester = String(body.semester), division = String(body.division || "").toUpperCase();
      if (!SEMESTERS.map(String).includes(semester) || !DIVISIONS.includes(division)) throw new Error(`Choose semester ${SEMESTERS.join("/")} and division ${DIVISIONS.join("/")}.`);
      const incoming = parseSectionCsv(csvText(body.csv), semester, division);
      const current = await workflowCall(actor, "view");
      const base: Submission | null = current.draft || current.publication || null;
      const rows = mergeSection(base?.rows || [], incoming, semester, division);
      const review = reviewDataset(rows, references(current));
      const uploadedAt = new Date().toISOString();
      const sections = { ...(base?.sections || {}), [sectionKey(semester, division)]: { filename: String(body.filename || "timetable.csv").slice(0, 200), uploadedAt, sessions: incoming.length } };
      state.draft = { id: randomUUID(), filename: "Section-wise timetable", uploadedAt, rows, findings: review.blocking, warnings: review.warnings, sections };
      await workflowCall(actor, "upload_draft", { draft: state.draft, source_id: base?.id ?? null, require_base: true });
      savePublication(state);
      return NextResponse.json({ ok: true, section: sectionLabel(semester, division), imported: incoming.length, totalSessions: rows.length, review });
    } else if (body.action === "faculty-master" && actor.role === "admin") {
      // Reference list only: no login accounts are created (hosted logins stay in CAMPUS_AUTH_CONFIG_JSON).
      const records = parseStaffCsv(csvText(body.csv), "faculty").map(({ id, name }) => ({ id, name }));
      await workflowCall(actor, "faculty_master", { records });
      return NextResponse.json({ ok: true, imported: records.length });
    } else if (body.action === "subject-mapping" && actor.role === "admin") {
      const records = parseSubjectMappingCsv(csvText(body.csv));
      await workflowCall(actor, "subject_mapping", { records });
      return NextResponse.json({ ok: true, imported: records.length });
    } else if (body.action === "import-ltp" && actor.role === "admin") {
      const records = parseLtpCsv(csvText(body.csv));
      await workflowCall(actor, "course_rules", { records });
      return NextResponse.json({ ok: true, imported: records.length });
    } else if (body.action === "import-resources" && actor.role === "admin") {
      if (typeof body.csv !== "string" || body.csv.length > 2_000_000) throw new Error("Upload a CSV smaller than 2 MB.");
      await workflowCall(actor, "import_resources", { records: parseResourceCsv(body.csv) });
      return NextResponse.json({ ok: true });
    } else if (body.action === "edit-session" && actor.role === "admin") {
      const current = await workflowCall(actor, "view");
      const source = current.draft || current.publication;
      if (!source || source.id !== body.sourceId) return NextResponse.json({ error: "The timetable changed. Refresh and select the current session." }, { status: 409 });
      const rows: import("@/lib/publishedTimetable").PublishedSession[] = source.rows;
      const original = rows.find(row => row.entry_id === body.row?.entry_id);
      if (!original) throw new Error("Choose an imported session.");
      const changes = ["day", "start_time", "end_time", "room_id", "faculty_id", "faculty_name"] as const;
      const updated = { ...original };
      for (const key of changes) {
        if (typeof body.row[key] !== "string") throw new Error(`Invalid ${key}.`);
        updated[key] = body.row[key];
      }
      if (updated.room_id.trim().toUpperCase() !== original.room_id) {
        delete updated.room_capacity;
        delete updated.room_type;
        delete updated.room_name;
        delete updated.building;
      }
      const csvLine = (values: unknown[]) => values.map(value => '"' + String(value ?? "").replaceAll('"', '""') + '"').join(",");
      const csv = csvLine(Object.keys(updated)) + "\n" + csvLine(Object.values(updated));
      const [edited] = parsePublicationCsv(csv);
      const draftRows = rows.map(row => row.entry_id === original.entry_id ? edited : row);
      state.draft = { id: randomUUID(), filename: source.filename, uploadedAt: new Date().toISOString(), rows: draftRows, findings: validatePublication(draftRows, references(current)), ...(source.sections ? { sections: source.sections } : {}) };
      await workflowCall(actor, "upload_draft", { draft: state.draft, source_id: source.id });
    } else if (body.action === "upload" && body.role === "admin") {
      if (typeof body.csv !== "string" || body.csv.length > 2_000_000) throw new Error("Upload a CSV smaller than 2 MB.");
      const rows = parsePublicationCsv(body.csv);
      const review = reviewDataset(rows, references(await workflowCall(actor, "view")));
      state.draft = { id: randomUUID(), filename: String(body.filename || "timetable.csv"), uploadedAt: new Date().toISOString(), rows, findings: review.blocking, warnings: review.warnings };
      await workflowCall(actor,'upload_draft',{draft:state.draft});
    } else if (body.action === "mapping" && body.role === "admin") {
      if (!/^[AB]$/.test(body.section) || ![`${body.section}1`, `${body.section}2`].includes(body.batch)) throw new Error("Choose section A/B and its matching batch 1/2.");
      if (![1,3,5,7].includes(Number(body.semester || DEFAULT_STUDENT_GROUP.semester))) throw new Error("Choose semester 1, 3, 5 or 7.");
      state.studentSemester = Number(body.semester || DEFAULT_STUDENT_GROUP.semester); state.studentSection = body.section; state.studentBatch = body.batch;
      mapStudents(state.studentSemester,state.studentSection,state.studentBatch);
    } else if (body.action === "approve" && body.role === "hod") {
      const current = await workflowCall(actor,'view'); state.draft=current.draft||null;
      if (!state.draft || state.draft.id !== body.draftId) return NextResponse.json({ error: "The draft changed. Refresh and review it again." }, { status: 409 });
      const findings = validatePublication(state.draft.rows, references(current)); if (findings.length) throw new Error(`Resolve timetable conflicts before approval (${findings.length}): ${findings.slice(0, 3).join(" ")}`);
      await workflowCall(actor,'publish',{publication:{...state.draft,approvedAt:new Date().toISOString()},term_start:body.termStart||DEFAULT_TERM.start,term_end:body.termEnd||DEFAULT_TERM.end});
      state.approved = { ...state.draft, findings, approvedAt: new Date().toISOString() }; state.draft = null;
    } else return NextResponse.json({ error: "This action is unavailable for this demo role." }, { status: 403 });
    savePublication(state); return NextResponse.json({ ok: true });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Action failed." }, { status: 400 }); }
}
