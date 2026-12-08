import { useCallback } from "react";
import { Clock, ExternalLink } from "lucide-react";
import { useNavigate } from "react-router";
import { Badge, Button, EmptyState, PageHeader, SkeletonRows } from "../../components/ui";
import {
  formatPortalResourceLabel,
  formatPortalTimestamp,
  getPortalResourceRoute,
  portalService,
  type PortalContentEntryDto,
} from "../../services/portal.service";
import { PortalErrorBanner, PortalFilterBar, PortalResourceIcon } from "./PortalResourceHelpers";
import { usePortalList } from "./usePortalList";

export default function RecentsPage() {
  const nav = useNavigate();

  const matchesQuery = useCallback(
    (item: PortalContentEntryDto, q: string) =>
      item.name.toLowerCase().includes(q) || (item.projectName ?? "").toLowerCase().includes(q),
    [],
  );

  const {
    items,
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
    fetcher: portalService.listRecents,
    fallbackErrorMessage: "Không thể tải danh sách xem gần đây.",
    matchesQuery,
  });

  return (
    <>
      <PageHeader
        title="Gần đây"
        eyebrow="Cá nhân & Khám phá"
        actions={
          <Button type="button" variant="secondary" onClick={() => nav("/projects")}>
            Khám phá / Dự án
          </Button>
        }
      />

      <PortalFilterBar
        query={query}
        onQueryChange={setQuery}
        searchPlaceholder="Tìm theo tên báo cáo hoặc dự án…"
        typeFilter={typeFilter}
        onTypeFilterChange={setTypeFilter}
        typeOptions={[
          { value: "ALL", label: "Tất cả loại" },
          { value: "WORKBOOK", label: "Workbook" },
          { value: "DASHBOARD", label: "Dashboard" },
          { value: "PROJECT", label: "Dự án" },
        ]}
        onRefresh={reload}
        loading={loading}
      />

      <PortalErrorBanner error={error} onRetry={reload} />

      {loading ? (
        <SkeletonRows />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          title={items.length === 0 ? "Chưa có lịch sử xem gần đây" : "Không tìm thấy mục phù hợp"}
          description={
            items.length === 0
              ? "Các Dashboard và Workbook bạn vừa mở xem sẽ tự động được ghi nhận tại đây."
              : "Thử thay đổi từ khóa hoặc bộ lọc loại nội dung."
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
        <div className="space-y-2.5">
          {filteredItems.map((item) => {
            const key = `${item.resourceType}:${item.resourceId}`;
            const route = getPortalResourceRoute(item.resourceType, item.resourceId);
            return (
              <div
                key={key}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-white px-5 py-4 transition-colors hover:border-primary/40"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <PortalResourceIcon resourceType={item.resourceType} />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => nav(route)}
                      className="block max-w-full truncate text-left font-semibold text-ink hover:underline"
                    >
                      {item.name}
                    </button>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <Badge variant="info">{formatPortalResourceLabel(item.resourceType)}</Badge>
                      {item.projectName && <span>Dự án: {item.projectName}</span>}
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3.5" />
                        Xem lúc: {formatPortalTimestamp(item.viewedAt ?? item.updatedAt)}
                      </span>
                    </div>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => nav(route)}
                  className="h-9 px-3 text-xs"
                >
                  <span>Mở lại</span>
                  <ExternalLink className="size-3.5" />
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
