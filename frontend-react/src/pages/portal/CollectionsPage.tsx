import { useEffect, useState } from "react";
import { Bookmark, ExternalLink, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Input,
  Label,
  PageHeader,
  Select,
  SkeletonRows,
  Textarea,
} from "../../components/ui";
import {
  projectService,
  type CollectionDto,
  type ContentItemDto,
} from "../../services/project.service";
import {
  formatPortalResourceLabel,
  formatPortalTimestamp,
  getPortalResourceRoute,
} from "../../services/portal.service";
import { useUIStore } from "../../stores/ui.store";
import { formatApiErrorMessage } from "../../utils/semantic-types";

export default function CollectionsPage() {
  const nav = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useUIStore((s) => s.toast);

  const [collections, setCollections] = useState<CollectionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Create collection dialog state
  const [createOpenState, setCreateOpenState] = useState(false);
  const [dismissedUrlNewKey, setDismissedUrlNewKey] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Add item to collection dialog state
  const [addTarget, setAddTarget] = useState<CollectionDto | null>(null);
  const [availableContent, setAvailableContent] = useState<ContentItemDto[]>([]);
  const [totalContentCount, setTotalContentCount] = useState(0);
  const [contentLoading, setContentLoading] = useState(false);
  const [selectedContentKey, setSelectedContentKey] = useState("");
  const [addingItem, setAddingItem] = useState(false);

  // Remove item & delete collection states
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CollectionDto | null>(null);
  const [deletingCollection, setDeletingCollection] = useState(false);

  const openFromUrl = searchParams.get("new") === "1" && dismissedUrlNewKey !== location.key;
  const createOpen = createOpenState || openFromUrl;

  useEffect(() => {
    let cancelled = false;
    projectService
      .listCollections()
      .then((data) => {
        if (!cancelled) {
          setCollections(Array.isArray(data) ? data : []);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCollections([]);
          setError(formatApiErrorMessage(err, "Không thể tải danh sách Bộ sưu tập.").message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  const handleReload = () => {
    setLoading(true);
    setReloadNonce((n) => n + 1);
  };

  const closeCreateDialog = () => {
    setCreateOpenState(false);
    setDismissedUrlNewKey(location.key);
    setCreateError(null);
    if (searchParams.has("new")) {
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
    }
  };

  const handleCreateSubmit = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setCreateError("Vui lòng nhập tên bộ sưu tập.");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const created = await projectService.createCollection({
        name: trimmed,
        description: newDescription.trim() || undefined,
      });
      setCollections((prev) => [created, ...prev]);
      toast(`Đã tạo bộ sưu tập "${created.name}"`);
      setNewName("");
      setNewDescription("");
      closeCreateDialog();
    } catch (err) {
      const msg = formatApiErrorMessage(err, "Không thể tạo bộ sưu tập mới.").message;
      setCreateError(msg);
      toast(msg, "error");
    } finally {
      setCreating(false);
    }
  };

  const openAddItemDialog = async (col: CollectionDto) => {
    setAddTarget(col);
    setSelectedContentKey("");
    setAvailableContent([]);
    setTotalContentCount(0);
    setContentLoading(true);
    try {
      const content = await projectService.getContent();
      const allItems = content.items ?? [];
      setTotalContentCount(allItems.length);
      const existingKeys = new Set(
        col.items.map((item) => `${item.resourceType.trim().toUpperCase()}::${item.resourceId}`),
      );
      const filtered = allItems.filter(
        (c) => !existingKeys.has(`${c.resourceType.trim().toUpperCase()}::${c.id}`),
      );
      setAvailableContent(filtered);
      if (filtered.length > 0) {
        setSelectedContentKey(`${filtered[0].resourceType}::${filtered[0].id}`);
      }
    } catch (err) {
      setAvailableContent([]);
      setTotalContentCount(0);
      toast(formatApiErrorMessage(err, "Không thể tải danh sách nội dung.").message, "error");
    } finally {
      setContentLoading(false);
    }
  };

  const handleAddItemSubmit = async () => {
    if (!addTarget || !selectedContentKey) return;
    const [resourceType, resourceId] = selectedContentKey.split("::");
    if (!resourceType || !resourceId) return;
    setAddingItem(true);
    try {
      const updated = await projectService.addToCollection(addTarget.id, {
        resourceType,
        resourceId,
      });
      setCollections((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      toast(`Đã thêm mục vào bộ sưu tập "${addTarget.name}"`);
      setAddTarget(null);
    } catch (err) {
      toast(formatApiErrorMessage(err, "Không thể thêm vào bộ sưu tập.").message, "error");
    } finally {
      setAddingItem(false);
    }
  };

  const handleRemoveItem = async (
    col: CollectionDto,
    resourceType: string,
    resourceId: string,
    resourceName: string,
  ) => {
    const key = `${col.id}:${resourceType}:${resourceId}`;
    setRemovingKey(key);
    try {
      const updated = await projectService.removeFromCollection(col.id, resourceType, resourceId);
      setCollections((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      toast(`Đã gỡ "${resourceName}" khỏi bộ sưu tập "${col.name}"`);
    } catch (err) {
      const msg = formatApiErrorMessage(err, "Không thể gỡ mục khỏi bộ sưu tập.").message;
      setError(msg);
      toast(msg, "error");
    } finally {
      setRemovingKey(null);
    }
  };

  const handleConfirmDeleteCollection = async () => {
    if (!deleteTarget) return;
    setDeletingCollection(true);
    try {
      await projectService.deleteCollection(deleteTarget.id);
      setCollections((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      toast(`Đã xóa bộ sưu tập "${deleteTarget.name}"`);
      setDeleteTarget(null);
    } catch (err) {
      const msg = formatApiErrorMessage(err, "Không thể xóa bộ sưu tập.").message;
      setError(msg);
      toast(msg, "error");
    } finally {
      setDeletingCollection(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Bộ sưu tập"
        eyebrow="Cá nhân & Khám phá"
        actions={
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" disabled={loading} onClick={handleReload}>
              <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
              Làm mới
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setCreateError(null);
                setCreateOpenState(true);
              }}
            >
              <Plus className="size-4" />
              Bộ sưu tập mới
            </Button>
          </div>
        }
      />

      {error && (
        <div className="mb-4">
          <Alert role="alert">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              <Button type="button" variant="secondary" onClick={handleReload}>
                Thử lại
              </Button>
            </div>
          </Alert>
        </div>
      )}

      {loading ? (
        <SkeletonRows />
      ) : collections.length === 0 ? (
        <EmptyState
          title="Chưa có bộ sưu tập nào"
          description="Gom nhóm các Dự án và Workbook hay dùng thành từng bộ sưu tập riêng để mở nhanh."
          action={
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setCreateError(null);
                setCreateOpenState(true);
              }}
            >
              <Plus className="size-4" />
              Tạo bộ sưu tập đầu tiên
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {collections.map((col) => (
            <div
              key={col.id}
              className="flex flex-col justify-between rounded-xl border bg-white p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary">
                      <Bookmark className="size-5" />
                    </span>
                    <div>
                      <h3 className="font-semibold text-ink">{col.name}</h3>
                      {col.description && (
                        <p className="mt-0.5 text-xs text-muted-foreground">{col.description}</p>
                      )}
                      <div className="mt-1.5 text-[11px] text-muted-foreground">
                        Cập nhật: {formatPortalTimestamp(col.updatedAt)}
                      </div>
                    </div>
                  </div>
                  <Badge variant="dark">{col.itemCount} mục</Badge>
                </div>

                <div className="mt-4 space-y-1.5 border-t pt-3">
                  {col.items.length === 0 ? (
                    <div className="text-xs text-muted-foreground">
                      Bộ sưu tập này chưa có nội dung nào.
                    </div>
                  ) : (
                    col.items.map((item) => {
                      const route = getPortalResourceRoute(item.resourceType, item.resourceId);
                      const removeKey = `${col.id}:${item.resourceType}:${item.resourceId}`;
                      return (
                        <div
                          key={`${item.resourceType}-${item.resourceId}`}
                          className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <Badge variant="info">
                              {formatPortalResourceLabel(item.resourceType)}
                            </Badge>
                            <span className="truncate font-medium text-ink">
                              {item.resourceName}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => nav(route)}
                              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                            >
                              Mở
                              <ExternalLink className="size-3" />
                            </button>
                            <button
                              type="button"
                              disabled={removingKey === removeKey}
                              aria-label={`Gỡ ${item.resourceName} khỏi ${col.name}`}
                              title="Gỡ khỏi bộ sưu tập"
                              onClick={() =>
                                void handleRemoveItem(
                                  col,
                                  item.resourceType,
                                  item.resourceId,
                                  item.resourceName,
                                )
                              }
                              className="rounded p-1 text-muted-foreground hover:bg-white hover:text-primary disabled:opacity-40"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t pt-3">
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`Xóa bộ sưu tập ${col.name}`}
                  onClick={() => setDeleteTarget(col)}
                  className="h-8 px-2.5 text-xs text-primary hover:bg-primary-tint/60"
                >
                  <Trash2 className="size-3.5" />
                  <span>Xóa bộ sưu tập</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void openAddItemDialog(col)}
                  className="h-8 px-3 text-xs"
                >
                  <Plus className="size-3.5" />
                  Thêm nội dung
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Collection Dialog */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          if (!open) closeCreateDialog();
        }}
        title="Tạo bộ sưu tập mới"
      >
        <div className="space-y-4">
          {createError && <Alert role="alert">{createError}</Alert>}
          <div>
            <Label required htmlFor="collection-name-input">
              Tên bộ sưu tập
            </Label>
            <Input
              id="collection-name-input"
              maxLength={128}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ví dụ: Báo cáo tài chính Q4"
            />
          </div>
          <div>
            <Label htmlFor="collection-desc-input">Mô tả (tùy chọn)</Label>
            <Textarea
              id="collection-desc-input"
              maxLength={500}
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Ghi chú ngắn về các báo cáo trong bộ sưu tập này…"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={closeCreateDialog} disabled={creating}>
              Hủy
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={creating}
              onClick={() => void handleCreateSubmit()}
            >
              Tạo bộ sưu tập
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Add Item to Collection Dialog */}
      <Dialog
        open={addTarget !== null}
        onOpenChange={(open) => {
          if (!open) setAddTarget(null);
        }}
        title={`Thêm nội dung vào "${addTarget?.name ?? ""}"`}
      >
        <div className="space-y-4">
          {contentLoading ? (
            <div className="text-sm text-muted-foreground">Đang tải danh sách nội dung…</div>
          ) : totalContentCount === 0 ? (
            <div className="text-sm text-muted-foreground">
              Chưa có Dự án hoặc Workbook khả dụng để thêm vào bộ sưu tập.
            </div>
          ) : availableContent.length === 0 ? (
            <div className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
              Tất cả Dự án và Workbook khả dụng đã có trong bộ sưu tập này.
            </div>
          ) : (
            <div>
              <Label htmlFor="collection-item-select">Chọn Dự án hoặc Workbook</Label>
              <Select
                id="collection-item-select"
                className="w-full"
                value={selectedContentKey}
                onChange={(e) => setSelectedContentKey(e.target.value)}
              >
                {availableContent.map((c) => (
                  <option key={`${c.resourceType}::${c.id}`} value={`${c.resourceType}::${c.id}`}>
                    [{formatPortalResourceLabel(c.resourceType)}] {c.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setAddTarget(null)} disabled={addingItem}>
              Đóng
            </Button>
            {availableContent.length > 0 && (
              <Button
                type="button"
                variant="primary"
                loading={addingItem}
                onClick={() => void handleAddItemSubmit()}
              >
                Thêm vào bộ sưu tập
              </Button>
            )}
          </div>
        </div>
      </Dialog>

      {/* Confirm Delete Collection Dialog */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Xóa bộ sưu tập "${deleteTarget?.name ?? ""}"?`}
        description="Bộ sưu tập sẽ bị xóa khỏi danh sách cá nhân (các Dự án và Workbook gốc bên trong vẫn được giữ nguyên)."
        confirmLabel="Xác nhận xóa"
        loading={deletingCollection}
        onConfirm={() => void handleConfirmDeleteCollection()}
      />
    </>
  );
}
