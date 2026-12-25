import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Bell,
  BookmarkPlus,
  CheckCheck,
  ChevronDown,
  Database,
  FolderPlus,
  HelpCircle,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Menu,
  Plus,
  Search,
  Upload,
} from "lucide-react";
import { useNavigate } from "react-router";
import { ROLE_LABELS } from "../../common/constants/app-constants";
import type { Role } from "../../common/constants/types";
import { authApi } from "../../services/auth.service";
import { useAuthStore } from "../../stores/auth.store";
import { useNotificationStore } from "../../stores/notification.store";
import { useUIStore } from "../../stores/ui.store";
import { Badge, Button, IconButton, Input } from "../ui";
import OnboardingGuideDrawer from "./OnboardingGuideDrawer";

type HeaderPopover = "new" | "notice" | "profile" | null;

const NEW_MENU_ITEMS = [
  {
    label: "Dự án mới",
    description: "Tạo thư mục lưu workbook & phân quyền",
    to: "/projects/new",
    icon: FolderPlus,
  },
  {
    label: "Workbook mới (Tạo Sheet)",
    description: "Mở Studio kéo thả tạo biểu đồ thật",
    to: "/sheets/new/edit",
    icon: BarChart3,
  },
  {
    label: "Tải lên Workbook",
    description: "Nhập file .xlsx, .csv, .twb, .twbx",
    to: "/workbooks/upload",
    icon: Upload,
  },
  {
    label: "Kết nối nguồn dữ liệu",
    description: "PostgreSQL, MySQL, Excel hoặc CSV",
    to: "/data-sources/new",
    icon: Database,
  },
  {
    label: "Thiết kế Dashboard",
    description: "Ghép nhiều Sheet & bật lọc chéo",
    to: "/dashboards/new/design",
    icon: LayoutDashboard,
  },
  {
    label: "Bộ sưu tập mới",
    description: "Gom nhóm báo cáo quan trọng",
    to: "/collections?new=1",
    icon: BookmarkPlus,
  },
] as const;

