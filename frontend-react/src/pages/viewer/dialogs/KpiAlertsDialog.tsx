import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BellRing, CheckCircle2, Play, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Dialog, Input, Label, Select } from "../../../components/ui";
import {
  alertService,
  type KpiAlertDto,
  type KpiAlertEvaluationResultDto,
  type KpiAlertOperator,
} from "../../../services/alert.service";
import { extractApiError } from "../../../lib/api/error";
import { useNotificationStore } from "../../../stores/notification.store";
import { useUIStore } from "../../../stores/ui.store";

interface KpiAlertsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dashboardId: string;
  dashboardName?: string;
  suggestedFields?: string[];
}

const OPERATOR_LABELS: Record<string, string> = {
  GT: ">",
  GTE: ">=",
  LT: "<",
  LTE: "<=",
  EQ: "=",
};

export default function KpiAlertsDialog({
  open,
  onOpenChange,
  dashboardId,
  dashboardName,
  suggestedFields = [],
}: KpiAlertsDialogProps) {
  const toast = useUIStore((s) => s.toast);
  const [alerts, setAlerts] = useState<KpiAlertDto[]>([]);
  const [evalResults, setEvalResults] = useState<Record<string, KpiAlertEvaluationResultDto>>({});
  const [loading, setLoading] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fieldName, setFieldName] = useState(suggestedFields[0] || "value");
  const [operator, setOperator] = useState<KpiAlertOperator>("GT");
  const [thresholdValue, setThresholdValue] = useState("1000");

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await alertService.list();
      setAlerts(list.filter((a) => a.dashboardId === dashboardId));
    } catch (err) {
      setError(extractApiError(err)?.message || "Không thể tải danh sách cảnh báo KPI.");
    } finally {
      setLoading(false);
    }
  }, [dashboardId]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    async function init() {
      await Promise.resolve();
      if (cancelled) return;
      setEvalResults({});
      await loadAlerts();
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [open, loadAlerts]);

  const handleCreate = async () => {
    setError(null);
    const trimmedField = fieldName.trim();
    const numThreshold = Number(thresholdValue);
    if (!trimmedField) {
      setError("Vui lòng nhập hoặc chọn tên trường KPI.");
      return;
    }
    if (!Number.isFinite(numThreshold)) {
      setError("Giá trị ngưỡng phải là một số hợp lệ.");
      return;
    }
    setSubmitting(true);
    try {
      const created = await alertService.create({
        dashboardId,
        fieldName: trimmedField,
        operator,
        thresholdValue: numThreshold,
      });
      setAlerts((prev) => [created, ...prev]);
      toast(`Đã tạo cảnh báo KPI cho "${created.fieldName}".`);
      void useNotificationStore.getState().load();
    } catch (err) {
      setError(extractApiError(err)?.message || "Không thể tạo cảnh báo KPI.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (alert: KpiAlertDto) => {
    setError(null);
    try {
      await alertService.remove(alert.id);
      setAlerts((prev) => prev.filter((item) => item.id !== alert.id));
      toast(`Đã xóa cảnh báo KPI "${alert.fieldName}".`);
    } catch (err) {
      setError(extractApiError(err)?.message || "Không thể xóa cảnh báo KPI.");
    }
  };

  const handleEvaluateNow = async () => {
    setError(null);
    setEvaluating(true);
    try {
      const results = await alertService.evaluate(dashboardId);
      const map: Record<string, KpiAlertEvaluationResultDto> = {};
      for (const r of results) {
        map[r.alertId] = r;
      }
      setEvalResults(map);
      const triggeredCount = results.filter((r) => r.triggered).length;
      if (triggeredCount > 0) {
        toast(`Phát hiện ${triggeredCount} cảnh báo KPI vượt ngưỡng! Đã gửi thông báo.`);
      } else {
        toast("Đã kiểm tra toàn bộ cảnh báo KPI — tất cả đều trong ngưỡng an toàn.");
      }
      await loadAlerts();
      void useNotificationStore.getState().load();
    } catch (err) {
      setError(extractApiError(err)?.message || "Không thể đánh giá cảnh báo KPI lúc này.");
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Cảnh báo KPI · ${dashboardName || "Dashboard"}`}
      description="Thiết lập ngưỡng cảnh báo theo tổng (SUM) của trường số và kiểm tra tức thì để nhận thông báo."
      className="max-w-xl"
    >
      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {error}
          </div>
        )}

        {/* Create Alert Form */}
        <div className="space-y-3 rounded-xl border bg-muted/20 p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Plus className="size-3.5 text-primary" />
            <span>Thêm quy tắc cảnh báo mới</span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-[1fr_110px_130px]">
            <div>
              <Label htmlFor="kpi-alert-field">Trường số (SUM)</Label>
              <Input
                id="kpi-alert-field"
                list="kpi-alert-field-suggestions"
                value={fieldName}
                onChange={(e) => setFieldName(e.target.value)}
                placeholder="VD: value, Doanh thu..."
              />
              {suggestedFields.length > 0 && (
                <datalist id="kpi-alert-field-suggestions">
                  {suggestedFields.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              )}
            </div>
            <div>
              <Label htmlFor="kpi-alert-op">Điều kiện</Label>
              <Select
                id="kpi-alert-op"
                className="h-10 w-full"
                value={operator}
                onChange={(e) => setOperator(e.target.value as KpiAlertOperator)}
              >
                <option value="GT">&gt; Lớn hơn</option>
                <option value="GTE">&gt;= Từ</option>
                <option value="LT">&lt; Nhỏ hơn</option>
                <option value="LTE">&lt;= Tối đa</option>
                <option value="EQ">= Bằng</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="kpi-alert-threshold">Ngưỡng KPI</Label>
              <Input
                id="kpi-alert-threshold"
                type="number"
                value={thresholdValue}
                onChange={(e) => setThresholdValue(e.target.value)}
                placeholder="1000"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button
              variant="secondary"
              loading={evaluating}
              disabled={evaluating || alerts.length === 0}
              data-testid="btn-evaluate-kpi-alerts"
              onClick={() => void handleEvaluateNow()}
            >
              <Play className="size-3.5" />
              Kiểm tra ngay
            </Button>
            <Button
              variant="primary"
              loading={submitting}
              disabled={submitting}
              data-testid="btn-create-kpi-alert"
              onClick={() => void handleCreate()}
            >
              <BellRing className="size-3.5" />
              Tạo cảnh báo
            </Button>
          </div>
        </div>

        {/* Alert List */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Cảnh báo đang theo dõi</span>
            <Badge variant="muted">{alerts.length}</Badge>
          </div>

          {loading ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              Đang tải danh sách cảnh báo…
            </div>
          ) : alerts.length === 0 ? (
            <div className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
              Chưa có cảnh báo KPI nào cho dashboard này.
            </div>
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto pr-0.5">
              {alerts.map((alert) => {
                const evalResult = evalResults[alert.id];
                const opSym = OPERATOR_LABELS[alert.operator] || alert.operator;
                return (
                  <div
                    key={alert.id}
                    data-testid={`kpi-alert-row-${alert.id}`}
                    className="rounded-lg border bg-white p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                          <span>SUM({alert.fieldName})</span>
                          <Badge variant="info">
                            {opSym} {alert.thresholdValue.toLocaleString("vi-VN")}
                          </Badge>
                          {alert.isActive ? (
                            <Badge variant="success">Đang bật</Badge>
                          ) : (
                            <Badge variant="muted">Tạm tắt</Badge>
                          )}
                        </div>
                        {alert.lastTriggeredAt && (
                          <div className="mt-1 text-[11px] text-muted-foreground">
                            Kích hoạt gần nhất:{" "}
                            {new Date(alert.lastTriggeredAt).toLocaleString("vi-VN")}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Xóa cảnh báo ${alert.fieldName}`}
                        onClick={() => void handleDelete(alert)}
                        className="rounded p-1.5 text-muted-foreground hover:bg-primary-tint hover:text-primary"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                    {evalResult && (
                      <div
                        className={`mt-2 flex items-start gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] ${
                          evalResult.triggered
                            ? "bg-amber-50 text-amber-900"
                            : "bg-emerald-50 text-emerald-800"
                        }`}
                      >
                        {evalResult.triggered ? (
                          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                        ) : (
                          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                        )}
                        <span>{evalResult.message}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex justify-end border-t pt-3">
          <Button onClick={() => onOpenChange(false)}>Đóng</Button>
        </div>
      </div>
    </Dialog>
  );
}
