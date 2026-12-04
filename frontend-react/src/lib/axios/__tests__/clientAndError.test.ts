import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "../../../stores/auth.store";
import client, { applyApiError, authRedirect, getApiErrorMessage } from "../client";

describe("HTTP client and applyApiError", () => {
  beforeEach(() => {
    useAuthStore.getState().logout();
    vi.restoreAllMocks();
  });

  it("applies fieldErrors and toast message via applyApiError", () => {
    const setFieldError = vi.fn();
    const onToast = vi.fn();
    const err = {
      response: {
        data: {
          code: "ERR-VAL-01",
          message: "Dữ liệu không hợp lệ",
          fieldErrors: [{ field: "email", message: "Email không đúng định dạng" }],
        },
      },
    };

    const msg = applyApiError(err, { setFieldError, onToast });
    expect(msg).toBe("Dữ liệu không hợp lệ");
    expect(setFieldError).toHaveBeenCalledWith("email", "Email không đúng định dạng");
    expect(onToast).toHaveBeenCalledWith("Dữ liệu không hợp lệ");
  });

  it("silently refreshes access token on ERR-AUTH-05 and retries original request (BUG-C1-01)", async () => {
    useAuthStore.getState().setSession({
      accessToken: "expired-jwt-123",
      refreshToken: "ref-456",
      role: "creator",
    });

    const postSpy = vi.spyOn(
      (await import("axios")).default,
      "post",
    ).mockResolvedValueOnce({
      data: { accessToken: "fresh-jwt-999", refreshToken: "ref-999" },
    } as AxiosResponse);

    const authHeadersSeen: string[] = [];
    client.defaults.adapter = async (config) => {
      const authHeader = String(config.headers?.Authorization ?? "");
      authHeadersSeen.push(authHeader);
      if (authHeader === "Bearer expired-jwt-123") {
        const headers = new AxiosHeaders();
        throw new AxiosError(
          "Unauthorized",
          "ERR_BAD_REQUEST",
          config,
          null,
          {
            status: 401,
            statusText: "Unauthorized",
            headers,
            config,
            data: { code: "ERR-AUTH-05", message: "Phiên làm việc đã hết hạn" },
          } as AxiosResponse,
        );
      }
      return {
        status: 200,
        statusText: "OK",
        headers: new AxiosHeaders(),
        config,
        data: { ok: true },
      } as AxiosResponse;
    };

    const res = await client.get("/v1/projects");
    expect(res.data).toEqual({ ok: true });
    expect(postSpy).toHaveBeenCalledWith(
      "/api/v1/auth/refresh",
      { refreshToken: "ref-456" },
      expect.any(Object),
    );
    expect(authHeadersSeen).toEqual(["Bearer expired-jwt-123", "Bearer fresh-jwt-999"]);
    expect(useAuthStore.getState().accessToken).toBe("fresh-jwt-999");
  });

  it("logs out and redirects ERR-AUTH-05 to /login when token refresh fails", async () => {
    useAuthStore.getState().setSession({
      accessToken: "jwt-123",
      refreshToken: "ref-456",
      role: "creator",
    });
    const toLoginSpy = vi.spyOn(authRedirect, "toLogin").mockImplementation(() => {});
    vi.spyOn((await import("axios")).default, "post").mockRejectedValueOnce(new Error("Refresh expired"));

    let seenAuthHeader: string | undefined;
    client.defaults.adapter = async (config) => {
      seenAuthHeader = String(config.headers?.Authorization ?? "");
      const headers = new AxiosHeaders();
      const response = {
        status: 401,
        statusText: "Unauthorized",
        headers,
        config,
        data: { code: "ERR-AUTH-05", message: "Phiên làm việc đã hết hạn" },
      } as AxiosResponse;
      throw new AxiosError("Unauthorized", "ERR_BAD_REQUEST", config, null, response);
    };

    await expect(client.get("/v1/projects")).rejects.toThrow();
    expect(seenAuthHeader).toBe("Bearer jwt-123");
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(toLoginSpy).toHaveBeenCalledTimes(1);
  });

  it("BUG-GRP-01: never exposes raw English Axios messages such as 'Request failed with status code 409'", () => {
    const rawAxios409OnGroups = new AxiosError(
      "Request failed with status code 409",
      "ERR_BAD_RESPONSE",
      { url: "/v1/groups", headers: new AxiosHeaders() },
      null,
      {
        status: 409,
        statusText: "Conflict",
        headers: new AxiosHeaders(),
        config: { url: "/v1/groups", headers: new AxiosHeaders() },
        data: "",
      } as AxiosResponse,
    );

    const groupMsg = getApiErrorMessage(rawAxios409OnGroups, "Không thể lưu nhóm");
    expect(groupMsg).toBe("Tên nhóm là bắt buộc và không được trùng với nhóm khác.");
    expect(groupMsg).not.toContain("Request failed with status code");

    const networkErr = new AxiosError("Network Error", "ERR_NETWORK");
    expect(getApiErrorMessage(networkErr)).toBe("Đã xảy ra lỗi. Vui lòng thử lại.");
  });
});
