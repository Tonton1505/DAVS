import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { useAuthStore } from "../../../stores/auth.store";
import Sidebar from "../Sidebar";

describe("Sidebar role-based Tableau navigation (DIS-AUTH-01 & 5.1.4)", () => {
  beforeEach(() => {
    useAuthStore.getState().logout();
  });

  it("shows both Personal & Explore and Data & Admin groups cleanly for admin", () => {
    useAuthStore.getState().setSession({ accessToken: "test-token", role: "admin" });
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );

    expect(screen.getByText("Cá nhân & Khám phá")).toBeInTheDocument();
    expect(screen.getByText("Dữ liệu & Quản trị")).toBeInTheDocument();

    for (const label of [
      "Trang chủ",
      "Khám phá / Dự án",
      "Yêu thích",
      "Gần đây",
      "Chia sẻ với tôi",
      "Bộ sưu tập",
      "Nguồn dữ liệu",
      "Nhãn dữ liệu",
      "Người dùng",
      "Nhóm",
      "Thùng rác",
      "Cài đặt",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.queryByText("Khám phá")).not.toBeInTheDocument();
  });

  it("shows data and recycle bin items for creator while hiding user/group/settings admin items", () => {
    useAuthStore.getState().setSession({ accessToken: "test-token", role: "creator" });
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );

    expect(screen.getByText("Cá nhân & Khám phá")).toBeInTheDocument();
    expect(screen.getByText("Dữ liệu & Quản trị")).toBeInTheDocument();
    expect(screen.getByText("Khám phá / Dự án")).toBeInTheDocument();
    expect(screen.getByText("Nguồn dữ liệu")).toBeInTheDocument();
    expect(screen.getByText("Nhãn dữ liệu")).toBeInTheDocument();
    expect(screen.getByText("Thùng rác")).toBeInTheDocument();

    expect(screen.queryByText("Người dùng")).not.toBeInTheDocument();
    expect(screen.queryByText("Nhóm")).not.toBeInTheDocument();
    expect(screen.queryByText("Cài đặt")).not.toBeInTheDocument();
  });

  it("hides entire Data & Admin section and items for explorer", () => {
    useAuthStore.getState().setSession({ accessToken: "test-token", role: "explorer" });
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );

    expect(screen.getByText("Cá nhân & Khám phá")).toBeInTheDocument();
    expect(screen.getByText("Trang chủ")).toBeInTheDocument();
    expect(screen.getByText("Khám phá / Dự án")).toBeInTheDocument();
    expect(screen.getByText("Yêu thích")).toBeInTheDocument();
    expect(screen.getByText("Gần đây")).toBeInTheDocument();
    expect(screen.getByText("Chia sẻ với tôi")).toBeInTheDocument();
    expect(screen.getByText("Bộ sưu tập")).toBeInTheDocument();

    expect(screen.queryByText("Dữ liệu & Quản trị")).not.toBeInTheDocument();
    expect(screen.queryByText("Nguồn dữ liệu")).not.toBeInTheDocument();
    expect(screen.queryByText("Thùng rác")).not.toBeInTheDocument();
    expect(screen.queryByText("Người dùng")).not.toBeInTheDocument();
    expect(screen.queryByText("Khám phá")).not.toBeInTheDocument();
  });

  it("hides entire Data & Admin section and items for viewer", () => {
    useAuthStore.getState().setSession({ accessToken: "test-token", role: "viewer" });
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );

    expect(screen.getByText("Cá nhân & Khám phá")).toBeInTheDocument();
    expect(screen.getByText("Trang chủ")).toBeInTheDocument();
    expect(screen.getByText("Khám phá / Dự án")).toBeInTheDocument();
    expect(screen.getByText("Yêu thích")).toBeInTheDocument();
    expect(screen.getByText("Gần đây")).toBeInTheDocument();
    expect(screen.getByText("Chia sẻ với tôi")).toBeInTheDocument();
    expect(screen.getByText("Bộ sưu tập")).toBeInTheDocument();

    expect(screen.queryByText("Dữ liệu & Quản trị")).not.toBeInTheDocument();
    expect(screen.queryByText("Nguồn dữ liệu")).not.toBeInTheDocument();
    expect(screen.queryByText("Nhãn dữ liệu")).not.toBeInTheDocument();
    expect(screen.queryByText("Thùng rác")).not.toBeInTheDocument();
    expect(screen.queryByText("Người dùng")).not.toBeInTheDocument();
    expect(screen.queryByText("Cài đặt")).not.toBeInTheDocument();
  });
});
