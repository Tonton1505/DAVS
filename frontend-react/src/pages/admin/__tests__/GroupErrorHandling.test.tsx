import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { AxiosError, AxiosHeaders } from "axios";
import GroupsPage from "../GroupsPage";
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
  },
}));

const BASE_GROUPS = [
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
  {
    id: "g-sales",
    name: "Phòng Kinh doanh",
    description: "Nhóm bán hàng",
    minRole: "EXPLORER" as const,
    isSystem: false,
    memberCount: 1,
    createdAt: "2026-10-01T08:00:00Z",
    updatedAt: "2026-10-01T08:00:00Z",
  },
];

describe("GroupErrorHandling (BUG-GRP-01)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(groupService.list).mockResolvedValue(BASE_GROUPS);
    vi.mocked(userService.searchUsers).mockResolvedValue({
      content: [
        {
          id: "u-viewer",
          email: "viewer@davs.local",
          fullName: "Phạm Thị Dung",
          siteRole: "VIEWER",
          authMethod: "LOCAL",
          status: "ACTIVE",
          groups: [],
          lastLoginAt: null,
          ownedResourcesCount: 0,
          createdAt: "2026-10-01T08:00:00Z",
        },
      ],
      page: 0,
      size: 20,
      totalElements: 1,
    });
  });

  it("shows Vietnamese ERR-GRP-01 message when creating a duplicate group returns Axios 409", async () => {
    vi.mocked(groupService.create).mockRejectedValueOnce(
      new AxiosError("Request failed with status code 409", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 409,
        statusText: "Conflict",
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: {
          code: "ERR-GRP-01",
          message: "Tên nhóm là bắt buộc và không được trùng với nhóm khác.",
        },
      }),
    );

    render(
      <MemoryRouter>
        <GroupsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(groupService.list).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /Thêm nhóm/i }));
    fireEvent.change(await screen.findByLabelText("Tên nhóm"), { target: { value: "all users" } });
    fireEvent.click(screen.getByRole("button", { name: "Tạo nhóm" }));

    await waitFor(() => expect(groupService.create).toHaveBeenCalled());
    await waitFor(() => {
      const alertsText = screen
        .getAllByRole("alert")
        .map((el) => el.textContent ?? "")
        .join(" | ");
      expect(alertsText).toContain("Tên nhóm là bắt buộc và không được trùng với nhóm khác.");
      expect(alertsText).not.toContain("Request failed with status code 409");
    });
  });

  it("falls back to Vietnamese duplicate-group message when Axios 409 lacks response.data", async () => {
    vi.mocked(groupService.getDetail).mockResolvedValueOnce({
      ...BASE_GROUPS[1],
      members: [],
    });
    vi.mocked(groupService.update).mockRejectedValueOnce(
      new AxiosError("Request failed with status code 409", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 409,
        statusText: "Conflict",
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: "",
      }),
    );

    render(
      <MemoryRouter>
        <GroupsPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByLabelText("Sửa Phòng Kinh doanh"));
    fireEvent.change(await screen.findByLabelText("Tên nhóm"), { target: { value: "All Users" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));

    await waitFor(() => expect(groupService.update).toHaveBeenCalled());
    await waitFor(() => {
      const alertsText = screen
        .getAllByRole("alert")
        .map((el) => el.textContent ?? "")
        .join(" | ");
      expect(alertsText).toContain("Tên nhóm là bắt buộc và không được trùng với nhóm khác.");
      expect(alertsText).not.toContain("Request failed with status code 409");
    });
  });

  it("shows Vietnamese ERR-USR-04 message in GroupsPage when adding a member fails with Axios 422", async () => {
    vi.mocked(groupService.getDetail).mockResolvedValueOnce({
      ...BASE_GROUPS[1],
      members: [],
    });
    vi.mocked(groupService.addMembers).mockRejectedValueOnce(
      new AxiosError("Request failed with status code 422", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 422,
        statusText: "Unprocessable Entity",
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: {
          code: "ERR-USR-04",
          message: 'Số giấy phép vai trò "EXPLORER" đã hết. Không thể thêm hoặc nâng vai trò.',
        },
      }),
    );

    render(
      <MemoryRouter>
        <GroupsPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByLabelText("Thành viên Phòng Kinh doanh"));
    const addButtons = await screen.findAllByRole("button", { name: "Thêm" });
    fireEvent.click(addButtons[0]);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      'Số giấy phép vai trò "EXPLORER" đã hết. Không thể thêm hoặc nâng vai trò.',
    );
    expect(alert).not.toHaveTextContent("Request failed with status code 422");
  });
});
