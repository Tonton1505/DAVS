import { useEffect, useRef, useState } from "react";
import { AlertCircle, ExternalLink, MessageSquareText, Plus, Save, Trash2, X } from "lucide-react";
import { Button, Input, Label, Select, Textarea } from "../../components/ui";
import { useUIStore } from "../../stores/ui.store";
import { extractApiError } from "../../lib/axios/client";
import {
  DEFAULT_WORKBOOK_ID,
  vizService,
  type DashboardActionDto,
  type TooltipConfigDto,
} from "../../services/viz.service";

interface SheetOption {
  id: string;
  name: string;
}

interface ActionsDrawerProps {
  open: boolean;
  onClose: () => void;
  sheets: string[];
  availableSheets?: SheetOption[];
  actions: DashboardActionDto[];
  onActionsChange: (actions: DashboardActionDto[]) => void;
  workbookId?: string;
  dashboardId?: string | null;
  initialTab?: "actions" | "tooltip";
}

const DEFAULT_TRUSTED_DOMAINS = [
  "bao-cao.congty.vn",
  "congty.vn",
  "davs.edu.vn",
  "analytics.company.com",
];

const TOOLTIP_FIELD_OPTIONS = [
  "Ngày đặt hàng",
  "Vùng",
  "Sản phẩm",
  "Doanh số",
  "Lợi nhuận",
  "Số lượng",
];

export const TOOLTIP_STORAGE_PREFIX = "davs:tooltip:";

function isTrustedHttpsUrl(
  rawUrl: string,
  trustedDomains: string[],
): { ok: true } | { ok: false; message: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed.toLowerCase().startsWith("https://")) {
    return {
      ok: false,
      message: "BUS-VIZ-12: URL hành động bắt buộc phải dùng giao thức https:// bảo mật.",
    };
  }
  try {
    const sanitized = trimmed.replace(/\{[^}]+\}/g, "placeholder");
    const parsed = new URL(sanitized);
    const host = parsed.hostname.toLowerCase();
    if (!host) {
      return {
        ok: false,
        message: "ERR-INT-02: URL hành động không hợp lệ hoặc thiếu tên miền (BUS-VIZ-12).",
      };
    }
    const trusted = trustedDomains.some(
      (td) => host === td.toLowerCase() || host.endsWith(`.${td.toLowerCase()}`),
    );
    if (!trusted) {
      return {
        ok: false,
        message: `ERR-INT-02: Tên miền "${host}" không thuộc danh sách tên miền tin cậy (${trustedDomains.join(", ")}) theo BUS-VIZ-12 & NFR-SEC-08.`,
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      message: "ERR-INT-02: Định dạng URL hành động không hợp lệ (BUS-VIZ-12).",
    };
  }
}

