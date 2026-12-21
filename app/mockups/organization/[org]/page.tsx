import { notFound } from "next/navigation";
import OrgWorkspace from "@/components/OrgWorkspace";
import { ORG_TYPES } from "@/lib/orgTypes";

// /mockups/organization/educational | corporate | government | medical | banking | industrial | transport | professional
export default async function Page({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  if (!ORG_TYPES.some((o) => o.id === org)) notFound();
  return <OrgWorkspace orgType={org} />;
}