import { useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Compass,
  Database,
  FolderPlus,
  Hash,
  Layers,
  LayoutDashboard,
  Lock,
  MousePointerClick,
  Settings,
  Share2,
  Shield,
  Star,
  Tags,
  Trash2,
  Type,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useNavigate } from "react-router";
import type { Role } from "../../common/constants/types";
import { ROLE_LABELS } from "../../common/constants/app-constants";
import { roleCan, routeAccess } from "../../common/permission-config/role-permissions";
import { Badge, Button, cn } from "../ui";

interface OnboardingGuideDrawerProps {
  currentRole: Role | null;
  onClose: () => void;
}

interface RoleGuideDetail {
  role: Role;
  badgeVariant: "info" | "success" | "muted" | "danger";
  summary: string;
  workflow: string[];
  shortcuts: Array<{
    label: string;
    description: string;
    to: string;
    icon: typeof Compass;
  }>;
}

const ROLE_GUIDES: Record<Role, RoleGuideDetail> = {
  viewer: {
    role: "viewer",
    badgeVariant: "muted",
    summary:
      "Xem báo cáo trực quan, lọc dữ liệu tương tác theo quyền được cấp, lưu mục Yêu thích và xuất báo cáo PDF/Excel/PNG.",
    workflow: [
      "Mở Trang chủ hoặc Khám phá / Dự án để chọn Workbook hoặc Dashboard được cấp quyền.",
      "Bấm trực tiếp vào cột, đường hoặc miếng bánh trên biểu đồ để lọc chéo (Cross-filter) tức thì.",
      "Đánh dấu Yêu thích (★), xem lại trong Gần đây / Bộ sưu tập hoặc Tải xuống PDF/CSV/Excel.",
    ],
    shortcuts: [
      {
        label: "Khám phá / Dự án",
        description: "Tìm tất cả báo cáo được xem",
        to: "/projects",
        icon: Compass,
      },
      {
        label: "Yêu thích",
        description: "Dashboard & Dự án đã gắn sao",
        to: "/favorites",
        icon: Star,
      },
      {
        label: "Gần đây",
        description: "Báo cáo bạn vừa mở gần nhất",
        to: "/recents",
        icon: Layers,
      },
      {
        label: "Chia sẻ với tôi",
        description: "Nội dung được đồng nghiệp gửi",
        to: "/shared-with-me",
        icon: Share2,
      },
    ],
  },
  explorer: {
    role: "explorer",
    badgeVariant: "info",
    summary:
      "Ngoài quyền xem và lọc của Viewer, Explorer có thể tự phân tích Ad-hoc từ nguồn đã xuất bản, lưu Custom View và Save-As thành workbook riêng.",
    workflow: [
      "Vào Khám phá / Dự án hoặc tab Phân tích Ad-hoc (/explore) để khám phá trường dữ liệu thật.",
      "Áp dụng bộ lọc trên Dashboard, lưu lại thành Custom View cá nhân hoặc chia sẻ với đồng nghiệp.",
      "Gom các báo cáo hay dùng vào Bộ sưu tập cá nhân để theo dõi theo chủ đề.",
    ],
    shortcuts: [
      {
        label: "Khám phá / Dự án",
        description: "Duyệt cây dự án và workbook",
        to: "/projects",
        icon: Compass,
      },
      {
        label: "Phân tích Ad-hoc",
        description: "Tự phân tích nguồn dữ liệu",
        to: "/explore",
        icon: BarChart3,
      },
      {
        label: "Bộ sưu tập",
        description: "Sắp xếp báo cáo theo nhóm riêng",
        to: "/collections",
        icon: Layers,
      },
      {
        label: "Chia sẻ với tôi",
        description: "Xem báo cáo được chia sẻ",
        to: "/shared-with-me",
        icon: Share2,
      },
    ],
  },
  creator: {
    role: "creator",
    badgeVariant: "success",
    summary:
      "Toàn quyền xây dựng luồng BI chuẩn Tableau: Tải file Excel/CSV hoặc kết nối DB → Chuẩn bị & Mô hình hóa → Vẽ Sheet → Ghép Dashboard sống → Chia sẻ.",
    workflow: [
      "Bước 1: Tải lên Workbook (.xlsx/.csv/.twb) hoặc kết nối Nguồn dữ liệu từ nút + Tạo mới.",
      "Bước 2: Mở Tạo Sheet (/sheets/new/edit), chọn dữ liệu thật rồi kéo Dimension (xanh) & Measure (xanh lá) để vẽ biểu đồ.",
      "Bước 3: Mở Thiết kế Dashboard (/dashboards/new/design), kéo các Sheet vào lưới 12 cột và bật Use as Filter để lọc chéo.",
      "Bước 4: Chia sẻ, gắn nhãn hoặc khôi phục nội dung đã xóa trong Thùng rác.",
    ],
    shortcuts: [
      {
        label: "Tải lên Workbook",
        description: "Nhập nhanh file Excel/CSV/TWB",
        to: "/workbooks/upload",
        icon: Upload,
      },
      {
        label: "Kết nối nguồn dữ liệu",
        description: "PostgreSQL, Excel, CSV…",
        to: "/data-sources/new",
        icon: Database,
      },
      {
        label: "Tạo Sheet biểu đồ",
        description: "Kéo thả tạo 7 loại biểu đồ",
        to: "/sheets/new/edit",
        icon: BarChart3,
      },
      {
        label: "Thiết kế Dashboard",
        description: "Ghép lưới tiles & lọc chéo",
        to: "/dashboards/new/design",
        icon: LayoutDashboard,
      },
      {
        label: "Dự án mới",
        description: "Tạo thư mục lưu workbook",
        to: "/projects/new",
        icon: FolderPlus,
      },
      {
        label: "Nhãn dữ liệu",
        description: "Gắn chứng nhận & cảnh báo",
        to: "/labels",
        icon: Tags,
      },
    ],
  },
  admin: {
    role: "admin",
    badgeVariant: "danger",
    summary:
      "Toàn quyền sáng tạo của Creator cộng thêm quản trị hệ thống: quản lý Người dùng, Nhóm, phân quyền chi tiết, Thùng rác và Cài đặt toàn cục.",
    workflow: [
      "Kiểm tra giấy phép và hoạt động tại Trang chủ, quản trị tài khoản tại Người dùng & Nhóm.",
      "Tổ chức Dự án, thiết lập phân quyền (Permission Rules) & Row-Level Security cho từng nhóm xem.",
      "Theo dõi Nhãn chứng nhận dữ liệu, khôi phục dự án/workbook lỡ xóa trong Thùng rác và cấu hình bảo mật.",
    ],
    shortcuts: [
      {
        label: "Quản lý Người dùng",
        description: "Mời, cấp vai trò & giấy phép",
        to: "/admin/users",
        icon: Users,
      },
      {
        label: "Quản lý Nhóm",
        description: "Phân nhóm phòng ban & quyền",
        to: "/admin/groups",
        icon: Shield,
      },
      {
        label: "Thùng rác",
        description: "Khôi phục Dự án & Workbook đã xóa",
        to: "/recycle-bin",
        icon: Trash2,
      },
      {
        label: "Cài đặt hệ thống",
        description: "Lưu giữ, SSO, tên miền tin cậy",
        to: "/admin/settings",
        icon: Settings,
      },
      {
        label: "Tạo Sheet biểu đồ",
        description: "Mở trình vẽ biểu đồ Studio",
        to: "/sheets/new/edit",
        icon: BarChart3,
      },
      {
        label: "Thiết kế Dashboard",
        description: "Ghép Dashboard tương tác",
        to: "/dashboards/new/design",
        icon: LayoutDashboard,
      },
    ],
  },
};

