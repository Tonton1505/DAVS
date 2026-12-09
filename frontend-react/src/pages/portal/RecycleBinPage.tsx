import { useCallback, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { useNavigate } from "react-router";
import {
  Badge,
  Button,
  DataTable,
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
      toast(`Đã khôi phục "${item.name}" thành công`);
    } catch (err) {
      const msg = formatApiErrorMessage(err, `Không thể khôi phục "${item.name}".`).message;
      setActionError(msg);
      toast(msg, "error");
    } finally {
      setRestoringId(null);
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
          {filteredItems.map((item) => (
            <tr key={`${item.resourceType}:${item.id}`} className="hover:bg-muted/40">
              <Td className="max-w-[220px] font-medium text-ink">
                <div className="truncate" title={item.name}>
                  {item.name}
                </div>
              </Td>
              <Td className="whitespace-nowrap">
                <Badge variant={item.resourceType === "PROJECT" ? "muted" : "info"}>
                  {formatPortalResourceLabel(item.resourceType)}
                </Badge>
              </Td>
              <Td className="max-w-[140px] text-muted-foreground">
                <div className="truncate" title={item.parentProjectName || undefined}>
                  {item.parentProjectName || "—"}
                </div>
              </Td>
              <Td className="max-w-[140px] text-muted-foreground">
                <div className="truncate" title={item.ownerName || undefined}>
                  {item.ownerName || "—"}
                </div>
              </Td>
              <Td className="whitespace-nowrap text-xs text-muted-foreground">
                {formatPortalTimestamp(item.deletedAt)}
              </Td>
              <Td className="whitespace-nowrap">
                <Button
                  type="button"
                  variant="primary"
                  loading={restoringId === item.id}
                  disabled={restoringId !== null && restoringId !== item.id}
                  onClick={() => void handleRestore(item)}
                  className="h-8 px-3 text-xs"
                >
                  <RotateCcw className="size-3.5" />
                  <span>Khôi phục</span>
                </Button>
              </Td>
            </tr>
          ))}
        </DataTable>
      )}
    </>
  );
}