function getUserInitials(displayName?: string | null, role?: Role | null): string {
  const trimmed = (displayName ?? "").trim();
  if (trimmed) {
    const clean = trimmed.includes("@") ? trimmed.split("@")[0] : trimmed;
    const parts = clean.split(/[\s._-]+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }
  if (role) {
    const labelParts = ROLE_LABELS[role].split(/\s+/).filter(Boolean);
    if (labelParts.length >= 2) {
      return `${labelParts[0][0]}${labelParts[labelParts.length - 1][0]}`.toUpperCase();
    }
    return ROLE_LABELS[role].slice(0, 2).toUpperCase();
  }
  return "U";
}

function formatNotificationText(text: string): string {
  return text
    .replace(/LINEAR_REGRESSION/g, "Hồi quy tuyến tính")
    .replace(/LOGISTIC_REGRESSION/g, "Hồi quy Logistic")
    .replace(/DECISION_TREE/g, "Cây quyết định")
    .replace(/K_MEANS/g, "Phân cụm K-Means");
}

function formatNotificationTime(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function Header() {
  const nav = useNavigate();
  const { role, name, logout } = useAuthStore();
  const { items, loading, load, markRead, readAll } = useNotificationStore();
  const toggleMobileMenu = useUIStore((s) => s.toggleMobileMenu);

  const [openPopover, setOpenPopover] = useState<HeaderPopover>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");

  const headerActionsRef = useRef<HTMLDivElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (
        openPopover !== null &&
        headerActionsRef.current &&
        !headerActionsRef.current.contains(event.target as Node)
      ) {
        setOpenPopover(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenPopover(null);
      } else if (
        event.key === "/" &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLTextAreaElement) &&
        !(event.target instanceof HTMLSelectElement)
      ) {
        event.preventDefault();
        searchContainerRef.current?.querySelector("input")?.focus();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openPopover]);

  const unread = items.filter((x) => x.unread).length;
  const initials = getUserInitials(name, role);

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = searchValue.trim();
    nav(trimmed ? `/projects?q=${encodeURIComponent(trimmed)}` : "/projects");
  };

  const canAuthor = role === "creator" || role === "admin";

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-3 border-b bg-white px-4">
        <div className="flex shrink-0 items-center gap-2.5">
          <IconButton label="Mở menu" className="lg:hidden" onClick={toggleMobileMenu}>
            <Menu className="size-5" />
          </IconButton>
          <div className="size-3 shrink-0 bg-primary" />
          <button
            type="button"
            onClick={() => nav("/")}
            className="whitespace-nowrap text-lg font-bold tracking-wide text-ink"
          >
            DAVS
          </button>
          <span className="hidden whitespace-nowrap text-xs text-muted-foreground xl:block">
            Phân tích &amp; Trực quan hóa dữ liệu
          </span>
        </div>

        <form onSubmit={handleSearchSubmit} className="mx-auto hidden min-w-0 flex-1 max-w-md md:block">
          <div ref={searchContainerRef} className="relative">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              className="pl-9 pr-10"
              placeholder="Tìm dashboard, workbook, nguồn dữ liệu…"
            />
            <kbd className="absolute right-3 top-2.5 rounded border bg-muted px-1.5 text-xs text-muted-foreground">
              /
            </kbd>
          </div>
        </form>

        <div ref={headerActionsRef} className="ml-auto flex shrink-0 items-center gap-1.5">
          {canAuthor && (
            <div className="relative">
              <Button
                type="button"
                variant="primary"
                aria-haspopup="menu"
                aria-expanded={openPopover === "new"}
                className="flex h-9 shrink-0 whitespace-nowrap px-3 sm:px-3.5"
                onClick={() => setOpenPopover((prev) => (prev === "new" ? null : "new"))}
              >
                <Plus className="size-4 shrink-0" />
                <span>Tạo mới</span>
                <ChevronDown className="size-3.5 shrink-0" />
              </Button>
              {openPopover === "new" && (
                <div
                  role="menu"
                  aria-label="Menu tạo mới"
                  className="absolute right-0 top-11 z-50 w-72 rounded-xl border bg-white p-1.5 shadow-xl"
                >
                  <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Tạo nhanh trong DAVS
                  </div>
                  {NEW_MENU_ITEMS.map((item) => (
                    <button
                      key={item.to}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenPopover(null);
                        nav(item.to);
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-muted"
                    >
                      <span className="mt-0.5 rounded-md bg-primary-tint p-1.5 text-primary">
                        <item.icon className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-ink">{item.label}</div>
                        <div className="text-[11px] text-muted-foreground">{item.description}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <Button
            type="button"
            variant="secondary"
            aria-label="? Hướng dẫn"
            title="Mở hướng dẫn sử dụng theo vai trò"
            className="h-9 shrink-0 whitespace-nowrap px-2.5 sm:px-3"
            onClick={() => {
              setOpenPopover(null);
              setGuideOpen(true);
            }}
          >
            <HelpCircle className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="hidden sm:inline">Hướng dẫn</span>
          </Button>

          <div className="relative">
            <IconButton
              label="Thông báo"
              aria-haspopup="dialog"
              aria-expanded={openPopover === "notice"}
              onClick={() => {
                const opening = openPopover !== "notice";
                setOpenPopover(opening ? "notice" : null);
                if (opening) {
                  void load();
                }
              }}
            >
              <Bell className="size-5" />
              {unread > 0 && (
                <span
                  data-testid="notification-unread-badge"
                  className="absolute right-0 top-0 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold leading-4 text-white"
                >
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </IconButton>
            {openPopover === "notice" && (
              <div
                data-testid="notification-popover"
                className="absolute right-0 top-11 z-50 w-80 sm:w-96 rounded-xl border bg-white p-2 shadow-xl"
              >
                <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-ink">Thông báo</span>
                    {unread > 0 && (
                      <Badge variant="info">{unread} chưa đọc</Badge>
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid="btn-mark-all-read"
                    disabled={unread === 0}
                    onClick={() => void readAll()}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-primary-tint disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <CheckCheck className="size-3.5" />
                    Đánh dấu đã đọc tất cả
                  </button>
                </div>

                {loading && items.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 px-3 py-6 text-xs text-muted-foreground">
                    <LoaderCircle className="size-4 animate-spin text-primary" />
                    <span>Đang tải thông báo...</span>
                  </div>
                ) : items.length === 0 ? (
                  <div
                    data-testid="notification-empty-state"
                    className="px-3 py-6 text-center"
                  >
                    <div className="text-xs font-medium text-ink">Chưa có thông báo mới.</div>
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      Cập nhật từ Data Pipeline, AI Studio và chia sẻ sẽ xuất hiện tại đây.
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 max-h-80 space-y-1 overflow-y-auto">
                    {items.slice(0, 20).map((n) => {
                      const formattedTime = formatNotificationTime(n.createdAt);
                      return (
                      <button
                        key={n.id}
                        type="button"
                        data-testid={`notification-item-${n.id}`}
                        onClick={() => {
                          if (n.unread) {
                            void markRead(n.id);
                          }
                          if (n.link) {
                            setOpenPopover(null);
                            nav(n.link);
                          }
                        }}
                        className={`flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted ${
                          n.unread ? "bg-primary-tint/25" : ""
                        }`}
                      >
                        <span
                          data-testid={n.unread ? "notification-unread-dot" : undefined}
                          className={`mt-1.5 size-2 shrink-0 rounded-full ${
                            n.unread ? "bg-primary" : "bg-transparent"
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-medium text-ink">
                              {formatNotificationText(n.title)}
                            </span>
                            {formattedTime && (
                              <span className="shrink-0 text-[10px] text-muted-foreground">
                                {formattedTime}
                              </span>
                            )}
                          </div>
                          {n.detail && (
                            <div className="mt-0.5 text-xs text-muted-foreground">
                              {formatNotificationText(n.detail)}
                            </div>
                          )}
                        </div>
                      </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              aria-label="Tài khoản"
              onClick={() => setOpenPopover((prev) => (prev === "profile" ? null : "profile"))}
              className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-muted"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-ink text-xs font-semibold text-white">
                {initials}
              </span>
              <ChevronDown className="size-3" />
            </button>
            {openPopover === "profile" && (
              <div className="absolute right-0 top-11 w-64 rounded-xl border bg-white p-2 shadow-lg">
                <div className="mb-1 rounded-lg bg-muted/50 px-3 py-2.5">
                  <div className="truncate text-sm font-semibold text-ink">
                    {name || "Người dùng DAVS"}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    {role && <Badge variant="info">{ROLE_LABELS[role]}</Badge>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    setGuideOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <HelpCircle className="size-4" />
                  Hướng dẫn nhanh
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    nav("/login");
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <ChevronDown className="size-4" />
                  Đổi tài khoản
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    const currentToken = useAuthStore.getState().accessToken;
                    void authApi.logout(currentToken).catch(() => undefined);
                    logout();
                    nav("/login");
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-primary hover:bg-primary-tint/60"
                >
                  <LogOut className="size-4" />
                  Đăng xuất
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {guideOpen && (
        <OnboardingGuideDrawer currentRole={role} onClose={() => setGuideOpen(false)} />
      )}
    </>
  );
}