const ROLE_ORDER: Role[] = ["admin", "creator", "explorer", "viewer"];

function canRoleAccessShortcut(role: Role | null, to: string): boolean {
  if (!role) return false;
  const pathname = to.split("?")[0];
  if (pathname === "/projects/new") {
    return roleCan(role, "UC05");
  }
  const matched = routeAccess.find(([re]) => re.test(pathname));
  if (!matched) return true;
  return roleCan(role, matched[1]);
}

function getRequiredRoleLabel(to: string): string {
  const pathname = to.split("?")[0];
  if (pathname.startsWith("/admin/")) {
    return "Cần quyền Admin";
  }
  if (pathname.startsWith("/explore")) {
    return "Cần quyền Explorer/Creator/Admin";
  }
  return "Cần quyền Creator/Admin";
}

export default function OnboardingGuideDrawer({
  currentRole,
  onClose,
}: OnboardingGuideDrawerProps) {
  const nav = useNavigate();
  const [selectedRole, setSelectedRole] = useState<Role>(currentRole ?? "viewer");

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const guide = ROLE_GUIDES[selectedRole];

  const handleShortcutClick = (to: string) => {
    if (!canRoleAccessShortcut(currentRole, to)) {
      return;
    }
    onClose();
    nav(to);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-ink/35 transition-opacity"
        aria-hidden="true"
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Hướng dẫn sử dụng DAVS"
        className="relative z-10 flex h-full w-full max-w-xl flex-col border-l bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b px-6 py-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary">
              <BookOpen className="size-5" />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-ink">Hướng dẫn nhanh DAVS</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Hiểu quy trình Tableau Cloud & thuật ngữ cốt lõi trong 30 giây.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng hướng dẫn"
            onClick={onClose}
            className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Role selector */}
          <section aria-label="Hướng dẫn theo vai trò">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                1. Hướng dẫn theo vai trò
              </div>
              {currentRole && (
                <span className="text-xs text-muted-foreground">
                  Vai trò hiện tại: <b className="text-ink">{ROLE_LABELS[currentRole]}</b>
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ROLE_ORDER.map((r) => {
                const active = selectedRole === r;
                return (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedRole(r)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                      active
                        ? "border-primary bg-primary-tint text-primary"
                        : "bg-white text-foreground hover:bg-muted",
                    )}
                  >
                    <div className="font-semibold capitalize">{r}</div>
                    <div className="mt-0.5 truncate text-[11px] opacity-80">{ROLE_LABELS[r]}</div>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 rounded-xl border bg-muted/35 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={guide.badgeVariant}>{ROLE_LABELS[guide.role]}</Badge>
                {currentRole === guide.role && <Badge variant="dark">Đang đăng nhập</Badge>}
              </div>
              <p className="mt-2 text-sm leading-relaxed text-foreground">{guide.summary}</p>
              <ul className="mt-3 space-y-1.5 text-xs text-muted-foreground">
                {guide.workflow.map((step, index) => (
                  <li key={step} className="flex items-start gap-2">
                    <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-ink text-[10px] font-semibold text-white">
                      {index + 1}
                    </span>
                    <span className="leading-relaxed text-foreground">{step}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Key concepts */}
          <section aria-label="Giải thích khái niệm cốt lõi">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              2. Khái niệm cần biết (dễ hiểu, không thuật ngữ khó)
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-blue-900">
                  <Type className="size-4" />
                  Dimension là gì?
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-blue-950/90">
                  Là <b>cột chữ, danh mục hoặc ngày tháng</b> (thẻ xanh dương), ví dụ:{" "}
                  <i>Country</i>, <i>Sản phẩm</i>, <i>Ngày hóa đơn</i> — dùng để chia nhóm hoặc tạo
                  trục phân loại.
                </p>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                  <Hash className="size-4" />
                  Measure là gì?
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-emerald-950/90">
                  Là <b>cột số liệu đo lường</b> (thẻ xanh lá), ví dụ: <i>Quantity</i>,{" "}
                  <i>Doanh số</i>, <i>Lợi nhuận</i> — dùng để tính tổng (SUM), trung bình (AVG) hoặc
                  đếm (COUNT).
                </p>
              </div>

              <div className="rounded-xl border bg-white p-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <LayoutDashboard className="size-4 text-primary" />
                  Sheet khác Dashboard ở đâu?
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  <b>Sheet</b> là <b>1 biểu đồ hoặc 1 bảng đơn lẻ</b>. Còn <b>Dashboard</b> ghép{" "}
                  <b>nhiều Sheet, thẻ KPI và bộ lọc chung</b> trên một lưới để nhìn toàn cảnh và
                  trình chiếu.
                </p>
              </div>

              <div className="rounded-xl border bg-white p-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <MousePointerClick className="size-4 text-primary" />
                  Cách bấm lọc chéo (Cross-filter)
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Trên Dashboard, bấm trực tiếp vào <b>một cột, đường hoặc miếng bánh</b>; các biểu
                  đồ khác tự lọc theo giá trị đó. Bấm lại hoặc chọn <b>Đặt lại</b> để hủy lọc.
                </p>
              </div>
            </div>
          </section>

          {/* Direct shortcuts (role-checked against currentRole to prevent 403 redirects) */}
          <section aria-label="Lối tắt mở thẳng màn hình">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              3. Lối tắt mở thẳng màn hình ({ROLE_LABELS[guide.role]})
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {guide.shortcuts.map((item) => {
                const allowed = canRoleAccessShortcut(currentRole, item.to);
                const requiredLabel = getRequiredRoleLabel(item.to);
                return (
                  <button
                    key={item.to}
                    type="button"
                    disabled={!allowed}
                    title={allowed ? item.label : requiredLabel}
                    onClick={() => handleShortcutClick(item.to)}
                    className={cn(
                      "group flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors",
                      allowed
                        ? "bg-white hover:border-primary hover:bg-primary-tint/40"
                        : "cursor-not-allowed bg-muted/40 opacity-65",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-ink",
                          allowed && "group-hover:bg-white group-hover:text-primary",
                        )}
                      >
                        <item.icon className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-ink">{item.label}</div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {allowed ? item.description : requiredLabel}
                        </div>
                      </div>
                    </div>
                    {allowed ? (
                      <ArrowRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
                    ) : (
                      <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <div className="flex items-center justify-between border-t bg-muted/30 px-6 py-3">
          <span className="text-xs text-muted-foreground">
            Mẹo: Nhấn <kbd className="rounded border bg-white px-1.5 py-0.5 text-[11px]">Esc</kbd>{" "}
            để đóng nhanh bảng hướng dẫn.
          </span>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </aside>
    </div>
  );
}
