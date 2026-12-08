import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ExportDialog from "../dialogs/ExportDialog";
import { exportService } from "../../../services/export.service";

vi.mock("../../../services/export.service", () => ({
  exportService: {
    download: vi.fn(),
  },
}));

describe("ExportDialog (UC23)", () => {
  const onOpenChange = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders export dialog with format and scope options", () => {
    render(
      <ExportDialog
        open={true}
        onOpenChange={onOpenChange}
        dashboardId="00000000-0000-0000-0000-000000000501"
      />,
    );

    expect(screen.getByText("Xuất báo cáo")).toBeInTheDocument();
    expect(screen.getByText("PDF")).toBeInTheDocument();
    expect(screen.getByText("PNG")).toBeInTheDocument();
    expect(screen.getByText("CSV")).toBeInTheDocument();
    expect(screen.getByText("Excel")).toBeInTheDocument();
  });

  it("switches format to CSV and shows full data option", () => {
    render(
      <ExportDialog
        open={true}
        onOpenChange={onOpenChange}
        dashboardId="00000000-0000-0000-0000-000000000501"
      />,
    );

    fireEvent.click(screen.getByText("CSV"));

    expect(screen.getByText(/Dữ liệu đầy đủ/)).toBeInTheDocument();
  });

  it("calls exportService.download on export click and triggers automatic download", async () => {
    const mockBlob = new Blob(["%PDF-1.4\n%%EOF"], { type: "application/pdf" });
    const createObjectUrlSpy = vi.fn(() => "blob:mock-pdf-url");
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(window.URL, "createObjectURL", {
      value: createObjectUrlSpy,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window.URL, "revokeObjectURL", {
      value: revokeObjectUrlSpy,
      configurable: true,
      writable: true,
    });

    vi.mocked(exportService.download).mockResolvedValue({
      data: mockBlob,
      headers: { "content-disposition": "attachment; filename*=UTF-8''Online_Retail_test.pdf" },
      status: 200,
      statusText: "OK",
      config: {} as never,
    });

    render(
      <ExportDialog
        open={true}
        onOpenChange={onOpenChange}
        dashboardId="ed7a2861-5e27-48bd-85f5-1ed52608f015"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Xuất" }));

    await waitFor(() => {
      expect(exportService.download).toHaveBeenCalledWith(
        expect.objectContaining({
          dashboardId: "ed7a2861-5e27-48bd-85f5-1ed52608f015",
          format: "PDF",
          scope: "view",
          orientation: "Ngang",
          pageSize: "A4",
        }),
      );
      expect(createObjectUrlSpy).toHaveBeenCalledWith(mockBlob);
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:mock-pdf-url");
      expect(screen.getByText("Tệp đã sẵn sàng")).toBeInTheDocument();
      expect(screen.getByText("Tải xuống")).toBeInTheDocument();
    });

    // Switching format resets ready state so user can immediately export another format
    fireEvent.click(screen.getByText("CSV"));
    expect(screen.getByRole("button", { name: "Xuất" })).toBeInTheDocument();
  });

  it("extracts Vietnamese error message from Blob error responses", async () => {
    const errorBlob = new Blob(
      [
        JSON.stringify({
          code: "ERR-PRJ-03",
          message: "Bạn không có quyền thực hiện thao tác này.",
        }),
      ],
      { type: "application/json" },
    );
    vi.mocked(exportService.download).mockRejectedValue({
      response: { status: 403, data: errorBlob },
    });

    render(
      <ExportDialog
        open={true}
        onOpenChange={onOpenChange}
        dashboardId="00000000-0000-0000-0000-000000000501"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Xuất" }));

    await waitFor(() => {
      expect(screen.getByText("Bạn không có quyền thực hiện thao tác này.")).toBeInTheDocument();
    });
  });

  it("displays error message when export fails with Error", async () => {
    vi.mocked(exportService.download).mockRejectedValue(
      new Error("Dữ liệu xuất vượt giới hạn 500.000 dòng"),
    );

    render(
      <ExportDialog
        open={true}
        onOpenChange={onOpenChange}
        dashboardId="00000000-0000-0000-0000-000000000501"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Xuất" }));

    await waitFor(() => {
      expect(screen.getByText(/500.000 dòng/)).toBeInTheDocument();
    });
  });

  it("forwards active crossFilter and globalFilters to exportService.download", async () => {
    const mockBlob = new Blob(["Country,Quantity\nGermany,42\n"], { type: "text/csv" });
    vi.mocked(exportService.download).mockResolvedValue({
      data: mockBlob,
      headers: { "content-disposition": "attachment; filename=Online_Retail.csv" },
      status: 200,
      statusText: "OK",
      config: {} as never,
    });

    const activeFilters = {
      crossFilter: { sourceTileId: "tile-1", field: "Country", value: "Germany" },
      globalFilters: { Category: "Tech" },
    };

    render(
      <ExportDialog
        open={true}
        onOpenChange={onOpenChange}
        dashboardId="wb-123"
        filters={activeFilters}
      />,
    );

    expect(
      screen.getByText(/Tệp xuất sẽ áp dụng đúng điều kiện lọc đang bật/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("CSV"));
    fireEvent.click(screen.getByRole("button", { name: "Xuất" }));

    await waitFor(() => {
      expect(exportService.download).toHaveBeenCalledWith(
        expect.objectContaining({
          dashboardId: "wb-123",
          format: "CSV",
          filters: activeFilters,
        }),
      );
    });
  });
});
