import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { AxiosError, AxiosHeaders } from "axios";
import GroupsPage from "../GroupsPage";
import AddUsersPage from "../AddUsersPage";
import { groupService } from "../../../services/group.service";
import { userService } from "../../../services/user.service";

vi.mock("../../../services/group.service", () => ({
  groupService: {
    list: vi.fn(),
    getDetail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    addMembers: vi.fn(),
    removeMember: vi.fn(),
  },
}));

vi.mock("../../../services/user.service", () => ({
  userService: {
    searchUsers: vi.fn(),
    listLicenses: vi.fn(),
    createUsers: vi.fn(),
    importUsers: vi.fn(),
    getImportStatus: vi.fn(),
    downloadImportErrors: vi.fn(),
    downloadTemplate: vi.fn(),
  },
}));

describe("Frontend Bug Reproduction (BUG-GRP-01, BUG-USR-02)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("BUG-GRP-01: displays Vietnamese ERR-GRP-01 message instead of raw English Axios 409 error when creating duplicate group", async () => {
    vi.mocked(groupService.list).mockResolvedValue([
      {
        id: "00000000-0000-0000-0000-000000000010",
        name: "All Users",
        description: "System default group",
        minRole: null,
        isSystem: true,
        memberCount: 2,
        createdAt: "2026-10-01T08:00:00Z",
        updatedAt: "2026-10-01T08:00:00Z",
      },
    ]);
    vi.mocked(userService.searchUsers).mockResolvedValue({
      content: [],
      page: 0,
      size: 20,
      totalElements: 0,
    });

    const duplicateGroupError = new AxiosError(
      "Request failed with status code 409",
      "ERR_BAD_REQUEST",
      undefined,
      undefined,
      {
        status: 409,
        statusText: "Conflict",
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: {
          code: "ERR-GRP-01",
          message: "Tên nhóm là bắt buộc và không được trùng với nhóm khác.",
          fieldErrors: [],
          traceId: "trace-bug-grp-01",
        },
      },
    );
    vi.mocked(groupService.create).mockRejectedValueOnce(duplicateGroupError);

    render(
      <MemoryRouter>
        <GroupsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(groupService.list).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /Thêm nhóm/i }));
    fireEvent.change(await screen.findByLabelText("Tên nhóm"), {
      target: { value: "all users" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tạo nhóm" }));

    await waitFor(() => expect(groupService.create).toHaveBeenCalledTimes(1));

    await waitFor(() => {
      const alertsText = screen
        .getAllByRole("alert")
        .map((el) => el.textContent ?? "")
        .join(" | ");
      expect(alertsText).toContain(
        "Tên nhóm là bắt buộc và không được trùng với nhóm khác.",
      );
      expect(alertsText).not.toContain("Request failed with status code 409");
    });
  });

  it("BUG-USR-02: displays fallback activation link or temporary password control when created user is UNINVITED", async () => {
    vi.mocked(userService.listLicenses).mockResolvedValue([
      { role: "VIEWER", total: 200, used: 1, available: 199 },
      { role: "EXPLORER", total: 30, used: 0, available: 30 },
      { role: "CREATOR", total: 10, used: 0, available: 10 },
      { role: "SITE_ADMIN", total: 5, used: 1, available: 4 },
    ]);
    vi.mocked(userService.createUsers).mockResolvedValueOnce({
      createdCount: 1,
      skippedCount: 0,
      uninvitedCount: 1,
      created: [
        {
          id: "u-new-1",
          email: "viewer.e2e@davs.local",
          status: "UNINVITED",
        },
      ],
      skipped: [],
    });

    render(
      <MemoryRouter>
        <AddUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(userService.listLicenses).toHaveBeenCalled());

    fireEvent.change(screen.getByRole("textbox", { name: /Tên tài khoản/i }), {
      target: { value: "viewer.e2e@davs.local" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Thêm người dùng" }));

    expect(await screen.findByText(/1 chưa gửi được thư mời/i)).toBeInTheDocument();
    expect(
      screen.getByText(/liên kết kích hoạt|mật khẩu tạm|sao chép.*kích hoạt|đặt mật khẩu/i),
    ).toBeInTheDocument();
  });
});
