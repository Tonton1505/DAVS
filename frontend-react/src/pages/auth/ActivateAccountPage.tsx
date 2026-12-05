import { useState, type FormEvent } from "react";
import { CheckCircle2, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import { Button, Card, Input, Label } from "../../components/ui";
import { extractApiError } from "../../lib/axios/client";
import { authApi } from "../../services/auth.service";

export default function ActivateAccountPage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const initialToken = params.get("token") ?? "";

  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [activatedEmail, setActivatedEmail] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");

    const trimmedToken = token.trim();
    if (!trimmedToken) {
      setError("Vui lòng nhập hoặc mở đúng liên kết có mã kích hoạt.");
      return;
    }
    if (password.length < 8 || password.length > 64) {
      setError("Mật khẩu phải từ 8 đến 64 ký tự.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Mật khẩu xác nhận không khớp.");
      return;
    }
    if (!acceptTerms) {
      setError("Bạn cần đồng ý điều khoản sử dụng để kích hoạt tài khoản.");
      return;
    }

    setSubmitting(true);
    try {
      const user = await authApi.activateInvite({
        token: trimmedToken,
        password,
        acceptTerms,
      });
      setActivatedEmail(user.email);
    } catch (err) {
      const parsed = extractApiError(err);
      setError(parsed?.message || "Không thể kích hoạt tài khoản. Liên kết có thể đã hết hạn.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4 py-10">
      <Card className="w-full max-w-md p-6">
        <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          DAVS · Kích hoạt tài khoản
        </div>
        <h1 className="mt-1 text-xl font-semibold text-ink">Thiết lập mật khẩu &amp; Kích hoạt</h1>

        {activatedEmail ? (
          <div className="mt-5 space-y-4">
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
            >
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              <span>
                Tài khoản <b>{activatedEmail}</b> đã được kích hoạt thành công. Bạn có thể đăng nhập
                ngay bây giờ.
              </span>
            </div>
            <Button variant="primary" className="w-full" onClick={() => nav("/login")}>
              Đến trang đăng nhập
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-primary-border bg-primary-tint p-3 text-sm text-primary"
              >
                {error}
              </div>
            )}

            {!initialToken && (
              <div>
                <Label htmlFor="activate-token" required>
                  Mã kích hoạt
                </Label>
                <Input
                  id="activate-token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Dán mã kích hoạt từ liên kết được cấp"
                />
              </div>
            )}

            <div>
              <Label htmlFor="activate-password" required>
                Mật khẩu mới
              </Label>
              <div className="relative">
                <Input
                  id="activate-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={64}
                  className="pr-11"
                  placeholder="Tối thiểu 8 ký tự"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-2 rounded p-1"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <div>
              <Label htmlFor="activate-confirm-password" required>
                Xác nhận mật khẩu
              </Label>
              <Input
                id="activate-confirm-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                maxLength={64}
                placeholder="Nhập lại mật khẩu mới"
              />
            </div>

            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-1 accent-primary"
              />
              <span>Tôi đồng ý điều khoản sử dụng hệ thống DAVS</span>
            </label>

            <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
              {submitting && <LoaderCircle className="size-4 animate-spin-slow" />}
              Kích hoạt tài khoản
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
