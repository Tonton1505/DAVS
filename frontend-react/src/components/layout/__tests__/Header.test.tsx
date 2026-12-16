import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import client from "../../../lib/axios/client";
import { useAuthStore } from "../../../stores/auth.store";
import { useNotificationStore } from "../../../stores/notification.store";
import Header from "../Header";

const originalNotificationLoad = useNotificationStore.getState().load;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe("Header, Tableau New Menu & Onboarding Guide Drawer (5.1.4)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().setSession({
      accessToken: "test-token",
      role: "admin",
      name: "Nguyễn Nhật Nam",
    });
    useNotificationStore.setState({
      items: [],
      load: vi.fn().mockResolvedValue(undefined),
    });
  });

  it("fetches /v1/notifications on mount and shows clean empty state when no notifications exist", async () => {
    useNotificationStore.setState({ items: [], loading: false, load: originalNotificationLoad });
    const getSpy = vi.spyOn(client, "get").mockResolvedValueOnce({ data: [] } as never);

    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith("/v1/notifications");
    });

    getSpy.mockResolvedValueOnce({ data: [] } as never);
    fireEvent.click(screen.getByRole("button", { name: "Thông báo" }));
    expect(await screen.findByText("Chưa có thông báo mới.")).toBeInTheDocument();
  });

  it("renders dynamic initials from user name, omits dead VI|EN & fake Profile button, and opens + Tạo mới", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
        <Routes>
          <Route path="/" element={<div>Home View</div>} />
          <Route path="/sheets/new/edit" element={<div>Sheet Builder Target</div>} />
          <Route path="/collections" element={<div>Collections Target</div>} />
        </Routes>
      </MemoryRouter>,
    );

    // NN-GD1-03: no dead VI | EN toggle, dynamic initials from useAuthStore().name
    expect(screen.queryByRole("button", { name: /VI\s*\|\s*EN/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tài khoản" })).toHaveTextContent("NN");

    fireEvent.click(screen.getByRole("button", { name: "Tài khoản" }));
    expect(screen.getByText("Nguyễn Nhật Nam")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Hồ sơ$/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Tạo mới/i }));

    for (const label of [
      "Dự án mới",
      "Workbook mới (Tạo Sheet)",
      "Tải lên Workbook",
      "Kết nối nguồn dữ liệu",
      "Thiết kế Dashboard",
      "Bộ sưu tập mới",
    ]) {
      expect(
        screen.getByRole("menuitem", { name: new RegExp(escapeRegExp(label), "i") }),
      ).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("menuitem", { name: /Workbook mới \(Tạo Sheet\)/i }));
    expect(screen.getByText("Sheet Builder Target")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Tạo mới/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Bộ sưu tập mới/i }));
    expect(screen.getByText("Collections Target")).toBeInTheDocument();
  });

  it("blocks unauthorized shortcuts in ? Hướng dẫn Drawer for viewer to avoid 403 redirects (NN-GD1-02)", () => {
    useAuthStore.getState().setSession({
      accessToken: "test-token",
      role: "viewer",
      name: "Trần Minh Quân",
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
        <Routes>
          <Route path="/" element={<div>Home</div>} />
          <Route path="/favorites" element={<div>Favorites Shortcut Target</div>} />
          <Route path="/sheets/new/edit" element={<div>Forbidden Sheet Route</div>} />
          <Route path="/admin/users" element={<div>Forbidden Admin Users Route</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByRole("button", { name: /Tạo mới/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tài khoản" })).toHaveTextContent("TQ");

    fireEvent.click(screen.getByRole("button", { name: /Hướng dẫn/i }));
    expect(screen.getByRole("dialog", { name: /Hướng dẫn sử dụng DAVS/i })).toBeInTheDocument();
    expect(screen.getByText("Dimension là gì?")).toBeInTheDocument();
    expect(screen.getByText("Measure là gì?")).toBeInTheDocument();
    expect(screen.getByText("Sheet khác Dashboard ở đâu?")).toBeInTheDocument();
    expect(screen.getByText(/Cách bấm lọc chéo/i)).toBeInTheDocument();

    // Creator shortcuts must be disabled with clear role requirement note for viewer
    fireEvent.click(screen.getByRole("button", { name: /^creator\b/i }));
    const uploadShortcut = screen.getByRole("button", { name: /Tải lên Workbook/i });
    const sheetShortcut = screen.getByRole("button", { name: /Tạo Sheet biểu đồ/i });
    expect(uploadShortcut).toBeDisabled();
    expect(sheetShortcut).toBeDisabled();
    expect(sheetShortcut).toHaveTextContent("Cần quyền Creator/Admin");
    fireEvent.click(sheetShortcut);
    expect(screen.queryByText("Forbidden Sheet Route")).not.toBeInTheDocument();

    // Admin shortcuts must also be disabled with "Cần quyền Admin"
    fireEvent.click(screen.getByRole("button", { name: /^admin\b/i }));
    const adminUsersShortcut = screen.getByRole("button", { name: /Quản lý Người dùng/i });
    expect(adminUsersShortcut).toBeDisabled();
    expect(adminUsersShortcut).toHaveTextContent("Cần quyền Admin");
    fireEvent.click(adminUsersShortcut);
    expect(screen.queryByText("Forbidden Admin Users Route")).not.toBeInTheDocument();

    // Viewer shortcuts stay enabled and navigate properly
    fireEvent.click(screen.getByRole("button", { name: /^viewer\b/i }));
    const favShortcut = screen.getByRole("button", { name: /Yêu thích/i });
    expect(favShortcut).not.toBeDisabled();
    fireEvent.click(favShortcut);
    expect(screen.getByText("Favorites Shortcut Target")).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: /Hướng dẫn sử dụng DAVS/i }),
    ).not.toBeInTheDocument();
  });
});
