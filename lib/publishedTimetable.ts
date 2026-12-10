import { ALLOWED_BRANCHES, DEFAULT_STUDENT_GROUP, DEPARTMENT_LABEL, DIVISIONS, SEMESTERS } from "./campusConfig";
export const CLASS_GROUPS = DIVISIONS.flatMap(d => [d, `${d}1`, `${d}2`]);
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const ROLES = ["admin", "hod", "faculty", "student"] as const;
export type Role = (typeof ROLES)[number];
export const isRole = (value: string): value is Role => (ROLES as readonly string[]).includes(value);
export interface PublishedSession {
  entry_id: string; day: string; start_time: string; end_time: string;
  branch: string; semester: string; section: string; batch: string;
  course_code: string; course_name: string; session_type: string;
  faculty_id: string; faculty_name: string; room_id: string; expected_students: number;
  _one_off_date?: string; room_name?: string; room_type?: string; room_capacity?: number; building?: string;
}
/** Upload details for one section file, keyed by sectionKey(semester, division). */
export interface SectionUpload { filename: string; uploadedAt: string; sessions: number; }
export interface Submission { id: string; filename: string; uploadedAt: string; rows: PublishedSession[]; findings: string[]; approvedAt?: string;
  /** Non-blocking review notes (e.g. course mapping mismatches). */ warnings?: string[];
  /** Which section files built this draft; sections not listed came from an earlier draft, publication or combined upload. */ sections?: Record<string, SectionUpload>; }
export interface PublicationState { draft: Submission | null; approved: Submission | null; studentSemester?: number; studentSection: string; studentBatch: string; staff?: import("./staffRegistry").StaffRecord[]; }
export const EMPTY_PUBLICATION: PublicationState = { draft: null, approved: null, studentSemester: DEFAULT_STUDENT_GROUP.semester, studentSection: DEFAULT_STUDENT_GROUP.section, studentBatch: DEFAULT_STUDENT_GROUP.batch };
export function minutes(value: string): number { const [h, m] = value.split(":").map(Number); return h * 60 + m; }
export function facultyIds(row: PublishedSession): string[] { return row.faculty_id.split(/[;,|]/).map(s => s.trim().toUpperCase()).filter(Boolean); }
export function cells(text: string): string[][] {
  const result: string[][] = []; let row: string[] = [], cell = "", quoted = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (c === ',' && !quoted) { row.push(cell.trim()); cell = ""; }
    else if ((c === '\n' || c === '\r') && !quoted) { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell.trim()); if (row.some(Boolean)) result.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  row.push(cell.trim()); if (row.some(Boolean)) result.push(row); return result;
}
const REQUIRED_COLUMNS = ["entry_id", "day", "start_time", "end_time", "branch", "semester", "section", "course_code", "course_name", "session_type", "faculty_id", "faculty_name", "room_id"];
function readTimetable(text: string) {
  const [headers, ...data] = cells(text);
  if (!headers || REQUIRED_COLUMNS.some(h => !headers.includes(h))) throw new Error(`Required columns: ${REQUIRED_COLUMNS.join(", ")}. Optional: batch, expected_students.`);
  if (!data.length || data.length > 2000) throw new Error("Upload between 1 and 2000 sessions.");
  return { headers, data };
}
function parseRow(headers: string[], values: string[], index: number, ids: Set<string>): PublishedSession {
    if (values.length !== headers.length) throw new Error(`Row ${index + 2}: column count differs from header.`);
    const r = Object.fromEntries(headers.map((h, i) => [h, values[i]]));
    for (const key of REQUIRED_COLUMNS) if (!r[key] && key !== "course_code" && key !== "session_type") throw new Error(`Row ${index + 2}: ${key} is required.`);
    if (ids.has(r.entry_id)) throw new Error(`Duplicate entry_id: ${r.entry_id}`); ids.add(r.entry_id);
    const branch = r.branch.toUpperCase().replace(/[^A-Z]/g, "");
    if (!ALLOWED_BRANCHES.includes(branch) || !SEMESTERS.map(String).includes(r.semester)) throw new Error(`Row ${index + 2}: only semesters ${SEMESTERS.join(", ")} ${DEPARTMENT_LABEL} are supported. Use branch CSE-AI; legacy CSE is accepted for demo files.`);
    r.section = r.section.toUpperCase();
    if (!CLASS_GROUPS.includes(r.section)) throw new Error(`Row ${index + 2}: use ${CLASS_GROUPS.join(", ")}.`);
    if (r.section.length === 2) {
      if (r.batch && r.batch.toUpperCase() !== r.section) throw new Error(`Row ${index + 2}: conflicting section and batch.`);
      r.batch = r.section;
      r.section = r.section[0];
    }
    if (r.co_faculty_ids) {
      r.faculty_id = [...new Set([r.faculty_id, r.co_faculty_ids].join(";").split(/[;,|]/).map(id => id.trim().toUpperCase()).filter(Boolean))].join(";");
      delete r.co_faculty_ids;
    }
    if (r.batch && ![`${r.section.toUpperCase()}1`, `${r.section.toUpperCase()}2`].includes(r.batch.toUpperCase())) throw new Error(`Row ${index + 2}: batch must match section (${DIVISIONS.map(d => `${d}1/${d}2`).join(" or ")}).`);
    if (!DAYS.includes(r.day)) throw new Error(`Row ${index + 2}: use Mon, Tue, Wed, Thu, Fri or Sat.`);
    for (const key of ["start_time", "end_time"]) if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(r[key])) throw new Error(`Row ${index + 2}: ${key} must be 24-hour HH:MM.`);
    if (minutes(r.end_time) <= minutes(r.start_time)) throw new Error(`Row ${index + 2}: end must follow start.`);
    if (minutes(r.start_time) < 480 || minutes(r.end_time) > 1020) throw new Error(`Row ${index + 2}: sessions must be within 08:00–17:00.`);
    if (r.session_type && !["theory", "tutorial", "lab", "project"].includes(r.session_type)) throw new Error(`Row ${index + 2}: invalid session_type.`);
    const count = Number(r.expected_students || 0); if (!Number.isInteger(count) || count < 0) throw new Error(`Row ${index + 2}: invalid student count.`);
    const roomCapacity = r.room_capacity ? Number(r.room_capacity) : undefined;
    if (roomCapacity !== undefined && (!Number.isInteger(roomCapacity) || roomCapacity <= 0)) throw new Error(`Row ${index + 2}: room_capacity must be a positive integer.`);
    if (r.room_type && !["classroom","lab","hall","meeting_room","workstation","equipment"].includes(r.room_type)) throw new Error(`Row ${index + 2}: invalid room_type.`);
    return { ...r, branch: "CSE-AI", section: r.section.toUpperCase(), batch: (r.batch || "").toUpperCase(), room_id: r.room_id.toUpperCase(), room_capacity: roomCapacity, expected_students: count } as unknown as PublishedSession;
}
/** Combined timetable CSV (all sections in one file). Stops at the first invalid row. */
export function parsePublicationCsv(text: string): PublishedSession[] {
  const { headers, data } = readTimetable(text);
  const ids = new Set<string>();
  return data.map((values, index) => parseRow(headers, values, index, ids));
}

