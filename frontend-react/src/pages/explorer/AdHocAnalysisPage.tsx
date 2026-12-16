import { useEffect, useState } from "react";
import { Redo2, Save, Undo2 } from "lucide-react";
import { useParams } from "react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button, FieldPill, Input, Label, Select } from "../../components/ui";
import type { Field } from "../../common/constants/types";
import { useBuilderStore } from "../../stores/builder.store";
import { useUIStore } from "../../stores/ui.store";
import { customViewService } from "../../services/custom-view.service";
import { projectService, type ProjectDto } from "../../services/project.service";
import { DEFAULT_WORKBOOK_ID } from "../../services/viz.service";
import { extractApiError } from "../../lib/axios/client";

const DEFAULT_DASHBOARD_ID = "00000000-0000-0000-0000-000000000501";
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const fields: Field[] = [
  { name: "Ngày đặt hàng", kind: "dimension" },
  { name: "Vùng", kind: "dimension" },
  { name: "Sản phẩm", kind: "dimension" },
  { name: "Doanh số", kind: "measure" },
  { name: "Lợi nhuận", kind: "measure" },
];

const baseData = [82, 96, 105, 118, 126, 138, 148, 156, 172, 188, 205, 240].map((v, i) => ({
  m: `T${i + 1}`,
  v,
}));

