import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import KpiAlertsDialog from "../dialogs/KpiAlertsDialog";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  remove: vi.fn(),
  evaluate: vi.fn(),
  loadNotifications: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("../../../services/alert.service", () => ({
  alertService: {
    list: mocks.list,
    create: mocks.create,
    remove: mocks.remove,
    evaluate: mocks.evaluate,
  },
}));

vi.mock("../../../stores/notification.store", () => ({
  useNotificationStore: {
    getState: () => ({ load: mocks.loadNotifications }),
  },
}));

vi.mock("../../../stores/ui.store", () => ({
  useUIStore: (sel: (s: { toast: typeof mocks.toast }) => unknown) =>
    sel({ toast: mocks.toast }),
}));

describe("KpiAlertsDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.list.mockResolvedValue([
      {
        id: "alert-1",
        dashboardId: "dash-1",
        sheetId: null,
        fieldName: "value",
        operator: "GT",
        thresholdValue: 500,
        isActive: true,
        lastTriggeredAt: null,
        createdBy: "u-1",
        createdAt: "2026-12-26T00:00:00Z",
      },
    ]);
    mocks.evaluate.mockResolvedValue([
      {
        alertId: "alert-1",
        dashboardId: "dash-1",
        fieldName: "value",
        operator: "GT",
        thresholdValue: 500,
        actualValue: 760,
        triggered: true,
        message: "Đã kích hoạt: tổng value = 760.00 (> 500.00).",
        evaluatedAt: "2026-12-26T00:05:00Z",
      },
    ]);
  });

  it("loads alerts, evaluates threshold, and refreshes notification bell", async () => {
    render(
      <KpiAlertsDialog
        open
        onOpenChange={vi.fn()}
        dashboardId="dash-1"
        dashboardName="Tổng quan kinh doanh"
        suggestedFields={["value"]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("SUM(value)")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("btn-evaluate-kpi-alerts"));

    await waitFor(() => {
      expect(mocks.evaluate).toHaveBeenCalledWith("dash-1");
      expect(
        screen.getByText("Đã kích hoạt: tổng value = 760.00 (> 500.00)."),
      ).toBeInTheDocument();
      expect(mocks.loadNotifications).toHaveBeenCalled();
    });
  });

  it("creates and deletes an alert", async () => {
    mocks.create.mockResolvedValue({
      id: "alert-2",
      dashboardId: "dash-1",
      sheetId: null,
      fieldName: "doanh_thu",
      operator: "GTE",
      thresholdValue: 1000,
      isActive: true,
      lastTriggeredAt: null,
      createdBy: "u-1",
      createdAt: "2026-12-26T00:01:00Z",
    });
    mocks.remove.mockResolvedValue(undefined);

    render(
      <KpiAlertsDialog
        open
        onOpenChange={vi.fn()}
        dashboardId="dash-1"
        dashboardName="Tổng quan kinh doanh"
        suggestedFields={["doanh_thu"]}
      />,
    );

    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText("Trường số (SUM)"), {
      target: { value: "doanh_thu" },
    });
    fireEvent.change(screen.getByLabelText("Điều kiện"), {
      target: { value: "GTE" },
    });
    fireEvent.change(screen.getByLabelText("Ngưỡng KPI"), {
      target: { value: "1000" },
    });
    fireEvent.click(screen.getByTestId("btn-create-kpi-alert"));

    await waitFor(() => {
      expect(mocks.create).toHaveBeenCalledWith({
        dashboardId: "dash-1",
        fieldName: "doanh_thu",
        operator: "GTE",
        thresholdValue: 1000,
      });
      expect(screen.getByText("SUM(doanh_thu)")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Xóa cảnh báo doanh_thu" }));

    await waitFor(() => {
      expect(mocks.remove).toHaveBeenCalledWith("alert-2");
    });
  });
});