export const sectionKey = (semester: string | number, division: string) => `${semester}-${division.toUpperCase()}`;
const ROMAN: Record<string, string> = { 1: "I", 2: "II", 3: "III", 4: "IV", 5: "V", 6: "VI", 7: "VII", 8: "VIII" };
export const sectionLabel = (semester: string | number, division: string) => `${ROMAN[String(semester)] || semester}-${division.toUpperCase()}`;
/** Reads semester and division from names such as semester_3_division_A.csv. */
export function sectionFromFilename(name: string): { semester: number; division: string } | null {
  const match = /sem(?:ester)?[_\s-]*(\d)[_\s-]*(?:div(?:ision)?|sec(?:tion)?)[_\s-]*([A-Za-z])\b/i.exec(name);
  return match ? { semester: Number(match[1]), division: match[2].toUpperCase() } : null;
}

/**
 * One section's timetable file (e.g. Semester III Division A). Every row must belong to that
 * semester and division; all row errors are reported together instead of only the first.
 */
export function parseSectionCsv(text: string, semester: string, division: string): PublishedSession[] {
  const { headers, data } = readTimetable(text);
  const ids = new Set<string>(), rows: PublishedSession[] = [], errors: string[] = [];
  data.forEach((values, index) => {
    try {
      const row = parseRow(headers, values, index, ids);
      if (row.semester !== semester || row.section !== division) throw new Error(`Row ${index + 2}: semester ${row.semester} section ${row.section} does not belong in the ${sectionLabel(semester, division)} file.`);
      const declared = (row as unknown as Record<string, string>).division;
      if (declared && declared.toUpperCase() !== division) throw new Error(`Row ${index + 2}: division ${declared} does not match ${division}.`);
      rows.push(row);
    } catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
  });
  if (errors.length) throw new Error(`${sectionLabel(semester, division)}: ${errors.length} invalid row(s), nothing was imported. ${errors.slice(0, 15).join(" · ")}${errors.length > 15 ? " · …" : ""}`);
  return rows;
}

