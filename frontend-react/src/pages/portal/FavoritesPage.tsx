import { useCallback, useState } from "react";
import { ExternalLink, Star } from "lucide-react";
import { useNavigate } from "react-router";
import { Badge, Button, EmptyState, PageHeader, SkeletonRows } from "../../components/ui";
import {
  formatPortalResourceLabel,
  formatPortalTimestamp,
  getPortalResourceRoute,
  portalService,
  type PortalContentEntryDto,
  type PortalResourceType,
} from "../../services/portal.service";
import { useUIStore } from "../../stores/ui.store";
import { formatApiErrorMessage } from "../../utils/semantic-types";
import { PortalErrorBanner, PortalFilterBar, PortalResourceIcon } from "./PortalResourceHelpers";
import { usePortalList } from "./usePortalList";

export default function FavoritesPage() {
  const nav = useNavigate();
  const toast = useUIStore((s) => s.toast);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  const matchesQuery = useCallback(
    (item: PortalContentEntryDto, q: string) =>
      item.name.toLowerCase().includes(q) || (item.projectName ?? "").toLowerCase().includes(q),
    [],
  );

  const {
    items,
    setItems,
    filteredItems,
    loading,
    error,
    setError,
    query,
    setQuery,
    typeFilter,
    setTypeFilter,
    reload,
    resetFilters,
  } = usePortalList({
    fetcher: portalService.listFavorites,
    fallbackErrorMessage: "Không thể tải danh sách Yêu thích.",
    matchesQuery,
  });

  const handleUnfavorite = async (item: PortalContentEntryDto) => {
    const key = `${item.resourceType}:${item.resourceId}`;
    setTogglingKey(key);
    try {
      const normalizedType = item.resourceType.trim().toUpperCase() as PortalResourceType;
      const res = await portalService.toggleFavorite(normalizedType, item.resourceId);
      if (!res.favorited) {
        setItems((prev) =>
          prev.filter(
            (entry) =>
              !(entry.resourceId === item.resourceId && entry.resourceType === item.resourceType),
          ),
        );
        toast(`Đã bỏ "${item.name}" khỏi Yêu thích`);
      }
    } catch (err) {
      const msg = formatApiErrorMessage(err, "Không thể cập nhật trạng thái yêu thích.").message;
      setError(msg);
      toast(msg, "error");
    } finally {
      setTogglingKey(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Yêu thích"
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
        searchPlaceholder="Tìm trong mục Yêu thích…"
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
          title={items.length === 0 ? "Chưa có mục yêu thích nào" : "Không tìm thấy mục phù hợp"}
          description={
            items.length === 0
              ? "Đánh dấu ngôi sao (★) trên Dashboard, Workbook hoặc Dự án để truy cập nhanh tại đây."
              : "Thử xóa bộ lọc tìm kiếm để xem toàn bộ danh sách Yêu thích."
          }
          action={
            items.length === 0 ? (
              <Button type="button" variant="primary" onClick={() => nav("/projects")}>
                Đi tới Khám phá / Dự án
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
                      {item.projectName && <span className="truncate">{item.projectName}</span>}
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      Cập nhật: {formatPortalTimestamp(item.updatedAt ?? item.viewedAt)}
                    </div>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t pt-3">
                  <Button
                    type="button"
                    variant="ghost"
                    loading={togglingKey === key}
                    aria-label={`Bỏ yêu thích ${item.name}`}
                    onClick={() => void handleUnfavorite(item)}
                    className="h-8 px-2.5 text-xs"
                  >
                    <Star className="size-3.5 fill-amber-400 text-amber-500" />
                    <span>Bỏ thích</span>
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => nav(route)}
                    className="h-8 px-3 text-xs"
                  >
                    <span>Mở</span>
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
