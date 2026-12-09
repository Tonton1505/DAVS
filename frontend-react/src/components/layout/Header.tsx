import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Bell,
  BookmarkPlus,
  ChevronDown,
  Database,
  FolderPlus,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  Upload,
} from "lucide-react";
import { useNavigate } from "react-router";
import { ROLE_LABELS } from "../../common/constants/app-constants";
import type { Role } from "../../common/constants/types";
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

export default function Header() {
  const nav = useNavigate();
  const { role, name, logout } = useAuthStore();
  const { items, load, readAll } = useNotificationStore();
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
              onClick={() => {
                setOpenPopover((prev) => (prev === "notice" ? null : "notice"));
                readAll();
              }}
            >
              <Bell className="size-5" />
              {unread > 0 && (
                <span className="absolute right-0 top-0 flex size-4 items-center justify-center rounded-full bg-primary text-[9px] text-white">
                  {unread}
                </span>
              )}
            </IconButton>
            {openPopover === "notice" && (
              <div className="absolute right-0 top-11 w-80 rounded-xl border bg-white p-2 shadow-lg">
                <div className="px-3 py-2 font-semibold">Thông báo</div>
                {items.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                    Chưa có thông báo mới.
                  </div>
                ) : (
                  items.slice(0, 5).map((n) => (
                    <div key={n.id} className="rounded-lg px-3 py-2 hover:bg-muted">
                      <div className="text-sm font-medium">{n.title}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{n.detail}</div>
                    </div>
                  ))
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
