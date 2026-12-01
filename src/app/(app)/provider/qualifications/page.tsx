import { RequirePermission } from "@/components/require-auth"
import { QualificationsPage } from "@/views/qualifications"
import { Tabs } from "@/components/ui/tabs"

export default function Page() {
  return (
    <RequirePermission perm="qualifications.manage">
      <Tabs
        tabs={[
          { label: "Master Courses", href: "/provider/qualifications" },
          { label: "Dual-Course Bundles", href: "/provider/qualifications" },
          { label: "Qualification Scopes", href: "/provider/scopes" },
        ]}
        aria-label="Qualifications sections"
      />
      <QualificationsPage />
    </RequirePermission>
  )
}
