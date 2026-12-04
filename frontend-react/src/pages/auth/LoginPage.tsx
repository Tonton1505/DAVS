import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import { Button, Card, Input, Label } from "../../components/ui";
import { useAuthStore } from "../../stores/auth.store";
import { MESSAGES } from "../../common/constants/messages";
import { extractApiError } from "../../lib/axios/client";
import {
  authApi,
  mapSiteRoleToUiRole,
  type AuthTokenResponse,
  type SsoConfigResponse,
} from "../../services/auth.service";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const setSession = useAuthStore((s) => s.setSession);
  const setTokens = useAuthStore((s) => s.setTokens);
  const clearSession = useAuthStore((s) => s.logout);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingActivation, setPendingActivation] = useState<AuthTokenResponse | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [pendingPasswordChange, setPendingPasswordChange] = useState<AuthTokenResponse | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [pendingMfaToken, setPendingMfaToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [ssoConfig, setSsoConfig] = useState<SsoConfigResponse | null>(null);

  const finishLogin = (authResponse: AuthTokenResponse) => {
    const uiRole = mapSiteRoleToUiRole(authResponse.user.siteRole);
    setSession({
      accessToken: authResponse.accessToken ?? "",
      role: uiRole,
      name: authResponse.user.fullName || authResponse.user.email,
    });
    const redirectTo = params.get("redirect") || "/";
    nav(redirectTo.startsWith("/") ? redirectTo : "/");
  };

  const handleAuthResponse = (response: AuthTokenResponse) => {
    if (response.mfaRequired && response.mfaToken) {
      setPendingMfaToken(response.mfaToken);
      setMfaCode("");
      return;
    }
    if (response.requiresTermsAcceptance && response.accessToken) {
      setTokens(response.accessToken);
      setAccepted(false);
      setPendingActivation(response);
      return;
    }
    if (response.mustChangePassword && response.accessToken) {
      setTokens(response.accessToken);
      setNewPassword("");
      setConfirmNewPassword("");
      setPendingPasswordChange(response);
      return;
    }
    finishLogin(response);
  };

  useEffect(() => {
    let mounted = true;
    Promise.resolve(authApi.getSsoConfig?.())
      .then((cfg) => {
        if (mounted && cfg) setSsoConfig(cfg);
      })
      .catch(() => {
        // Ignore if SSO config endpoint is unavailable in isolated unit tests
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const code = params.get("code");
    const state = params.get("state");
    if (!code || !state) return;

    let cancelled = false;
    Promise.resolve()
      .then(() => {
        if (!cancelled) {
          setLoading(true);
          setError("");
        }
        return authApi.oidcCallback({ code, state });
      })
      .then((response) => {
        if (!cancelled) {
          if (response.mfaRequired && response.mfaToken) {
            setPendingMfaToken(response.mfaToken);
            setMfaCode("");
          } else if (response.requiresTermsAcceptance && response.accessToken) {
            setTokens(response.accessToken);
            setAccepted(false);
            setPendingActivation(response);
          } else {
            const uiRole = mapSiteRoleToUiRole(response.user.siteRole);
            setSession({
              accessToken: response.accessToken ?? "",
              role: uiRole,
              name: response.user.fullName || response.user.email,
            });
            const redirectTo = params.get("redirect") || "/";
            nav(redirectTo.startsWith("/") ? redirectTo : "/");
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const apiError = extractApiError(err);
          setError(apiError?.message || "Đăng nhập SSO thất bại.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [nav, params, setSession, setTokens]);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    setError("");
    const trimmedEmail = email.trim();

    if (!EMAIL_REGEX.test(trimmedEmail) || trimmedEmail.length > 254) {
      setError("Email không đúng định dạng (tối đa 254 ký tự).");
      return;
    }
    if (password.length < 8 || password.length > 64) {
      setError("Mật khẩu phải từ 8 đến 64 ký tự.");
      return;
    }

    setLoading(true);
    try {
      const response = await authApi.login({
        email: trimmedEmail,
        password,
        rememberMe,
      });

      handleAuthResponse(response);
    } catch (err) {
      const apiError = extractApiError(err);
      if (apiError?.message) {
        setError(apiError.message);
      } else {
        setError(MESSAGES.authInvalid);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptTerms = async () => {
    if (!pendingActivation) return;
    setError("");
    setLoading(true);
    try {
      const updatedUser = await authApi.acceptTerms(accepted);
      const nextResponse = {
        ...pendingActivation,
        requiresTermsAcceptance: false,
        user: updatedUser,
      };
      setPendingActivation(null);
      if (nextResponse.mustChangePassword) {
        setNewPassword("");
        setConfirmNewPassword("");
        setPendingPasswordChange(nextResponse);
      } else {
        finishLogin(nextResponse);
      }
    } catch (err) {
      const apiError = extractApiError(err);
      setError(apiError?.message || MESSAGES.authTerms);
    } finally {
      setLoading(false);
    }
  };

  const handleChangeInitialPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingPasswordChange) return;
    if (newPassword.length < 8 || newPassword.length > 64) {
      setError("Mật khẩu mới phải từ 8 đến 64 ký tự.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError("Mật khẩu xác nhận không khớp.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const updatedUser = await authApi.changePassword(password, newPassword);
      setPendingPasswordChange(null);
      finishLogin({
        ...pendingPasswordChange,
        mustChangePassword: false,
        user: updatedUser,
      });
    } catch (err) {
      const apiError = extractApiError(err);
      setError(apiError?.message || "Không thể đổi mật khẩu.");
    } finally {
      setLoading(false);
    }
  };

  const handleDeclineTerms = () => {
    clearSession();
    setPendingActivation(null);
    setAccepted(false);
    setError(MESSAGES.authTerms);
  };

  const handleVerifyMfa = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!pendingMfaToken) return;
    if (!/^\d{6}$/.test(mfaCode.trim())) {
      setError("Vui lòng nhập mã xác thực 6 chữ số.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const response = await authApi.verifyMfa(pendingMfaToken, mfaCode.trim());
      setPendingMfaToken(null);
      handleAuthResponse(response);
    } catch (err) {
      const apiError = extractApiError(err);
      setError(apiError?.message || "Mã xác thực MFA không đúng.");
    } finally {
      setLoading(false);
    }
  };

  const handleOidcLogin = async () => {
    setError("");
    setLoading(true);
    try {
      const { authorizationUrl } = await authApi.getOidcAuthorizeUrl();
      window.location.assign(authorizationUrl);
    } catch (err) {
      const apiError = extractApiError(err);
      setError(apiError?.message || "Không thể khởi tạo đăng nhập SSO.");
      setLoading(false);
    }
  };

  if (pendingMfaToken) {
    return (
      <div
        role="dialog"
        aria-labelledby="mfa-title"
        className="flex min-h-screen items-center justify-center bg-muted p-4"
      >
        <Card className="w-full max-w-md p-8">
          <h1 id="mfa-title" className="text-center text-xl font-semibold">
            Xác thực hai lớp (MFA)
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Nhập mã TOTP 6 chữ số từ ứng dụng xác thực của bạn.
          </p>
          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-primary-border bg-primary-tint p-3 text-sm text-primary"
            >
              {error}
            </div>
          )}
          <form onSubmit={handleVerifyMfa} noValidate>
            <div className="mt-5">
              <Label htmlFor="mfa-code" required>
                Mã xác thực (6 chữ số)
              </Label>
              <Input
                id="mfa-code"
                inputMode="numeric"
                maxLength={6}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="123456"
              />
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Button
                type="button"
                onClick={() => {
                  setPendingMfaToken(null);
                  setMfaCode("");
                  setError("");
                }}
              >
                Quay lại
              </Button>
              <Button type="submit" variant="primary" disabled={loading}>
                {loading && <LoaderCircle className="size-4 animate-spin-slow" />}Xác nhận
              </Button>
            </div>
          </form>
        </Card>
      </div>
    );
  }

  if (pendingActivation) {
    return (
      <div
        role="dialog"
        aria-labelledby="terms-title"
        className="flex min-h-screen items-center justify-center bg-muted p-4"
      >
        <Card className="w-full max-w-md p-8">
          <h1 id="terms-title" className="text-center text-xl font-semibold">
            Điều khoản sử dụng
          </h1>
          <div className="mt-4 h-48 overflow-y-auto rounded-lg border bg-muted p-4 text-sm leading-6 text-muted-foreground">
            Chào mừng bạn đến DAVS. Khi kích hoạt tài khoản, bạn đồng ý sử dụng dữ liệu đúng mục
            đích, bảo vệ thông tin nội bộ và tuân thủ chính sách của Công ty ABC. Không chia sẻ dữ
            liệu nhạy cảm cho người không có quyền.
          </div>
          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-primary-border bg-primary-tint p-3 text-sm text-primary"
            >
              {error}
            </div>
          )}
          <label className="mt-4 flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              className="mt-1 accent-primary"
            />
            Tôi đã đọc và đồng ý điều khoản sử dụng
          </label>
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" onClick={handleDeclineTerms} disabled={loading}>
              Hủy
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={!accepted || loading}
              onClick={handleAcceptTerms}
            >
              {loading && <LoaderCircle className="size-4 animate-spin-slow" />}
              Kích hoạt tài khoản
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (pendingPasswordChange) {
    return (
      <div
        role="dialog"
        aria-labelledby="change-pwd-title"
        className="flex min-h-screen items-center justify-center bg-muted p-4"
      >
        <Card className="w-full max-w-md p-8">
          <h1 id="change-pwd-title" className="text-center text-xl font-semibold">
            Đổi mật khẩu lần đầu
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Vui lòng đặt mật khẩu mới để bảo vệ tài khoản của bạn.
          </p>
          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-primary-border bg-primary-tint p-3 text-sm text-primary"
            >
              {error}
            </div>
          )}
          <form onSubmit={handleChangeInitialPassword} className="mt-5 space-y-4" noValidate>
            <div>
              <Label htmlFor="first-new-password" required>
                Mật khẩu mới
              </Label>
              <Input
                id="first-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                maxLength={64}
              />
            </div>
            <div>
              <Label htmlFor="first-confirm-password" required>
                Xác nhận mật khẩu mới
              </Label>
              <Input
                id="first-confirm-password"
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                maxLength={64}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                onClick={() => {
                  clearSession();
                  setPendingPasswordChange(null);
                  setError("");
                }}
              >
                Hủy
              </Button>
              <Button type="submit" variant="primary" disabled={loading}>
                {loading && <LoaderCircle className="size-4 animate-spin-slow" />}
                Cập nhật mật khẩu
              </Button>
            </div>
          </form>
        </Card>
      </div>
    );
  }

  return (
    <div
      className="relative flex min-h-screen items-center justify-center bg-cover bg-center bg-no-repeat p-4"
      style={{ backgroundImage: "url('/login-bg.jpg')" }}
    >
      <div className="absolute inset-0 bg-black/25" aria-hidden="true" />
      <Card className="relative z-10 w-full max-w-md bg-white/95 p-8 shadow-xl backdrop-blur-sm">
        <img
          src="/vju-logo.png"
          alt="Vietnam Japan University"
          className="mx-auto mb-4 size-20 object-contain"
        />
        <h1 className="text-center text-2xl font-semibold text-ink">Đăng nhập</h1>
        {params.get("error") === "expired" && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-primary-border bg-primary-tint p-3 text-sm"
          >
            {MESSAGES.sessionExpired}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-primary-border bg-primary-tint p-3 text-sm text-primary"
          >
            {error}
          </div>
        )}
        <form onSubmit={submit} noValidate>
          <div className="mt-6">
            <Label htmlFor="login-email" required>
              Email
            </Label>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={254}
            />
          </div>
          <div className="mt-4">
            <Label htmlFor="login-password" required>
              Mật khẩu
            </Label>
            <div className="relative">
              <Input
                id="login-password"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pr-11"
              />
              <button
                type="button"
                aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                onClick={() => setShow(!show)}
                className="absolute right-2 top-2 rounded p-1"
              >
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="accent-primary"
            />
            Ghi nhớ đăng nhập
          </label>
          <Button type="submit" variant="primary" className="mt-6 w-full" disabled={loading}>
            {loading && <LoaderCircle className="size-4 animate-spin-slow" />}Đăng nhập
          </Button>
        </form>
        <Button
          type="button"
          className="mt-2 w-full"
          disabled={loading || ssoConfig?.oidcEnabled === false}
          onClick={handleOidcLogin}
        >
          {ssoConfig?.providerName ? `Đăng nhập bằng ${ssoConfig.providerName}` : "Đăng nhập bằng SSO"}
        </Button>

        {import.meta.env.DEV && (
          <div className="mt-6">
            <div className="relative flex items-center py-2">
              <div className="grow border-t border-border" />
              <span className="mx-3 shrink text-xs text-muted-foreground">Tài khoản Demo (Dev)</span>
              <div className="grow border-t border-border" />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              {(
                [
                  { label: "Admin", email: import.meta.env.VITE_DEMO_ADMIN_EMAIL || "admin@davs.local" },
                  { label: "Creator", email: "creator@davs.local" },
                  { label: "Explorer", email: "explorer@davs.local" },
                  { label: "Viewer", email: "viewer@davs.local" },
                ] as const
              ).map((demo) => (
                <button
                  key={demo.label}
                  type="button"
                  disabled={loading}
                  className="rounded-full border border-border bg-background px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-muted disabled:opacity-50"
                  onClick={() => {
                    const roleMap: Record<string, "admin" | "creator" | "explorer" | "viewer"> = {
                      Admin: "admin",
                      Creator: "creator",
                      Explorer: "explorer",
                      Viewer: "viewer",
                    };
                    setEmail(demo.email);
                    setSession({
                      accessToken: "mock-dev-token",
                      role: roleMap[demo.label] || "viewer",
                      name: `${demo.label} (Demo)`,
                    });
                    const redirectTo = params.get("redirect") || "/";
                    nav(redirectTo.startsWith("/") ? redirectTo : "/");
                  }}
                >
                  {demo.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
