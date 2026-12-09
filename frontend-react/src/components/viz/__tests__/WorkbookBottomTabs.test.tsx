import { fireEvent, render, screen } from "@testing-library/react";
import WorkbookBottomTabs from "../WorkbookBottomTabs";

describe("WorkbookBottomTabs (Contract C)", () => {
  const sheets = [
    { id: "sheet-1", name: "Doanh thu tháng" },
    { id: "sheet-2", name: "Top sản phẩm" },
  ];
  const dashboards = [{ id: "dash-1", name: "Tổng quan Q4" }];

  it("renders Datasource, Sheets, Dashboards, and create buttons", () => {
    const onSelectTab = vi.fn();
    const onCreateSheet = vi.fn();
    const onCreateDashboard = vi.fn();

    render(
      <WorkbookBottomTabs
        workbookId="wb-1"
        activeTab={{ kind: "SHEET", id: "sheet-1" }}
        sheets={sheets}
        dashboards={dashboards}
        onSelectTab={onSelectTab}
        onCreateSheet={onCreateSheet}
        onCreateDashboard={onCreateDashboard}
      />,
    );

    expect(screen.getByRole("tab", { name: /Nguồn dữ liệu/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Doanh thu tháng/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("tab", { name: /Top sản phẩm/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Tổng quan Q4/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Nguồn dữ liệu/i }));
    expect(onSelectTab).toHaveBeenCalledWith({ kind: "DATASOURCE" });

    fireEvent.click(screen.getByRole("tab", { name: /Tổng quan Q4/i }));
    expect(onSelectTab).toHaveBeenCalledWith({ kind: "DASHBOARD", id: "dash-1" });

    fireEvent.click(screen.getByRole("button", { name: /\+ Sheet/i }));
    expect(onCreateSheet).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /\+ Dashboard/i }));
    expect(onCreateDashboard).toHaveBeenCalledTimes(1);
  });

  it("hides + Sheet, + Dashboard, and Datasource when readOnly is true", () => {
    render(
      <WorkbookBottomTabs
        workbookId="wb-1"
        activeTab={{ kind: "DASHBOARD", id: "dash-1" }}
        sheets={sheets}
        dashboards={dashboards}
        readOnly
        onSelectTab={vi.fn()}
        onCreateSheet={vi.fn()}
        onCreateDashboard={vi.fn()}
      />,
    );

    expect(screen.queryByRole("tab", { name: /Nguồn dữ liệu/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /\+ Sheet/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /\+ Dashboard/i })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Tổng quan Q4/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});
