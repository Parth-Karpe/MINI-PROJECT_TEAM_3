// Edge-safe (no Node imports): used by middleware, the session API and the login page.
/** Every teacher in the published 2026-27 odd-semester timetables (III, V, VII), sorted by name. IDs match the timetable CSVs. */
export const DEMO_FACULTY = [
  { id: "AN", name: "Aishwarya Netagal" },
  { id: "AK", name: "Amit K" },
  { id: "AA", name: "Arundati Aralimatti" },
  { id: "DK", name: "Dheeraj Kumar" },
  { id: "JP", name: "Jyothi Patil" },
  { id: "MP", name: "Maheshgouda Patil" },
  { id: "MA", name: "Mallikarjun Akki" },
  { id: "MJ", name: "Megha Javoor" },
  { id: "NK", name: "Nagaratna Kulenavar" },
  { id: "NDG", name: "Dr. Narayan D.G." },
  { id: "PK", name: "Pavan Kumar Saunshi" },
  { id: "PS", name: "Pooja Shettar" },
  { id: "SADAF", name: "Sadaf Savanur" },
  { id: "SG", name: "Shrushti Gani" },
  { id: "SV", name: "Sneha Varur" },
  { id: "SP", name: "Soumya Patil" },
  { id: "SS", name: "SS" },
  { id: "UDAY_K", name: "Dr. Uday Kulkarni" },
  { id: "UFM", name: "Uma Devi F M" },
  { id: "VH", name: "Veena Hunasimarad" },
] as const;

/** Shared password for every staff login (faculty, HOD, admin). Students sign in with a USN only. */
export const STAFF_PASSWORD = "123";

export type StaffRole = "admin" | "hod" | "faculty";
export interface StaffAccount { id: string; name: string; role: StaffRole; facultyId?: string }

export const STAFF_ACCOUNTS: readonly StaffAccount[] = [
  { id: "ADMIN", name: "Department Admin", role: "admin" },
  { id: "HOD-CSAI", name: "Dr. Narayan D.G.", role: "hod" },
  ...DEMO_FACULTY.map(f => ({ id: f.id, name: f.name, role: "faculty" as const, facultyId: f.id })),
];

/** Student USNs: 01FE24BCI followed by three digits, e.g. 01FE24BCI062. */
export const USN_PATTERN = /^01FE24BCI\d{3}$/;
export const normalizeUsn = (value: unknown) => String(value ?? "").trim().toUpperCase();
export const isUsn = (value: unknown) => USN_PATTERN.test(normalizeUsn(value));
export const KNOWN_STUDENTS: Record<string, string> = { "01FE24BCI062": "Parth Karpe" };