export default function ActionsDrawer({
  open,
  onClose,
  sheets,
  availableSheets,
  actions,
  onActionsChange,
  workbookId = DEFAULT_WORKBOOK_ID,
  dashboardId,
  initialTab = "actions",
}: ActionsDrawerProps) {
  const [activeTabOverride, setActiveTabOverride] = useState<"actions" | "tooltip" | null>(null);
  const activeTab = activeTabOverride ?? initialTab;
  const setActiveTab = (tab: "actions" | "tooltip") => setActiveTabOverride(tab);
  const [adding, setAdding] = useState(false);
  const [savingAction, setSavingAction] = useState(false);
  const actionCounterRef = useRef(10);
  const [name, setName] = useState("Lọc theo vùng");
  const [actionType, setActionType] = useState<
    "FILTER" | "HIGHLIGHT" | "URL" | "GO_TO_SHEET" | "PARAMETER"
  >("FILTER");
  const [triggerEvent, setTriggerEvent] = useState<"SELECT" | "HOVER" | "MENU">("SELECT");
  const [sourceSheet, setSourceSheet] = useState(sheets[0] ?? "");
  const [targetSheet, setTargetSheet] = useState(sheets[1] ?? sheets[0] ?? "");
  const [urlInput, setUrlInput] = useState("https://bao-cao.congty.vn/reports");
  const [highlightEnabled, setHighlightEnabled] = useState(true);
  const [trustedDomains, setTrustedDomains] = useState<string[]>(DEFAULT_TRUSTED_DOMAINS);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Tooltip Editor state (UC18)
  const [tooltipSheet, setTooltipSheet] = useState(
    availableSheets?.[0]?.id || sheets[0] || "",
  );
  const [showTooltip, setShowTooltip] = useState(true);
  const [tooltipTemplate, setTooltipTemplate] = useState(
    "Tháng: <Ngày đặt hàng> | Doanh số: <Doanh số> triệu | Vùng: <Vùng>",
  );
  const [tooltipFields, setTooltipFields] = useState<string[]>([
    "Ngày đặt hàng",
    "Doanh số",
    "Vùng",
  ]);
  const [savingTooltip, setSavingTooltip] = useState(false);
  const [tooltipError, setTooltipError] = useState<string | null>(null);

  const toast = useUIStore((s) => s.toast);

  const sheetSelectOptions: SheetOption[] =
    availableSheets && availableSheets.length > 0
      ? availableSheets
      : sheets.map((s) => ({ id: s, name: s }));
  const effectiveSourceSheet = sheets.includes(sourceSheet) ? sourceSheet : (sheets[0] ?? "");
  const effectiveTargetSheet = sheets.includes(targetSheet)
    ? targetSheet
    : (sheets[1] ?? sheets[0] ?? "");
  const effectiveTooltipSheet = sheetSelectOptions.some((s) => s.id === tooltipSheet)
    ? tooltipSheet
    : (sheetSelectOptions[0]?.id ?? "");

  // Load trusted domains from backend (BUS-VIZ-12 / NFR-SEC-08)
  useEffect(() => {
    if (!open || typeof vizService.getTrustedDomains !== "function") return;
    let cancelled = false;
    vizService
      .getTrustedDomains()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.domains) && res.domains.length > 0) {
          setTrustedDomains(res.domains);
        }
      })
      .catch(() => {
        // Keep DEFAULT_TRUSTED_DOMAINS fallback
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const persistActions = async (
    nextActions: DashboardActionDto[],
    successMsg: string,
  ): Promise<boolean> => {
    if (dashboardId && typeof vizService.saveDashboardActions === "function") {
      setSavingAction(true);
      try {
        await vizService.saveDashboardActions(workbookId, dashboardId, {
          actions: nextActions,
        });
        onActionsChange(nextActions);
        toast(successMsg);
        return true;
      } catch (err) {
        const apiErr = extractApiError(err);
        const msg = apiErr?.code
          ? `${apiErr.code}: ${apiErr.message}`
          : apiErr?.message || "Không thể lưu hành động tương tác.";
        setErrorMsg(msg);
        toast(msg, "error");
        return false;
      } finally {
        setSavingAction(false);
      }
    }

    onActionsChange(nextActions);
    toast(successMsg);
    return true;
  };

  const handleCreateAction = async () => {
    // BUS-VIZ-13: Max 20 actions limit
    if (actions.length >= 20) {
      setErrorMsg("BUS-VIZ-13: Mỗi dashboard chỉ được cấu hình tối đa 20 hành động tương tác.");
      return;
    }

    if (sheets.length === 0 || !effectiveSourceSheet) {
      setErrorMsg(
        "Dashboard chưa có sheet nào. Vui lòng thêm ít nhất 1 sheet vào dashboard trước khi tạo hành động.",
      );
      return;
    }

    // ERR-VIZ-07: Source sheet == Target sheet check for Filter / Highlight / GoToSheet
    if (
      (actionType === "FILTER" || actionType === "HIGHLIGHT" || actionType === "GO_TO_SHEET") &&
      (!effectiveTargetSheet || effectiveSourceSheet === effectiveTargetSheet)
    ) {
      setErrorMsg("ERR-VIZ-07: Sheet nguồn và sheet đích không được trùng nhau.");
      return;
    }

    // BUS-VIZ-12 & NFR-SEC-08: URL Action validation (HTTPS + trusted domain)
    if (actionType === "URL") {
      const check = isTrustedHttpsUrl(urlInput, trustedDomains);
      if (!check.ok) {
        setErrorMsg(check.message);
        return;
      }
    }

    actionCounterRef.current += 1;
    const trimmedUrl = urlInput.trim();
    const newAction: DashboardActionDto = {
      id: `act-${actionCounterRef.current}`,
      name: name.trim() || `Hành động ${actions.length + 1}`,
      actionType,
      triggerEvent,
      sourceSheetId: effectiveSourceSheet,
      targetSheetId: actionType === "URL" ? undefined : effectiveTargetSheet,
      targetUrl: actionType === "URL" ? trimmedUrl : undefined,
      config:
        actionType === "URL"
          ? { url: trimmedUrl }
          : { highlight: highlightEnabled },
    };

    const ok = await persistActions(
      [...actions, newAction],
      `Đã lưu hành động "${newAction.name}"`,
    );
    if (ok) {
      setErrorMsg(null);
      setAdding(false);
    }
  };

  const handleDeleteAction = async (id: string) => {
    await persistActions(
      actions.filter((a) => a.id !== id),
      "Đã xóa hành động",
    );
  };

  const toggleTooltipField = (field: string) => {
    setTooltipFields((prev) =>
      prev.includes(field) ? prev.filter((f) => f !== field) : [...prev, field],
    );
  };

  const handleSaveTooltip = async () => {
    setTooltipError(null);
    if (!effectiveTooltipSheet) {
      setTooltipError("Chưa có sheet nào để cấu hình Tooltip.");
      return;
    }
    const payload: TooltipConfigDto = {
      showTooltip,
      template: tooltipTemplate.trim(),
      fields: tooltipFields,
    };

    // Persist locally for DashboardViewPage preview across sessions
    try {
      localStorage.setItem(
        `${TOOLTIP_STORAGE_PREFIX}${workbookId}`,
        JSON.stringify({ sheetId: effectiveTooltipSheet, ...payload }),
      );
    } catch {
      // ignore storage quota errors
    }

    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        effectiveTooltipSheet,
      );

    if (isUuid && typeof vizService.updateTooltip === "function") {
      setSavingTooltip(true);
      try {
        await vizService.updateTooltip(workbookId, effectiveTooltipSheet, payload);
        toast("Đã lưu cấu hình Tooltip vào hệ thống!");
      } catch (err) {
        const apiErr = extractApiError(err);
        const msg = apiErr?.code
          ? `${apiErr.code}: ${apiErr.message}`
          : apiErr?.message || "Không thể lưu cấu hình Tooltip.";
        setTooltipError(msg);
        toast(msg, "error");
      } finally {
        setSavingTooltip(false);
      }
    } else {
      toast("Đã lưu cấu hình Tooltip cho chế độ xem Dashboard!");
    }
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-[500px] border-l bg-white p-6 shadow-2xl flex flex-col">
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <div className="text-lg font-semibold">Tương tác & Hành động (UC18)</div>
          <div className="text-xs text-muted-foreground">
            Cấu hình Filter, Highlight, URL và Tooltip cho Dashboard.
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
        >
          <X className="size-5" />
        </button>
      </div>

      {/* Mode Tabs: Actions vs Tooltip */}
      <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab("actions")}
          className={`rounded-md py-1.5 font-medium transition-colors ${
            activeTab === "actions"
              ? "bg-white text-ink shadow-sm"
              : "text-muted-foreground hover:text-ink"
          }`}
        >
          Hành động ({actions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("tooltip")}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 font-medium transition-colors ${
            activeTab === "tooltip"
              ? "bg-white text-ink shadow-sm"
              : "text-muted-foreground hover:text-ink"
          }`}
        >
          <MessageSquareText className="size-3.5" />
          Chỉnh sửa Tooltip
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-4">
        {activeTab === "tooltip" ? (
          <div className="space-y-4">
            <div className="text-sm font-semibold">Cấu hình Tooltip hiển thị (UC18)</div>

            {tooltipError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700"
              >
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>{tooltipError}</span>
              </div>
            )}

            <div>
              <Label>Sheet áp dụng</Label>
              <Select
                className="w-full text-xs"
                value={effectiveTooltipSheet}
                disabled={sheetSelectOptions.length === 0}
                onChange={(e) => setTooltipSheet(e.target.value)}
              >
                {sheetSelectOptions.length === 0 ? (
                  <option value="">-- Chưa có sheet nào --</option>
                ) : (
                  sheetSelectOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))
                )}
              </Select>
            </div>

            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={showTooltip}
                onChange={(e) => setShowTooltip(e.target.checked)}
                className="accent-primary"
              />
              Hiển thị Tooltip khi di chuột qua điểm dữ liệu
            </label>

            <div>
              <Label>Mẫu nội dung Tooltip</Label>
              <Textarea
                value={tooltipTemplate}
                onChange={(e) => setTooltipTemplate(e.target.value)}
                rows={3}
                className="text-xs font-mono"
                placeholder="Ví dụ: Tháng: <Ngày đặt hàng> | Doanh số: <Doanh số> triệu"
              />
              <span className="mt-1 block text-[10px] text-muted-foreground">
                Hỗ trợ chèn biến: &lt;Ngày đặt hàng&gt;, &lt;Vùng&gt;, &lt;Doanh số&gt;, &lt;Lợi nhuận&gt;.
              </span>
            </div>

            <div>
              <Label>Các trường hiển thị trong Tooltip</Label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {TOOLTIP_FIELD_OPTIONS.map((f) => {
                  const selected = tooltipFields.includes(f);
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => toggleTooltipField(f)}
                      className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                        selected
                          ? "border-primary bg-primary-tint text-primary font-medium"
                          : "bg-white text-muted-foreground hover:border-ink"
                      }`}
                    >
                      {f}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t pt-4">
              <Button variant="primary" loading={savingTooltip} onClick={() => void handleSaveTooltip()}>
                <Save className="size-3.5" />
                Lưu cấu hình Tooltip
              </Button>
            </div>
          </div>
        ) : !adding ? (
          <div className="space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700"
              >
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase">
                Danh sách hành động ({actions.length}/20)
              </span>
              <Button
                variant="primary"
                className="h-8 text-xs"
                disabled={actions.length >= 20}
                onClick={() => {
                  setErrorMsg(null);
                  setAdding(true);
                }}
              >
                <Plus className="size-3.5" />
                Thêm hành động
              </Button>
            </div>

            {actions.length === 0 ? (
              <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                Chưa có hành động nào được cấu hình cho dashboard này.
              </div>
            ) : (
              <div className="space-y-2">
                {actions.map((act) => {
                  const urlVal =
                    act.targetUrl ||
                    (typeof act.config?.url === "string" ? (act.config.url as string) : undefined);
                  return (
                    <div
                      key={act.id}
                      className="flex items-center justify-between rounded-lg border bg-white p-3 shadow-sm hover:border-ink transition-colors"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-medium text-sm">{act.name}</div>
                        <div className="text-xs text-muted-foreground mt-0.5 truncate">
                          {act.actionType} · {act.triggerEvent} · Nguồn: {act.sourceSheetId}
                          {act.targetSheetId ? ` → Đích: ${act.targetSheetId}` : ""}
                          {urlVal ? (
                            <span className="inline-flex items-center gap-1 ml-1 text-primary">
                              <ExternalLink className="size-3" />
                              {urlVal}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={savingAction}
                        onClick={() => void handleDeleteAction(act.id)}
                        className="p-1.5 text-muted-foreground hover:text-primary transition-colors"
                        title="Xóa hành động"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-sm font-semibold">Tạo hành động tương tác mới</div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700"
              >
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <Label required>Tên hành động</Label>
              <Input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="Ví dụ: Lọc theo vùng, Chi tiết sản phẩm"
              />
            </div>

            <div>
              <Label>Loại hành động</Label>
              <Select
                className="w-full text-xs"
                value={actionType}
                onChange={(e) => {
                  setActionType(e.target.value as typeof actionType);
                  setErrorMsg(null);
                }}
              >
                <option value="FILTER">Lọc dữ liệu (Filter)</option>
                <option value="HIGHLIGHT">Làm nổi bật (Highlight)</option>
                <option value="URL">Mở liên kết web (URL Action)</option>
                <option value="GO_TO_SHEET">Chuyển sang Sheet khác (Go to Sheet)</option>
                <option value="PARAMETER">Thay đổi tham số (Change Parameter)</option>
              </Select>
            </div>

            <div>
              <Label>Kích hoạt khi (Trigger Event)</Label>
              <Select
                className="w-full text-xs"
                value={triggerEvent}
                onChange={(e) => setTriggerEvent(e.target.value as typeof triggerEvent)}
              >
                <option value="SELECT">Nhấp chọn (Select)</option>
                <option value="HOVER">Di chuột qua (Hover)</option>
                <option value="MENU">Từ trình đơn ngữ cảnh (Menu)</option>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label required>Sheet nguồn</Label>
                <Select
                  className="w-full text-xs"
                  value={effectiveSourceSheet}
                  disabled={sheets.length === 0}
                  onChange={(e) => {
                    setSourceSheet(e.target.value);
                    setErrorMsg(null);
                  }}
                >
                  {sheets.length === 0 ? (
                    <option value="">-- Chưa có sheet nào --</option>
                  ) : (
                    sheets.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))
                  )}
                </Select>
              </div>

              {actionType !== "URL" && (
                <div>
                  <Label required>Sheet đích</Label>
                  <Select
                    className="w-full text-xs"
                    value={effectiveTargetSheet}
                    disabled={sheets.length === 0}
                    onChange={(e) => {
                      setTargetSheet(e.target.value);
                      setErrorMsg(null);
                    }}
                  >
                    {sheets.length === 0 ? (
                      <option value="">-- Chưa có sheet nào --</option>
                    ) : (
                      sheets.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))
                    )}
                  </Select>
                </div>
              )}
            </div>

            {actionType === "URL" && (
              <div>
                <Label required>Đường dẫn liên kết (HTTPS)</Label>
                <Input
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="https://bao-cao.congty.vn/reports"
                />
                <span className="text-[10px] text-muted-foreground mt-1 block">
                  Chỉ cho phép HTTPS thuộc danh sách tên miền tin cậy (BUS-VIZ-12, NFR-SEC-08):{" "}
                  <strong>{trustedDomains.join(", ")}</strong>.
                </span>
              </div>
            )}

            {actionType === "FILTER" && (
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={highlightEnabled}
                  onChange={(e) => setHighlightEnabled(e.target.checked)}
                  className="accent-primary"
                />
                Đồng thời áp dụng Highlighting cho các điểm dữ liệu liên quan
              </label>
            )}

            <div className="flex justify-end gap-2 pt-4 border-t">
              <Button onClick={() => setAdding(false)}>Hủy</Button>
              <Button
                variant="primary"
                loading={savingAction}
                onClick={() => void handleCreateAction()}
              >
                Lưu hành động
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
