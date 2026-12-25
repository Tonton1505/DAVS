import axios, { type AxiosError, type AxiosRequestConfig } from "axios";
import { useAuthStore } from "../../stores/auth.store";
import { applyApiError, extractApiError } from "../api/error";

export { applyApiError, extractApiError };

interface RetryableConfig extends AxiosRequestConfig {
  _retry?: boolean;
}

let refreshPromise: Promise<string | null> | null = null;
let csrfPromise: Promise<string | null> | null = null;

function readCookie(name: string): string | null {
  if (typeof document === "undefined" || !document.cookie) {
    return null;
  }
  const prefix = `${name}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const value = trimmed.slice(prefix.length);
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

export async function ensureCsrfToken(): Promise<string | null> {
  const existing = readCookie("XSRF-TOKEN");
  if (existing) {
    return existing;
  }
  if (!csrfPromise) {
    csrfPromise = (async () => {
      try {
        const res = await axios.get<{ token?: string }>("/api/v1/auth/csrf", {
          withCredentials: true,
        });
        return readCookie("XSRF-TOKEN") ?? res.data?.token ?? null;
      } catch {
        return null;
      } finally {
        csrfPromise = null;
      }
    })();
  }
  return csrfPromise;
}

export const authRedirect = {
  toLogin: () => {
    if (typeof window !== "undefined") {
      window.location.assign("/login?error=expired");
    }
  },
};

const client = axios.create({
  baseURL: "/api",
  timeout: 90_000,
  withCredentials: true,
});

client.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken ?? localStorage.getItem("davs-token");
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const url = String(config.url || "");
  if (url.includes("/auth/refresh") || url.includes("/auth/logout")) {
    const xsrf = readCookie("XSRF-TOKEN");
    if (xsrf && !config.headers["X-XSRF-TOKEN"]) {
      config.headers["X-XSRF-TOKEN"] = xsrf;
    }
  }
  return config;
});

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const refreshToken =
          useAuthStore.getState().refreshToken ?? localStorage.getItem("davs-refresh-token");
        const xsrfToken = await ensureCsrfToken();
        const headers: Record<string, string> = {};
        if (xsrfToken) {
          headers["X-XSRF-TOKEN"] = xsrfToken;
        }
        const response = await axios.post<{ accessToken?: string; refreshToken?: string }>(
          "/api/v1/auth/refresh",
          refreshToken ? { refreshToken } : {},
          { withCredentials: true, headers },
        );
        const nextAccessToken = response.data?.accessToken ?? null;
        if (nextAccessToken) {
          useAuthStore.getState().setTokens(nextAccessToken, response.data?.refreshToken);
        }
        return nextAccessToken;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

client.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableConfig | undefined;
    const status = error.response?.status;
    const apiError = extractApiError(error);
    const isAuthExpiredCode = apiError?.code === "ERR-AUTH-05";

    if (isAuthExpiredCode) {
      useAuthStore.getState().logout();
      authRedirect.toLogin();
      return Promise.reject(error);
    }

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !String(originalRequest.url || "").includes("/auth/refresh") &&
      !String(originalRequest.url || "").includes("/auth/login")
    ) {
      originalRequest._retry = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        originalRequest.headers = {
          ...(originalRequest.headers ?? {}),
          Authorization: `Bearer ${newToken}`,
        };
        return client(originalRequest);
      }
      useAuthStore.getState().logout();
      authRedirect.toLogin();
    }

    return Promise.reject(error);
  },
);

export default client;
