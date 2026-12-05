import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import client from "../../../lib/axios/client";
import { useAuthStore } from "../../../stores/auth.store";
import { useNotificationStore } from "../../../stores/notification.store";
import Header from "../Header";

describe("Header & Notifications", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().setSession({ accessToken: "test-token", role: "admin" });
    useNotificationStore.setState({ items: [] });
  });

  it("mounts without calling deprecated /notifications endpoint and shows empty state", async () => {
    const getSpy = vi.spyOn(client, "get");

    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(getSpy).not.toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Thông báo" }));
    expect(screen.getByText("Chưa có thông báo mới.")).toBeInTheDocument();
  });
});
