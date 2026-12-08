import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { NavLink } from "react-router";
import { MENU_GROUPS } from "../../common/permission-config/menu-config";
import { ROLE_LABELS } from "../../common/constants/app-constants";
import { useAuthStore } from "../../stores/auth.store";
import { useUIStore } from "../../stores/ui.store";
import { IconButton, cn } from "../ui";

export default function Sidebar() {
  const role = useAuthStore((s) => s.role),
    { sidebarCollapsed, mobileMenuOpen, toggleSidebar, closeMobileMenu } = useUIStore();
  if (!role) return null;

  const visibleGroups = MENU_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((m) => m.roles.includes(role)),
  })).filter((group) => group.items.length > 0);

  const renderNavigation = (collapsed: boolean, closeOnSelect = false) => (
    <nav aria-label="Điều hướng chính" className="flex-1 space-y-4 overflow-y-auto p-3">
      {visibleGroups.map((group) => (
        <div key={group.key} className="space-y-1">
          {!collapsed && (
            <div className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {group.title}
            </div>
          )}
          {group.items.map((m) => (
            <NavLink
              key={m.to}
              to={m.to}
              end={m.to === "/"}
              title={m.label}
              aria-label={collapsed ? m.label : undefined}
              onClick={closeOnSelect ? closeMobileMenu : undefined}
              className={({ isActive }) =>
                cn(
                  "relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-muted",
                  collapsed && "justify-center px-0",
                  isActive &&
                    "bg-primary-tint text-primary before:absolute before:-left-3 before:h-6 before:w-[3px] before:bg-primary",
                )
              }
            >
              <m.icon className="size-[18px] shrink-0" />
              {!collapsed && <span className="truncate">{m.label}</span>}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <>
      <aside
        className={cn(
          "fixed bottom-0 left-0 top-14 z-30 hidden border-r bg-white transition-all lg:flex lg:flex-col",
          sidebarCollapsed ? "w-16" : "w-[232px]",
        )}
      >
        {renderNavigation(sidebarCollapsed)}
        <div className="border-t p-3">
          <div
            className={cn(
              "flex items-center rounded-lg bg-muted p-2",
              sidebarCollapsed ? "justify-center" : "justify-between",
            )}
          >
            <div className={sidebarCollapsed ? "hidden" : ""}>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Vai trò hiện tại
              </div>
              <div className="mt-0.5 text-xs font-semibold">{ROLE_LABELS[role]}</div>
            </div>
            <IconButton label="Thu gọn thanh bên" onClick={toggleSidebar}>
              {sidebarCollapsed ? (
                <ChevronRight className="size-4" />
              ) : (
                <ChevronLeft className="size-4" />
              )}
            </IconButton>
          </div>
        </div>
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-ink/35" aria-hidden="true" onClick={closeMobileMenu} />
          <aside className="relative z-10 flex h-full w-64 flex-col border-r bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b px-4">
              <div className="flex items-center gap-2 font-bold text-ink">
                <span className="size-2.5 bg-primary" />
                <span>DAVS Menu</span>
              </div>
              <IconButton label="Đóng menu" onClick={closeMobileMenu}>
                <X className="size-4" />
              </IconButton>
            </div>
            {renderNavigation(false, true)}
            <div className="border-t p-3 text-xs text-muted-foreground">
              Vai trò: <b className="text-ink">{ROLE_LABELS[role]}</b>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