export default function AdHocAnalysisPage() {
  const { sourceId } = useParams<{ sourceId?: string }>();
  const resolvedSourceWorkbookId =
    sourceId && UUID_REGEX.test(sourceId) ? sourceId : DEFAULT_WORKBOOK_ID;

  const { columns, rows, drop, undo, redo } = useBuilderStore();
  const [saveMode, setSaveMode] = useState<"custom_view" | "workbook" | null>(null);
  const [saveName, setSaveName] = useState("Phân tích doanh số mới");
  const [targetProjectId, setTargetProjectId] = useState("");
  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [isDefault, setIsDefault] = useState(false);
  const [isShared, setIsShared] = useState(false);
  const [regionFilter, setRegionFilter] = useState("Tất cả vùng được phép");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const toast = useUIStore((s) => s.toast);

  useEffect(() => {
    if (saveMode !== "workbook") return;
    let cancelled = false;
    projectService
      .list()
      .then((list) => {
        if (!cancelled) {
          setProjects(list);
          if (list.length > 0) {
            setTargetProjectId((prev) => prev || list[0].id);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setProjects([]);
      });
    return () => {
      cancelled = true;
    };
  }, [saveMode]);

  const data = baseData.map((row) => ({
    ...row,
    v:
      regionFilter === "Miền Nam"
        ? Math.round(row.v * 0.72)
        : regionFilter === "Miền Bắc"
          ? Math.round(row.v * 0.63)
          : row.v,
  }));

  const receive = (e: React.DragEvent, s: "columns" | "rows") => {
    e.preventDefault();
    drop(s, JSON.parse(e.dataTransfer.getData("field")));
  };

  const handleConfirmSave = async () => {
    const trimmed = saveName.trim();
    if (!trimmed) {
      setSaveError("Vui lòng nhập tên hợp lệ trước khi lưu.");
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      if (saveMode === "custom_view") {
        await customViewService.create(DEFAULT_DASHBOARD_ID, {
          dashboardId: DEFAULT_DASHBOARD_ID,
          name: trimmed,
          filters: { region: regionFilter },
          parameters: { columns: columns.map((c) => c.name), rows: rows.map((r) => r.name) },
          isDefault,
          isShared,
        });
        toast(`Đã lưu chế độ xem tùy chỉnh "${trimmed}" thành công!`);
      } else if (saveMode === "workbook") {
        if (!targetProjectId) {
          setSaveError("Vui lòng chọn dự án đích (yêu cầu quyền PUBLISH).");
          setSaving(false);
          return;
        }
        await customViewService.saveAsWorkbook({
          sourceWorkbookId: resolvedSourceWorkbookId,
          targetProjectId,
          newName: trimmed,
        });
        toast(`Đã lưu bản sao workbook "${trimmed}" thành công!`);
      }
      setSaveMode(null);
    } catch (err: unknown) {
      const apiErr = extractApiError(err);
      const msg = apiErr?.code
        ? `${apiErr.code}: ${apiErr.message}`
        : apiErr?.message || "Không thể lưu phân tích. Vui lòng thử lại.";
      setSaveError(msg);
      toast(msg, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="-m-6">
      <div className="flex items-center justify-between border-b bg-white p-4">
        <div>
          <b>Phân tích Web Edit (SCR-20) · Doanh số_2026</b>
          <div className="text-xs text-muted-foreground">
            Khám phá trên nguồn đã xuất bản (không sửa đổi nguồn gốc · BUS-VIZ-17)
          </div>
        </div>
        <div className="flex gap-2">
          <Button onClick={undo}>
            <Undo2 className="size-4" />
            Hoàn tác
          </Button>
          <Button onClick={redo}>
            <Redo2 className="size-4" />
            Làm lại
          </Button>
          <Button
            onClick={() => {
              setSaveError(null);
              setSaveMode("custom_view");
            }}
          >
            Lưu chế độ xem tùy chỉnh
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setSaveError(null);
              setSaveMode("workbook");
            }}
          >
            <Save className="size-4" />
            Lưu thành workbook mới
          </Button>
        </div>
      </div>
      <div className="grid min-h-[calc(100vh-8rem)] grid-cols-[240px_1fr] max-lg:hidden">
        <aside className="border-r bg-white p-4">
          <Input placeholder="Tìm trường…" />
          <div className="mt-5 space-y-2">
            {fields.map((f) => (
              <FieldPill
                key={f.name}
                {...f}
                onDragStart={(e) => e.dataTransfer.setData("field", JSON.stringify(f))}
              />
            ))}
          </div>
          <div className="mt-6">
            <Label>Bộ lọc Vùng</Label>
            <Select
              className="w-full"
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
            >
              <option>Tất cả vùng được phép</option>
              <option>Miền Bắc</option>
              <option>Miền Nam</option>
            </Select>
          </div>
        </aside>
        <main className="bg-muted p-5">
          <Shelf label="Cột" fields={columns} onDrop={(e) => receive(e, "columns")} />
          <Shelf label="Hàng" fields={rows} onDrop={(e) => receive(e, "rows")} />
          <div className="mt-4 h-[560px] rounded-xl border bg-white p-6">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data}>
                <CartesianGrid stroke="#E5E7EB" vertical={false} />
                <XAxis dataKey="m" />
                <YAxis />
                <Tooltip
                  contentStyle={{ background: "#111827", color: "#FFFFFF" }}
                  itemStyle={{ color: "#FFFFFF" }}
                  labelStyle={{ color: "#FFFFFF", fontWeight: 600 }}
                />
                <Bar dataKey="v">
                  {data.map((_, i) => (
                    <Cell key={i} fill={i === 11 ? "#C62828" : "#111827"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </main>
      </div>
      {saveMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="text-lg font-semibold">
              {saveMode === "workbook"
                ? "Lưu thành workbook mới (Save-As)"
                : "Lưu chế độ xem tùy chỉnh (Custom View)"}
            </div>
            <div className="mt-4">
              <Label required>
                {saveMode === "workbook" ? "Tên workbook mới" : "Tên chế độ xem tùy chỉnh"}
              </Label>
              <Input
                value={saveName}
                onChange={(e) => {
                  setSaveName(e.target.value);
                  setSaveError(null);
                }}
              />
            </div>
            {saveMode === "workbook" && (
              <div className="mt-4">
                <Label required>Dự án lưu (yêu cầu quyền PUBLISH)</Label>
                <Select
                  className="w-full"
                  value={targetProjectId}
                  onChange={(e) => setTargetProjectId(e.target.value)}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {saveMode === "custom_view" && (
              <div className="mt-4 space-y-2 text-xs">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                    className="accent-primary"
                  />
                  Đặt làm mặc định
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isShared}
                    onChange={(e) => setIsShared(e.target.checked)}
                    className="accent-primary"
                  />
                  Chia sẻ view này (BUS-VIZ-18)
                </label>
              </div>
            )}
            {saveError && (
              <div role="alert" className="mt-3 text-xs font-medium text-red-600">
                {saveError}
              </div>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <Button onClick={() => setSaveMode(null)}>Hủy</Button>
              <Button
                variant="primary"
                loading={saving}
                onClick={() => void handleConfirmSave()}
              >
                Lưu
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Shelf({
  label,
  fields,
  onDrop,
}: {
  label: string;
  fields: Field[];
  onDrop: (e: React.DragEvent) => void;
}) {
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      className="mb-2 flex min-h-14 items-center gap-2 rounded-lg border bg-white p-2"
    >
      <span className="w-12 text-xs">{label}</span>
      {fields.map((f, i) => (
        <span key={f.name + i} className="rounded-full bg-muted px-3 py-2 text-xs">
          {f.name}
        </span>
      ))}
    </div>
  );
}
