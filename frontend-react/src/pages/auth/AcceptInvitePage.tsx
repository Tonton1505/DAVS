import { useState, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import { Button, Card, Input, Label } from "../../components/ui";
import { extractApiError } from "../../lib/axios/client";
import { authApi, mapSiteRoleToUiRole } from "../../services/auth.service";
import { useAuthStore } from "../../stores/auth.store";

export default function AcceptInvitePage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const setSession = useAuthStore((s) => s.setSession);

  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!token.trim()) {
      setError("Liên kết kích hoạt không hợp lệ hoặc đã thiếu mã lời mời.");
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

    setSubmitting(true);
    try {
      const response = await authApi.acceptInvite(token.trim(), password);
      setSession({
        accessToken: response.accessToken ?? "",
        role: mapSiteRoleToUiRole(response.user.siteRole),
        name: response.user.fullName || response.user.email,
      });
      nav("/");
    } catch (err) {
      const parsed = extractApiError(err);
      setError(parsed?.message || "Liên kết lời mời không hợp lệ hoặc đã hết hạn.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted p-4">
      <Card className="w-full max-w-md p-8">
        <h1 className="text-center text-xl font-semibold text-ink">Kích hoạt tài khoản DAVS</h1>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          Thiết lập mật khẩu lần đầu để hoàn tất tham gia hệ thống.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-primary-border bg-primary-tint p-3 text-sm text-primary"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          <div>
            <Label htmlFor="invite-password" required>
              Mật khẩu mới
            </Label>
            <Input
              id="invite-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              maxLength={64}
            />
          </div>
          <div>
            <Label htmlFor="invite-confirm-password" required>
              Xác nhận mật khẩu
            </Label>
            <Input
              id="invite-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              maxLength={64}
            />
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
            {submitting && <LoaderCircle className="size-4 animate-spin-slow" />}
            Hoàn tất kích hoạt
          </Button>
          <Button type="button" className="w-full" onClick={() => nav("/login")}>
            Quay lại đăng nhập
          </Button>
        </form>
      </Card>
    </div>
  );
}
