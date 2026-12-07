import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import ActivateAccountPage from "../ActivateAccountPage";
import { authApi } from "../../../services/auth.service";

vi.mock("../../../services/auth.service", () => ({
  authApi: {
    activateInvite: vi.fn(),
  },
}));

describe("ActivateAccountPage (BUG-USR-02)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("validates password confirmation & terms before submitting and activates account with token", async () => {
    vi.mocked(authApi.activateInvite).mockResolvedValueOnce({
      id: "u-new-1",
      email: "viewer.e2e@davs.local",
      fullName: "Viewer E2E",
      siteRole: "VIEWER",
      status: "ACTIVE",
      termsAccepted: true,
      mustChangePassword: false,
    });

    render(
      <MemoryRouter initialEntries={["/activate?token=invite-token-xyz"]}>
        <Routes>
          <Route path="/activate" element={<ActivateAccountPage />} />
          <Route path="/login" element={<div>LOGIN_PAGE</div>} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Mật khẩu mới/i), {
      target: { value: "Secret@1234" },
    });
    fireEvent.change(screen.getByLabelText(/Xác nhận mật khẩu/i), {
      target: { value: "Mismatch@1234" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Kích hoạt tài khoản" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Mật khẩu xác nhận không khớp.");
    expect(authApi.activateInvite).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Xác nhận mật khẩu/i), {
      target: { value: "Secret@1234" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Kích hoạt tài khoản" }));

    await waitFor(() =>
      expect(authApi.activateInvite).toHaveBeenCalledWith({
        token: "invite-token-xyz",
        password: "Secret@1234",
        acceptTerms: true,
      }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent("viewer.e2e@davs.local");
    fireEvent.click(screen.getByRole("button", { name: "Đến trang đăng nhập" }));
    expect(await screen.findByText("LOGIN_PAGE")).toBeInTheDocument();
  });
});
