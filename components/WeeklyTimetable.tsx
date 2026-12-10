"use client";

import { DAYS, minutes, validatePublication, type PublishedSession } from "@/lib/publishedTimetable";
import { DAY, dayMs, ms, ymd } from "@/lib/time";
import { DEPARTMENT_LABEL } from "@/lib/campusConfig";
import { facultyShort, subjectShort } from "@/lib/subjectShort";

const names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const label = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const statusLabels = { completed: "Completed", running: "In progress", upcoming: "Upcoming" };

export function timetableStatus(row: PublishedSession, clock: string, occurrenceDate?: string) {
  const today = dayMs(clock.slice(0, 10));
  const weekday = new Date(today).getUTCDay();
  const monday = today - ((weekday + 6) % 7) * DAY;
  const date = row._one_off_date || occurrenceDate || ymd(monday + DAYS.indexOf(row.day) * DAY);
  const now = ms(clock);
  if (now >= ms(`${date}T${row.end_time}`)) return "completed";
  if (now >= ms(`${date}T${row.start_time}`)) return "running";
  return "upcoming";
}

/** Sessions that share a day, start and end (parallel lab batches) are shown together in one cell. */
type Slot = PublishedSession[];
const slotStart = (slot: Slot) => minutes(slot[0].start_time);
const slotEnd = (slot: Slot) => minutes(slot[0].end_time);

/**
 * `compact` is the narrow student layout. `expandable` (always on when compact) turns each period into a
 * disclosure: the triangle summary shows the essentials and selecting it reveals the full details.
 */
