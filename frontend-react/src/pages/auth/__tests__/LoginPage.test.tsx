import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import LoginPage from "../LoginPage";
import { useAuthStore } from "../../../stores/auth.store";
import { authApi } from "../../../services/auth.service";

const mockNavigate = vi.fn();

vi.mock("react-router", async () => {
  const actual = await vi.importActual<typeof import("react-router")>("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../../../services/auth.service", async () => {
  const actual = await vi.importActual<typeof import("../../../services/auth.service")>(
    "../../../services/auth.service",
  );
  return {
    ...actual,
    authApi: {
      login: vi.fn(),
      acceptTerms: vi.fn(),
      refresh: vi.fn(),
      logout: vi.fn(),
      me: vi.fn(),
      getSsoConfig: vi.fn(),
      getOidcAuthorizeUrl: vi.fn(),
      oidcCallback: vi.fn(),
      verifyMfa: vi.fn(),
    },
  };
});

describe("LoginPage (UC01)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().logout();
  });

  it("validates email and password length before calling API", () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: "invalid-email" } });
    fireEvent.change(screen.getByLabelText(/^Mật khẩu/i), { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    expect(screen.getByRole("alert")).toHaveTextContent(/Email không đúng định dạng/i);
    expect(authApi.login).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: "user@davs.local" } });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    expect(screen.getByRole("alert")).toHaveTextContent(/8 đến 64 ký tự/i);
    expect(authApi.login).not.toHaveBeenCalled();
  });

  it("logs in active user, stores session, and navigates home", async () => {
    vi.mocked(authApi.login).mockResolvedValue({
      accessToken: "jwt-token-123",
      expiresInSeconds: 900,
      requiresTermsAcceptance: false,
      mustChangePassword: false,
      user: {
        id: "u1",
        email: "creator@davs.local",
        fullName: "Creator User",
        siteRole: "CREATOR",
        status: "ACTIVE",
        termsAccepted: true,
        mustChangePassword: false,
      },
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: "creator@davs.local" } });
    fireEvent.change(screen.getByLabelText(/^Mật khẩu/i), { target: { value: "StrongPass!123" } });
    fireEvent.click(screen.getByLabelText("Ghi nhớ đăng nhập"));
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    await waitFor(() => {
      expect(authApi.login).toHaveBeenCalledWith({
        email: "creator@davs.local",
        password: "StrongPass!123",
        rememberMe: true,
      });
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/");
    });
    expect(useAuthStore.getState().role).toBe("creator");
    expect(useAuthStore.getState().accessToken).toBe("jwt-token-123");
  });

  it("shows terms dialog on first login and activates account on accept", async () => {
    vi.mocked(authApi.login).mockResolvedValue({
      accessToken: "pending-jwt",
      expiresInSeconds: 900,
      requiresTermsAcceptance: true,
      mustChangePassword: false,
      user: {
        id: "u2",
        email: "pending@davs.local",
        fullName: "Pending User",
        siteRole: "EXPLORER",
        status: "PENDING",
        termsAccepted: false,
        mustChangePassword: false,
      },
    });
    vi.mocked(authApi.acceptTerms).mockResolvedValue({
      id: "u2",
      email: "pending@davs.local",
      fullName: "Pending User",
      siteRole: "EXPLORER",
      status: "ACTIVE",
      termsAccepted: true,
      mustChangePassword: false,
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: "pending@davs.local" } });
    fireEvent.change(screen.getByLabelText(/^Mật khẩu/i), { target: { value: "StrongPass!123" } });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    await screen.findByRole("dialog");
    const activateBtn = screen.getByRole("button", { name: "Kích hoạt tài khoản" });
    expect(activateBtn).toBeDisabled();

    fireEvent.click(screen.getByLabelText(/Tôi đã đọc và đồng ý điều khoản/i));
    expect(activateBtn).toBeEnabled();
    fireEvent.click(activateBtn);

    await waitFor(() => {
      expect(authApi.acceptTerms).toHaveBeenCalledWith(true);
      expect(mockNavigate).toHaveBeenCalledWith("/");
    });
    expect(useAuthStore.getState().role).toBe("explorer");
  });

  it("shows ERR-AUTH-01 message when login fails", async () => {
    vi.mocked(authApi.login).mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 401,
        data: {
          code: "ERR-AUTH-01",
          message: "Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.",
        },
      },
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: "user@davs.local" } });
    fireEvent.change(screen.getByLabelText(/^Mật khẩu/i), { target: { value: "WrongPass123" } });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.",
      );
    });
  });

  it("prompts for 6-digit TOTP code when mfaRequired is true and completes login", async () => {
    vi.mocked(authApi.login).mockResolvedValue({
      accessToken: null,
      expiresInSeconds: 0,
      requiresTermsAcceptance: false,
      mustChangePassword: false,
      mfaRequired: true,
      mfaToken: "mfa-challenge-token",
      user: {
        id: "u3",
        email: "mfa@davs.local",
        fullName: "MFA User",
        siteRole: "EXPLORER",
        status: "ACTIVE",
        termsAccepted: true,
        mustChangePassword: false,
      },
    });
    vi.mocked(authApi.verifyMfa).mockResolvedValue({
      accessToken: "final-jwt-after-mfa",
      expiresInSeconds: 900,
      requiresTermsAcceptance: false,
      mustChangePassword: false,
      user: {
        id: "u3",
        email: "mfa@davs.local",
        fullName: "MFA User",
        siteRole: "EXPLORER",
        status: "ACTIVE",
        termsAccepted: true,
        mustChangePassword: false,
      },
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: "mfa@davs.local" } });
    fireEvent.change(screen.getByLabelText(/^Mật khẩu/i), { target: { value: "StrongPass!123" } });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    expect(await screen.findByText(/Xác thực hai lớp \(MFA\)/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Mã xác thực/i), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận" }));

    await waitFor(() => {
      expect(authApi.verifyMfa).toHaveBeenCalledWith("mfa-challenge-token", "123456");
      expect(mockNavigate).toHaveBeenCalledWith("/");
    });
    expect(useAuthStore.getState().accessToken).toBe("final-jwt-after-mfa");
  });

  it("renders 'Quên mật khẩu?' link on login form and handles forgot password modal", async () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    const forgotLink = screen.getByRole("link", { name: "Quên mật khẩu?" });
    expect(forgotLink).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Email/i), {
      target: { value: "invalid-email" },
    });
    fireEvent.click(forgotLink);

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText(/Email khôi phục/i)).toHaveValue("invalid-email");

    fireEvent.click(screen.getByRole("button", { name: "Gửi yêu cầu" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Email không đúng định dạng/i);

    fireEvent.change(screen.getByLabelText(/Email khôi phục/i), {
      target: { value: "an.nguyen@congty.vn" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Gửi yêu cầu" }));

    expect(await screen.findByText(/Yêu cầu đặt lại mật khẩu cho/i)).toBeInTheDocument();
    expect(screen.getByText("an.nguyen@congty.vn")).toBeInTheDocument();
  });

  it("supports 1-click Demo Creator and Demo Viewer (RLS) logins", async () => {
    vi.mocked(authApi.login).mockResolvedValue({
      accessToken: "demo-viewer-jwt",
      expiresInSeconds: 900,
      requiresTermsAcceptance: false,
      mustChangePassword: false,
      user: {
        id: "u-viewer",
        email: "viewer@davs.local",
        fullName: "Demo Viewer",
        siteRole: "VIEWER",
        status: "ACTIVE",
        termsAccepted: true,
        mustChangePassword: false,
      },
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("button", { name: "Demo Creator" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Demo Viewer (RLS)" }));

    await waitFor(() => {
      expect(authApi.login).toHaveBeenCalledWith(
        expect.objectContaining({
          email: "viewer@davs.local",
          rememberMe: false,
        }),
      );
      expect(mockNavigate).toHaveBeenCalledWith("/");
    });
    expect(useAuthStore.getState().role).toBe("viewer");
  });
});
