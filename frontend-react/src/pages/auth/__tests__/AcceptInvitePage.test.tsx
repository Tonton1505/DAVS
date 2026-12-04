import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import AcceptInvitePage from "../AcceptInvitePage";
import { authApi } from "../../../services/auth.service";

vi.mock("../../../services/auth.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/auth.service")>();
  return {
    ...actual,
    authApi: {
      ...actual.authApi,
      acceptInvite: vi.fn(),
    },
  };
});

describe("AcceptInvitePage (BUG-USR-02)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("activates UNINVITED account via token and shows Vietnamese error on expired/used token", async () => {
    vi.mocked(authApi.acceptInvite).mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        status: 400,
        data: {
          code: "ERR-AUTH-06",
          message: "Liên kết kích hoạt không hợp lệ, đã được sử dụng hoặc đã hết hạn.",
        },
      },
    });

    render(
      <MemoryRouter initialEntries={["/accept-invite?token=used-or-expired-token"]}>
        <AcceptInvitePage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Mật khẩu mới/i), {
      target: { value: "StrongPass@2026" },
    });
    fireEvent.change(screen.getByLabelText(/Xác nhận mật khẩu/i), {
      target: { value: "StrongPass@2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Hoàn tất kích hoạt" }));

    await waitFor(() => {
      expect(authApi.acceptInvite).toHaveBeenCalledWith("used-or-expired-token", "StrongPass@2026");
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Liên kết kích hoạt không hợp lệ, đã được sử dụng hoặc đã hết hạn.",
    );
  });
});