export function WeeklyTimetable({ rows, visibleDay, clock, occurrenceDate, compact = false, expandable = compact }: {
  rows: PublishedSession[];
  visibleDay?: string;
  clock?: string;
  occurrenceDate?: string;
  compact?: boolean;
  expandable?: boolean;
}) {
  if (!rows.length) return <p className="rd-empty">{visibleDay ? "No sessions on this date." : "No matching sessions."}</p>;
  const groups = [...new Set(rows.map(row => `${row.semester}:${row.section}`))].sort();
  const findings = validatePublication(rows);

  return <>
    {clock && <ul className="weekly-legend" aria-label="Class status">
      {Object.entries(statusLabels).map(([status, text]) =>
        <li key={status} className={`weekly-${status}`}>{text}</li>)}
    </ul>}
    {groups.map(group => {
      const [semester, section] = group.split(":");
      const sessions = rows.filter(row => row.semester === semester && row.section === section);
      const bounds = [...new Set([
        480, 540, 600, 615, 675, 735, 750, 810, 870, 930, 945, 1005, 1020,
        ...sessions.flatMap(row => [minutes(row.start_time), minutes(row.end_time)]),
      ])].sort((a, b) => a - b);
      return <div className="weekly-sheet" key={group}>
        <h3>{DEPARTMENT_LABEL} · Semester {semester} · Division {section}</h3>
        <div className="rd-table-wrap" tabIndex={0} aria-label="Scroll timetable">
          <table className={`weekly-grid${compact ? " weekly-compact" : ""}${compact || expandable ? " weekly-expandable" : ""}`}>
            <thead><tr><th scope="col">Day / Time</th>{bounds.slice(0, -1).map((bound, i) =>
              <th key={bound} scope="col">{label(bound)}<br />{label(bounds[i + 1])}</th>
            )}</tr></thead>
            {DAYS.map((day, index) => {
              if (visibleDay && day !== visibleDay) return null;
              const dayRows = sessions.filter(row => row.day === day).sort((a, b) => minutes(a.start_time) - minutes(b.start_time)
                || (a.batch || "").localeCompare(b.batch || ""));
              const slots: Slot[] = [];
              for (const row of dayRows) {
                const same = slots.find(slot => slot[0].start_time === row.start_time && slot[0].end_time === row.end_time);
                if (same) same.push(row);
                else slots.push([row]);
              }
              const lanes: Slot[][] = [];
              for (const slot of slots) {
                const lane = lanes.find(items => slotEnd(items[items.length - 1]) <= slotStart(slot));
                if (lane) lane.push(slot);
                else lanes.push([slot]);
              }
              if (!lanes.length) lanes.push([]);
              return <tbody key={day}>{lanes.map((lane, laneIndex) => {
                const cells: React.ReactNode[] = [];
                for (let i = 0; i < bounds.length - 1;) {
                  const slot = lane.find(item => slotStart(item) === bounds[i]);
                  if (!slot) {
                    const bound = bounds[i];
                    const lunch = bound >= 750 && bound < 810;
                    const pause = lunch || (bound >= 600 && bound < 615) || (bound >= 930 && bound < 945);
                    cells.push(<td key={i} className={pause ? "weekly-break" : "weekly-free"}>{pause && !laneIndex ? (lunch ? "Lunch" : "Break") : ""}</td>);
                    i++;
                    continue;
                  }
                  const end = bounds.indexOf(slotEnd(slot));
                  const status = clock ? timetableStatus(slot[0], clock, occurrenceDate) : undefined;
                  const clashes = (row: PublishedSession) => findings.some(finding => finding.split(":")[0].split(" (")[0].split(" / ").includes(row.entry_id));
                  const conflict = slot.some(clashes);
                  const parallel = slot.length > 1;
                  const details = (row: PublishedSession) => <>
                    {row.faculty_name || row.faculty_id} · {row.room_id}<br />
                    {row.batch || "Whole section"}{row.session_type && ` · ${row.session_type}`}<br />
                    {row.start_time}–{row.end_time}
                    {clashes(row) && <><br />Schedule conflict</>}
                  </>;
                  const title = (row: PublishedSession) => parallel && row.batch ? `${row.batch} · ${subjectShort(row)}` : subjectShort(row);
                  const sep = (k: number) => k > 0 && <span className="weekly-parallel-sep" aria-hidden="true"> / </span>;
                  cells.push(<td key={i} colSpan={end - i} className={[
                    "weekly-session", status && `weekly-${status}`, conflict && "weekly-conflict", parallel && "weekly-parallel",
                  ].filter(Boolean).join(" ")}>
                    {compact || expandable ? <details>
                      <summary aria-label={`${slot.map(row => `${row.batch ? row.batch + " " : ""}${row.course_name || subjectShort(row)}, ${row.room_id}${compact ? "" : ", " + (row.faculty_name || row.faculty_id)}`).join("; ")}${status ? ", " + statusLabels[status] : ""}. Show details`}>
                        {slot.map((row, k) => <span key={row.entry_id} className="weekly-part">{sep(k)}
                          <strong>{title(row)}</strong>
                          <span>{row.room_id}{!parallel && row.batch && ` · ${row.batch}`}{!compact && row.faculty_id && ` · ${facultyShort(row)}`}</span>
                        </span>)}
                      </summary>
                      {slot.map((row, k) => <small key={row.entry_id}>{k > 0 && <><br />/ </>}<strong>{parallel && row.batch ? `${row.batch} · ` : ""}{row.course_name || subjectShort(row)}</strong><br />{details(row)}</small>)}
                      {!compact && status && <small><br />{statusLabels[status]}</small>}
                    </details> : <>
                      {slot.map((row, k) => <div key={row.entry_id} className="weekly-part">{sep(k)}
                        <strong>{title(row)}</strong><div>{row.course_name}</div>
                        <small>{details(row)}</small>
                      </div>)}
                      {status && <small>{statusLabels[status]}</small>}
                    </>}
                  </td>);
                  i = end;
                }
                return <tr key={laneIndex}>{laneIndex === 0 && <th scope="rowgroup" rowSpan={lanes.length}>{names[index]}</th>}{cells}</tr>;
              })}</tbody>;
            })}
          </table>
        </div>
      </div>;
    })}
  </>;
}