/**
 * Replaces one section inside the current timetable and keeps every other section.
 * Entry IDs must stay unique across all sections because requests and edits refer to them.
 */
export function mergeSection(current: PublishedSession[], incoming: PublishedSession[], semester: string, division: string): PublishedSession[] {
  const inSection = (r: PublishedSession) => String(r.semester) === semester && r.section === division;
  const kept = current.filter(r => !inSection(r));
  const taken = new Map(kept.map(r => [r.entry_id, r]));
  const clashes = incoming.filter(r => taken.has(r.entry_id)).map(r => `${r.entry_id} (already used by ${sectionLabel(taken.get(r.entry_id)!.semester, taken.get(r.entry_id)!.section)})`);
  if (clashes.length) throw new Error(`entry_id must be unique across all sections: ${clashes.slice(0, 10).join(", ")}${clashes.length > 10 ? ", …" : ""}.`);
  const order = (r: PublishedSession) => Number(r.semester) * 100 + Math.max(0, DIVISIONS.indexOf(r.section));
  return [...kept, ...incoming].map((r, i) => ({ r, i })).sort((a, b) => order(a.r) - order(b.r) || a.i - b.i).map(x => x.r);
}

/** Reference lists the timetable is checked against. A list that was never uploaded is not checked. */
export interface FacultyRecord { id: string; name: string; }
export interface SubjectMapping { faculty_id: string; course_code: string; course_name: string; semester: string; section: string; batch: string; session_type: string; }
export interface ReferenceData { faculty?: FacultyRecord[]; resources?: CsvResource[]; mapping?: SubjectMapping[]; }
export interface DatasetReview {
  sessions: number;
  faculty: { checked: boolean; references: number; missing: string[] };
  rooms: { checked: boolean; references: number; missing: string[] };
  duplicates: string[]; conflicts: string[]; capacity: string[]; mapping: string[];
  /** Block HOD approval. */ blocking: string[];
  /** Shown to Admin and HOD; do not block approval. */ warnings: string[];
}

