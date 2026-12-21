// Server aur browser dono is file ko use karte hain (koi node import nahi)
import type { Extra } from "./orgRender";
export type Shared = { school: string; place: string; session: string };
// Card ke har element (text, photo, signature...) ko move / resize / hide karne ke liye
export const PART_KEYS = ["session", "school", "place", "photo", "name", "class", "father", "mother", "dob", "mobile", "address", "signature", "phone"] as const;
export type PartKey = (typeof PART_KEYS)[number];
export const PART_LABEL: Record<PartKey, string> = {
  session: "Session", school: "School name", place: "City", photo: "Photo", name: "Student name", class: "Class",
  father: "Father name", mother: "Mother name", dob: "Date of birth", mobile: "Mobile row", address: "Address", signature: "Signature", phone: "Phone number",
};
// dx, dy = default jagah se card pixels ka farak; s = size (1 = original)
// rot = degree (-180..180), locked = drag band, radius = photo ke kone (0 square ... 100 round; khali = rounded)
export type PartAdj = { dx: number; dy: number; s: number; rot?: number; color?: string; hidden?: boolean; locked?: boolean; radius?: number };
export type PartBounds = Partial<Record<PartKey, { x: number; y: number; w: number; h: number }>>;
export const PART_SCALE = [0.4, 3] as const;
export type LogoLayout = { x: number; y: number; r: number; sector?: string; o?: "h"; noLogo?: boolean; square?: boolean; fixedSchool?: boolean; parts?: Partial<Record<PartKey, PartAdj>> };
export const DEFAULT_LAYOUT: LogoLayout = { x: 190, y: 172, r: 78 };
export const DEFAULT_LAYOUT_H: LogoLayout = { x: 130, y: 130, r: 72, o: "h" };
export const sizeOf = (o?: "h") => (o === "h" ? { W: 1585, H: 1000 } : { W: 1000, H: 1585 });
export const LAYOUT_LIMITS = { x: [80, 920], y: [80, 760], r: [40, 150] } as const;

// Card ka design style: businessman editor mein badalta hai, order ke saath save hota hai
export const FONT_STACKS = {
  arial: "Arial, sans-serif",
  verdana: "Verdana, Geneva, sans-serif",
  trebuchet: "'Trebuchet MS', Helvetica, sans-serif",
  georgia: "Georgia, serif",
  times: "'Times New Roman', Times, serif",
  courier: "'Courier New', Courier, monospace",
  impact: "Impact, 'Arial Black', sans-serif",
  hindi: "'Nirmala UI', 'Noto Sans Devanagari', Mangal, sans-serif",
  hindiSerif: "'Noto Serif Devanagari', 'Kokila', 'Nirmala UI', serif",
} as const;
export type FontKey = keyof typeof FONT_STACKS;
export const FONT_LABEL: Record<FontKey, string> = {
  arial: "Arial", verdana: "Verdana", trebuchet: "Trebuchet", georgia: "Georgia", times: "Times New Roman", courier: "Courier New", impact: "Impact", hindi: "Hindi (Sans)", hindiSerif: "Hindi (Serif)",
};
// built-in card backgrounds (jab koi background image upload na ho)
export const BG_KINDS = ["wave", "band", "corners", "diagonal", "plain", "blank"] as const;
export type BgKind = (typeof BG_KINDS)[number];
export const BG_LABEL: Record<BgKind, string> = { wave: "Wave", band: "Top band", corners: "Corners", diagonal: "Diagonal", plain: "Plain", blank: "Blank" };
export type CardStyle = {
  bg?: BgKind;          // khali = wave
  cardBg?: string;      // card ka base rang, khali = safed
  primary: string;      // wave / logo ring / phone bar (start)
  secondary: string;    // wave / phone bar (end)
  heading: string;      // school / company name colour
  nameColor: string;    // student name colour
  text: string;         // baaki text colour
  font: FontKey;
  bold: boolean;
  italic: boolean;
  uppercase: boolean;
  headingScale: number; // heading size, 0.6 - 1.2
};
export const DEFAULT_STYLE: CardStyle = {
  primary: "#5e19ff", secondary: "#a51eff", heading: "#5e19ff", nameColor: "#4930a0", text: "#282638",
  font: "arial", bold: true, italic: false, uppercase: true, headingScale: 1,
};

export type OrderStatus = "awaiting" | "submitted" | "printing" | "delivered";
export const STATUSES: OrderStatus[] = ["awaiting", "submitted", "printing", "delivered"];
export const STATUS_LABEL: Record<OrderStatus, string> = {
  awaiting: "Waiting for student details",
  submitted: "Submitted — waiting for print",
  printing: "Printing",
  delivered: "Delivered",
};

export type StoredStudent = {
  id: string;
  name: string;
  className: string;
  father: string;
  mother: string;
  dob: string;
  mobile: string;
  address: string;
  photoUrl: string | null;
  signatureUrl?: string | null; // student ka apna sign
  custom?: Record<string, string>; // template ke "Each student" input fields: { fieldId: text ya photo URL }
  updatedAt: number;
};

export type Order = {
  studentToken?: string;
  id: string;
  label: string;
  ownerName?: string;
  ownerMobile?: string;
  createdAt: number;
  updatedAt: number;
  submittedAt?: number;
  editedAfterSubmitAt?: number; // school ne submit ke baad kuch badla
  status: OrderStatus;
  template: { backgroundUrl: string | null; logoUrl: string | null; signatureUrl: string | null; layout: LogoLayout; style?: CardStyle; fields?: Extra[] };
  common: Shared & { logoUrl: string | null; signatureUrl: string | null; custom?: Record<string, string> }; // custom: "School (once)" input fields
};

export type OrderWithStudents = Order & { students: StoredStudent[] };
export type PublicOrder = Omit<OrderWithStudents, "ownerName" | "ownerMobile">;
export type OrderSummary = Omit<Order, "template" | "common"> & { studentCount: number; school: string };