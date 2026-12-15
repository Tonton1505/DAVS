import { Terminal } from "lucide-react";
import { Card, PageHeader } from "../../components/ui";

export default function SqlWorkspacePage() {
  return (
    <div data-testid="sql-workspace-page" className="space-y-6">
      <PageHeader
        eyebrow="Data & AI · Database Client"
        title="SQL Query Workspace"
      />
      <Card className="p-6">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Terminal className="size-5 text-primary" />
          <span>Khung SQL Query Workspace đã sẵn sàng để kết nối trình soạn thảo SQL.</span>
        </div>
      </Card>
    </div>
  );
}
