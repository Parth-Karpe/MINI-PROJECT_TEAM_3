"use client";

import { DAYS, minutes, type PublishedSession } from "@/lib/publishedTimetable";
import { subjectShort } from "@/lib/subjectShort";
import { timetableStatus } from "./WeeklyTimetable";

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const STATUS_TEXT = { completed: "Done", running: "Now", upcoming: "Upcoming" } as const;
/** Distinct hues for up to ten classes; beyond that they repeat. */
const HUES = [212, 145, 28, 280, 350, 185, 48, 250, 100, 320];
const hhmm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

export const classKey = (r: PublishedSession) => `${r.semester}-${r.section}`;
export const classLabel = (key: string) => { const [s, d] = key.split("-"); return `Sem ${s} · Div ${d}`; };

/**
 * A faculty member's whole week in one grid: every class they teach, each class in its own colour.
 * Within that colour, sessions already held are pale, the running one is strong and upcoming ones are in between.
 */
export function FacultyMasterTimetable({ rows, clock }: { rows: PublishedSession[]; clock: string }) {
  const classes = [...new Set(rows.map(classKey))].sort((a, b) => Number(a.split("-")[0]) - Number(b.split("-")[0]) || a.localeCompare(b));
  const hue = (r: PublishedSession) => HUES[classes.indexOf(classKey(r)) % HUES.length];
  const bounds = [...new Set([480, 540, 600, 615, 675, 735, 750, 810, 870, 930, 945, 1005, 1020,
    ...rows.flatMap(r => [minutes(r.start_time), minutes(r.end_time)])])].sort((a, b) => a - b);

  return <section className="rd-panel fm-panel" aria-labelledby="fm-title">
    <div className="ov-panel-head">
      <h2 id="fm-title">My master timetable</h2>
      <span className="ov-muted">{rows.length} sessions · {classes.length} {classes.length === 1 ? "class" : "classes"} this week</span>
    </div>
    {!rows.length ? <p className="rd-empty">No published classes yet.</p> : <>
      <ul className="fm-legend" aria-label="Classes and status shades">
        {classes.map((k, i) => <li key={k} style={{ "--fm-h": HUES[i % HUES.length] } as React.CSSProperties}>
          <span className="fm-swatch fm-upcoming" aria-hidden="true" />{classLabel(k)}
        </li>)}
        <li className="fm-legend-status"><span className="fm-swatch fm-completed" aria-hidden="true" />Done</li>
        <li className="fm-legend-status"><span className="fm-swatch fm-running" aria-hidden="true" />Now</li>
        <li className="fm-legend-status"><span className="fm-swatch fm-upcoming" aria-hidden="true" />Upcoming</li>
      </ul>
      <div className="rd-table-wrap" tabIndex={0} aria-label="Scroll master timetable">
        <table className="fm-grid">
          <thead><tr><th scope="col">Day / Time</th>{bounds.slice(0, -1).map((b, i) => <th key={b} scope="col">{hhmm(b)}<br />{hhmm(bounds[i + 1])}</th>)}</tr></thead>
          {DAYS.map((day, index) => {
            const dayRows = rows.filter(r => r.day === day).sort((a, b) => minutes(a.start_time) - minutes(b.start_time));
            const lanes: PublishedSession[][] = [];
            for (const r of dayRows) {
              const lane = lanes.find(l => minutes(l[l.length - 1].end_time) <= minutes(r.start_time));
              if (lane) lane.push(r); else lanes.push([r]);
            }
            if (!lanes.length) lanes.push([]);
            return <tbody key={day}>{lanes.map((lane, li) => {
              const cells: React.ReactNode[] = [];
              for (let i = 0; i < bounds.length - 1;) {
                const r = lane.find(x => minutes(x.start_time) === bounds[i]);
                if (!r) {
                  const b = bounds[i], lunch = b >= 750 && b < 810, pause = lunch || (b >= 600 && b < 615) || (b >= 930 && b < 945);
                  cells.push(<td key={i} className={pause ? "fm-break" : "fm-free"}>{pause && !li ? (lunch ? "Lunch" : "Break") : ""}</td>);
                  i++; continue;
                }
                const end = bounds.indexOf(minutes(r.end_time));
                const status = timetableStatus(r, clock);
                cells.push(<td key={i} colSpan={end - i} className={`fm-session fm-${status}`} style={{ "--fm-h": hue(r) } as React.CSSProperties}
                  title={`${r.course_name} · ${classLabel(classKey(r))}${r.batch ? " / " + r.batch : ""} · ${r.room_id} · ${r.start_time}–${r.end_time} · ${STATUS_TEXT[status]}`}>
                  <strong>{subjectShort(r)}</strong>
                  <span>Sem {r.semester} {r.section}{r.batch ? ` / ${r.batch}` : ""}</span>
                  <span>{r.room_id}</span>
                  <em>{status === "completed" ? "✓ Done" : status === "running" ? "● Now" : r.start_time + "–" + r.end_time}</em>
                </td>);
                i = end;
              }
              return <tr key={li}>{li === 0 && <th scope="rowgroup" rowSpan={lanes.length}>{DAY_NAMES[index]}</th>}{cells}</tr>;
            })}</tbody>;
          })}
        </table>
      </div>
    </>}
  </section>;
}