/** Checks the whole timetable (all sections together), so clashes between sections are found. */
export function reviewDataset(rows: PublishedSession[], refs: ReferenceData = {}): DatasetReview {
  const metadata: string[] = [], capacity: string[] = [], conflicts: string[] = [], duplicates: string[] = [], mapping: string[] = [];
  const master = new Map((refs.resources || []).map(r => [r.id.toUpperCase(), r]));
  const resources = deriveResources(rows).map(r => {
    const known = master.get(r.id);
    return known ? { ...r, type: known.type ?? r.type, capacity: known.capacity ?? r.capacity, building: known.building ?? r.building } : r;
  });
  for (const resource of resources) {
    for (const field of ["room_type", "room_capacity", "building"] as const) {
      const values = new Set(rows.filter(r => r.room_id === resource.id).map(r => r[field]).filter(v => v !== undefined && v !== ""));
      if (values.size > 1) metadata.push(`Resource ${resource.id}: inconsistent ${field} values in CSV.`);
    }
  }
  for (const row of rows) {
    const resource = resources.find(r => r.id === row.room_id)!;
    if (resource.capacity && row.expected_students > resource.capacity) capacity.push(`${row.entry_id}: ${row.expected_students} students exceed ${resource.id} capacity ${resource.capacity}.`);
    if (row.session_type === "lab" && resource.type && resource.type !== "lab") capacity.push(`${row.entry_id}: lab session requires a lab resource.`);
  }
  const label = (r: PublishedSession) => `${r.entry_id} [${sectionLabel(r.semester, r.section)}${r.batch ? "/" + r.batch : ""}]`;
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    const a = rows[i], b = rows[j];
    if (a.day !== b.day || minutes(a.start_time) >= minutes(b.end_time) || minutes(b.start_time) >= minutes(a.end_time)) continue;
    const prefix = `${a.entry_id} / ${b.entry_id} (${a.day})`;
    const where = String(a.semester) === String(b.semester) && a.section === b.section ? "" : ` — ${label(a)} and ${label(b)}`;
    if (a.room_id.toUpperCase() === b.room_id.toUpperCase()) conflicts.push(`${prefix}: room ${a.room_id} overlaps${where}.`);
    const shared = facultyIds(a).filter(id => facultyIds(b).includes(id));
    if (shared.length) conflicts.push(`${prefix}: faculty overlaps${where ? ` (${shared.join(", ")})${where}` : ""}.`);
    if (a.semester === b.semester && a.section === b.section && (!a.batch || !b.batch || a.batch === b.batch)) conflicts.push(`${prefix}: section/batch overlaps.`);
  }
  const seen = new Set<string>();
  for (const row of rows) { if (seen.has(row.entry_id)) duplicates.push(`Duplicate entry_id ${row.entry_id}.`); seen.add(row.entry_id); }
  const grouped = (check: (id: string) => boolean, ids: (r: PublishedSession) => string[]) => {
    const missing = new Map<string, string[]>(); let references = 0;
    for (const row of rows) for (const id of ids(row)) { references++; if (!check(id)) missing.set(id, [...(missing.get(id) || []), row.entry_id]); }
    return { references, missing: [...missing].map(([id, entries]) => `${id} (${entries.slice(0, 5).join(", ")}${entries.length > 5 ? `, +${entries.length - 5} more` : ""})`) };
  };
  const facultySet = new Set((refs.faculty || []).map(f => f.id.toUpperCase()));
  const faculty = { checked: facultySet.size > 0, ...grouped(id => !facultySet.size || facultySet.has(id), facultyIds) };
  const rooms = { checked: master.size > 0, ...grouped(id => !master.size || master.has(id), r => [r.room_id.toUpperCase()]) };
  if (refs.mapping?.length) {
    const norm = (v: string | undefined) => (v || "").trim().toUpperCase();
    for (const row of rows) {
      if (!row.course_code) continue;
      for (const id of facultyIds(row)) {
        const ok = refs.mapping.some(m => norm(m.faculty_id) === id && norm(m.course_code) === norm(row.course_code) && String(m.semester) === String(row.semester)
          && norm(m.section)[0] === row.section && (!m.batch || !row.batch || norm(m.batch) === row.batch) && (!m.session_type || !row.session_type || m.session_type.toLowerCase() === row.session_type));
        if (!ok) mapping.push(`${row.entry_id}: ${id} is not mapped to ${row.course_code} for ${sectionLabel(row.semester, row.section)}${row.batch ? "/" + row.batch : ""}${row.session_type ? ` (${row.session_type})` : ""}.`);
      }
    }
    if (facultySet.size) for (const id of new Set(refs.mapping.map(m => norm(m.faculty_id)))) if (!facultySet.has(id)) mapping.push(`Course mapping lists ${id}, who is not in the faculty master.`);
  }
  const blocking = [...metadata, ...capacity, ...conflicts, ...duplicates,
    ...faculty.missing.map(m => `Faculty ID ${m} is not in the faculty master.`),
    ...rooms.missing.map(m => `Room ${m} is not in the resource master.`)];
  return { sessions: rows.length, faculty, rooms, duplicates, conflicts, capacity: [...metadata, ...capacity], mapping, blocking, warnings: mapping };
}
/** Blocking findings for a draft. Without reference lists this is the original overlap, capacity and lab check. */
export function validatePublication(rows: PublishedSession[], refs: ReferenceData = {}): string[] {
  return reviewDataset(rows, refs).blocking;
}

export interface CsvResource { id: string; name: string; type: string | null; capacity: number | null; building: string | null; }
export function deriveResources(rows: PublishedSession[]): CsvResource[] {
  return [...new Set(rows.map(r => r.room_id))].sort().map(id => {
    const matches = rows.filter(r => r.room_id === id);
    return { id, name: matches.find(r => r.room_name)?.room_name || id, type: matches.find(r => r.room_type)?.room_type || null,
      capacity: matches.find(r => r.room_capacity)?.room_capacity || null, building: matches.find(r => r.building)?.building || null };
  });
}

