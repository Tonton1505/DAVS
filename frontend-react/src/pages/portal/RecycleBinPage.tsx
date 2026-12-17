import { useCallback, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { useNavigate } from "react-router";
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  EmptyState,
  PageHeader,
  SkeletonRows,
  Td,
} from "../../components/ui";
import {
  formatPortalResourceLabel,
  formatPortalTimestamp,
  portalService,
  type RecycleBinItemDto,
} from "../../services/portal.service";
import { useUIStore } from "../../stores/ui.store";
import { formatApiErrorMessage } from "../../utils/semantic-types";
import { PortalErrorBanner, PortalFilterBar } from "./PortalResourceHelpers";
import { usePortalList } from "./usePortalList";

export default function RecycleBinPage() {
  const nav = useNavigate();
  const toast = useUIStore((s) => s.toast);
  const [actionError, setActionError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<RecycleBinItemDto | null>(null);

  const matchesQuery = useCallback(
    (item: RecycleBinItemDto, q: string) =>
      item.name.toLowerCase().includes(q) ||
      (item.parentProjectName ?? "").toLowerCase().includes(q) ||
      (item.ownerName ?? "").toLowerCase().includes(q),
    [],
  );

  const {
    items,
    setItems,
    filteredItems,
    loading,
    error,
    query,
    setQuery,
    typeFilter,
    setTypeFilter,
    reload,
    resetFilters,
  } = usePortalList({
    fetcher: portalService.listRecycleBin,
    fallbackErrorMessage: "Không thể tải danh sách Thùng rác.",
    matchesQuery,
  });

  const handleReload = () => {
    setActionError(null);
    reload();
  };

  const handleRestore = async (item: RecycleBinItemDto) => {
    setActionError(null);
    setRestoringId(item.id);
    try {
      const upperType = item.resourceType.trim().toUpperCase();
      if (upperType === "PROJECT") {
        await portalService.restoreProject(item.id);
      } else {
        await portalService.restoreWorkbook(item.id);
      }
      setItems((prev) =>
        prev.filter((x) => !(x.id === item.id && x.resourceType === item.resourceType)),
      );
      if (upperType === "PROJECT") {
        reload();
      }
      toast(`Đã khôi phục "${item.name}" thành công`);
    } catch (err) {
      const msg = formatApiErrorMessage(err, `Không thể khôi phục "${item.name}".`).message;
      setActionError(msg);
      toast(msg, "error");
    } finally {
      setRestoringId(null);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!pendingDelete) return;
    const item = pendingDelete;
    setActionError(null);
    setDeletingId(item.id);
    try {
      await portalService.permanentDeleteRecycleBinItem(item.resourceType, item.id);
      const isProject = item.resourceType.trim().toUpperCase() === "PROJECT";
      setItems((prev) =>
        prev.filter((x) => {
          if (x.id === item.id && x.resourceType === item.resourceType) return false;
          if (isProject && x.resourceType.trim().toUpperCase() === "WORKBOOK" && x.parentProjectName === item.name) {
            return false;
          }
          return true;
        }),
      );
      setPendingDelete(null);
      if (isProject) {
        reload();
      }
      toast(`Đã xóa vĩnh viễn "${item.name}"`);
    } catch (err) {
      const msg = formatApiErrorMessage(err, `Không thể xóa vĩnh viễn "${item.name}".`).message;
      setActionError(msg);
      toast(msg, "error");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Thùng rác"
        eyebrow="Dữ liệu & Quản trị"
        actions={
          <Button type="button" variant="secondary" onClick={() => nav("/projects")}>
            Về Khám phá / Dự án
          </Button>
        }
      />

      <div className="mb-4 flex items-center gap-2 rounded-xl border bg-white px-4 py-3 text-xs text-muted-foreground">
        <Trash2 className="size-4 shrink-0 text-primary" />
        <span>
          Các Dự án và Workbook đã xóa được lưu giữ tạm thời để khôi phục nguyên trạng cấu trúc
          trước khi tự động dọn theo chính sách lưu trữ hệ thống.
        </span>
      </div>

      <PortalFilterBar
        query={query}
        onQueryChange={setQuery}
        searchPlaceholder="Tìm mục đã xóa theo tên hoặc dự án cha…"
        typeFilter={typeFilter}
        onTypeFilterChange={setTypeFilter}
        typeOptions={[
          { value: "ALL", label: "Tất cả loại" },
          { value: "WORKBOOK", label: "Workbook" },
          { value: "PROJECT", label: "Dự án" },
        ]}
        onRefresh={handleReload}
        loading={loading}
      />

      <PortalErrorBanner error={error ?? actionError} onRetry={handleReload} />

      {loading ? (
        <SkeletonRows />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          title={items.length === 0 ? "Thùng rác đang trống" : "Không tìm thấy mục phù hợp"}
          description={
            items.length === 0
              ? "Khi bạn xóa Dự án hoặc Workbook trong Khám phá / Dự án, mục đó sẽ xuất hiện tại đây để bạn khôi phục bất kỳ lúc nào."
              : "Thử xóa bộ lọc tìm kiếm để kiểm tra toàn bộ các mục đã xóa."
          }
          action={
            items.length === 0 ? (
              <Button type="button" variant="primary" onClick={() => nav("/projects")}>
                Mở Khám phá / Dự án
              </Button>
            ) : (
              <Button type="button" variant="secondary" onClick={resetFilters}>
                Xóa bộ lọc
              </Button>
            )
          }
        />
      ) : (
        <DataTable
          headers={["Tên mục", "Loại", "Thư mục cha", "Chủ sở hữu", "Thời gian xóa", "Thao tác"]}
          count={filteredItems.length}
        >
          {filteredItems.map((item) => {
            const rowBusy = restoringId !== null || deletingId !== null;
            return (
              <tr key={`${item.resourceType}:${item.id}`} className="hover:bg-muted/40">
                <Td className="max-w-[180px] px-3 font-medium text-ink">
                  <div className="truncate" title={item.name}>
                    {item.name}
                  </div>
                </Td>
                <Td className="whitespace-nowrap px-3">
                  <Badge variant={item.resourceType === "PROJECT" ? "muted" : "info"}>
                    {formatPortalResourceLabel(item.resourceType)}
                  </Badge>
                </Td>
                <Td className="max-w-[120px] px-3 text-muted-foreground">
                  <div className="truncate" title={item.parentProjectName || undefined}>
                    {item.parentProjectName || "—"}
                  </div>
                </Td>
                <Td className="max-w-[120px] px-3 text-muted-foreground">
                  <div className="truncate" title={item.ownerName || undefined}>
                    {item.ownerName || "—"}
                  </div>
                </Td>
                <Td className="whitespace-nowrap px-3 text-xs text-muted-foreground">
                  {formatPortalTimestamp(item.deletedAt)}
                </Td>
                <Td className="whitespace-nowrap px-3">
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="primary"
                      loading={restoringId === item.id}
                      disabled={rowBusy}
                      onClick={() => void handleRestore(item)}
                      className="h-8 px-2.5 text-xs"
                    >
                      <RotateCcw className="size-3.5" />
                      <span>Khôi phục</span>
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      loading={deletingId === item.id}
                      disabled={rowBusy}
                      onClick={() => setPendingDelete(item)}
                      className="h-8 px-2.5 text-xs"
                    >
                      <Trash2 className="size-3.5" />
                      <span>Xóa vĩnh viễn</span>
                    </Button>
                  </div>
                </Td>
              </tr>
            );
          })}
        </DataTable>
      )}

      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && deletingId === null) {
            setPendingDelete(null);
          }
        }}
        title="Xóa vĩnh viễn khỏi Thùng rác?"
        description="Hành động này không thể hoàn tác."
      >
        {pendingDelete && (
          <div className="space-y-4">
            <p className="text-sm text-ink">
              Bạn có chắc chắn muốn xóa vĩnh viễn{" "}
              <span className="font-semibold">"{pendingDelete.name}"</span> (
              {formatPortalResourceLabel(pendingDelete.resourceType)})? Dữ liệu sẽ bị xóa hoàn toàn
              và không thể khôi phục lại.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={deletingId !== null}
                onClick={() => setPendingDelete(null)}
              >
                Hủy
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={deletingId === pendingDelete.id}
                onClick={() => void handleConfirmPermanentDelete()}
                data-testid="confirm-permanent-delete-btn"
              >
                <Trash2 className="size-3.5" />
                <span>Xóa vĩnh viễn</span>
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
