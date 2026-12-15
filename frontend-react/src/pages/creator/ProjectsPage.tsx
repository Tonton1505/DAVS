import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  BadgeCheck,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  Folder,
  FolderOpen,
  Grid2X2,
  History,
  LayoutDashboard,
  List,
  MoreHorizontal,
  Move,
  Pencil,
  Plus,
  Search,
  Send,
  Shield,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  UserCheck,
  Wrench,
} from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import {
  Badge,
  Button,
  Card,
  Dialog,
  Input,
  Label,
  PageHeader,
  Select,
  Textarea,
} from "../../components/ui";
import { useAuthStore } from "../../stores/auth.store";
import { useUIStore } from "../../stores/ui.store";
import { roleCan } from "../../common/permission-config/role-permissions";
import {
  projectService,
  type CollectionDto,
  type ContentListResponse,
  type ProjectTreeNodeDto,
} from "../../services/project.service";
import { workbookService } from "../../services/workbook.service";
import { datasourceService, type DatasourceDto } from "../../services/datasource.service";
import { labelService, type LabelDto } from "../../services/label.service";
import { PermissionsDialog } from "../../components/permissions/PermissionsDialog";
import { ProjectTreeSidebar } from "../../components/explore/ProjectTreeSidebar";
import { WorkbookThumbnail } from "../../components/explore/WorkbookThumbnail";
import { formatPermissionMode, type ResourceType } from "../../services/permission.service";
import { extractApiError } from "../../lib/api/error";
import {
  collectDescendantIds,
  filterAndSortExploreItems,
  flattenProjectTree,
  formatExploreDate,
  mapContentItemToExplore,
  mapDatasourceToExplore,
  type ExploreContentTypeFilter,
  type ExploreItem,
  type ExploreSortOption,
} from "./explore-utils";

const TYPE_FILTER_OPTIONS: Array<{ value: ExploreContentTypeFilter; label: string }> = [
  { value: "ALL", label: "Tất cả" },
  { value: "PROJECT", label: "Dự án" },
  { value: "WORKBOOK", label: "Workbook" },
  { value: "DATASOURCE", label: "Nguồn dữ liệu" },
];