export function parseResourceCsv(text: string): (CsvResource & { exclusive_use: boolean })[] {
  const [headers, ...data] = cells(text);
  if (!headers?.includes("room_id") || new Set(headers).size !== headers.length) throw new Error("Resource CSV needs a room_id column and unique headers.");
  if (data.length < 1 || data.length > 2000) throw new Error("Upload between 1 and 2000 resources.");
  const ids = new Set<string>();
  return data.map((values, index) => {
    const error = (message: string) => new Error(`Row ${index + 2}: ${message}`);
    if (values.length !== headers.length) throw error("column count differs from header.");
    const row = Object.fromEntries(headers.map((key, i) => [key, values[i]]));
    const id = row.room_id.toUpperCase();
    if (!id || ids.has(id)) throw error("room IDs must be nonempty and unique.");
    ids.add(id);
    const capacity = row.capacity ? Number(row.capacity) : null;
    if (capacity !== null && (!Number.isSafeInteger(capacity) || capacity < 1)) throw error("capacity must be a positive integer or blank.");
    const exclusive = row.exclusive_use?.toLowerCase();
    if (exclusive && !["yes", "true", "1", "y", "no", "false", "0", "n"].includes(exclusive)) throw error("exclusive_use must be yes or no.");
    return { id, name: row.name || id, type: row.type?.toLowerCase() || null, capacity, building: row.building || null, exclusive_use: !["no", "false", "0", "n"].includes(exclusive || "") };
  });
}

const MAPPING_COLUMNS = ["faculty_id", "course_code", "course_name", "semester", "section", "batch", "session_type"];
/** faculty_subject_mapping.csv: which faculty teach which course to which section, batch and session type. */
export function parseSubjectMappingCsv(text: string): SubjectMapping[] {
  const [headers, ...data] = cells(text);
  if (!headers || ["faculty_id", "course_code", "semester", "section"].some(h => !headers.includes(h))) throw new Error(`Mapping CSV columns: ${MAPPING_COLUMNS.join(", ")} (course_name, batch and session_type may be blank).`);
  if (!data.length || data.length > 5000) throw new Error("Upload between 1 and 5000 mapping rows.");
  const seen = new Set<string>(), errors: string[] = [];
  const result = data.map((values, index) => {
    const row = Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""]));
    const record: SubjectMapping = { faculty_id: (row.faculty_id || "").toUpperCase(), course_code: (row.course_code || "").toUpperCase(), course_name: row.course_name || "",
      semester: row.semester || "", section: (row.section || "").toUpperCase(), batch: (row.batch || "").toUpperCase(), session_type: (row.session_type || "").toLowerCase() };
    const problem = values.length !== headers.length ? "column count differs from header"
      : !/^[A-Z0-9_-]{1,40}$/.test(record.faculty_id) ? "invalid faculty_id"
      : !record.course_code ? "course_code is required"
      : !SEMESTERS.map(String).includes(record.semester) ? `semester must be one of ${SEMESTERS.join(", ")}`
      : !CLASS_GROUPS.includes(record.section) ? `section must be one of ${CLASS_GROUPS.join(", ")}`
      : record.batch && !record.batch.startsWith(record.section[0]) ? "batch must match section"
      : record.session_type && !["theory", "tutorial", "lab", "project"].includes(record.session_type) ? "invalid session_type" : "";
    const key = JSON.stringify({ ...record, course_name: "" });
    if (problem) errors.push(`Row ${index + 2}: ${problem}.`);
    else if (seen.has(key)) errors.push(`Row ${index + 2}: duplicate mapping.`);
    seen.add(key);
    return record;
  });
  if (errors.length) throw new Error(`${errors.length} invalid mapping row(s), nothing was imported. ${errors.slice(0, 15).join(" · ")}`);
  return result;
}

/** ltp_rules.csv for the existing L:T:P workflow (weekly contact hours per semester, section and course). */
export function parseLtpCsv(text: string) {
  const [headers, ...data] = cells(text);
  const columns = ["semester", "section", "course_code", "l_hours", "t_hours", "p_hours"];
  if (!headers || columns.some(h => !headers.includes(h))) throw new Error(`L:T:P CSV columns: ${columns.join(", ")}.`);
  return data.map((values, index) => {
    if (values.length !== headers.length) throw new Error(`Row ${index + 2}: column count differs from header.`);
    const row = Object.fromEntries(headers.map((h, i) => [h, values[i]]));
    const hours = (v: string) => v === "" ? null : Number(v);
    return { semester: row.semester, section: row.section.toUpperCase(), course_code: row.course_code, l_hours: hours(row.l_hours), t_hours: hours(row.t_hours), p_hours: hours(row.p_hours) };
  });
}
