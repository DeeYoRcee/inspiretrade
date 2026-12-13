/**
 * /partner — PHASE 101.1 user request: the Partner Program lives in its own
 * page reached from the ACCOUNT menu (Account → Partner), no longer embedded
 * in the Profile page. The section component itself (intro → application →
 * status → approved dashboard) is unchanged.
 */
import { PartnerSection } from "@/components/profile/PartnerSection";

export default function PartnerPage() {
  return (
    <div className="container mx-auto max-w-3xl px-4 py-6">
      <PartnerSection />
    </div>
  );
}
