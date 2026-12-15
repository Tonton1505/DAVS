import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import {
  Button,
  Dialog,
  Input,
  Label,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "../../components/ui";
import {
  vizService,
  type CalculatedFieldDto,
  type ParameterDto,
} from "../../services/viz.service";
import { extractApiError } from "../../lib/api/error";
import { useUIStore } from "../../stores/ui.store";

interface CalculatedFieldDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  datasourceId?: string;
  workbookId?: string;
  availableFields?: string[];
  onSuccess?: () => void;
  onFieldCreated?: (field: CalculatedFieldDto) => void;
  onParameterCreated?: (param: ParameterDto) => void;
}

export default function CalculatedFieldDialog({
  open,
  onOpenChange,
  datasourceId = "ds-sales-demo",
  workbookId = "wb-default",
  availableFields,
  onSuccess,
  onFieldCreated,
  onParameterCreated,
}: CalculatedFieldDialogProps) {
  const [activeTab, setActiveTab] = useState<"field" | "parameter">("field");
  const toast = useUIStore((s) => s.toast);

  // Calculated Field states
  const [fieldName, setFieldName] = useState("Tỷ suất lợi nhuận");
  const [formula, setFormula] = useState("SUM([Doanh số]) / SUM([Lợi nhuận])");
  const [returnType, setReturnType] = useState("FLOAT");
  const isFormulaEmpty = !formula.trim();
  const [asyncFieldValid, setAsyncFieldValid] = useState(true);
  const [asyncFieldErrorMessage, setAsyncFieldErrorMessage] = useState<string | null>(null);
  const [errorPos, setErrorPos] = useState<number | null>(null);
  const [validating, setValidating] = useState(false);
  const [fieldSaveError, setFieldSaveError] = useState<string | null>(null);
  const [savingField, setSavingField] = useState(false);

  // VAL-VIZ-06: Inline validation for Calculated Field name (1-128 chars, not blank/whitespace)
  const trimmedFieldName = fieldName.trim();
  const fieldNameError =
    trimmedFieldName.length === 0
      ? "Tên trường tính toán không được để trống hoặc chỉ gồm khoảng trắng (VAL-VIZ-06)."
      : trimmedFieldName.length > 128
        ? "Tên trường tính toán tối đa 128 ký tự (VAL-VIZ-06)."
        : null;

  // Derived field validation state
  const fieldValid = !isFormulaEmpty && asyncFieldValid;
  const fieldErrorMessage = isFormulaEmpty
    ? "ERR-VIZ-01: Công thức không được để trống"
    : asyncFieldErrorMessage;

  // Parameter states
  const [paramName, setParamName] = useState("Top N");
  const [dataType, setDataType] = useState("INTEGER");
  const [allowableType, setAllowableType] = useState<"ALL" | "LIST" | "RANGE">("RANGE");
  const [rangeMin, setRangeMin] = useState("1");
  const [rangeMax, setRangeMax] = useState("50");
  const [rangeStep, setRangeStep] = useState("1");
  const [listValues, setListValues] = useState("5, 10, 20, 50");
  const [paramCurrentValue, setParamCurrentValue] = useState("10");
  const [paramSaveError, setParamSaveError] = useState<string | null>(null);
  const [savingParam, setSavingParam] = useState(false);

  const trimmedParamName = paramName.trim();
  const paramNameError =
    trimmedParamName.length === 0
      ? "Tên tham số không được để trống hoặc chỉ gồm khoảng trắng (VAL-VIZ-08)."
      : null;

  // Derived parameter validation state
  const { paramValid, paramError } = useMemo(() => {
    if (!paramCurrentValue.trim()) {
      return {
        paramValid: false,
        paramError: "ERR-VIZ-02: Vui lòng nhập giá trị hiện tại của tham số.",
      };
    }

    if (allowableType === "RANGE") {
      const min = parseFloat(rangeMin);
      const max = parseFloat(rangeMax);
      const curr = parseFloat(paramCurrentValue);

      if (isNaN(curr) || isNaN(min) || isNaN(max)) {
        return {
          paramValid: false,
          paramError: "ERR-VIZ-02: Giá trị tham số và giới hạn phải là số hợp lệ.",
        };
      }
      if (curr < min || curr > max) {
        return {
          paramValid: false,
          paramError: `ERR-VIZ-02: Giá trị ${curr} nằm ngoài phạm vi cho phép [${min}, ${max}].`,
        };
      }
      return { paramValid: true, paramError: null };
    }

    if (allowableType === "LIST") {
      const allowedList = listValues
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (allowedList.length > 0 && !allowedList.includes(paramCurrentValue.trim())) {
        return {
          paramValid: false,
          paramError: `ERR-VIZ-02: Giá trị "${paramCurrentValue}" không nằm trong danh sách giá trị cho phép.`,
        };
      }
      return { paramValid: true, paramError: null };
    }

    return { paramValid: true, paramError: null };
  }, [paramCurrentValue, rangeMin, rangeMax, listValues, allowableType]);

  // Validate formula whenever it changes (with debounce)
  useEffect(() => {
    if (!open || activeTab !== "field" || !formula.trim()) return;

    const timer = setTimeout(async () => {
      setValidating(true);
      try {
        const res = await vizService.validateFormula({
          datasourceId,
          workbookId,
          formula,
          currentFieldName: fieldName,
          existingFieldNames: availableFields,
        });
        if (res.valid) {
          setAsyncFieldValid(true);
          setAsyncFieldErrorMessage(null);
          setErrorPos(null);
        } else {
          setAsyncFieldValid(false);
          const posText = res.errorPosition != null ? ` tại vị trí ${res.errorPosition}` : "";
          setAsyncFieldErrorMessage(
            `${res.errorCode || "ERR-VIZ-01"}: ${res.errorMessage || "Công thức sai cú pháp"}${posText}`,
          );
          setErrorPos(res.errorPosition ?? null);
        }
      } catch (err) {
        const apiErr = extractApiError(err);
        if (apiErr && (apiErr.code || apiErr.message)) {
          // Surface real server-side validation error (e.g. ERR-VIZ-01, ERR-VIZ-03, ERR-VIZ-06)
          setAsyncFieldValid(false);
          const prefix = apiErr.code ? `${apiErr.code}: ` : "";
          setAsyncFieldErrorMessage(`${prefix}${apiErr.message}`);
          setErrorPos(null);
        } else {
          // Fallback client-side syntax checks only when network/offline
          const openBrackets = (formula.match(/\[/g) || []).length;
          const closeBrackets = (formula.match(/\]/g) || []).length;
          const openParens = (formula.match(/\(/g) || []).length;
          const closeParens = (formula.match(/\)/g) || []).length;

          if (openBrackets !== closeBrackets || openParens !== closeParens) {
            setAsyncFieldValid(false);
            setAsyncFieldErrorMessage("ERR-VIZ-01: Công thức thiếu ngoặc đóng/mở");
            setErrorPos(formula.length);
          } else if (
            formula.trim().endsWith("/") ||
            formula.trim().endsWith("+") ||
            formula.trim().endsWith("-") ||
            formula.trim().endsWith("*")
          ) {
            setAsyncFieldValid(false);
            setAsyncFieldErrorMessage("ERR-VIZ-01: Công thức kết thúc bằng toán tử thiếu toán hạng");
            setErrorPos(formula.length);
          } else {
            setAsyncFieldValid(true);
            setAsyncFieldErrorMessage(null);
            setErrorPos(null);
          }
        }
      } finally {
        setValidating(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [formula, fieldName, datasourceId, workbookId, availableFields, open, activeTab]);

  const handleSaveField = async () => {
    setFieldSaveError(null);
    if (!fieldValid || fieldNameError) return;
    setSavingField(true);
    try {
      const saved = await vizService.saveCalculatedField(datasourceId, {
        name: trimmedFieldName,
        formula: formula.trim(),
        returnType,
        workbookId,
        availableFields,
      });
      toast(`Đã tạo trường tính toán "${trimmedFieldName}"`);
      onFieldCreated?.(saved);
      onSuccess?.();
      onOpenChange(false);
    } catch (err) {
      const apiErr = extractApiError(err);
      const msg = apiErr?.code
        ? `${apiErr.code}: ${apiErr.message}`
        : apiErr?.message || "Lỗi lưu trường tính toán";
      setFieldSaveError(msg);
      toast(msg, "error");
    } finally {
      setSavingField(false);
    }
  };

  const handleSaveParameter = async () => {
    setParamSaveError(null);
    if (!paramValid || paramNameError) return;
    setSavingParam(true);
    try {
      const config: Record<string, unknown> =
        allowableType === "RANGE"
          ? { min: parseFloat(rangeMin), max: parseFloat(rangeMax), step: parseFloat(rangeStep) }
          : allowableType === "LIST"
            ? { values: listValues.split(",").map((s) => s.trim()) }
            : {};

      const saved = await vizService.saveParameter(workbookId, {
        name: trimmedParamName,
        dataType,
        allowableValuesType: allowableType,
        allowableValuesConfig: config,
        currentValue: paramCurrentValue.trim(),
      });
      toast(`Đã tạo tham số "${trimmedParamName}"`);
      onParameterCreated?.(saved);
      onSuccess?.();
      onOpenChange(false);
    } catch (err) {
      const apiErr = extractApiError(err);
      const msg = apiErr?.code
        ? `${apiErr.code}: ${apiErr.message}`
        : apiErr?.message || "Lỗi lưu tham số";
      setParamSaveError(msg);
      toast(msg, "error");
    } finally {
      setSavingParam(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Tạo trường tính toán & Tham số (UC16)"
      className="max-w-3xl"
    >
      <Tabs
        defaultValue="field"
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "field" | "parameter")}
      >
        <TabsList>
          <TabsTrigger value="field">Trường tính toán (Calculated Field)</TabsTrigger>
          <TabsTrigger value="parameter">Tham số (Parameter)</TabsTrigger>
        </TabsList>

        {/* Tab 1: Calculated Field */}
        <TabsContent value="field" className="pt-4">
          <div className="grid grid-cols-[1fr_180px] gap-3">
            <div>
              <Label required>Tên trường tính toán</Label>
              <Input
                value={fieldName}
                onChange={(e) => {
                  setFieldName(e.target.value);
                  setFieldSaveError(null);
                }}
                aria-invalid={Boolean(fieldNameError)}
                className={fieldNameError ? "border-primary" : ""}
                placeholder="Ví dụ: Tỷ suất lợi nhuận"
              />
              {fieldNameError && (
                <div role="alert" className="mt-1 text-xs text-primary">
                  {fieldNameError}
                </div>
              )}
            </div>
            <div>
              <Label>Kiểu dữ liệu trả về</Label>
              <select
                className="h-10 w-full rounded-lg border bg-white px-3 text-sm"
                value={returnType}
                onChange={(e) => setReturnType(e.target.value)}
              >
                <option value="FLOAT">Số thực (Float)</option>
                <option value="INTEGER">Số nguyên (Integer)</option>
                <option value="STRING">Chuỗi (String)</option>
                <option value="BOOLEAN">Logic (Boolean)</option>
                <option value="DATE">Ngày tháng (Date)</option>
              </select>
            </div>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-[1fr_190px]">
            <div>
              <div className="flex items-center justify-between">
                <Label required>Công thức tính toán</Label>
                <span className="text-xs text-muted-foreground">{formula.length} / 8.000</span>
              </div>
              <Textarea
                className="mt-1 min-h-44 font-mono text-xs"
                value={formula}
                onChange={(e) => {
                  setFormula(e.target.value);
                  setFieldSaveError(null);
                }}
                maxLength={8000}
                placeholder="Ví dụ: SUM([Doanh số]) / SUM([Lợi nhuận])"
              />
              {errorPos != null && (
                <div className="mt-1 text-xs text-primary font-mono">
                  Lỗi tại ký tự thứ: {errorPos}
                </div>
              )}
              {availableFields && availableFields.length > 0 && (
                <div className="mt-2">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    Trường trong nguồn dữ liệu hiện tại (bấm để chèn):
                  </div>
                  <div className="mt-1 flex max-h-16 flex-wrap gap-1 overflow-y-auto">
                    {availableFields.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() =>
                          setFormula((prev) =>
                            prev.trim() ? `${prev} [${col}]` : `[${col}]`,
                          )
                        }
                        className="rounded border bg-white px-2 py-0.5 font-mono text-[11px] text-ink hover:border-primary hover:text-primary"
                      >
                        [{col}]
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-lg border bg-muted p-3">
              <div className="mb-2 text-xs font-semibold">Chèn hàm mẫu</div>
              <div className="space-y-1">
                {[
                  "SUM([Doanh số])",
                  "AVG([Lợi nhuận])",
                  "COUNT([Mã đơn])",
                  "IF [Doanh số] > 100 THEN 'Cao' ELSE 'Thấp' END",
                  "YEAR([Ngày đặt hàng])",
                  "ZN([Lợi nhuận])",
                ].map((fn) => (
                  <button
                    key={fn}
                    type="button"
                    onClick={() => setFormula((f) => f + " " + fn)}
                    className="block w-full truncate rounded px-2 py-1 text-left text-xs hover:bg-white hover:text-primary transition-colors"
                    title={fn}
                  >
                    {fn}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Validation Status Banner */}
          <div
            className={`mt-3 flex items-center gap-2 rounded-lg border p-3 text-xs transition-colors ${
              validating
                ? "border-muted bg-muted text-muted-foreground"
                : fieldValid
                  ? "border-green-200 bg-green-50 text-green-700"
                  : "border-primary-border bg-primary-tint text-primary"
            }`}
          >
            {validating ? (
              <span>Đang kiểm tra cú pháp công thức...</span>
            ) : fieldValid ? (
              <>
                <CheckCircle2 className="size-4 shrink-0 text-green-600" />
                <span>Công thức hợp lệ và sẵn sàng tính toán.</span>
              </>
            ) : (
              <>
                <AlertCircle className="size-4 shrink-0 text-primary" />
                <span className="font-medium">{fieldErrorMessage}</span>
              </>
            )}
          </div>

          {/* Save API Error Banner (e.g., ERR-VIZ-05 duplicate name) */}
          {fieldSaveError && (
            <div
              role="alert"
              className="mt-2 flex items-center gap-2 rounded-lg border border-primary-border bg-primary-tint p-3 text-xs text-primary"
            >
              <AlertCircle className="size-4 shrink-0 text-primary" />
              <span className="font-medium">{fieldSaveError}</span>
            </div>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => onOpenChange(false)}>Hủy</Button>
            <Button
              variant="primary"
              loading={savingField}
              disabled={!fieldValid || Boolean(fieldNameError) || validating || savingField}
              onClick={() => void handleSaveField()}
            >
              Lưu trường tính toán
            </Button>
          </div>
        </TabsContent>

        {/* Tab 2: Parameter */}
        <TabsContent value="parameter" className="space-y-4 pt-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label required>Tên tham số</Label>
              <Input
                value={paramName}
                onChange={(e) => {
                  setParamName(e.target.value);
                  setParamSaveError(null);
                }}
                aria-invalid={Boolean(paramNameError)}
                className={paramNameError ? "border-primary" : ""}
                placeholder="Ví dụ: Top N hoặc Ngưỡng doanh thu"
              />
              {paramNameError && (
                <div role="alert" className="mt-1 text-xs text-primary">
                  {paramNameError}
                </div>
              )}
            </div>
            <div>
              <Label>Kiểu dữ liệu</Label>
              <select
                className="h-10 w-full rounded-lg border bg-white px-3 text-sm"
                value={dataType}
                onChange={(e) => setDataType(e.target.value)}
              >
                <option value="INTEGER">Số nguyên (Integer)</option>
                <option value="FLOAT">Số thực (Float)</option>
                <option value="STRING">Chuỗi (String)</option>
                <option value="BOOLEAN">Logic (Boolean)</option>
                <option value="DATE">Ngày tháng (Date)</option>
              </select>
            </div>
          </div>

          <div>
            <Label>Giá trị cho phép</Label>
            <div className="mt-1 flex gap-4">
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="radio"
                  name="allowableType"
                  checked={allowableType === "ALL"}
                  onChange={() => setAllowableType("ALL")}
                  className="accent-primary"
                />
                Tất cả (All)
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="radio"
                  name="allowableType"
                  checked={allowableType === "RANGE"}
                  onChange={() => setAllowableType("RANGE")}
                  className="accent-primary"
                />
                Phạm vi (Range)
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="radio"
                  name="allowableType"
                  checked={allowableType === "LIST"}
                  onChange={() => setAllowableType("LIST")}
                  className="accent-primary"
                />
                Danh sách (List)
              </label>
            </div>
          </div>

          {allowableType === "RANGE" && (
            <div className="grid grid-cols-3 gap-3 rounded-lg border bg-muted/40 p-3">
              <div>
                <Label>Giá trị nhỏ nhất (Min)</Label>
                <Input value={rangeMin} onChange={(e) => setRangeMin(e.target.value)} />
              </div>
              <div>
                <Label>Giá trị lớn nhất (Max)</Label>
                <Input value={rangeMax} onChange={(e) => setRangeMax(e.target.value)} />
              </div>
              <div>
                <Label>Bước nhảy (Step)</Label>
                <Input value={rangeStep} onChange={(e) => setRangeStep(e.target.value)} />
              </div>
            </div>
          )}

          {allowableType === "LIST" && (
            <div className="rounded-lg border bg-muted/40 p-3">
              <Label>Danh sách giá trị cho phép (phân cách bởi dấu phẩy)</Label>
              <Input
                value={listValues}
                onChange={(e) => setListValues(e.target.value)}
                placeholder="5, 10, 20, 50"
              />
            </div>
          )}

          <div>
            <Label required>Giá trị hiện tại</Label>
            <Input
              value={paramCurrentValue}
              onChange={(e) => {
                setParamCurrentValue(e.target.value);
                setParamSaveError(null);
              }}
              placeholder="Nhập giá trị mặc định..."
            />
          </div>

          {/* Parameter Error/Success Banner */}
          <div
            className={`flex items-center gap-2 rounded-lg border p-3 text-xs transition-colors ${
              paramValid
                ? "border-green-200 bg-green-50 text-green-700"
                : "border-primary-border bg-primary-tint text-primary"
            }`}
          >
            {paramValid ? (
              <>
                <CheckCircle2 className="size-4 shrink-0 text-green-600" />
                <span>Giá trị tham số nằm trong phạm vi cho phép.</span>
              </>
            ) : (
              <>
                <AlertCircle className="size-4 shrink-0 text-primary" />
                <span className="font-medium">{paramError}</span>
              </>
            )}
          </div>

          {paramSaveError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-primary-border bg-primary-tint p-3 text-xs text-primary"
            >
              <AlertCircle className="size-4 shrink-0 text-primary" />
              <span className="font-medium">{paramSaveError}</span>
            </div>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => onOpenChange(false)}>Hủy</Button>
            <Button
              variant="primary"
              loading={savingParam}
              disabled={!paramValid || Boolean(paramNameError) || savingParam}
              onClick={() => void handleSaveParameter()}
            >
              Lưu tham số
            </Button>
          </div>
        </TabsContent>
      </Tabs>
    </Dialog>
  );
}
