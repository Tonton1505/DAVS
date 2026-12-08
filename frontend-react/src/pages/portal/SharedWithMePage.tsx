import { useCallback } from "react";
import { ExternalLink, Share2 } from "lucide-react";
import { useNavigate } from "react-router";
import { Badge, Button, EmptyState, PageHeader, SkeletonRows } from "../../components/ui";
import {
  formatPortalResourceLabel,
  formatPortalTimestamp,
  getPortalResourceRoute,
  portalService,
  type SharedWithMeItemDto,
} from "../../services/portal.service";
import { PortalErrorBanner, PortalFilterBar, PortalResourceIcon } from "./PortalResourceHelpers";
import { usePortalList } from "./usePortalList";

function formatPermissionLevelLabel(level?: string | null): string {
  switch ((level ?? "VIEW").trim().toUpperCase()) {
    case "EDIT":
      return "Chỉnh sửa";
    case "INTERACT":
      return "Tương tác";
    default:
      return "Chỉ xem";
  }
}

export default function SharedWithMePage() {
  const nav = useNavigate();

  const matchesQuery = useCallback(
    (item: SharedWithMeItemDto, q: string) =>
      item.name.toLowerCase().includes(q) ||
      (item.sharedBy ?? "").toLowerCase().includes(q) ||
      (item.projectName ?? "").toLowerCase().includes(q),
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
    fetcher: portalService.listSharedWithMe,
    fallbackErrorMessage: "Không thể tải nội dung được chia sẻ.",
    matchesQuery,
  });

  return (
    <>
      <PageHeader
        title="Chia sẻ với tôi"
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
        searchPlaceholder="Tìm theo tên báo cáo hoặc người chia sẻ…"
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
          title={
            items.length === 0
              ? "Chưa có nội dung nào được chia sẻ với bạn"
              : "Không tìm thấy nội dung phù hợp"
          }
          description={
            items.length === 0
              ? "Khi đồng nghiệp chia sẻ Workbook hoặc Dashboard cho tài khoản của bạn, mục đó sẽ hiển thị tại đây."
              : "Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc."
          }
          action={
            items.length === 0 ? (
              <Button type="button" variant="primary" onClick={() => nav("/projects")}>
                Khám phá dự án hiện có
              </Button>
            ) : (
              <Button type="button" variant="secondary" onClick={resetFilters}>
                Xóa bộ lọc
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => {
            const key = `${item.resourceType}:${item.resourceId}`;
            const route = getPortalResourceRoute(item.resourceType, item.resourceId);
            return (
              <div
                key={key}
                className="flex flex-col justify-between rounded-xl border bg-white p-5 transition-colors hover:border-primary/40"
              >
                <div>
                  <div className="flex items-start gap-3">
                    <PortalResourceIcon resourceType={item.resourceType} />
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => nav(route)}
                        className="block max-w-full truncate text-left font-semibold text-ink hover:underline"
                      >
                        {item.name}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <Badge variant="info">{formatPortalResourceLabel(item.resourceType)}</Badge>
                        <Badge variant="success">
                          {formatPermissionLevelLabel(item.permissionLevel)}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                    {item.sharedBy && (
                      <div className="flex items-center gap-1.5">
                        <Share2 className="size-3.5" />
                        <span>Chia sẻ bởi: {item.sharedBy}</span>
                      </div>
                    )}
                    {item.projectName && <div>Dự án: {item.projectName}</div>}
                    <div>Thời gian: {formatPortalTimestamp(item.sharedAt)}</div>
                    {item.message && (
                      <div className="rounded-lg bg-muted/50 px-2.5 py-1.5 text-foreground">
                        “{item.message}”
                      </div>
                    )}
                  </div>
                </div>
                <div className="mt-4 flex justify-end border-t pt-3">
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => nav(route)}
                    className="h-8 px-3 text-xs"
                  >
                    <span>Mở báo cáo</span>
                    <ExternalLink className="size-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
