import { Suspense } from "react";
import { Outlet, useLocation } from "react-router";
import Header from "./Header";
import Sidebar from "./Sidebar";
import ToastViewport from "../ui/Toast";
import { useUIStore } from "../../stores/ui.store";

export default function MainLayout() {
  const collapsed = useUIStore((s) => s.sidebarCollapsed);
  const { pathname } = useLocation();
  const isFullBleedStudio =
    /^\/sheets\/[^/]+\/edit\/?$/.test(pathname) ||
    /^\/dashboards\/[^/]+\/design\/?$/.test(pathname);

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <Sidebar />
      <div className="flex min-h-screen pt-14">
        {/* In-flow desktop spacer matching the fixed Sidebar so content can never slide underneath it */}
        <div
          aria-hidden="true"
          className={`hidden shrink-0 transition-all lg:block ${collapsed ? "w-16" : "w-[232px]"}`}
        />
        <main className="min-w-0 flex-1 overflow-x-clip">
          <div
            className={
              isFullBleedStudio ? "w-full min-w-0" : "mx-auto max-w-[1328px] p-4 sm:p-6"
            }
          >
            <Suspense
              fallback={
                <div
                  className="flex min-h-[45vh] items-center justify-center text-sm text-muted-foreground"
                  role="status"
                >
                  Đang tải trang…
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
      <ToastViewport />
    </div>
  );
}
