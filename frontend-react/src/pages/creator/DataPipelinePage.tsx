import { Workflow } from "lucide-react";
import { Card, PageHeader } from "../../components/ui";

export default function DataPipelinePage() {
  return (
    <div data-testid="data-pipeline-page" className="space-y-6">
      <PageHeader
        eyebrow="Data & AI · Quy trình 5 tầng"
        title="Data Pipeline"
      />
      <Card className="p-6">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Workflow className="size-5 text-primary" />
          <span>Khung Data Pipeline đã sẵn sàng để tích hợp 5 tầng xử lý dữ liệu.</span>
        </div>
      </Card>
    </div>
  );
}
