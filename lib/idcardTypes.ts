// Server aur browser dono is file ko use karte hain (koi node import nahi)
export type Shared = { school: string; place: string; session: string };
export type LogoLayout = { x: number; y: number; r: number };
export const DEFAULT_LAYOUT: LogoLayout = { x: 190, y: 172, r: 78 };
export const LAYOUT_LIMITS = { x: [80, 920], y: [80, 760], r: [40, 150] } as const;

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
  updatedAt: number;
};

export type Order = {
  id: string;
  label: string;
  ownerName?: string;
  ownerMobile?: string;
  createdAt: number;
  updatedAt: number;
  submittedAt?: number;
  editedAfterSubmitAt?: number; // school ne submit ke baad kuch badla
  status: OrderStatus;
  template: { backgroundUrl: string | null; logoUrl: string | null; signatureUrl: string | null; layout: LogoLayout };
  common: Shared & { logoUrl: string | null; signatureUrl: string | null };
};

export type OrderWithStudents = Order & { students: StoredStudent[] };
export type PublicOrder = Omit<OrderWithStudents, "ownerName" | "ownerMobile">;
export type OrderSummary = Omit<Order, "template" | "common"> & { studentCount: number; school: string };