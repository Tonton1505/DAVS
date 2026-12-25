import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Database,
  GitFork,
  History,
  Plus,
  RefreshCw,
  Settings2,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useNavigate } from "react-router";
import type { DataSource } from "../../common/constants/types";
import {
  Alert,
  Badge,
  Button,
  DataTable,
  Dialog,
  Input,
  Label,
  PageHeader,
  Select,
  StatusBadge,
  Td,
} from "../../components/ui";
import {
  datasourceService,
  type DependentWorkbookDto,
  type RefreshRunDto,
} from "../../services/datasource.service";
import { labelService, type LabelDto } from "../../services/label.service";
import { useDatasourceStore } from "../../stores/datasource.store";
import { useUIStore } from "../../stores/ui.store";
import { formatApiErrorMessage } from "../../utils/semantic-types";

type RefreshFrequency = "HOURLY" | "DAILY" | "WEEKLY" | "MONTHLY";

const VALID_FREQUENCIES: ReadonlySet<string> = new Set(["HOURLY", "DAILY", "WEEKLY", "MONTHLY"]);

function normalizeFrequency(raw?: string | null): RefreshFrequency {
  const upper = (raw ?? "DAILY").trim().toUpperCase();
  return VALID_FREQUENCIES.has(upper) ? (upper as RefreshFrequency) : "DAILY";
}

