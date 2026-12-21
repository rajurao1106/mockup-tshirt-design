import { Banknote, Briefcase, Factory, GraduationCap, Handshake, Landmark, Stethoscope, Truck, type LucideIcon } from "lucide-react";
import type { OrgTypeId } from "@/lib/orgTypes";

export const ORG_ICONS: Record<OrgTypeId, LucideIcon> = {
  educational: GraduationCap,
  corporate: Briefcase,
  government: Landmark,
  medical: Stethoscope,
  banking: Banknote,
  industrial: Factory,
  transport: Truck,
  professional: Handshake,
};