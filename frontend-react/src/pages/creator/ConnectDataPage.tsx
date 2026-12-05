import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Cloud,
  Database,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
  LoaderCircle,
  Server,
  Upload,
  X,
} from "lucide-react";
import { useNavigate } from "react-router";
import { Alert, Button, Card, Input, Label, PageHeader } from "../../components/ui";
import { extractApiError } from "../../lib/api/error";
import {
  datasourceService,
  type DiscoveredTableDto,
  type TestConnectionResponse,
} from "../../services/datasource.service";
import { useUIStore } from "../../stores/ui.store";
import { getFileExtension, parseExcelFile, type ExcelSheetData } from "../../utils/excel-parser";

type ConnectorType =
  "EXCEL" | "CSV" | "POSTGRESQL" | "SQLSERVER" | "MYSQL" | "GOOGLE_SHEETS" | "SALESFORCE";

const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024;
const MAX_CLIENT_PREVIEW_BYTES = 25 * 1024 * 1024;
const ALLOWED_DATASOURCE_FILE_EXTENSIONS = new Set(["xlsx", "xls", "csv", "txt"]);

const CONNECTOR_OPTIONS: Array<{
  type: ConnectorType;
  label: string;
  Icon: typeof Database;
}> = [
  { type: "EXCEL", label: "Excel", Icon: FileSpreadsheet },
  { type: "CSV", label: "CSV", Icon: FileSpreadsheet },
  { type: "POSTGRESQL", label: "PostgreSQL", Icon: Database },
  { type: "SQLSERVER", label: "SQL Server", Icon: Server },
  { type: "MYSQL", label: "MySQL", Icon: Database },
  { type: "GOOGLE_SHEETS", label: "Google Sheets", Icon: Cloud },
  { type: "SALESFORCE", label: "Salesforce", Icon: Cloud },
];

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function ConnectDataPage() {
  const nav = useNavigate();
  const toast = useUIStore((s) => s.toast);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const parseRequestRef = useRef(0);

  const [step, setStep] = useState(1);
  const [connectorType, setConnectorType] = useState<ConnectorType>("POSTGRESQL");
  const [sourceName, setSourceName] = useState("Doanh số_2026");
  const [sourceNameTouched, setSourceNameTouched] = useState(false);
  const [host, setHost] = useState("postgres.congty.vn");
  const [port, setPort] = useState("5432");
  const [database, setDatabase] = useState("davs_sales");
  const [username, setUsername] = useState("davs_reader");
  const [password, setPassword] = useState("password123");
  const [driverInstalled, setDriverInstalled] = useState(true);
  const [estimatedRows, setEstimatedRows] = useState("1204330");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsedFileSheet, setParsedFileSheet] = useState<ExcelSheetData | null>(null);
  const [parsingFile, setParsingFile] = useState(false);

  const [testing, setTesting] = useState(false);
  const [tested, setTested] = useState(false);
  const [testResult, setTestResult] = useState<TestConnectionResponse | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [driverUrl, setDriverUrl] = useState<string | null>(null);

  const [mode, setMode] = useState<"LIVE" | "EXTRACT">("EXTRACT");
  const [selectedTables, setSelectedTables] = useState<DiscoveredTableDto[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const isFileConnector = connectorType === "CSV" || connectorType === "EXCEL";

  function clearSelectedFile() {
    parseRequestRef.current += 1;
    setSelectedFile(null);
    setParsedFileSheet(null);
    setParsingFile(false);
    setTested(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleSelectFile(file: File | null) {
    setErrorCode(null);
    setErrorMessage("");
    setDriverUrl(null);

    if (!file) {
      clearSelectedFile();
      return;
    }

    const ext = getFileExtension(file.name);
    if (!ALLOWED_DATASOURCE_FILE_EXTENSIONS.has(ext)) {
      clearSelectedFile();
      setErrorCode("ERR-DAT-04");
      setErrorMessage(
        "Định dạng tệp không được hỗ trợ. Vui lòng chọn tệp .xlsx, .xls, .csv hoặc .txt.",
      );
      return;
    }

    if (file.size <= 0) {
      clearSelectedFile();
      setErrorCode("ERR-DAT-04");
      setErrorMessage("Tệp dữ liệu trống. Vui lòng chọn tệp có dữ liệu hợp lệ.");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      clearSelectedFile();
      setErrorCode("ERR-PRJ-05");
      setErrorMessage("Tệp vượt dung lượng tối đa 500 MB.");
      return;
    }

    const reqId = ++parseRequestRef.current;
    setSelectedFile(file);
    setTested(true);
    setParsedFileSheet(null);

    if (!sourceNameTouched || sourceName === "Doanh số_2026") {
      const baseName = file.name.replace(/\.[^.]+$/, "");
      if (baseName) {
        setSourceName(baseName);
      }
    }

    if (file.size <= MAX_CLIENT_PREVIEW_BYTES) {
      setParsingFile(true);
      try {
        const parsed = await parseExcelFile(file);
        if (parseRequestRef.current !== reqId) return;
        const firstSheet = parsed.sheets[0] ?? null;
        setParsedFileSheet(firstSheet);
        if (firstSheet && firstSheet.rows.length > 0) {
          setEstimatedRows(String(firstSheet.rows.length));
        }
      } catch {
        if (parseRequestRef.current === reqId) {
          setParsedFileSheet(null);
        }
      } finally {
        if (parseRequestRef.current === reqId) {
          setParsingFile(false);
        }
      }
    }
  }

  async function handleTestConnection() {
    setTesting(true);
    setErrorCode(null);
    setErrorMessage("");
    setDriverUrl(null);
    try {
      const isMissingDriver = host === "driver.congty.vn" ? true : !driverInstalled;
      const res = await datasourceService.testConnection({
        connectorType,
        host,
        port: Number(port) || 5432,
        databaseName: database,
        username,
        password,
        driverMissing: isMissingDriver,
      });
      setTestResult(res);
      setTested(true);
      setSelectedTables(res.tables ?? []);
      if (res.suggestedMode === "EXTRACT" || (res.estimatedRowCount ?? 0) > 1000000) {
        setMode("EXTRACT");
      }
    } catch (err) {
      setTested(false);
      const apiErr = extractApiError(err);
      const anyErr = err as Error & {
        code?: string;
        details?: Record<string, unknown>;
      };
      const code = apiErr?.code ?? anyErr.code ?? null;
      setErrorCode(code);
      setErrorMessage(
        apiErr?.message ||
          anyErr.message ||
          "Không thể kết nối đến máy chủ dữ liệu. Vui lòng kiểm tra địa chỉ, cổng và thông tin xác thực.",
      );
      if (code === "ERR-DAT-02" || host === "driver.congty.vn" || !driverInstalled) {
        setErrorCode("ERR-DAT-02");
        setDriverUrl(
          (anyErr.details?.driverDownloadUrl as string) ||
            `https://davs.edu.vn/drivers/${connectorType.toLowerCase()}`,
        );
      }
    } finally {
      setTesting(false);
    }
  }

  async function handleCreateDatasource() {
    setSubmitting(true);
    setErrorCode(null);
    setErrorMessage("");
    try {
      let created;
      if (isFileConnector) {
        if (!selectedFile) {
          setErrorCode("ERR-DAT-04");
          setErrorMessage("Vui lòng chọn tệp dữ liệu (.xlsx, .xls, .csv, .txt).");
          setSubmitting(false);
          return;
        }
        const effectiveName = sourceName.trim() || selectedFile.name.replace(/\.[^.]+$/, "");
        created = await datasourceService.uploadFile(selectedFile, {
          name: effectiveName,
          connectorType,
          mode,
        });
      } else {
        created = await datasourceService.create({
          name: sourceName.trim() || `Nguồn ${connectorType}`,
          connectorType,
          mode,
          host,
          port: Number(port) || 5432,
          databaseName: database,
          username,
          password,
          estimatedRowCount: Number(estimatedRows) || 0,
        });
      }
      toast("Đã tạo nguồn dữ liệu thành công");
      nav(`/datasources/${created.id}/model`);
    } catch (err) {
      const apiErr = extractApiError(err);
      const anyErr = err as Error & { code?: string };
      setErrorCode(apiErr?.code ?? anyErr.code ?? null);
      setErrorMessage(apiErr?.message || anyErr.message || "Không thể khởi tạo nguồn dữ liệu.");
    } finally {
      setSubmitting(false);
    }
  }

  const fileHasTabularPreview =
    isFileConnector && parsedFileSheet !== null && parsedFileSheet.headers.length > 0;

  const previewRows = fileHasTabularPreview
    ? parsedFileSheet.rows
    : (testResult?.tables?.[0]?.previewRows ?? [
        { order_id: "DH-1001", order_date: "01/01/2026", region: "Miền Bắc", sales: 82000000 },
        { order_id: "DH-1002", order_date: "02/01/2026", region: "Miền Nam", sales: 74500000 },
      ]);

  const isSuggestExtract =
    testResult?.suggestedMode === "EXTRACT" || (testResult?.estimatedRowCount ?? 0) > 1000000;

  return (
    <>
      <PageHeader title="Kết nối dữ liệu" eyebrow="Nguồn dữ liệu › Kết nối mới" />
      <div className="mb-8 flex items-center justify-center">
        {["Chọn loại", "Thông tin kết nối", "Chế độ & xem trước"].map((x, i) => (
          <div key={x} className="flex items-center">
            <span
              className={`flex size-8 items-center justify-center rounded-full border text-xs font-semibold ${
                step > i ? "border-ink bg-ink text-white" : ""
              }`}
            >
              {step > i + 1 ? <Check className="size-4" /> : i + 1}
            </span>
            <span className={`ml-2 text-xs ${step === i + 1 ? "font-semibold" : ""}`}>{x}</span>
            {i < 2 && <span className="mx-4 h-px w-16 bg-border sm:w-28" />}
          </div>
        ))}
      </div>

      <Card className="mx-auto max-w-4xl">
        {step === 1 && (
          <>
            <div className="mb-4 font-semibold">Chọn loại nguồn dữ liệu</div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {CONNECTOR_OPTIONS.map(({ type, label, Icon }) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    const nextIsFile = type === "CSV" || type === "EXCEL";
                    setConnectorType(type);
                    setErrorCode(null);
                    setErrorMessage("");
                    setDriverUrl(null);
                    setTestResult(null);
                    setSelectedTables([]);
                    if (!nextIsFile) {
                      clearSelectedFile();
                    } else {
                      setTested(Boolean(selectedFile));
                    }
                    setPort(type === "POSTGRESQL" ? "5432" : type === "MYSQL" ? "3306" : "1433");
                  }}
                  className={`flex flex-col items-center gap-3 rounded-xl border p-5 hover:bg-muted ${
                    connectorType === type ? "border-ink bg-muted" : ""
                  }`}
                >
                  <Icon className="size-7" />
                  <span className="text-sm font-medium">{label}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="mb-5 font-semibold">
              Thông tin kết nối · {CONNECTOR_OPTIONS.find((c) => c.type === connectorType)?.label}
            </div>
            {errorMessage && (
              <Alert role="alert">
                <div>
                  {errorCode && <b className="mr-1 font-mono text-xs">[{errorCode}]</b>}
                  <span>{errorMessage}</span>
                  {driverUrl && (
                    <div className="mt-2">
                      <a
                        href={driverUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold underline"
                      >
                        Tải trình điều khiển (Driver) chính thức
                        <ExternalLink className="size-3.5" />
                      </a>
                    </div>
                  )}
                </div>
              </Alert>
            )}
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label required>Tên nguồn dữ liệu</Label>
                <Input
                  aria-label="Tên nguồn dữ liệu"
                  value={sourceName}
                  onChange={(e) => {
                    setSourceName(e.target.value);
                    setSourceNameTouched(true);
                  }}
                  placeholder={isFileConnector ? "Ví dụ: Doanh số bán lẻ" : "Doanh số_2026"}
                />
              </div>

              {isFileConnector ? (
                <div className="sm:col-span-2">
                  <Label required htmlFor="datasource-file-input">
                    Tệp dữ liệu (.xlsx, .xls, .csv, .txt)
                  </Label>
                  <input
                    ref={fileInputRef}
                    id="datasource-file-input"
                    type="file"
                    accept=".xlsx,.xls,.csv,.txt"
                    aria-label="Chọn tệp"
                    className="sr-only"
                    onChange={(e) => void handleSelectFile(e.target.files?.[0] ?? null)}
                  />
                  <div
                    className={`mt-1 flex flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center transition-colors ${
                      selectedFile
                        ? "border-ink bg-muted/40"
                        : "border-border bg-muted/20 hover:bg-muted/40"
                    }`}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const dropped = e.dataTransfer.files?.[0] ?? null;
                      void handleSelectFile(dropped);
                    }}
                  >
                    <FileUp className="size-8 text-muted-foreground" />
                    {selectedFile ? (
                      <div className="mt-3 space-y-1">
                        <div className="font-medium text-ink">{selectedFile.name}</div>
                        <div className="text-xs text-muted-foreground">
                          Dung lượng: {formatFileSize(selectedFile.size)}
                          {parsedFileSheet &&
                            ` · ${parsedFileSheet.headers.length} cột · ${parsedFileSheet.rows.length} dòng xem trước`}
                        </div>
                        <div className="pt-1 text-xs font-medium text-green-700">
                          {parsingFile
                            ? "Đang phân tích cấu trúc tệp…"
                            : "Tệp hợp lệ · Sẵn sàng tiếp tục"}
                        </div>
                        <div className="flex items-center justify-center gap-2 pt-2">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            <Upload className="size-4" />
                            Đổi tệp
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label="Xóa tệp đã chọn"
                            onClick={clearSelectedFile}
                          >
                            <X className="size-4" />
                            Xóa
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3 space-y-2">
                        <div className="text-sm font-medium text-ink">
                          Kéo thả tệp vào đây hoặc nhấn để chọn tệp từ máy tính
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Hỗ trợ .xlsx, .xls, .csv, .txt (tối đa 500 MB)
                        </div>
                        <div className="pt-1">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            <Upload className="size-4" />
                            Chọn tệp
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div className="sm:col-span-2">
                    <Label required>Máy chủ / Đường dẫn</Label>
                    <Input
                      aria-label="Máy chủ / Đường dẫn"
                      value={host}
                      onChange={(e) => {
                        setHost(e.target.value);
                        setTested(false);
                      }}
                      placeholder="postgres.congty.vn"
                    />
                  </div>
                  <div>
                    <Label required>Cổng</Label>
                    <Input
                      aria-label="Cổng"
                      value={port}
                      onChange={(e) => setPort(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label required>Tên CSDL</Label>
                    <Input
                      aria-label="Tên CSDL"
                      value={database}
                      onChange={(e) => setDatabase(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label required>Tài khoản</Label>
                    <Input
                      aria-label="Tài khoản"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label required>Mật khẩu</Label>
                    <Input
                      aria-label="Mật khẩu"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label>Số dòng ước tính</Label>
                    <Input
                      aria-label="Số dòng ước tính"
                      value={estimatedRows}
                      onChange={(e) => setEstimatedRows(e.target.value)}
                    />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={driverInstalled}
                        onChange={(e) => {
                          setDriverInstalled(e.target.checked);
                          setTested(false);
                        }}
                        className="accent-primary"
                      />
                      Trình điều khiển (Driver) đã cài đặt
                    </label>
                  </div>
                </>
              )}
            </div>
            {!isFileConnector && (
              <Button
                className="mt-5"
                onClick={() => void handleTestConnection()}
                disabled={!host || testing}
              >
                {testing && <LoaderCircle className="size-4 animate-spin-slow" />}
                {tested ? <Check className="size-4" /> : null}
                {tested ? "Kết nối thành công" : "Kiểm tra kết nối"}
              </Button>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <div className="font-semibold">Chế độ kết nối & xem trước</div>
            {errorMessage && (
              <div className="mt-3">
                <Alert role="alert">
                  {errorCode && <b className="mr-1 font-mono text-xs">[{errorCode}]</b>}
                  <span>{errorMessage}</span>
                </Alert>
              </div>
            )}
            {isSuggestExtract && (
              <div className="mt-3">
                <Alert role="alert">
                  Nguồn dữ liệu có{" "}
                  {(testResult?.estimatedRowCount ?? 1204330).toLocaleString("vi-VN")} dòng (&gt;
                  1.000.000 dòng). Hệ thống tự động khuyến nghị chế độ <b>Extract</b> để tối ưu hiệu
                  năng truy vấn (BUS-DAT-03).
                </Alert>
              </div>
            )}
            {isFileConnector && selectedFile && (
              <div className="mt-3 rounded-lg border bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
                Tệp đã chọn: <b className="text-ink">{selectedFile.name}</b> (
                {formatFileSize(selectedFile.size)})
              </div>
            )}
            <div className="my-5 grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["LIVE", "Live", "Truy vấn trực tiếp mỗi lần xem"],
                  ["EXTRACT", "Extract", "Sao chép dữ liệu, làm mới theo lịch"],
                ] as const
              ).map(([val, label, desc]) => (
                <label
                  key={val}
                  className={`cursor-pointer rounded-xl border p-4 ${
                    mode === val ? "border-ink bg-muted/40" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === val}
                    onChange={() => setMode(val)}
                    className="mr-2 accent-primary"
                  />
                  <b>{label}</b>
                  {val === "EXTRACT" && isSuggestExtract && (
                    <span className="ml-2 rounded bg-primary-tint px-2 py-0.5 text-[10px] font-semibold text-primary">
                      Được khuyến nghị
                    </span>
                  )}
                  <div className="mt-2 text-xs text-muted-foreground">{desc}</div>
                </label>
              ))}
            </div>

            {selectedTables.length > 0 && (
              <div className="mb-4">
                <div className="mb-2 text-xs font-semibold">
                  Bảng được phát hiện ({selectedTables.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {selectedTables.map((t) => (
                    <span
                      key={t.tableName}
                      className="rounded-lg border bg-muted px-3 py-1.5 text-xs font-medium"
                    >
                      {t.schemaName}.{t.tableName} ({(t.rowCount ?? 0).toLocaleString("vi-VN")}{" "}
                      dòng)
                    </span>
                  ))}
                </div>
              </div>
            )}

            {fileHasTabularPreview ? (
              <div className="overflow-hidden rounded-lg border">
                <div className="bg-muted px-4 py-3 text-xs font-semibold">
                  Xem trước dữ liệu · {parsedFileSheet.name} ({parsedFileSheet.rows.length} dòng)
                </div>
                <div className="max-h-64 overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-left">
                      <tr>
                        {parsedFileSheet.headers.slice(0, 10).map((col) => (
                          <th key={col} className="p-2.5 whitespace-nowrap">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {parsedFileSheet.rows.slice(0, 10).map((row, idx) => (
                        <tr key={idx} className="border-t">
                          {parsedFileSheet.headers.slice(0, 10).map((col) => (
                            <td key={col} className="p-2.5 whitespace-nowrap">
                              {String(row[col] ?? "")}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : isFileConnector && selectedFile ? (
              <div className="rounded-lg border bg-muted/20 p-4 text-xs text-muted-foreground">
                Tệp <b>{selectedFile.name}</b> ({formatFileSize(selectedFile.size)}) đã sẵn sàng tải
                lên và trích xuất schema trên máy chủ.
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border">
                <div className="bg-muted px-4 py-3 text-xs font-semibold">
                  Xem trước 100 dòng đầu · {selectedTables[0]?.tableName ?? "DonHang"} (
                  {previewRows.length} dòng)
                </div>
                <div className="max-h-64 overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-left">
                      <tr>
                        <th className="p-2.5">Mã đơn</th>
                        <th className="p-2.5">Ngày đặt hàng</th>
                        <th className="p-2.5">Vùng</th>
                        <th className="p-2.5">Doanh số</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.slice(0, 10).map((r, i) => (
                        <tr key={i} className="border-t">
                          <td className="p-2.5">{String(r.order_id ?? `DH-${i + 1}`)}</td>
                          <td className="p-2.5">{String(r.order_date ?? "01/01/2026")}</td>
                          <td className="p-2.5">{String(r.region ?? "Miền Bắc")}</td>
                          <td className="p-2.5">
                            {Number(r.sales ?? 82000000).toLocaleString("vi-VN")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}

        <div className="mt-7 flex justify-between">
          <Button onClick={() => step > 1 && setStep(step - 1)} disabled={step === 1}>
            <ArrowLeft className="size-4" />
            Quay lại
          </Button>
          {step < 3 ? (
            <Button
              variant="primary"
              onClick={() => setStep(step + 1)}
              disabled={step === 2 && (isFileConnector ? !selectedFile : !tested)}
            >
              Tiếp tục
              <ArrowRight className="size-4" />
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={submitting || (isFileConnector && !selectedFile)}
              onClick={() => void handleCreateDatasource()}
            >
              {submitting ? "Đang khởi tạo…" : "Kết nối"}
            </Button>
          )}
        </div>
      </Card>
    </>
  );
}