export default function DataSourcesPage() {
  const nav = useNavigate();
  const { items, loading, error: storeError, load } = useDatasourceStore();
  const toast = useUIStore((s) => s.toast);

  const [actionError, setActionError] = useState<string | null>(null);
  const [labelsByDsId, setLabelsByDsId] = useState<Record<string, LabelDto[]>>({});

  // Live switch confirmation state (UC14 [3b])
  const [modeSwitchTarget, setModeSwitchTarget] = useState<DataSource | null>(null);
  const [modeSwitchDependents, setModeSwitchDependents] = useState<DependentWorkbookDto[]>([]);
  const [modeSwitchDepsError, setModeSwitchDepsError] = useState<string | null>(null);
  const [modeSwitchError, setModeSwitchError] = useState<string | null>(null);
  const [modeSwitchLoadingDeps, setModeSwitchLoadingDeps] = useState(false);
  const [modeSwitchSubmitting, setModeSwitchSubmitting] = useState(false);

  // Refresh Schedule state (VAL-DAT-19)
  const [scheduleTarget, setScheduleTarget] = useState<DataSource | null>(null);
  const [frequency, setFrequency] = useState<RefreshFrequency>("DAILY");
  const [runTime, setRunTime] = useState("02:00");
  const [timezone, setTimezone] = useState("Asia/Ho_Chi_Minh");
  const [refreshType, setRefreshType] = useState<"FULL" | "INCREMENTAL">("FULL");
  const [incrementalColumn, setIncrementalColumn] = useState("");
  const [alertEmails, setAlertEmails] = useState("");
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  // Extract history modal state
  const [historyTarget, setHistoryTarget] = useState<DataSource | null>(null);
  const [refreshRuns, setRefreshRuns] = useState<RefreshRunDto[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Edit connection modal state
  const [connectionTarget, setConnectionTarget] = useState<DataSource | null>(null);
  const [dependents, setDependents] = useState<DependentWorkbookDto[]>([]);
  const [connectionLoading, setConnectionLoading] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [connHost, setConnHost] = useState("");
  const [connPort, setConnPort] = useState("5432");
  const [connDb, setConnDb] = useState("");
  const [connUser, setConnUser] = useState("");
  const [connPassword, setConnPassword] = useState("");

  // Delete datasource confirmation state
  const [deleteTarget, setDeleteTarget] = useState<DataSource | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;

    async function fetchLabelsForDatasources() {
      if (items.length === 0 || typeof labelService?.listLabelsForTarget !== "function") {
        return;
      }
      const results = await Promise.allSettled(
        items.map(async (item) => ({
          id: item.id,
          labels: await labelService.listLabelsForTarget("DATASOURCE", item.id),
        })),
      );
      if (cancelled) return;
      const next: Record<string, LabelDto[]> = {};
      let firstError: unknown = null;
      for (const res of results) {
        if (res.status === "fulfilled" && Array.isArray(res.value.labels)) {
          next[res.value.id] = res.value.labels;
        } else if (res.status === "rejected" && firstError === null) {
          firstError = res.reason;
        }
      }
      setLabelsByDsId(next);
      if (firstError !== null) {
        toast(
          formatApiErrorMessage(firstError, "Không thể tải nhãn nguồn dữ liệu").message,
          "error",
        );
      }
    }

    void fetchLabelsForDatasources();
    return () => {
      cancelled = true;
    };
  }, [items, toast]);

  const warningSources = items.filter((x) => x.status === "Thất bại" || x.status === "Tạm dừng");

  async function handleRefreshNow(row: DataSource) {
    setActionError(null);
    try {
      const run = await datasourceService.triggerRefresh(row.id);
      if (run?.status === "FAILED") {
        const msg = formatApiErrorMessage(
          { code: run.errorCode ?? "ERR-DAT-05", message: run.errorMessage ?? undefined },
          `Làm mới dữ liệu thất bại · ${row.name}`,
        ).message;
        setActionError(msg);
        toast(msg, "error");
        await load();
        return;
      }
      toast(`Đã bắt đầu làm mới dữ liệu · ${row.name}`);
      await load();
    } catch (err) {
      const msg = formatApiErrorMessage(err, `Không thể làm mới dữ liệu · ${row.name}`).message;
      setActionError(msg);
      toast(msg, "error");
    }
  }

  async function executeUpdateMode(id: string, nextMode: "LIVE" | "EXTRACT", name: string) {
    await datasourceService.updateMode(id, nextMode);
    toast(`Đã chuyển ${name} sang chế độ ${nextMode}`);
    await load();
  }

  async function openSwitchToLiveDialog(row: DataSource) {
    setActionError(null);
    setModeSwitchTarget(row);
    setModeSwitchDependents([]);
    setModeSwitchDepsError(null);
    setModeSwitchError(null);
    setModeSwitchLoadingDeps(true);
    try {
      const list = await datasourceService.listDependents(row.id);
      setModeSwitchDependents(Array.isArray(list) ? list : []);
    } catch (err) {
      setModeSwitchDepsError(
        formatApiErrorMessage(err, "Không thể tải danh sách workbook phụ thuộc.").message,
      );
    } finally {
      setModeSwitchLoadingDeps(false);
    }
  }

  async function handleConfirmSwitchToLive() {
    if (!modeSwitchTarget) return;
    setModeSwitchError(null);
    setModeSwitchSubmitting(true);
    try {
      await executeUpdateMode(modeSwitchTarget.id, "LIVE", modeSwitchTarget.name);
      setModeSwitchTarget(null);
    } catch (err) {
      const msg = formatApiErrorMessage(
        err,
        `Không thể chuyển ${modeSwitchTarget.name} sang chế độ LIVE`,
      ).message;
      setModeSwitchError(msg);
      toast(msg, "error");
    } finally {
      setModeSwitchSubmitting(false);
    }
  }

  async function handleToggleMode(row: DataSource) {
    setActionError(null);
    if (row.mode === "Extract") {
      await openSwitchToLiveDialog(row);
      return;
    }
    try {
      await executeUpdateMode(row.id, "EXTRACT", row.name);
    } catch (err) {
      const msg = formatApiErrorMessage(err, `Không thể chuyển chế độ ${row.name}`).message;
      setActionError(msg);
      toast(msg, "error");
    }
  }

  function openScheduleModal(row: DataSource) {
    setScheduleError(null);
    setScheduleTarget(row);
    const sched = row.schedule;
    setFrequency(normalizeFrequency(sched?.frequency));
    setRunTime(sched?.runTime || "02:00");
    setTimezone(sched?.timezone || "Asia/Ho_Chi_Minh");
    setRefreshType(sched?.refreshType?.toUpperCase() === "INCREMENTAL" ? "INCREMENTAL" : "FULL");
    setIncrementalColumn(sched?.incrementalColumn ?? "");
    setAlertEmails(sched?.alertEmails ?? "");
  }

  async function openHistoryModal(row: DataSource) {
    setHistoryTarget(row);
    setHistoryError(null);
    setRefreshRuns([]);
    setHistoryLoading(true);
    try {
      const runs = await datasourceService.listRefreshRuns(row.id);
      setRefreshRuns(Array.isArray(runs) ? runs : []);
    } catch (err) {
      const msg = formatApiErrorMessage(err, "Không thể tải lịch sử chạy Extract").message;
      setHistoryError(msg);
      toast(msg, "error");
    } finally {
      setHistoryLoading(false);
    }
  }

  async function openConnectionModal(row: DataSource) {
    setConnectionTarget(row);
    setConnectionError(null);
    setDependents([]);
    setConnectionLoading(true);
    setConnHost(row.connection?.host ?? "");
    setConnPort(String(row.connection?.port ?? 5432));
    setConnDb(row.connection?.databaseName ?? "");
    setConnUser(row.connection?.username ?? "");
    setConnPassword("");
    try {
      const list = await datasourceService.listDependents(row.id);
      setDependents(Array.isArray(list) ? list : []);
    } catch (err) {
      const msg = formatApiErrorMessage(err, "Không thể tải danh sách workbook phụ thuộc").message;
      setConnectionError(msg);
      toast(msg, "error");
    } finally {
      setConnectionLoading(false);
    }
  }

  async function handleSaveSchedule() {
    if (!scheduleTarget) return;
    setScheduleError(null);
    if (refreshType === "INCREMENTAL" && !incrementalColumn.trim()) {
      const msg = "Vui lòng nhập trường khóa tăng dần (Incremental Column).";
      setScheduleError(msg);
      toast(msg, "error");
      return;
    }
    try {
      await datasourceService.updateSchedule(scheduleTarget.id, {
        frequency,
        runTime,
        timezone,
        refreshType,
        incrementalColumn: refreshType === "INCREMENTAL" ? incrementalColumn.trim() : undefined,
        alertEmails,
      });
      toast("Đã lưu lịch làm mới");
      setScheduleTarget(null);
      await load();
    } catch (err) {
      const msg = formatApiErrorMessage(err, "Không thể lưu lịch làm mới").message;
      setScheduleError(msg);
      toast(msg, "error");
    }
  }

  async function handleSaveConnection() {
    if (!connectionTarget) return;
    setConnectionError(null);
    try {
      await datasourceService.updateConnection(connectionTarget.id, {
        host: connHost,
        port: Number(connPort) || 5432,
        databaseName: connDb,
        username: connUser,
        password: connPassword || undefined,
      });
      toast(`Đã cập nhật thông tin kết nối cho ${connectionTarget.name}`);
      setConnectionTarget(null);
      await load();
    } catch (err) {
      const msg = formatApiErrorMessage(err, "Không thể cập nhật thông tin kết nối").message;
      setConnectionError(msg);
      toast(msg, "error");
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await datasourceService.delete(deleteTarget.id);
      toast(`Đã xóa nguồn dữ liệu ${deleteTarget.name}`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      const msg = formatApiErrorMessage(err, `Không thể xóa nguồn dữ liệu ${deleteTarget.name}`).message;
      setDeleteError(msg);
      toast(msg, "error");
    } finally {
      setDeleting(false);
    }
  }

  const displayedPageError = storeError ?? actionError;

  return (
    <>
      <PageHeader
        title="Nguồn dữ liệu"
        actions={
          <Button variant="primary" onClick={() => nav("/datasources/new")}>
            <Plus className="size-4" />
            Kết nối dữ liệu
          </Button>
        }
      />

      {displayedPageError && (
        <div className="mb-4">
          <Alert role="alert">{displayedPageError}</Alert>
        </div>
      )}

      {warningSources.length > 0 && (
        <div className="mb-4 rounded-lg border border-primary-border bg-primary-tint p-4 text-sm">
          {warningSources.map((src) => (
            <div key={src.id}>
              <b>{src.name}:</b>{" "}
              {src.status === "Tạm dừng"
                ? "Lịch làm mới đã tự động tạm dừng (PAUSED) sau 5 lần thất bại liên tiếp (BUS-DAT-11)."
                : src.schedule?.consecutiveFailures
                  ? `Đã thất bại ${src.schedule.consecutiveFailures} lần liên tiếp. Lịch sẽ tạm dừng sau ${Math.max(1, 5 - src.schedule.consecutiveFailures)} lần thất bại tiếp theo (BUS-DAT-11).`
                  : "Đã thất bại 4 lần liên tiếp. Lịch sẽ tạm dừng sau lần thất bại tiếp theo (BUS-DAT-11)."}
            </div>
          ))}
        </div>
      )}

      <DataTable
        headers={[
          "Tên",
          "Loại",
          "Chế độ",
          "Lần làm mới cuối",
          "Trạng thái",
          "Workbook phụ thuộc",
          "Nhãn",
          "Thao tác",
        ]}
        loading={loading}
        count={items.length}
      >
        {items.map((x) => {
          const customLabels = labelsByDsId[x.id] ?? [];
          const hasAnyLabel =
            Boolean(x.certified) ||
            Boolean(x.qualityWarning) ||
            Boolean(x.sensitivity) ||
            customLabels.length > 0;

          return (
            <tr key={x.id} className="hover:bg-muted">
              <Td className="max-w-[180px] px-3">
                <div className="flex items-center gap-2 font-medium" title={x.name}>
                  <Database className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{x.name}</span>
                </div>
              </Td>
              <Td className="whitespace-nowrap px-3">{x.type}</Td>
              <Td className="whitespace-nowrap px-3">
                <button
                  type="button"
                  onClick={() => void handleToggleMode(x)}
                  title="Nhấn để chuyển đổi Live / Extract"
                  aria-label={`Chuyển chế độ ${x.name} (${x.mode})`}
                  className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium hover:bg-border"
                >
                  {x.mode}
                </button>
              </Td>
              <Td className={`whitespace-nowrap px-3 text-xs ${x.status === "Thất bại" ? "text-primary" : ""}`}>{x.refreshed}</Td>
              <Td className="whitespace-nowrap px-3">
                <StatusBadge status={x.status} />
              </Td>
              <Td className="whitespace-nowrap px-3 text-center">{x.workbooks}</Td>
              <Td className="max-w-[140px] px-3">
                {!hasAnyLabel ? (
                  <span className="text-xs text-muted-foreground">Chưa gắn nhãn</span>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {x.certified && <Badge variant="success">Đã chứng nhận</Badge>}
                    {x.qualityWarning && <Badge variant="danger">{x.qualityWarning}</Badge>}
                    {x.sensitivity && <Badge variant="info">{x.sensitivity}</Badge>}
                    {customLabels.map((lbl) => (
                      <Badge key={lbl.id} variant={lbl.isWarning ? "danger" : "default"}>
                        {lbl.categoryName ? `${lbl.categoryName}: ${lbl.value}` : lbl.value}
                      </Badge>
                    ))}
                  </div>
                )}
              </Td>
              <Td className="min-w-[200px] px-3">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Chuẩn bị dữ liệu ${x.name}`}
                    title="Chuẩn bị dữ liệu (/prep)"
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-1 text-[11px] font-medium hover:bg-white"
                    onClick={() => nav(`/datasources/${x.id}/prep`)}
                  >
                    <SlidersHorizontal className="size-3" />
                    <span>Chuẩn bị</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Mô hình hóa ${x.name}`}
                    title="Mô hình hóa (/model)"
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-1 text-[11px] font-medium hover:bg-white"
                    onClick={() => nav(`/datasources/${x.id}/model`)}
                  >
                    <GitFork className="size-3" />
                    <span>Mô hình</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Làm mới"
                    title="Làm mới ngay"
                    className="rounded p-1.5 hover:bg-white"
                    onClick={() => void handleRefreshNow(x)}
                  >
                    <RefreshCw className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Lịch sử"
                    title="Lịch sử làm mới"
                    className="rounded p-1.5 hover:bg-white"
                    onClick={() => void openHistoryModal(x)}
                  >
                    <History className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Sửa kết nối ${x.name}`}
                    title="Sửa kết nối"
                    className="rounded p-1.5 hover:bg-white"
                    onClick={() => void openConnectionModal(x)}
                  >
                    <Settings2 className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Đặt lịch làm mới ${x.name}`}
                    title="Đặt lịch làm mới"
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-1 text-[11px] font-medium hover:bg-white"
                    onClick={() => openScheduleModal(x)}
                  >
                    <CalendarClock className="size-3" />
                    <span>Đặt lịch</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa nguồn dữ liệu ${x.name}`}
                    title={
                      x.workbooks > 0
                        ? `Đang có ${x.workbooks} workbook phụ thuộc, không thể xóa`
                        : "Xóa nguồn dữ liệu"
                    }
                    disabled={x.workbooks > 0}
                    className="rounded p-1.5 text-primary hover:bg-primary-tint disabled:cursor-not-allowed disabled:opacity-40"
                    onClick={() => {
                      setDeleteError(null);
                      setDeleteTarget(x);
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </Td>
            </tr>
          );
        })}
      </DataTable>

      {/* UC14 [3b]: Confirmation Dialog & Performance Warning when switching Extract -> Live */}
      <Dialog
        open={!!modeSwitchTarget}
        onOpenChange={(v) => !v && setModeSwitchTarget(null)}
        title={`Xác nhận chuyển sang chế độ Live · ${modeSwitchTarget?.name ?? ""}`}
        className="max-w-xl"
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
              <div className="space-y-1">
                <div className="font-semibold">Cảnh báo hiệu năng (UC14 [3b])</div>
                <p className="text-xs leading-relaxed">
                  Khi chuyển từ Extract sang chế độ Live, mọi thao tác lọc và truy vấn trên
                  dashboard sẽ gửi câu lệnh trực tiếp đến nguồn dữ liệu gốc theo thời gian thực, có
                  thể làm tăng độ trễ và tải cho máy chủ dữ liệu.
                </p>
                {modeSwitchTarget?.rowCount != null && modeSwitchTarget.rowCount > 0 && (
                  <p className="text-xs font-medium text-amber-900">
                    Nguồn dữ liệu hiện có {modeSwitchTarget.rowCount.toLocaleString("vi-VN")} dòng
                    {modeSwitchTarget.rowCount >= 1_000_000 ||
                    modeSwitchTarget.suggestedMode === "EXTRACT"
                      ? " — hệ thống khuyến nghị duy trì chế độ Extract để đảm bảo tốc độ phản hồi."
                      : "."}
                  </p>
                )}
              </div>
            </div>
          </div>

          {modeSwitchDepsError ? (
            <Alert role="alert">{modeSwitchDepsError}</Alert>
          ) : modeSwitchLoadingDeps ? (
            <div className="text-xs text-muted-foreground">
              Đang kiểm tra các workbook phụ thuộc…
            </div>
          ) : modeSwitchDependents.length > 0 ? (
            <div className="rounded-lg border p-3 text-xs">
              <div className="font-semibold">
                Workbook phụ thuộc ({modeSwitchDependents.length}) sẽ chịu ảnh hưởng hiệu năng:
              </div>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                {modeSwitchDependents.map((wb) => (
                  <li key={wb.id}>
                    {wb.name} ({wb.status})
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
              {modeSwitchTarget && modeSwitchTarget.workbooks > 0
                ? `Có ${modeSwitchTarget.workbooks} workbook phụ thuộc nguồn dữ liệu này.`
                : "Hiện chưa có workbook nào phụ thuộc vào nguồn dữ liệu này."}
            </div>
          )}

          {modeSwitchError && <Alert role="alert">{modeSwitchError}</Alert>}

          <div className="flex justify-end gap-2">
            <Button disabled={modeSwitchSubmitting} onClick={() => setModeSwitchTarget(null)}>
              Hủy
            </Button>
            <Button
              variant="primary"
              loading={modeSwitchSubmitting}
              onClick={() => void handleConfirmSwitchToLive()}
            >
              Xác nhận chuyển sang Live
            </Button>
          </div>
        </div>
      </Dialog>

      {/* VAL-DAT-19: Refresh Schedule Dialog */}
      <Dialog
        open={!!scheduleTarget}
        onOpenChange={(v) => !v && setScheduleTarget(null)}
        title={`Đặt lịch làm mới · ${scheduleTarget?.name ?? ""}`}
      >
        <div className="space-y-4">
          {scheduleError && <Alert role="alert">{scheduleError}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Tần suất</Label>
              <Select
                aria-label="Tần suất"
                className="w-full"
                value={frequency}
                onChange={(e) => setFrequency(normalizeFrequency(e.target.value))}
              >
                <option value="HOURLY">Hằng giờ</option>
                <option value="DAILY">Hằng ngày</option>
                <option value="WEEKLY">Hằng tuần</option>
                <option value="MONTHLY">Hằng tháng</option>
              </Select>
            </div>
            <div>
              <Label>{frequency === "HOURLY" ? "Phút chạy mỗi giờ" : "Giờ chạy"}</Label>
              <Input
                aria-label="Giờ chạy"
                type="time"
                value={runTime}
                onChange={(e) => setRunTime(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Label>Múi giờ</Label>
              <Select
                aria-label="Múi giờ"
                className="w-full"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
              >
                <option value="Asia/Ho_Chi_Minh">(UTC+07:00) Hà Nội</option>
                <option value="UTC">(UTC+00:00) UTC</option>
              </Select>
            </div>
            <div>
              <Label>Kiểu làm mới</Label>
              <Select
                aria-label="Kiểu làm mới"
                className="w-full"
                value={refreshType}
                onChange={(e) => setRefreshType(e.target.value as "FULL" | "INCREMENTAL")}
              >
                <option value="FULL">Đầy đủ (Full)</option>
                <option value="INCREMENTAL">Tăng dần (Incremental)</option>
              </Select>
            </div>
            <div>
              <Label>Người nhận cảnh báo</Label>
              <Input
                aria-label="Người nhận cảnh báo"
                placeholder="email@congty.vn"
                value={alertEmails}
                onChange={(e) => setAlertEmails(e.target.value)}
              />
            </div>
            {refreshType === "INCREMENTAL" && (
              <div className="sm:col-span-2">
                <Label required>Trường khóa tăng dần (Incremental Column)</Label>
                <Input
                  aria-label="Trường khóa tăng dần"
                  value={incrementalColumn}
                  onChange={(e) => setIncrementalColumn(e.target.value)}
                  placeholder="updated_at hoặc order_id"
                />
              </div>
            )}
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button onClick={() => setScheduleTarget(null)}>Hủy</Button>
            <Button variant="primary" onClick={() => void handleSaveSchedule()}>
              Lưu lịch
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={!!historyTarget}
        onOpenChange={(v) => !v && setHistoryTarget(null)}
        title={`Lịch sử chạy Extract · ${historyTarget?.name ?? ""}`}
        className="max-w-xl"
      >
        <div className="space-y-3 text-xs">
          {historyError ? (
            <Alert role="alert">{historyError}</Alert>
          ) : historyLoading ? (
            <div className="p-4 text-center text-muted-foreground">Đang tải lịch sử làm mới…</div>
          ) : refreshRuns.length === 0 ? (
            <div className="p-4 text-center text-muted-foreground">
              Chưa có lịch sử làm mới nào.
            </div>
          ) : (
            refreshRuns.map((run) => (
              <div key={run.id} className="rounded-lg border p-3">
                <div className="flex items-center justify-between font-semibold">
                  <span>
                    {run.refreshType} · {run.status}
                  </span>
                  <span>{(run.rowsProcessed ?? 0).toLocaleString("vi-VN")} dòng</span>
                </div>
                {run.errorMessage && <div className="mt-1 text-red-600">{run.errorMessage}</div>}
              </div>
            ))
          )}
        </div>
      </Dialog>

      <Dialog
        open={!!connectionTarget}
        onOpenChange={(v) => !v && setConnectionTarget(null)}
        title={`Sửa thông tin kết nối · ${connectionTarget?.name ?? ""}`}
        className="max-w-xl"
      >
        <div className="space-y-4">
          {connectionError && <Alert role="alert">{connectionError}</Alert>}
          {connectionLoading && (
            <div className="text-xs text-muted-foreground">
              Đang kiểm tra các workbook phụ thuộc…
            </div>
          )}
          {(dependents ?? []).length > 0 && (
            <div className="rounded-lg border border-primary-border bg-primary-tint p-4 text-sm text-foreground">
              <div>
                <b>Cảnh báo ảnh hưởng ([5a]):</b> Có {dependents.length} workbook đang phụ thuộc vào
                nguồn dữ liệu này:
                <ul className="mt-1 list-disc pl-5 text-xs">
                  {dependents.map((wb) => (
                    <li key={wb.id}>
                      {wb.name} ({wb.status})
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label required>Máy chủ</Label>
              <Input
                aria-label="Máy chủ kết nối"
                value={connHost}
                onChange={(e) => setConnHost(e.target.value)}
              />
            </div>
            <div>
              <Label required>Cổng</Label>
              <Input
                aria-label="Cổng kết nối"
                value={connPort}
                onChange={(e) => setConnPort(e.target.value)}
              />
            </div>
            <div>
              <Label required>CSDL</Label>
              <Input
                aria-label="CSDL kết nối"
                value={connDb}
                onChange={(e) => setConnDb(e.target.value)}
              />
            </div>
            <div>
              <Label required>Tài khoản</Label>
              <Input
                aria-label="Tài khoản kết nối"
                value={connUser}
                onChange={(e) => setConnUser(e.target.value)}
              />
            </div>
            <div>
              <Label>Mật khẩu mới</Label>
              <Input
                aria-label="Mật khẩu kết nối"
                type="password"
                value={connPassword}
                onChange={(e) => setConnPassword(e.target.value)}
                placeholder="Để trống nếu giữ nguyên"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setConnectionTarget(null)}>Hủy</Button>
            <Button variant="primary" onClick={() => void handleSaveConnection()}>
              Xác nhận cập nhật
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(v) => !v && !deleting && setDeleteTarget(null)}
        title={`Xóa nguồn dữ liệu · ${deleteTarget?.name ?? ""}`}
        className="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Bạn có chắc chắn muốn xóa vĩnh viễn nguồn dữ liệu{" "}
            <b className="text-ink">{deleteTarget?.name}</b>? Hành động này sẽ xóa cấu hình kết nối,
            mô hình dữ liệu và lịch làm mới liên quan.
          </p>
          {deleteError && <Alert role="alert">{deleteError}</Alert>}
          <div className="flex justify-end gap-2">
            <Button disabled={deleting} onClick={() => setDeleteTarget(null)}>
              Hủy
            </Button>
            <Button
              variant="primary"
              loading={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              Xác nhận xóa
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
