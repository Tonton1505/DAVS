import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import client from "../../../lib/axios/client";
import { useAuthStore } from "../../../stores/auth.store";
import { useNotificationStore } from "../../../stores/notification.store";
import Header from "../Header";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe("Header, Tableau New Menu & Onboarding Guide Drawer (5.1.4)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().setSession({ accessToken: "test-token", role: "admin" });
    useNotificationStore.setState({ items: [] });
  });

  it("mounts without calling deprecated /notifications endpoint and shows empty state", async () => {
    const getSpy = vi.spyOn(client, "get");

    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(getSpy).not.toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Thông báo" }));
    expect(screen.getByText("Chưa có thông báo mới.")).toBeInTheDocument();
  });

  it("opens + Tạo mới dropdown with all 6 Tableau options and navigates properly", () => {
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

  it("hides + Tạo mới button for viewer while keeping ? Hướng dẫn accessible", () => {
    useAuthStore.getState().setSession({ accessToken: "test-token", role: "viewer" });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
        <Routes>
          <Route path="/" element={<div>Home</div>} />
          <Route path="/favorites" element={<div>Favorites Shortcut Target</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByRole("button", { name: /Tạo mới/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Hướng dẫn/i }));
    expect(screen.getByRole("dialog", { name: /Hướng dẫn sử dụng DAVS/i })).toBeInTheDocument();
    expect(screen.getByText("Dimension là gì?")).toBeInTheDocument();
    expect(screen.getByText("Measure là gì?")).toBeInTheDocument();
    expect(screen.getByText("Sheet khác Dashboard ở đâu?")).toBeInTheDocument();
    expect(screen.getByText(/Cách bấm lọc chéo/i)).toBeInTheDocument();

    // Switch role tab inside drawer and click a shortcut
    fireEvent.click(screen.getByRole("button", { name: /creator/i }));
    expect(screen.getByRole("button", { name: /Tải lên Workbook/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /viewer/i }));
    fireEvent.click(screen.getByRole("button", { name: /Yêu thích/i }));
    expect(screen.getByText("Favorites Shortcut Target")).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: /Hướng dẫn sử dụng DAVS/i }),
    ).not.toBeInTheDocument();
  });
});
