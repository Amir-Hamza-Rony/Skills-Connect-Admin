import { RequirePermission } from "@/components/require-auth"
import { RtosPage } from "@/views/rtos"
import { Tabs } from "@/components/ui/tabs"

export default function Page() {
  return (
    <RequirePermission perm="rto.manage">
      <Tabs
        tabs={[
          { label: "Issuing RTOs", href: "/provider/rtos" },
          { label: "Intermediary Partners", href: "/provider/rpl-partners" },
          { label: "Enrolment Kits & Templates", href: "/provider/enrolment-kits" },
        ]}
        aria-label="RTOs & Partners sections"
      />
      <RtosPage />
    </RequirePermission>
  )
}
