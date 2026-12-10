/**
 * Short subject names for timetable cells, as the department prints them (DL, DBMS, OSPP …).
 * Course codes stay in the data for L:T:P and mapping checks, but are never shown in a timetable.
 */
const KNOWN: Record<string, string> = {
  "cloud computing": "CC",
  "deep learning": "DL",
  "parallel and gpu computing": "PGC",
  "cryptography and network security": "CNS",
  "ai-assisted software development": "AISD",
  "mini project": "Mini Project",
  "agentic ai": "AAI",
  "big data analytics": "BDA",
  "senior design project": "SDP",
  "discrete mathematical structures": "DMS",
  "database management system": "DBMS",
  "database applications": "DBA",
  "design and analysis of algorithms": "DAA",
  "algorithms": "DAA",
  "operating system principles and programming": "OSPP",
  "software engineering": "SE",
  "web technologies": "WT",
  "probability and statistics (lateral)": "P&S (Lateral)",
  "probability and statistics": "P&S",
  "self study": "Self study",
};

/** Initials of the significant words, keeping words that are already acronyms (AI, GPU). */
function initials(name: string): string {
  const words = name.match(/[A-Za-z0-9]+/g) || [];
  if (words.length <= 1) return words[0] || "";
  return words.filter(w => !/^(and|for|of|the|in|to|with)$/i.test(w))
    .map(w => (/^[A-Z0-9]{2,}$/.test(w) ? w : w[0].toUpperCase())).join("");
}

export function subjectShort(row: { course_name?: string; course_code?: string; session_type?: string }): string {
  const full = (row.course_name || "").trim();
  if (!full) return row.course_code || "Session";
  const lab = /\blab$/i.test(full) || row.session_type === "lab";
  const base = full.replace(/\s*\blab$/i, "").trim();
  const short = KNOWN[base.toLowerCase()] || (base.length <= 12 ? base : initials(base)) || base;
  return lab ? `${short} Lab` : short;
}

/** Faculty initials for a compact cell: "MP, PK". */
export function facultyShort(row: { faculty_id?: string }): string {
  return (row.faculty_id || "").split(/[;,|]/).map(s => s.trim()).filter(Boolean).join(", ");
}
