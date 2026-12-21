// Har sector ke labels aur sample values. Data keys (className, father, mother, dob...) wahi rehti hain,
// sirf unka matlab/label sector ke hisaab se badalta hai. Naya sector = yahan ek nayi entry.
import { ORG_TYPES, type OrgTypeId } from "./orgTypes";

export const FIELD_KEYS = ["school", "place", "session", "name", "className", "father", "mother", "dob", "mobile", "address"] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];
type Sector = { labels: Record<FieldKey, string>; sample: Partial<Record<FieldKey, string>> };

// order: school, place, session, name, className, father, mother, dob, mobile, address
const make = (labels: string[], sample: string[]): Sector => ({
  labels: Object.fromEntries(FIELD_KEYS.map((k, i) => [k, labels[i]])) as Record<FieldKey, string>,
  sample: Object.fromEntries(FIELD_KEYS.flatMap((k, i) => (sample[i] ? [[k, sample[i]]] : []))),
});

export const SECTORS: Record<OrgTypeId, Sector> = {
  educational: make(["School name", "City", "Session", "Student name", "Class", "Father Name", "Mother Name", "Date of Birth", "Mobile No.", "Address"], []),
  corporate: make(["Company name", "City", "Valid Till", "Employee name", "Designation", "Employee ID", "Department", "Blood Group", "Mobile No.", "Address"],
    ["Company Name", "", "Valid: 12/2028", "Employee Name", "Manager", "EMP-0001", "Accounts", "B+"]),
  government: make(["Department name", "City", "Valid Till", "Officer name", "Designation", "Service ID", "Department", "Office", "Mobile No.", "Address"],
    ["Government Office", "", "Valid: 12/2028", "Officer Name", "Clerk", "GOV-0001", "Revenue", "District Office"]),
  medical: make(["Hospital name", "City", "Valid Till", "Staff name", "Designation", "Reg. No.", "Specialization", "Blood Group", "Emergency No.", "Address"],
    ["City Hospital", "", "Valid: 12/2028", "Dr. Staff Name", "Doctor", "REG-12345", "Cardiology", "O+"]),
  banking: make(["Bank name", "Branch city", "Valid Till", "Employee name", "Designation", "Emp. Code", "Branch", "Access Level", "Mobile No.", "Address"],
    ["Bank Name", "", "Valid: 12/2028", "Employee Name", "Officer", "BNK-0001", "Main Branch", "L2"]),
  industrial: make(["Company name", "Plant location", "Valid Till", "Worker name", "Designation", "Worker ID", "Shift", "Blood Group", "Emergency No.", "Address"],
    ["Industry Name", "", "Valid: 12/2028", "Worker Name", "Operator", "WRK-0001", "A Shift", "A+"]),
  transport: make(["Company name", "City", "Valid Till", "Driver name", "Designation", "Licence No.", "Vehicle No.", "Blood Group", "Mobile No.", "Route"],
    ["Transport Company", "", "Valid: 12/2028", "Driver Name", "Driver", "CG04 20200012345", "CG04 AB 1234", "B+", "", "Raipur - Bilaspur"]),
  professional: make(["Organization name", "City", "Valid Till", "Member name", "Profession", "Member No.", "Chapter", "Blood Group", "Mobile No.", "Address"],
    ["Association Name", "", "Valid: 12/2028", "Member Name", "Consultant", "MEM-0001", "Raipur", "AB+"]),
};

export const isSector = (v: unknown): v is OrgTypeId => ORG_TYPES.some((o) => o.id === v);
export const sectorOf = (v: unknown) => SECTORS[isSector(v) ? v : "educational"];