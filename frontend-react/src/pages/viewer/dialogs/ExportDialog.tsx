import { useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { Button, Dialog, Label, Progress, Select } from "../../../components/ui";
import { extractApiError } from "../../../lib/api/error";
import { exportService } from "../../../services/export.service";

interface ExportDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  dashboardId?: string;
  filters?: Record<string, unknown>;
}

function extractFilenameFromDisposition(disposition: string, fallbackExt: string): string {
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;\s]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].replace(/^"|"$/g, ""));
    } catch {
      // fall through to ASCII filename match
    }
  }
  const asciiMatch = disposition.match(/filename="?([^";]+)"?/i);
  if (asciiMatch?.[1]) {
    return asciiMatch[1];
  }
  return `export_${Date.now()}.${fallbackExt}`;
}

async function extractExportErrorMessage(err: unknown): Promise<string> {
  if (err && typeof err === "object" && "response" in err) {
    const data = (err as { response?: { data?: unknown } }).response?.data;
    if (data instanceof Blob) {
      try {
        const text = await data.text();
        const parsed = JSON.parse(text) as { message?: string };
        if (parsed?.message) {
          return parsed.message;
        }
      } catch {
        // fall through to standard error extraction
      }
    }
  }
  const apiError = extractApiError(err);
  if (apiError?.message) {
    return apiError.message;
  }
  return err instanceof Error ? err.message : "Có lỗi xảy ra khi xuất dữ liệu";
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  if (typeof window === "undefined" || typeof window.URL?.createObjectURL !== "function") {
    return;
  }
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  if (typeof window.URL?.revokeObjectURL === "function") {
    window.URL.revokeObjectURL(url);
  }
}

export default function ExportDialog({
  open,
  onOpenChange,
  dashboardId = "00000000-0000-0000-0000-000000000501",
  filters,
}: ExportDialogProps) {
  const [format, setFormat] = useState<"PDF" | "PNG" | "CSV" | "Excel">("PDF");
  const [scope, setScope] = useState<"view" | "all_sheets" | "full_data">("view");
  const [orientation, setOrientation] = useState<"Ngang" | "Dọc">("Ngang");
  const [paperSize, setPaperSize] = useState<"A4" | "A3" | "Letter">("A4");
  const [progress, setProgress] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [downloadBlob, setDownloadBlob] = useState<{ blob: Blob; filename: string } | null>(null);

  const hasActiveFilters = Boolean(filters && Object.keys(filters).length > 0);

  const resetExportState = () => {
    setProgress(0);
    setErrorMsg("");
    setDownloadBlob(null);
  };

  const run = async () => {
    setIsExporting(true);
    setErrorMsg("");
    setProgress(20);

    try {
      const apiFormat =
        format === "Excel" ? "EXCEL" : (format.toUpperCase() as "PDF" | "PNG" | "CSV" | "EXCEL");
      setProgress(50);

      const response = await exportService.download({
        dashboardId,
        format: apiFormat,
        scope,
        orientation: format === "PDF" ? orientation : undefined,
        pageSize: format === "PDF" ? paperSize : undefined,
        ...(hasActiveFilters ? { filters } : {}),
      });

      setProgress(85);
      const disposition = response.headers?.["content-disposition"] || "";
      const fallbackExt = format === "Excel" ? "xlsx" : format.toLowerCase();
      const filename = extractFilenameFromDisposition(disposition, fallbackExt);
      const blob = response.data instanceof Blob ? response.data : new Blob([response.data]);

      setDownloadBlob({ blob, filename });
      setProgress(100);
      triggerBrowserDownload(blob, filename);
    } catch (err: unknown) {
      const msg = await extractExportErrorMessage(err);
      setErrorMsg(msg);
      setProgress(0);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownload = () => {
    if (!downloadBlob) return;
    triggerBrowserDownload(downloadBlob.blob, downloadBlob.filename);
    onOpenChange(false);
    resetExportState();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          resetExportState();
        }
        onOpenChange(v);
      }}
      title="Xuất báo cáo"
      description="Chọn định dạng và phạm vi dữ liệu cần xuất."
    >
      <div className="space-y-4">
        <div>
          <Label>Định dạng</Label>
          <div className="grid grid-cols-4 gap-2">
            {(["PDF", "PNG", "CSV", "Excel"] as const).map((x) => (
              <button
                key={x}
                type="button"
                onClick={() => {
                  setFormat(x);
                  resetExportState();
                }}
                className={`rounded-lg border px-2 py-3 text-xs ${format === x ? "border-ink bg-muted font-semibold" : ""}`}
              >
                {x}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label>Phạm vi</Label>
          <Select
            className="w-full"
            value={scope}
            onChange={(e) => {
              setScope(e.target.value as "view" | "all_sheets" | "full_data");
              resetExportState();
            }}
          >
            <option value="view">View hiện tại</option>
            <option value="all_sheets">Tất cả sheet</option>
            {["CSV", "Excel"].includes(format) && (
              <option value="full_data">Dữ liệu đầy đủ (tối đa 500.000 dòng)</option>
            )}
          </Select>
        </div>
        {format === "PDF" && (
          <div className="grid grid-cols-2 gap-3">
            <Select
              value={orientation}
              onChange={(e) => {
                setOrientation(e.target.value as "Ngang" | "Dọc");
                resetExportState();
              }}
            >
              <option value="Ngang">Ngang</option>
              <option value="Dọc">Dọc</option>
            </Select>
            <Select
              value={paperSize}
              onChange={(e) => {
                setPaperSize(e.target.value as "A4" | "A3" | "Letter");
                resetExportState();
              }}
            >
              <option value="A4">A4</option>
              <option value="A3">A3</option>
              <option value="Letter">Letter</option>
            </Select>
          </div>
        )}
        {hasActiveFilters && (
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
            Tệp xuất sẽ áp dụng đúng điều kiện lọc đang bật trên màn hình.
          </div>
        )}
        {errorMsg && <div className="text-xs text-red-600 font-medium">{errorMsg}</div>}
        {progress > 0 && (
          <div>
            <div className="mb-2 text-xs">
              {progress >= 100 ? "Tệp đã sẵn sàng" : "Đang tạo tệp…"}
            </div>
            <Progress value={progress} />
          </div>
        )}
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={() => onOpenChange(false)}>Hủy</Button>
        {progress >= 100 ? (
          <Button variant="primary" onClick={handleDownload}>
            <Download className="size-4" />
            Tải xuống
          </Button>
        ) : (
          <Button variant="primary" onClick={run} disabled={isExporting}>
            {isExporting && <LoaderCircle className="size-4 animate-spin-slow" />}
            Xuất
          </Button>
        )}
      </div>
    </Dialog>
  );
}