export default function ProjectsPage() {
  const { id: routeProjectId } = useParams<{ id?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const nav = useNavigate();
  const role = useAuthStore((s) => s.role);
  const toast = useUIStore((s) => s.toast);

  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState<ContentListResponse>({
    projectId: null,
    projectName: "Tất cả dự án",
    breadcrumbs: [],
    items: [],
    totalCount: 0,
  });
  const [datasources, setDatasources] = useState<DatasourceDto[]>([]);
  const [workbookLabels, setWorkbookLabels] = useState<Record<string, LabelDto[]>>({});
  const [treeNodes, setTreeNodes] = useState<ProjectTreeNodeDto[]>([]);
  const [treeCollapsed, setTreeCollapsed] = useState(false);

  const urlQuery = searchParams.get("q") ?? "";
  const [q, setQ] = useState(urlQuery);
  const [prevUrlQuery, setPrevUrlQuery] = useState(urlQuery);
  if (urlQuery !== prevUrlQuery) {
    setPrevUrlQuery(urlQuery);
    setQ(urlQuery);
  }
  const [typeFilter, setTypeFilter] = useState<ExploreContentTypeFilter>("ALL");
  const [sort, setSort] = useState<ExploreSortOption>("updatedAt");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  // Synchronized `...` menu state
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  // Dialog states
  const [permTarget, setPermTarget] = useState<{
    resourceType: ResourceType;
    resourceId: string;
  } | null>(null);

  const [renameTarget, setRenameTarget] = useState<ExploreItem | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameDesc, setRenameDesc] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameSubmitting, setRenameSubmitting] = useState(false);

  const [moveTarget, setMoveTarget] = useState<ExploreItem | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string>("");
  const [moveError, setMoveError] = useState<string | null>(null);
  const [moveSubmitting, setMoveSubmitting] = useState(false);

  const [ownerTarget, setOwnerTarget] = useState<ExploreItem | null>(null);
  const [newOwnerId, setNewOwnerId] = useState("");
  const [ownerSubmitting, setOwnerSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ExploreItem | null>(null);
  const [confirmDeleteName, setConfirmDeleteName] = useState("");
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  const [collectionTarget, setCollectionTarget] = useState<ExploreItem | null>(null);
  const [collections, setCollections] = useState<CollectionDto[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState("");
  const [newColName, setNewColName] = useState("");
  const [creatingCol, setCreatingCol] = useState(false);

  const isCreatorOrAdmin = role === "creator" || role === "admin";
  const canDesignInStudio = Boolean(role && roleCan(role, "UC15"));
  const canAccessDatasources = Boolean(role && roleCan(role, "UC14"));
  const canManageWorkbook = isCreatorOrAdmin;

  const backendSort: "updatedAt" | "name" = sort === "updatedAt" ? "updatedAt" : "name";

  const refreshTree = useCallback(() => {
    if (typeof projectService.getTree !== "function") return;
    Promise.resolve(projectService.getTree())
      .then((nodes) => {
        if (Array.isArray(nodes)) setTreeNodes(nodes);
      })
      .catch(() => {
        // non-fatal if offline or unmocked
      });
  }, []);

  const fetchContent = useCallback(
    (options?: { silent?: boolean }) => {
      if (!options?.silent) setLoading(true);
      projectService
        .getContent({
          projectId: routeProjectId || null,
          q,
          sort: backendSort,
        })
        .then((data) => {
          setContent(data);
        })
        .catch((err) => {
          const parsed = extractApiError(err);
          toast(parsed?.message || "Không thể tải danh sách nội dung", "error");
        })
        .finally(() => {
          if (!options?.silent) setLoading(false);
        });
    },
    [routeProjectId, q, backendSort, toast],
  );

  useEffect(() => {
    let ignore = false;
    Promise.resolve().then(() => {
      if (!ignore) setLoading(true);
    });
    projectService
      .getContent({
        projectId: routeProjectId || null,
        q,
        sort: backendSort,
      })
      .then((data) => {
        if (!ignore) setContent(data);
      })
      .catch((err) => {
        if (!ignore) {
          const parsed = extractApiError(err);
          toast(parsed?.message || "Không thể tải danh sách nội dung", "error");
        }
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [routeProjectId, q, backendSort, toast]);

  useEffect(() => {
    if (!isCreatorOrAdmin || typeof labelService?.listLabelsForTarget !== "function") return;
    const wbItems = content.items.filter((it) => it.resourceType === "WORKBOOK");
    if (wbItems.length === 0) return;
    let cancelled = false;
    Promise.allSettled(
      wbItems.map(async (wb) => ({
        id: wb.id,
        labels: await labelService.listLabelsForTarget("WORKBOOK", wb.id),
      })),
    ).then((results) => {
      if (cancelled) return;
      const next: Record<string, LabelDto[]> = {};
      for (const res of results) {
        if (res.status === "fulfilled" && Array.isArray(res.value.labels)) {
          next[res.value.id] = res.value.labels;
        }
      }
      setWorkbookLabels((prev) => ({ ...prev, ...next }));
    });
    return () => {
      cancelled = true;
    };
  }, [content.items, isCreatorOrAdmin]);

  useEffect(() => {
    let ignore = false;
    if (typeof projectService.getTree === "function") {
      Promise.resolve(projectService.getTree())
        .then((nodes) => {
          if (!ignore && Array.isArray(nodes)) {
            setTreeNodes(nodes);
          }
        })
        .catch(() => {
          // non-fatal when offline or unmocked
        });
    }
    return () => {
      ignore = true;
    };
  }, [routeProjectId]);

  useEffect(() => {
    if (!canAccessDatasources) return;
    let ignore = false;
    if (typeof datasourceService.list === "function") {
      Promise.resolve(datasourceService.list(true))
        .then((list) => {
          if (!ignore && Array.isArray(list)) {
            setDatasources(list);
          }
        })
        .catch(() => {
          // non-fatal when offline or unmocked
        });
    }
    return () => {
      ignore = true;
    };
  }, [routeProjectId, canAccessDatasources]);

  // Close `...` dropdown on outside click or Escape
  useEffect(() => {
    if (!openMenuKey) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest("[data-explore-menu]")) return;
      setOpenMenuKey(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenuKey(null);
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuKey]);

  const effectiveTreeNodes = useMemo<ProjectTreeNodeDto[]>(() => {
    if (treeNodes.length > 0) return treeNodes;
    return content.items
      .filter((item) => item.resourceType === "PROJECT")
      .map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        parentId: item.projectId,
        ownerId: item.ownerId,
        permissionMode: item.permissionMode,
        isDefault: item.isDefault,
        depth: 0,
        children: [],
      }));
  }, [treeNodes, content.items]);

  const allExploreItems = useMemo<ExploreItem[]>(() => {
    const baseItems = content.items.map(mapContentItemToExplore);
    const scopedDatasources = canAccessDatasources
      ? datasources
          .filter((ds) => (!routeProjectId ? true : ds.projectId === routeProjectId))
          .map(mapDatasourceToExplore)
      : [];
    return [...baseItems, ...scopedDatasources];
  }, [content.items, datasources, routeProjectId, canAccessDatasources]);

  const visibleTypeFilterOptions = useMemo(
    () =>
      canAccessDatasources
        ? TYPE_FILTER_OPTIONS
        : TYPE_FILTER_OPTIONS.filter((opt) => opt.value !== "DATASOURCE"),
    [canAccessDatasources],
  );

  const effectiveTypeFilter: ExploreContentTypeFilter =
    !canAccessDatasources && typeFilter === "DATASOURCE" ? "ALL" : typeFilter;

  const typeCounts = useMemo(() => {
    const counts: Record<ExploreContentTypeFilter, number> = {
      ALL: allExploreItems.length,
      PROJECT: 0,
      WORKBOOK: 0,
      DATASOURCE: 0,
    };
    for (const item of allExploreItems) {
      counts[item.resourceType] += 1;
    }
    return counts;
  }, [allExploreItems]);

  const visibleItems = useMemo(
    () =>
      filterAndSortExploreItems(allExploreItems, {
        typeFilter: effectiveTypeFilter,
        query: q,
        sort,
      }),
    [allExploreItems, effectiveTypeFilter, q, sort],
  );

  // Open Rename / Edit Description Dialog (supports both PROJECT & WORKBOOK)
  const handleOpenRename = (item: ExploreItem) => {
    setOpenMenuKey(null);
    setRenameTarget(item);
    setRenameName(item.name);
    setRenameDesc(item.description || "");
    setRenameError(null);
  };

  const handleRenameSubmit = async () => {
    if (!renameTarget) return;
    const isWorkbook = renameTarget.resourceType === "WORKBOOK";
    const trimmed = renameName.trim();
    if (!trimmed) {
      const msg = isWorkbook ? "Tên workbook không được để trống" : "Tên dự án không được để trống";
      setRenameError(msg);
      toast(msg, "error");
      return;
    }
    setRenameSubmitting(true);
    setRenameError(null);
    try {
      if (isWorkbook) {
        const updated = await workbookService.update(renameTarget.id, {
          name: trimmed,
          description: renameDesc.trim(),
        });
        setContent((prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id === renameTarget.id && it.resourceType === "WORKBOOK"
              ? {
                  ...it,
                  name: updated?.name ?? trimmed,
                  description: updated?.description ?? (renameDesc.trim() || null),
                  updatedAt: updated?.updatedAt ?? new Date().toISOString(),
                }
              : it,
          ),
        }));
        toast("Đã cập nhật tên và mô tả workbook");
      } else {
        const updated = await projectService.rename(renameTarget.id, {
          name: trimmed,
          description: renameDesc.trim() || undefined,
        });
        setContent((prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id === renameTarget.id && it.resourceType === "PROJECT"
              ? {
                  ...it,
                  name: updated?.name ?? trimmed,
                  description: updated?.description ?? (renameDesc.trim() || null),
                  updatedAt: updated?.updatedAt ?? new Date().toISOString(),
                }
              : it,
          ),
        }));
        toast("Đổi tên dự án thành công");
        refreshTree();
        fetchContent({ silent: true });
      }
      setRenameTarget(null);
    } catch (err) {
      const parsed = extractApiError(err);
      const msg =
        parsed?.message || (isWorkbook ? "Đổi tên workbook thất bại" : "Đổi tên dự án thất bại");
      setRenameError(msg);
      toast(msg, "error");
    } finally {
      setRenameSubmitting(false);
    }
  };

  // Open Move Dialog (supports both PROJECT & WORKBOOK)
  const handleOpenMove = async (item: ExploreItem) => {
    setOpenMenuKey(null);
    setMoveTarget(item);
    setMoveError(null);

    let latestNodes = effectiveTreeNodes;
    if (typeof projectService.getTree === "function") {
      try {
        const fetched = await projectService.getTree();
        if (Array.isArray(fetched) && fetched.length > 0) {
          setTreeNodes(fetched);
          latestNodes = fetched;
        }
      } catch {
        // keep current treeNodes
      }
    }

    if (item.resourceType === "WORKBOOK") {
      const flat = flattenProjectTree(latestNodes);
      const firstOther = flat.find((n) => n.id !== item.projectId);
      setSelectedTargetId(firstOther?.id ?? item.projectId ?? "");
    } else {
      setSelectedTargetId("");
    }
  };

  const handleMoveSubmit = async () => {
    if (!moveTarget) return;
    const isWorkbook = moveTarget.resourceType === "WORKBOOK";

    if (isWorkbook) {
      if (!selectedTargetId) {
        setMoveError("Vui lòng chọn dự án đích cho workbook.");
        return;
      }
      if (selectedTargetId === moveTarget.projectId) {
        setMoveError("Workbook đang nằm trong dự án này. Hãy chọn dự án đích khác.");
        return;
      }
    }

    setMoveSubmitting(true);
    setMoveError(null);
    try {
      if (isWorkbook) {
        const updated = await workbookService.update(moveTarget.id, {
          projectId: selectedTargetId,
        });
        // Update immediately without F5
        setContent((prev) => {
          const movedOutOfCurrentFolder = Boolean(
            routeProjectId && selectedTargetId !== routeProjectId,
          );
          const nextItems = movedOutOfCurrentFolder
            ? prev.items.filter(
                (it) => !(it.id === moveTarget.id && it.resourceType === "WORKBOOK"),
              )
            : prev.items.map((it) =>
                it.id === moveTarget.id && it.resourceType === "WORKBOOK"
                  ? {
                      ...it,
                      projectId: updated?.projectId ?? selectedTargetId,
                      updatedAt: updated?.updatedAt ?? new Date().toISOString(),
                    }
                  : it,
              );
          return {
            ...prev,
            items: nextItems,
            totalCount: nextItems.length,
          };
        });
        toast(`Đã di chuyển workbook "${moveTarget.name}" thành công`);
        refreshTree();
      } else {
        await projectService.move(moveTarget.id, selectedTargetId ? selectedTargetId : null);
        toast("Di chuyển dự án thành công");
        refreshTree();
        fetchContent({ silent: true });
      }
      setMoveTarget(null);
    } catch (err) {
      const parsed = extractApiError(err);
      const msg =
        parsed?.message ||
        (isWorkbook ? "Di chuyển workbook thất bại" : "Di chuyển dự án thất bại");
      setMoveError(msg);
      toast(msg, "error");
    } finally {
      setMoveSubmitting(false);
    }
  };

  // Change Owner Dialog (Project)
  const handleOwnerSubmit = async () => {
    if (!ownerTarget) return;
    const trimmedId = newOwnerId.trim();
    if (!trimmedId) {
      toast("Vui lòng nhập ID người nhận quyền sở hữu", "error");
      return;
    }
    setOwnerSubmitting(true);
    try {
      await projectService.changeOwner(ownerTarget.id, trimmedId);
      toast("Chuyển quyền sở hữu thành công");
      setOwnerTarget(null);
      fetchContent();
    } catch (err) {
      const parsed = extractApiError(err);
      toast(parsed?.message || "Chuyển quyền sở hữu thất bại", "error");
    } finally {
      setOwnerSubmitting(false);
    }
  };

  // Delete Project / Workbook Submit (soft delete -> Recycle Bin)
  const handleDeleteSubmit = async () => {
    if (!deleteTarget) return;
    const isWorkbook = deleteTarget.resourceType === "WORKBOOK";
    if (confirmDeleteName.trim() !== deleteTarget.name) {
      toast(
        isWorkbook
          ? "Tên xác nhận phải trùng khớp với tên workbook"
          : "Tên xác nhận phải trùng khớp với tên dự án",
        "error",
      );
      return;
    }
    setDeleteSubmitting(true);
    try {
      if (isWorkbook) {
        await workbookService.deleteWorkbook(deleteTarget.id);
        toast(`Đã chuyển workbook "${deleteTarget.name}" vào Thùng rác`);
      } else {
        await projectService.deleteProject(deleteTarget.id, confirmDeleteName.trim());
        toast("Đã chuyển dự án vào thùng rác");
      }
      setContent((prev) => {
        const nextItems = prev.items.filter(
          (it) => !(it.id === deleteTarget.id && it.resourceType === deleteTarget.resourceType),
        );
        return { ...prev, items: nextItems, totalCount: nextItems.length };
      });
      setDeleteTarget(null);
      refreshTree();
      if (!isWorkbook) {
        fetchContent({ silent: true });
      }
    } catch (err) {
      const parsed = extractApiError(err);
      toast(
        parsed?.message || (isWorkbook ? "Xóa workbook thất bại" : "Xóa dự án thất bại"),
        "error",
      );
    } finally {
      setDeleteSubmitting(false);
    }
  };

  // Collections dialog
  const handleOpenCollection = async (item: ExploreItem) => {
    setOpenMenuKey(null);
    setCollectionTarget(item);
    setCreatingCol(false);
    try {
      const cols = await projectService.listCollections();
      setCollections(cols);
      if (cols.length > 0) {
        setSelectedCollectionId(cols[0].id);
      } else {
        setSelectedCollectionId("");
      }
    } catch {
      setCollections([]);
      setSelectedCollectionId("");
    }
  };

  const handleAddToCollectionSubmit = async () => {
    if (!collectionTarget || !selectedCollectionId) return;
    try {
      await projectService.addToCollection(selectedCollectionId, {
        resourceType: collectionTarget.resourceType,
        resourceId: collectionTarget.id,
      });
      toast("Đã thêm vào bộ sưu tập");
      setCollectionTarget(null);
    } catch (err) {
      const parsed = extractApiError(err);
      toast(parsed?.message || "Không thể thêm vào bộ sưu tập", "error");
    }
  };

  const handleCreateCollection = async () => {
    const trimmed = newColName.trim();
    if (!trimmed) return;
    try {
      const created = await projectService.createCollection({ name: trimmed });
      setCollections((prev) => [created, ...prev]);
      setSelectedCollectionId(created.id);
      setNewColName("");
      setCreatingCol(false);
      toast("Đã tạo bộ sưu tập mới");
    } catch (err) {
      const parsed = extractApiError(err);
      toast(parsed?.message || "Không thể tạo bộ sưu tập", "error");
    }
  };

  // Workbook download
  const handleDownloadWorkbook = async (wb: ExploreItem) => {
    setOpenMenuKey(null);
    try {
      const blob = await workbookService.downloadVersion(wb.id, wb.currentVersion);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = /\.(xlsx|xls|csv|tsv|json)$/i.test(wb.name) ? wb.name : `${wb.name}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast(`Đang tải về: ${wb.name}`);
    } catch (err) {
      const parsed = extractApiError(err);
      toast(parsed?.message || "Không thể tải về workbook", "error");
    }
  };

  const openExploreItem = (item: ExploreItem) => {
    if (item.resourceType === "PROJECT") {
      nav(`/projects/${item.id}`);
    } else if (item.resourceType === "DATASOURCE") {
      nav(isCreatorOrAdmin ? `/datasources/${item.id}/model` : "/data-sources");
    } else {
      nav(`/dashboards/${item.id}`);
    }
  };

  // Move dialog destination list (filters self & descendants for Project; lists real projects for Workbook)
  const moveDestinationOptions = useMemo(() => {
    const flat = flattenProjectTree(effectiveTreeNodes);
    if (!moveTarget) return flat;
    if (moveTarget.resourceType === "PROJECT") {
      const blocked = collectDescendantIds(effectiveTreeNodes, moveTarget.id);
      return flat.filter((n) => !blocked.has(n.id));
    }
    return flat;
  }, [effectiveTreeNodes, moveTarget]);

  const renderMoreMenu = (item: ExploreItem, openUpward = false) => {
    const menuKey = `${item.resourceType}-${item.id}`;
    const isOpen = openMenuKey === menuKey;
    const isProject = item.resourceType === "PROJECT";
    const isWorkbook = item.resourceType === "WORKBOOK";
    const isDatasource = item.resourceType === "DATASOURCE";

    const menuItemClass =
      "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-ink transition-colors hover:bg-muted";

    return (
      <div
        className="relative"
        data-explore-menu="true"
        ref={isOpen ? menuContainerRef : undefined}
      >
        <button
          type="button"
          aria-label={`Thao tác cho ${item.name}`}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          title={`Thao tác cho ${item.name}`}
          onClick={(e) => {
            e.stopPropagation();
            setOpenMenuKey((prev) => (prev === menuKey ? null : menuKey));
          }}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-ink"
        >
          <MoreHorizontal className="size-4" />
        </button>

        {isOpen && (
          <div
            role="menu"
            aria-label={`Menu thao tác ${item.name}`}
            className={`absolute right-0 z-40 w-56 rounded-xl border bg-white p-1.5 shadow-lg ${
              openUpward ? "bottom-9" : "top-9"
            }`}
          >
            {isWorkbook && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className={menuItemClass}
                  onClick={() => {
                    setOpenMenuKey(null);
                    nav(`/dashboards/${item.id}`);
                  }}
                >
                  <LayoutDashboard className="size-3.5 text-primary" />
                  <span>Xem Dashboard</span>
                </button>

                {canDesignInStudio && (
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemClass}
                    onClick={() => {
                      setOpenMenuKey(null);
                      nav(`/sheets/new/edit?workbookId=${encodeURIComponent(item.id)}`);
                    }}
                  >
                    <Sparkles className="size-3.5 text-primary" />
                    <span>Thiết kế trong Studio</span>
                  </button>
                )}

                {canManageWorkbook && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className={menuItemClass}
                      onClick={() => handleOpenRename(item)}
                    >
                      <Pencil className="size-3.5 text-muted-foreground" />
                      <span>Đổi tên / Sửa mô tả</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={menuItemClass}
                      onClick={() => handleOpenMove(item)}
                    >
                      <Move className="size-3.5 text-muted-foreground" />
                      <span>Di chuyển dự án</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={menuItemClass}
                      onClick={() => {
                        setOpenMenuKey(null);
                        nav(`/workbooks/${encodeURIComponent(item.id)}/publish`);
                      }}
                    >
                      <Send className="size-3.5 text-muted-foreground" />
                      <span>Xuất bản</span>
                    </button>
                  </>
                )}

                {item.allowedActions.includes("CHANGE_PERMISSIONS") && (
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemClass}
                    onClick={() => {
                      setOpenMenuKey(null);
                      setPermTarget({ resourceType: "workbook", resourceId: item.id });
                    }}
                  >
                    <Shield className="size-3.5 text-muted-foreground" />
                    <span>Phân quyền</span>
                  </button>
                )}

                {item.allowedActions.includes("VERSION_HISTORY") && (
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemClass}
                    onClick={() => {
                      setOpenMenuKey(null);
                      nav(`/workbooks/${item.id}/versions`);
                    }}
                  >
                    <History className="size-3.5 text-muted-foreground" />
                    <span>Lịch sử phiên bản</span>
                  </button>
                )}

                {item.allowedActions.includes("ADD_TO_COLLECTION") && (
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemClass}
                    onClick={() => handleOpenCollection(item)}
                  >
                    <Archive className="size-3.5 text-muted-foreground" />
                    <span>Thêm vào Bộ sưu tập</span>
                  </button>
                )}

                {item.allowedActions.includes("DOWNLOAD") && (
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemClass}
                    onClick={() => handleDownloadWorkbook(item)}
                  >
                    <Download className="size-3.5 text-muted-foreground" />
                    <span>Tải về</span>
                  </button>
                )}

                {item.allowedActions.includes("DELETE") && (
                  <>
                    <div className="my-1 border-t border-border/60" />
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-red-600 transition-colors hover:bg-red-50"
                      onClick={() => {
                        setOpenMenuKey(null);
                        setDeleteTarget(item);
                        setConfirmDeleteName("");
                      }}
                    >
                      <Trash2 className="size-3.5" />
                      <span>Xóa (vào Thùng rác)</span>
                    </button>
                  </>
                )}
              </>
            )}

            {isProject && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className={menuItemClass}
                  onClick={() => {
                    setOpenMenuKey(null);
                    nav(`/projects/${item.id}`);
                  }}
                >
                  <FolderOpen className="size-3.5 text-amber-600" />
                  <span>Mở dự án</span>
                </button>
                {item.allowedActions.includes("RENAME") && (
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemClass}
                    onClick={() => handleOpenRename(item)}
                  >
                    <Pencil className="size-3.5 text-muted-foreground" />
                    <span>Đổi tên / Sửa mô tả</span>
                  </button>
                )}
                {item.allowedActions.includes("MOVE") && (
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemClass}
                    onClick={() => handleOpenMove(item)}
                  >
                    <Move className="size-3.5 text-muted-foreground" />
                    <span>Di chuyển dự án</span>
                  </button>
                )}
                {item.allowedActions.includes("CHANGE_OWNER") && (
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemClass}
                    onClick={() => {
                      setOpenMenuKey(null);
                      setOwnerTarget(item);
                      setNewOwnerId("");
                    }}
                  >
                    <UserCheck className="size-3.5 text-muted-foreground" />
                    <span>Chuyển quyền sở hữu</span>
                  </button>
                )}
                {item.allowedActions.includes("CHANGE_PERMISSIONS") && (
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemClass}
                    onClick={() => {
                      setOpenMenuKey(null);
                      setPermTarget({ resourceType: "project", resourceId: item.id });
                    }}
                  >
                    <Shield className="size-3.5 text-muted-foreground" />
                    <span>Phân quyền</span>
                  </button>
                )}
                {item.allowedActions.includes("ADD_TO_COLLECTION") && (
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemClass}
                    onClick={() => handleOpenCollection(item)}
                  >
                    <Archive className="size-3.5 text-muted-foreground" />
                    <span>Thêm vào Bộ sưu tập</span>
                  </button>
                )}
                {item.allowedActions.includes("DELETE") && (
                  <>
                    <div className="my-1 border-t border-border/60" />
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-red-600 transition-colors hover:bg-red-50"
                      onClick={() => {
                        setOpenMenuKey(null);
                        setDeleteTarget(item);
                        setConfirmDeleteName("");
                      }}
                    >
                      <Trash2 className="size-3.5" />
                      <span>Xóa (vào Thùng rác)</span>
                    </button>
                  </>
                )}
              </>
            )}

            {isDatasource && (
              <>
                {canAccessDatasources ? (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className={menuItemClass}
                      onClick={() => {
                        setOpenMenuKey(null);
                        nav(`/datasources/${item.id}/model`);
                      }}
                    >
                      <Database className="size-3.5 text-emerald-600" />
                      <span>Mô hình hóa dữ liệu</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={menuItemClass}
                      onClick={() => {
                        setOpenMenuKey(null);
                        nav(`/datasources/${item.id}/prep`);
                      }}
                    >
                      <Wrench className="size-3.5 text-muted-foreground" />
                      <span>Chuẩn bị dữ liệu</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={menuItemClass}
                      onClick={() => {
                        setOpenMenuKey(null);
                        nav("/data-sources");
                      }}
                    >
                      <Database className="size-3.5 text-muted-foreground" />
                      <span>Mở danh sách Nguồn dữ liệu</span>
                    </button>
                  </>
                ) : (
                  <div className="px-2.5 py-1.5 text-xs text-muted-foreground">
                    Chỉ Creator / Admin có quyền chỉnh sửa nguồn dữ liệu.
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderPrimaryRowActions = (item: ExploreItem, openUpward = false) => {
    const isProject = item.resourceType === "PROJECT";
    const isWorkbook = item.resourceType === "WORKBOOK";
    const isDatasource = item.resourceType === "DATASOURCE";

    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {isWorkbook && (
          <Button
            type="button"
            className="h-8 px-2.5 text-xs"
            onClick={() => nav(`/dashboards/${item.id}`)}
          >
            <LayoutDashboard className="size-3.5" />
            <span>Xem Dashboard</span>
          </Button>
        )}

        {isProject && (
          <Button
            type="button"
            className="h-8 px-2.5 text-xs"
            onClick={() => nav(`/projects/${item.id}`)}
          >
            <FolderOpen className="size-3.5" />
            <span>Mở</span>
          </Button>
        )}

        {isDatasource && canAccessDatasources && (
          <Button
            type="button"
            className="h-8 px-2.5 text-xs"
            onClick={() => nav(`/datasources/${item.id}/model`)}
          >
            <Database className="size-3.5" />
            <span>Mô hình hóa</span>
          </Button>
        )}

        {!isDatasource && item.allowedActions.includes("CHANGE_PERMISSIONS") && (
          <Button
            type="button"
            className="h-8 px-2.5 text-xs"
            aria-label={`Phân quyền cho ${item.name}`}
            onClick={() =>
              setPermTarget({
                resourceType: isProject ? "project" : "workbook",
                resourceId: item.id,
              })
            }
          >
            <Shield className="size-3.5" />
            <span>Quyền</span>
          </Button>
        )}

        {renderMoreMenu(item, openUpward)}
      </div>
    );
  };

  return (
    <>
      <PageHeader
        title="Khám phá & Dự án"
        eyebrow="Khám phá nội dung chuẩn Tableau"
        actions={
          isCreatorOrAdmin ? (
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                onClick={() =>
                  nav(routeProjectId ? `/projects/${routeProjectId}/upload` : "/workbooks/upload")
                }
              >
                <Upload className="size-4" />
                Tải lên workbook
              </Button>
              <Button onClick={() => nav("/projects/new")}>
                <Plus className="size-4" />
                Tạo dự án
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* Breadcrumbs Navigation */}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <button
          type="button"
          className="font-medium hover:text-ink hover:underline"
          onClick={() => nav("/projects")}
        >
          Tất cả dự án
        </button>
        {content.breadcrumbs?.map((bc) => (
          <span key={bc.id} className="flex items-center gap-2">
            <ChevronRight className="size-3.5 text-muted-foreground" />
            <button
              type="button"
              className={`hover:text-ink hover:underline ${
                bc.id === routeProjectId ? "font-semibold text-ink" : ""
              }`}
              onClick={() => nav(`/projects/${bc.id}`)}
            >
              {bc.name}
            </button>
          </span>
        ))}
      </div>

      {/* Main Explore Split Layout: Collapsible Project Tree + Content Area */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <ProjectTreeSidebar
          nodes={effectiveTreeNodes}
          activeProjectId={routeProjectId}
          collapsed={treeCollapsed}
          onToggleCollapsed={() => setTreeCollapsed((prev) => !prev)}
          onSelectProject={(projectId) => {
            nav(projectId ? `/projects/${projectId}` : "/projects");
          }}
        />

        <div className="min-w-0 flex-1 space-y-4">
          {/* Explore Toolbar: Search, Type Filter, Sort, Grid/List View */}
          <div className="space-y-3 rounded-xl border bg-white p-3.5 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-56 flex-1">
                <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  maxLength={100}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Tìm kiếm theo tên hoặc mô tả (tối đa 100 ký tự)…"
                />
              </div>

              <Select
                aria-label="Sắp xếp nội dung"
                value={sort}
                onChange={(e) => setSort(e.target.value as ExploreSortOption)}
              >
                <option value="updatedAt">Mới cập nhật</option>
                <option value="name_asc">Tên A–Z</option>
                <option value="name_desc">Tên Z–A</option>
              </Select>

              <div
                className="inline-flex rounded-lg border bg-muted/40 p-0.5"
                role="group"
                aria-label="Chế độ hiển thị"
              >
                <button
                  type="button"
                  aria-pressed={viewMode === "grid"}
                  onClick={() => setViewMode("grid")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    viewMode === "grid"
                      ? "bg-white text-ink shadow-2xs"
                      : "text-muted-foreground hover:text-ink"
                  }`}
                >
                  <Grid2X2 className="size-3.5" />
                  <span>Lưới</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "list"}
                  onClick={() => setViewMode("list")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    viewMode === "list"
                      ? "bg-white text-ink shadow-2xs"
                      : "text-muted-foreground hover:text-ink"
                  }`}
                >
                  <List className="size-3.5" />
                  <span>Danh sách</span>
                </button>
              </div>
            </div>

            {/* Content Type Filter Tabs */}
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Lọc loại nội dung"
            >
              {visibleTypeFilterOptions.map((opt) => {
                const active = effectiveTypeFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTypeFilter(opt.value)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "border-primary bg-primary-tint text-primary"
                        : "border-border bg-white text-muted-foreground hover:border-ink/40 hover:text-ink"
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                        active ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {typeCounts[opt.value]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Content Grid / Table / Empty State */}
          {loading ? (
            <Card className="py-10 text-center text-sm text-muted-foreground">
              Đang tải nội dung…
            </Card>
          ) : visibleItems.length === 0 ? (
            <Card className="py-12 text-center text-muted-foreground">
              <Folder className="mx-auto mb-2 size-10 text-border" />
              <div className="text-sm font-medium text-ink">
                Không có nội dung phù hợp trong thư mục này.
              </div>
              {effectiveTypeFilter !== "ALL" || q.trim() ? (
                <div className="mt-3">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setTypeFilter("ALL");
                      setQ("");
                      if (searchParams.has("q")) {
                        const next = new URLSearchParams(searchParams);
                        next.delete("q");
                        setSearchParams(next, { replace: true });
                      }
                    }}
                  >
                    Xóa bộ lọc
                  </Button>
                </div>
              ) : (
                isCreatorOrAdmin && (
                  <div className="mt-4 flex justify-center gap-2">
                    <Button
                      variant="primary"
                      onClick={() =>
                        nav(
                          routeProjectId
                            ? `/projects/${routeProjectId}/upload`
                            : "/workbooks/upload",
                        )
                      }
                    >
                      <Upload className="size-4" /> Tải lên workbook
                    </Button>
                    <Button onClick={() => nav("/projects/new")}>
                      <Plus className="size-4" /> Tạo dự án mới
                    </Button>
                  </div>
                )
              )}
            </Card>
          ) : viewMode === "grid" ? (
            <div
              className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3"
              data-testid="explore-grid-view"
            >
              {visibleItems.map((item) => {
                const isProject = item.resourceType === "PROJECT";
                const isWorkbook = item.resourceType === "WORKBOOK";
                const isDatasource = item.resourceType === "DATASOURCE";

                return (
                  <div
                    key={`${item.resourceType}-${item.id}`}
                    data-testid={`explore-card-${item.resourceType.toLowerCase()}-${item.id}`}
                    className="group flex flex-col justify-between gap-3 rounded-xl border bg-white p-4 text-left transition-all hover:border-primary/50 hover:shadow-sm"
                  >
                    <div className="space-y-3">
                      {isWorkbook ? (
                        <WorkbookThumbnail
                          workbookId={item.id}
                          name={item.name}
                          version={item.currentVersion}
                          onClick={() => openExploreItem(item)}
                        />
                      ) : isProject ? (
                        <button
                          type="button"
                          onClick={() => openExploreItem(item)}
                          className="flex h-24 w-full items-center justify-between rounded-lg border border-amber-200/70 bg-gradient-to-br from-amber-50 to-orange-50/40 px-4 text-left transition-colors hover:border-amber-300"
                        >
                          <div className="flex items-center gap-3">
                            <span className="rounded-xl bg-white p-2.5 text-amber-700 shadow-2xs">
                              <Folder className="size-5" />
                            </span>
                            <div>
                              <div className="text-xs font-semibold text-amber-900">
                                Thư mục Dự án
                              </div>
                              <div className="text-[11px] text-amber-700/80">
                                {item.childCount} mục con
                              </div>
                            </div>
                          </div>
                          {item.isDefault && <Badge variant="success">Mặc định</Badge>}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openExploreItem(item)}
                          className="flex h-24 w-full items-center justify-between rounded-lg border border-emerald-200/70 bg-gradient-to-br from-emerald-50 to-teal-50/40 px-4 text-left transition-colors hover:border-emerald-300"
                        >
                          <div className="flex items-center gap-3">
                            <span className="rounded-xl bg-white p-2.5 text-emerald-700 shadow-2xs">
                              <Database className="size-5" />
                            </span>
                            <div>
                              <div className="text-xs font-semibold text-emerald-900">
                                {item.connectorType || "Nguồn dữ liệu"}
                              </div>
                              <div className="text-[11px] text-emerald-700/80">
                                {(item.rowCount ?? 0).toLocaleString("vi-VN")} dòng
                              </div>
                            </div>
                          </div>
                          {item.mode && (
                            <Badge variant={item.mode === "LIVE" ? "info" : "muted"}>
                              {item.mode}
                            </Badge>
                          )}
                        </button>
                      )}

                      <div className="min-w-0">
                        <div
                          className="line-clamp-2 cursor-pointer break-words font-semibold leading-snug text-ink hover:text-primary hover:underline"
                          title={item.name}
                          onClick={() => openExploreItem(item)}
                        >
                          {item.name}
                        </div>
                        {item.description && (
                          <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                            {item.description}
                          </div>
                        )}
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          {isProject && (
                            <Badge variant="muted">
                              {formatPermissionMode(item.permissionMode)}
                            </Badge>
                          )}
                          {isWorkbook && (
                            <>
                              <Badge variant="info">v{item.currentVersion}</Badge>
                              <span className="truncate">Tác giả: {item.ownerName}</span>
                              {(workbookLabels[item.id] ?? []).map((lbl) => (
                                <Badge
                                  key={lbl.id}
                                  variant={lbl.isWarning ? "danger" : "default"}
                                >
                                  <Tag className="mr-1 inline size-2.5" />
                                  {lbl.value}
                                </Badge>
                              ))}
                            </>
                          )}
                          {isDatasource && (
                            <>
                              <Badge variant="muted">Nguồn dữ liệu</Badge>
                              {item.certified && (
                                <span className="inline-flex items-center gap-1 text-emerald-700">
                                  <BadgeCheck className="size-3.5" />
                                  Đã chứng nhận
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                      <span className="text-[11px] text-muted-foreground">
                        {formatExploreDate(item.updatedAt)}
                      </span>
                      {renderPrimaryRowActions(item)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <Card className={`overflow-visible p-0 ${openMenuKey ? "min-h-[300px]" : ""}`}>
              <div className="overflow-x-auto lg:overflow-visible" data-testid="explore-list-view">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                      <th className="px-4 py-3">Tên</th>
                      <th className="px-4 py-3">Loại</th>
                      <th className="px-4 py-3">Chi tiết</th>
                      <th className="px-4 py-3">Cập nhật</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {visibleItems.map((item, idx) => {
                      const isProject = item.resourceType === "PROJECT";
                      const isWorkbook = item.resourceType === "WORKBOOK";
                      const isDatasource = item.resourceType === "DATASOURCE";
                      const shouldOpenUpward =
                        visibleItems.length >= 3 && idx >= visibleItems.length - 2;

                      return (
                        <tr
                          key={`${item.resourceType}-${item.id}`}
                          data-testid={`explore-row-${item.resourceType.toLowerCase()}-${item.id}`}
                          className="transition-colors hover:bg-muted/30"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <span
                                className={`shrink-0 rounded-lg p-2 ${
                                  isProject
                                    ? "bg-amber-50 text-amber-700"
                                    : isDatasource
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-blue-50 text-blue-700"
                                }`}
                              >
                                {isProject ? (
                                  <Folder className="size-4" />
                                ) : isDatasource ? (
                                  <Database className="size-4" />
                                ) : (
                                  <FileSpreadsheet className="size-4" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => openExploreItem(item)}
                                  className="block max-w-xs truncate text-left font-semibold text-ink hover:text-primary hover:underline"
                                  title={item.name}
                                >
                                  {item.name}
                                </button>
                                {item.description && (
                                  <div className="max-w-xs truncate text-xs text-muted-foreground">
                                    {item.description}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            {isProject ? (
                              <Badge variant="muted">Dự án</Badge>
                            ) : isWorkbook ? (
                              <Badge variant="info">Workbook</Badge>
                            ) : (
                              <Badge variant="success">Nguồn dữ liệu</Badge>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                            {isProject ? (
                              <div className="flex items-center gap-1.5">
                                <span>{item.childCount} mục con</span>
                                <span>·</span>
                                <span>{formatPermissionMode(item.permissionMode)}</span>
                              </div>
                            ) : isWorkbook ? (
                              <div className="flex items-center gap-1.5">
                                <Badge variant="info">v{item.currentVersion}</Badge>
                                <span>{item.ownerName}</span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <span>{item.connectorType || "Datasource"}</span>
                                {item.mode && <Badge variant="muted">{item.mode}</Badge>}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                            {formatExploreDate(item.updatedAt)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <div className="flex justify-end">
                              {renderPrimaryRowActions(item, shouldOpenUpward)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Permissions Dialog */}
      <PermissionsDialog
        open={permTarget !== null}
        resourceType={permTarget?.resourceType ?? "project"}
        resourceId={permTarget?.resourceId ?? null}
        onOpenChange={(open) => {
          if (!open) setPermTarget(null);
        }}
      />

      {/* Rename / Edit Description Dialog (Project & Workbook) */}
      <Dialog
        open={renameTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRenameTarget(null);
            setRenameError(null);
          }
        }}
        title={
          renameTarget?.resourceType === "WORKBOOK"
            ? "Đổi tên / Sửa mô tả Workbook"
            : "Đổi tên dự án"
        }
      >
        <div className="space-y-4">
          {renameError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {renameError}
            </div>
          )}
          <div>
            <Label required>
              {renameTarget?.resourceType === "WORKBOOK" ? "Tên workbook mới" : "Tên dự án mới"}
            </Label>
            <Input
              maxLength={renameTarget?.resourceType === "WORKBOOK" ? 255 : 128}
              value={renameName}
              onChange={(e) => {
                setRenameName(e.target.value);
                if (renameError) setRenameError(null);
              }}
              placeholder={
                renameTarget?.resourceType === "WORKBOOK"
                  ? "Nhập tên workbook (1–255 ký tự)"
                  : '1–128 ký tự, không chứa / \\ : * ? " < > |'
              }
            />
          </div>
          <div>
            <Label>Mô tả</Label>
            <Textarea
              maxLength={500}
              value={renameDesc}
              onChange={(e) => setRenameDesc(e.target.value)}
              placeholder="Nhập mô tả ngắn gọn (tối đa 500 ký tự)..."
            />
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button onClick={() => setRenameTarget(null)}>Hủy</Button>
            <Button variant="primary" loading={renameSubmitting} onClick={handleRenameSubmit}>
              Lưu thay đổi
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Move Dialog (Project & Workbook) */}
      <Dialog
        open={moveTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setMoveTarget(null);
            setMoveError(null);
          }
        }}
        title={
          moveTarget?.resourceType === "WORKBOOK"
            ? `Di chuyển workbook "${moveTarget?.name}"`
            : `Di chuyển "${moveTarget?.name}"`
        }
      >
        <div className="space-y-4">
          {moveError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {moveError}
            </div>
          )}
          <div>
            <Label required={moveTarget?.resourceType === "WORKBOOK"}>
              {moveTarget?.resourceType === "WORKBOOK" ? "Chọn dự án đích" : "Chọn thư mục đích"}
            </Label>
            {moveTarget?.resourceType === "WORKBOOK" && moveDestinationOptions.length === 0 ? (
              <div className="rounded-lg border border-dashed bg-muted/30 p-3 text-xs text-muted-foreground">
                Không có dự án đích khả dụng.
              </div>
            ) : (
              <Select
                aria-label="Dự án đích"
                className="w-full"
                value={selectedTargetId}
                onChange={(e) => {
                  setSelectedTargetId(e.target.value);
                  if (moveError) setMoveError(null);
                }}
              >
                {moveTarget?.resourceType === "PROJECT" && (
                  <option value="">(Thư mục gốc - Root)</option>
                )}
                {moveDestinationOptions.map((n) => (
                  <option key={n.id} value={n.id}>
                    {"—".repeat(n.depth)} {n.name}
                    {moveTarget?.resourceType === "WORKBOOK" && n.id === moveTarget.projectId
                      ? " (Hiện tại)"
                      : ""}
                  </option>
                ))}
              </Select>
            )}
            <div className="mt-1 text-xs text-muted-foreground">
              {moveTarget?.resourceType === "WORKBOOK"
                ? moveDestinationOptions.length <= 1
                  ? "Cần có ít nhất 2 dự án để di chuyển workbook sang dự án khác."
                  : "Workbook sẽ được chuyển sang dự án đích đã chọn (cần quyền xuất bản tại dự án đích và không trùng tên)."
                : "Lưu ý: Không thể di chuyển dự án vào chính nó hoặc dự án con của nó, và độ sâu tối đa không vượt quá 5 cấp."}
            </div>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button onClick={() => setMoveTarget(null)}>Hủy</Button>
            <Button
              variant="primary"
              loading={moveSubmitting}
              disabled={
                moveTarget?.resourceType === "WORKBOOK" &&
                (!selectedTargetId || selectedTargetId === moveTarget.projectId)
              }
              onClick={handleMoveSubmit}
            >
              Di chuyển
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Change Owner Dialog */}
      <Dialog
        open={ownerTarget !== null}
        onOpenChange={(open) => {
          if (!open) setOwnerTarget(null);
        }}
        title={`Chuyển quyền sở hữu "${ownerTarget?.name}"`}
      >
        <div className="space-y-4">
          <div>
            <Label required>ID người dùng nhận quyền</Label>
            <Input
              value={newOwnerId}
              onChange={(e) => setNewOwnerId(e.target.value)}
              placeholder="Nhập UUID của người dùng có vai trò Creator hoặc Admin"
            />
            <div className="mt-1 text-xs text-muted-foreground">
              Người nhận quyền sở hữu phải đang hoạt động (ACTIVE) và có vai trò Creator hoặc Site
              Admin.
            </div>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button onClick={() => setOwnerTarget(null)}>Hủy</Button>
            <Button variant="primary" loading={ownerSubmitting} onClick={handleOwnerSubmit}>
              Xác nhận chuyển
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Delete Project / Workbook Dialog */}
      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={
          deleteTarget?.resourceType === "WORKBOOK"
            ? `Xóa workbook "${deleteTarget?.name}"`
            : `Xóa dự án "${deleteTarget?.name}"`
        }
      >
        <div className="space-y-4">
          {deleteTarget?.resourceType === "WORKBOOK" ? (
            <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Workbook <b>"{deleteTarget?.name}"</b> sẽ được chuyển vào Thùng rác. Bạn có thể khôi
              phục lại bất kỳ lúc nào trong mục Thùng rác.
            </div>
          ) : (
            <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Dự án này đang chứa <b>{deleteTarget?.childCount}</b> nội dung con (dự án và
              workbook). Việc xóa sẽ chuyển toàn bộ vào thùng rác.
            </div>
          )}
          <div>
            <Label required>
              Nhập chính xác tên {deleteTarget?.resourceType === "WORKBOOK" ? "workbook" : "dự án"}{" "}
              <b>"{deleteTarget?.name}"</b> để xác nhận
            </Label>
            <Input
              value={confirmDeleteName}
              onChange={(e) => setConfirmDeleteName(e.target.value)}
              placeholder={deleteTarget?.name}
            />
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button onClick={() => setDeleteTarget(null)}>Hủy</Button>
            <Button
              variant="danger"
              loading={deleteSubmitting}
              disabled={confirmDeleteName.trim() !== deleteTarget?.name}
              onClick={handleDeleteSubmit}
            >
              Xác nhận xóa
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Add to Collection Dialog */}
      <Dialog
        open={collectionTarget !== null}
        onOpenChange={(open) => {
          if (!open) setCollectionTarget(null);
        }}
        title="Thêm vào bộ sưu tập cá nhân"
      >
        <div className="space-y-4">
          {!creatingCol ? (
            <div>
              <Label>Chọn bộ sưu tập</Label>
              {collections.length === 0 ? (
                <div className="mb-2 text-sm text-muted-foreground">
                  Bạn chưa có bộ sưu tập nào.
                </div>
              ) : (
                <Select
                  className="mb-2 w-full"
                  value={selectedCollectionId}
                  onChange={(e) => setSelectedCollectionId(e.target.value)}
                >
                  {collections.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.name} ({col.itemCount} mục)
                    </option>
                  ))}
                </Select>
              )}
              <Button
                variant="ghost"
                className="text-xs text-primary"
                onClick={() => setCreatingCol(true)}
              >
                + Tạo bộ sưu tập mới
              </Button>
            </div>
          ) : (
            <div>
              <Label required>Tên bộ sưu tập mới</Label>
              <Input
                maxLength={128}
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="Ví dụ: Báo cáo thường kỳ"
              />
              <div className="mt-2 flex gap-2">
                <Button variant="primary" onClick={handleCreateCollection}>
                  Lưu bộ sưu tập
                </Button>
                <Button onClick={() => setCreatingCol(false)}>Hủy</Button>
              </div>
            </div>
          )}

          <div className="mt-6 flex justify-end gap-2">
            <Button onClick={() => setCollectionTarget(null)}>Đóng</Button>
            {!creatingCol && collections.length > 0 && (
              <Button variant="primary" onClick={handleAddToCollectionSubmit}>
                Thêm vào
              </Button>
            )}
          </div>
        </div>
      </Dialog>
    </>
  );
}
