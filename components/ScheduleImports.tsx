"use client";

import { useState } from "react";
import { CLASS_GROUPS, DAYS, sectionFromFilename, sectionKey, sectionLabel, type DatasetReview, type PublishedSession, type ReferenceData, type Submission } from "@/lib/publishedTimetable";
import { DIVISIONS, EXPECTED_SECTIONS, SEMESTERS } from "@/lib/campusConfig";

type Submit = (payload: Record<string, unknown>, message: string) => Promise<void>;

export function ScheduleImports({ draft, approved, busy, submit, review, references, ltp }: {
  draft: Submission | null;
  approved: Submission | null;
  busy: boolean;
  submit: Submit;
  review?: DatasetReview | null;
  references?: ReferenceData;
  ltp?: { violations: string[]; missing_requirements: string[] } | null;
}) {
  const [resources, setResources] = useState<File | null>(null);
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [sectionFile, setSectionFile] = useState<File | null>(null);
  const [semester, setSemester] = useState(String(EXPECTED_SECTIONS[0]?.semester ?? SEMESTERS[0]));
  const [division, setDivision] = useState(DIVISIONS[0]);
  const [timetable, setTimetable] = useState<File | null>(null);
  const [group, setGroup] = useState("A");
  const [editing, setEditing] = useState<{ version: string; row: PublishedSession } | null>(null);
  const source = draft || approved;
  const rows = (source?.rows || []).filter(row => (row.batch || row.section) === group);
  const active = editing?.version === source?.id ? editing?.row : undefined;
  const set = (key: keyof PublishedSession, value: string) => {
    if (editing && active) setEditing({ ...editing, row: { ...active, [key]: value } });
  };

  async function upload(file: File, action: string, message: string) {
    await submit({ action, filename: file.name, csv: file.size > 2_000_000 ? null : await file.text() }, message);
  }

  // Section status: a section counts as uploaded when the current draft (or published timetable) has rows for it.
  const counts = new Map<string, number>();
  for (const row of source?.rows || []) counts.set(sectionKey(row.semester, row.section), (counts.get(sectionKey(row.semester, row.section)) || 0) + 1);
  const listed = EXPECTED_SECTIONS.map(s => sectionKey(s.semester, s.division));
  const sectionKeys = [...listed, ...[...counts.keys()].filter(k => !listed.includes(k)).sort()];
  const reference = (key: string, label: string, action: string, done: string, hint: string, count?: number) => <div className="rd-actions" key={key}>
    <label>{label}<input type="file" accept=".csv,text/csv" onChange={event => setFiles({ ...files, [key]: event.target.files?.[0] ?? null })} /></label>
    <button disabled={busy || !files[key]} onClick={() => files[key] && upload(files[key]!, action, done)}>Import</button>
    <span className="rd-note">{hint}{count !== undefined && ` · ${count ? `${count} loaded` : "not loaded"}`}</span>
  </div>;
  const list = (title: string, items: string[] | undefined) => items?.length ? <details><summary>{title} ({items.length})</summary><ul>{items.slice(0, 200).map((item, i) => <li key={i}>{item}</li>)}</ul></details> : null;

  return <section className="rd-panel" id="imports">
    <h2>Import academic data</h2>
    <h3>1. Reference data</h3>
    {reference("faculty", "Faculty master", "faculty-master", "Faculty master imported.", "faculty_master.csv · id,name · reference list only, no logins are created", references?.faculty?.length)}
    {reference("mapping", "Faculty-subject mapping", "subject-mapping", "Faculty-subject mapping imported.", "faculty_subject_mapping.csv", references?.mapping?.length)}
    <div className="rd-actions">
      <label>Resource master<input type="file" accept=".csv,text/csv" onChange={event => setResources(event.target.files?.[0] ?? null)} /></label>
      <button disabled={busy || !resources} onClick={() => resources && upload(resources, "import-resources", "Resources imported.")}>Import resources</button>
      <span className="rd-note">resources.csv · room_id,name,type,capacity,building,exclusive_use · {references?.resources?.length ? `${references.resources.length} loaded` : "not loaded"}</span>
    </div>
    {reference("ltp", "L:T:P rules", "import-ltp", "L:T:P rules imported.", "ltp_rules.csv · semester,section,course_code,l_hours,t_hours,p_hours")}
    <h3>2. Section timetables</h3>
    <p className="rd-note">Upload one file per section. Uploading a section replaces only that section; the other sections stay in the draft.</p>
    <div className="rd-actions">
      <label>Section CSV<input type="file" accept=".csv,text/csv" onChange={event => {
        const file = event.target.files?.[0] ?? null; setSectionFile(file);
        const found = file && sectionFromFilename(file.name);
        if (found && SEMESTERS.includes(found.semester) && DIVISIONS.includes(found.division)) { setSemester(String(found.semester)); setDivision(found.division); }
      }} /></label>
      <label>Semester<select value={semester} onChange={event => setSemester(event.target.value)}>{SEMESTERS.map(n => <option key={n} value={n}>{sectionLabel(n, "").replace(/-$/, "")}</option>)}</select></label>
      <label>Division<select value={division} onChange={event => setDivision(event.target.value)}>{DIVISIONS.map(d => <option key={d}>{d}</option>)}</select></label>
      <button disabled={busy || !sectionFile} onClick={async () => sectionFile && submit({ action: "upload-section", semester, division, filename: sectionFile.name, csv: sectionFile.size > 2_000_000 ? null : await sectionFile.text() }, `Section ${sectionLabel(semester, division)} uploaded; other sections kept.`)}>Upload {sectionLabel(semester, division)}</button>
    </div>
    <div className="rd-table-wrap"><table><thead><tr><th>Section</th><th>Upload status</th><th>Sessions</th><th>Source file</th></tr></thead><tbody>
      {sectionKeys.map(key => {
        const [sem, div] = key.split("-"), count = counts.get(key) || 0, meta = source?.sections?.[key];
        return <tr key={key}><td>{sectionLabel(sem, div)}</td><td>{count ? (draft ? "Uploaded" : "Published") : "Pending"}</td><td>{count || "—"}</td>
          <td>{meta ? `${meta.filename} · ${new Date(meta.uploadedAt).toLocaleString()}` : count ? (source?.sections ? "Earlier upload" : source?.filename) : "—"}</td></tr>;
      })}
    </tbody></table></div>
    {review && draft && <>
      <h3>3. Draft review (all sections together)</h3>
      <div className="rd-table-wrap"><table><tbody>
        <tr><td>Timetable records</td><td>{review.sessions}</td></tr>
        <tr><td>Faculty references</td><td>{review.faculty.checked ? `${review.faculty.references} checked · ${review.faculty.missing.length} unknown faculty ID(s)` : "Not checked: upload the faculty master"}</td></tr>
        <tr><td>Room references</td><td>{review.rooms.checked ? `${review.rooms.references} checked · ${review.rooms.missing.length} unknown room ID(s)` : "Not checked: upload the resource master"}</td></tr>
        <tr><td>Duplicate entries</td><td>{review.duplicates.length}</td></tr>
        <tr><td>Invalid time formats</td><td>0 (rows with invalid times are rejected at upload)</td></tr>
        <tr><td>Scheduling conflicts (faculty, room, section/batch)</td><td>{review.conflicts.length}</td></tr>
        <tr><td>Capacity and lab-type problems</td><td>{review.capacity.length}</td></tr>
        <tr><td>Course mapping mismatches</td><td>{references?.mapping?.length ? review.mapping.length : "Not checked: upload the faculty-subject mapping"}</td></tr>
        <tr><td>L:T:P</td><td>{ltp ? `${ltp.violations.length} violation(s) · ${ltp.missing_requirements.length} course(s) without a rule` : "Not checked"}</td></tr>
      </tbody></table></div>
      {list("Missing faculty IDs", review.faculty.missing)}
      {list("Missing room IDs", review.rooms.missing)}
      {list("Duplicate entries", review.duplicates)}
      {list("Scheduling conflicts", review.conflicts)}
      {list("Capacity and lab-type problems", review.capacity)}
      {list("Course mapping mismatches (warnings, do not block approval)", review.mapping)}
      {list("L:T:P violations", ltp?.violations)}
    </>}
    <h3>Combined timetable (optional)</h3>
    <div className="rd-actions">
      <label>Combined timetable CSV<input type="file" accept=".csv,text/csv" onChange={event => setTimetable(event.target.files?.[0] ?? null)} /></label>
      <button disabled={busy || !timetable} onClick={() => timetable && upload(timetable, "upload", "Timetable uploaded for HOD review.")}>Upload timetable</button>
      <span className="rd-note">Replaces every section in the draft.</span>
    </div>
    <h3>Edit imported classes</h3>
    <p>Edits are saved to a draft for HOD approval.</p>
    <div className="rd-actions">
      <label>Class group<select value={group} onChange={event => { setGroup(event.target.value); setEditing(null); }}>
        {CLASS_GROUPS.map(item => <option key={item}>{item}</option>)}
      </select></label>
      <label>Session<select value={active?.entry_id || ""} disabled={!rows.length} onChange={event => {
        const row = rows.find(item => item.entry_id === event.target.value);
        setEditing(row && source ? { version: source.id, row } : null);
      }}>
        <option value="">Select a session</option>
        {rows.map(row => <option key={row.entry_id} value={row.entry_id}>
          S{row.semester} · {row.day} {row.start_time} · {row.course_name}
        </option>)}
      </select></label>
    </div>
    {!rows.length && <p>No imported sessions for {group}.</p>}
    {active && editing && <form onSubmit={event => {
      event.preventDefault();
      void submit({ action: "edit-session", sourceId: editing.version, row: active }, "Class edit saved for HOD review.");
    }}>
      <div className="rd-actions">
        <label>Day<select value={active.day} onChange={event => set("day", event.target.value)}>
          {DAYS.map(day => <option key={day}>{day}</option>)}
        </select></label>
        <label>Start<input type="time" required value={active.start_time} onChange={event => set("start_time", event.target.value)} /></label>
        <label>End<input type="time" required value={active.end_time} onChange={event => set("end_time", event.target.value)} /></label>
        <label>Room ID<input required value={active.room_id} onChange={event => set("room_id", event.target.value)} /></label>
        <label>Faculty IDs<input required value={active.faculty_id} onChange={event => set("faculty_id", event.target.value)} /></label>
        <label>Faculty names<input required value={active.faculty_name} onChange={event => set("faculty_name", event.target.value)} /></label>
        <button disabled={busy}>Save class edit</button>
      </div>
    </form>}
  </section>;
}
