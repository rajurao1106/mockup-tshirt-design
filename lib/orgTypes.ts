// 8 organization types: slug (URL) + naam. Server aur browser dono use karte hain (react import nahi)
export const ORG_TYPES = [
  { id: "educational", label: "Educational Organizations" },
  { id: "corporate", label: "Corporate & Business Organizations" },
  { id: "government", label: "Government & Public Sector Organizations" },
  { id: "medical", label: "Medical & Healthcare Organizations" },
  { id: "banking", label: "Banking & Financial Organizations" },
  { id: "industrial", label: "Industrial & Manufacturing Organizations" },
  { id: "transport", label: "Transport & Logistics Organizations" },
  { id: "professional", label: "Professional & Service Organizations" },
] as const;
export type OrgTypeId = (typeof ORG_TYPES)[number]["id"];