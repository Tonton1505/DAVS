import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  GitFork,
  Link2,
  Play,
  Plus,
  Redo2,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { useNavigate, useParams } from "react-router";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  FieldPill,
  Input,
  Progress,
  Select,
} from "../../components/ui";
import SplitScreen from "../../components/split-screen/SplitScreen";
import {
  datasourceService,
  type DatasourceDto,
  type DiscoveredTableDto,
} from "../../services/datasource.service";
import {
  prepService,
  type ColumnProfileDto,
  type PrepStepDto,
  type PrepStepType,
} from "../../services/prep.service";
import { useUIStore } from "../../stores/ui.store";
import {
  formatApiErrorMessage,
  normalizeCanonicalDataType,
  VAL_DAT_17_DATA_TYPES,
} from "../../utils/semantic-types";

const STEP_TYPES: Array<{ type: PrepStepType; label: string }> = [
  { type: "FILTER", label: "Lọc (Filter)" },
  { type: "REPLACE_NULL", label: "Thay Null" },
  { type: "DEDUPE", label: "Loại trùng" },
  { type: "RENAME", label: "Đổi tên cột" },
  { type: "DROP", label: "Bỏ cột" },
  { type: "CAST", label: "Đổi kiểu" },
  { type: "JOIN", label: "Ghép bảng (Join)" },
  { type: "UNION", label: "Hợp bảng (Union)" },
  { type: "PIVOT", label: "Xoay bảng (Pivot)" },
  { type: "AGGREGATE", label: "Gộp nhóm (Aggregate)" },
];

const JOIN_TYPE_OPTIONS = [
  { value: "INNER", label: "Inner Join (Khớp cả hai)" },
  { value: "LEFT", label: "Left Join (Giữ bảng trái)" },
  { value: "RIGHT", label: "Right Join (Giữ bảng phải)" },
  { value: "FULL", label: "Full Outer Join (Giữ tất cả)" },
] as const;

const INITIAL_STEPS: PrepStepDto[] = [
  {
    id: "step-1",
    type: "FILTER",
    name: "Lọc",
    config: { field: "sales", condition: "sales IS NOT NULL" },
  },
  {
    id: "step-2",
    type: "REPLACE_NULL",
    name: "Thay Null",
    config: { field: "profit", value: "0", condition: "profit IS NULL -> 0" },
  },
  {
    id: "step-3",
    type: "DEDUPE",
    name: "Loại trùng",
    config: { field: "order_id" },
  },
];

const DEFAULT_PROFILES: ColumnProfileDto[] = [
  {
    fieldName: "Ngày đặt hàng",
    dataType: "DATE",
    role: "DIMENSION",
    rowCount: 1204330,
    nullCount: 13247,
    nullPercent: 1.1,
    distinctCount: 365,
    duplicateCount: 0,
    minValue: "2026-01-01",
    maxValue: "2026-12-31",
  },
  {
    fieldName: "Vùng",
    dataType: "STRING",
    role: "DIMENSION",
    rowCount: 1204330,
    nullCount: 4817,
    nullPercent: 0.4,
    distinctCount: 3,
    duplicateCount: 12,
    minValue: null,
    maxValue: null,
  },
  {
    fieldName: "Doanh số",
    dataType: "NUMBER",
    role: "MEASURE",
    rowCount: 1204330,
    nullCount: 13247,
    nullPercent: 1.1,
    distinctCount: 89400,
    duplicateCount: 45,
    minValue: "100000",
    maxValue: "500000000",
  },
  {
    fieldName: "Lợi nhuận",
    dataType: "NUMBER",
    role: "MEASURE",
    rowCount: 1204330,
    nullCount: 86711,
    nullPercent: 7.2,
    distinctCount: 54200,
    duplicateCount: 312,
    minValue: "-10000000",
    maxValue: "120000000",
  },
];

const FALLBACK_SAMPLE_ROWS: Array<Record<string, unknown>> = [
  {
    order_date: "31/10/2026",
    region: "Miền Nam",
    sales: 240000000,
    profit: 42000000,
  },
  {
    order_date: "30/10/2026",
    region: "Miền Bắc",
    sales: 205000000,
    profit: 38000000,
  },
];

const OFFLINE_SECONDARY_TABLE: DiscoveredTableDto = {
  tableName: "KhachHang",
  schemaName: "public",
  rowCount: 120,
  suggestedMode: "LIVE",
  columns: [
    { name: "Ma_KH", dataType: "STRING", defaultRole: "DIMENSION" },
    { name: "Ten_KH", dataType: "STRING", defaultRole: "DIMENSION" },
    { name: "Phan_Khuc", dataType: "STRING", defaultRole: "DIMENSION" },
    { name: "Diem_Tin_Cay", dataType: "NUMBER", defaultRole: "MEASURE" },
  ],
  previewRows: [
    { Ma_KH: "KH01", Ten_KH: "Công ty Minh Phát", Phan_Khuc: "Doanh nghiệp", Diem_Tin_Cay: 95 },
    { Ma_KH: "KH02", Ten_KH: "Công ty Hòa Bình", Phan_Khuc: "Bán lẻ", Diem_Tin_Cay: 88 },
  ],
};

function validateStepConfig(step: PrepStepDto, index: number): string | null {
  const cfg = step.config ?? {};
  const cond = String(cfg.condition ?? cfg.expression ?? "").toUpperCase();
  if (Boolean(cfg.invalid) || cond.includes("INVALID") || cond.includes("SYNTAX_ERROR")) {
    return `[ERR-DAT-05] Bước "${step.name}" tại vị trí #${index + 1} có biểu thức không hợp lệ: "${String(cfg.condition ?? "")}"`;
  }
  if (step.type === "JOIN") {
    const rightTable = String(cfg.rightTable ?? "").trim();
    const leftKey = String(cfg.leftKey ?? "").trim();
    const rightKey = String(cfg.rightKey ?? "").trim();
    const leftType = normalizeCanonicalDataType(String(cfg.leftKeyType ?? "STRING"));
    const rightType = normalizeCanonicalDataType(String(cfg.rightKeyType ?? "STRING"));
    if (!rightTable || !leftKey || !rightKey) {
      return `[ERR-DAT-06] Bước Ghép bảng (Join) #${index + 1} chưa chọn đầy đủ bảng thứ 2 và khóa Join.`;
    }
    if (leftType !== rightType) {
      return `[ERR-DAT-06] Hai trường khóa Join khác kiểu dữ liệu (${leftKey}: ${leftType} ≠ ${rightKey}: ${rightType}). Hãy đổi kiểu hoặc chọn trường khác.`;
    }
  }
  return null;
}

function findFirstStepValidationError(
  stepList: PrepStepDto[],
): { index: number; message: string } | null {
  for (let i = 0; i < stepList.length; i++) {
    const msg = validateStepConfig(stepList[i], i);
    if (msg) {
      return { index: i, message: msg };
    }
  }
  return null;
}

function buildProfilesFromTable(table: DiscoveredTableDto): ColumnProfileDto[] {
  const rowCount = table.rowCount || table.previewRows.length || 0;
  return table.columns.map((col) => ({
    fieldName: col.name,
    dataType: normalizeCanonicalDataType(col.dataType),
    role: col.defaultRole,
    rowCount,
    nullCount: 0,
    nullPercent: 0,
    distinctCount: Math.max(1, table.previewRows.length),
    duplicateCount: 0,
    minValue: null,
    maxValue: null,
  }));
}

function formatPreviewCell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") return value.toLocaleString("vi-VN");
  if (typeof value === "boolean") return value ? "True" : "False";
  return String(value);
}

export default function DataPrepPage() {
  const nav = useNavigate();
  const params = useParams();
  const routeId = params.id ?? params.flowId ?? "10000000-0000-0000-0000-000000000001";
  const isFlowRoute = Boolean(params.flowId);
  const toast = useUIStore((s) => s.toast);

  const [datasourceId, setDatasourceId] = useState<string>(routeId);
  const [datasourceName, setDatasourceName] = useState<string>("Nguồn dữ liệu");
  const [flowId, setFlowId] = useState<string | null>(null);
  const [flowName, setFlowName] = useState("Chuẩn hóa dữ liệu bán hàng");
  const [steps, setSteps] = useState<PrepStepDto[]>(INITIAL_STEPS);
  const [undoStack, setUndoStack] = useState<PrepStepDto[][]>([]);
  const [redoStack, setRedoStack] = useState<PrepStepDto[][]>([]);
  const [selectedStepId, setSelectedStepId] = useState<string>("step-2");

  const [stepTypeDraft, setStepTypeDraft] = useState<PrepStepType>("REPLACE_NULL");
  const [fieldDraft, setFieldDraft] = useState("Doanh số");
  const [conditionDraft, setConditionDraft] = useState("Doanh_so IS NULL → 0");
  const [castTypeDraft, setCastTypeDraft] = useState("STRING");
  const [failOnRunDraft, setFailOnRunDraft] = useState(false);

  // JOIN / UNION secondary table & keys
  const [joinTypeDraft, setJoinTypeDraft] = useState("INNER");
  const [rightDatasourceIdDraft, setRightDatasourceIdDraft] = useState<string>(routeId);
  const [rightTableDraft, setRightTableDraft] = useState<string>("");
  const [leftKeyDraft, setLeftKeyDraft] = useState<string>("");
  const [leftKeyTypeDraft, setLeftKeyTypeDraft] = useState<string>("STRING");
  const [rightKeyDraft, setRightKeyDraft] = useState<string>("");
  const [rightKeyTypeDraft, setRightKeyTypeDraft] = useState<string>("STRING");

  const [datasources, setDatasources] = useState<DatasourceDto[]>([]);
  const [tablesByDs, setTablesByDs] = useState<Record<string, DiscoveredTableDto[]>>({});
  const [profiles, setProfiles] = useState<ColumnProfileDto[]>(DEFAULT_PROFILES);
  const [previewRows, setPreviewRows] =
    useState<Array<Record<string, unknown>>>(FALLBACK_SAMPLE_ROWS);

  const [running, setRunning] = useState(0);
  const [savingFlow, setSavingFlow] = useState(false);
  const savingFlowRef = useRef(false);
  const [failedStepIndex, setFailedStepIndex] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const stepIdCounterRef = useRef(10);

  const primaryTables = useMemo(() => tablesByDs[datasourceId] ?? [], [tablesByDs, datasourceId]);

  const leftFieldOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const col of primaryTables[0]?.columns ?? []) {
      map.set(col.name, normalizeCanonicalDataType(col.dataType));
    }
    for (const prof of profiles) {
      if (!map.has(prof.fieldName)) {
        map.set(prof.fieldName, normalizeCanonicalDataType(prof.dataType));
      }
    }
    if (previewRows.length > 0) {
      for (const k of Object.keys(previewRows[0])) {
        if (!map.has(k)) {
          map.set(k, typeof previewRows[0][k] === "number" ? "NUMBER" : "STRING");
        }
      }
    }
    if (fieldDraft && map.size === 0) {
      map.set(fieldDraft, "STRING");
    }
    return Array.from(map.entries()).map(([name, dataType]) => ({ name, dataType }));
  }, [primaryTables, profiles, previewRows, fieldDraft]);

  const secondaryTables = useMemo(() => {
    const tables = tablesByDs[rightDatasourceIdDraft] ?? [];
    if (tables.length > 1 && rightDatasourceIdDraft === datasourceId) {
      return tables;
    }
    if (tables.length > 0) {
      return tables;
    }
    return datasources.length === 0 ? [OFFLINE_SECONDARY_TABLE] : [];
  }, [tablesByDs, rightDatasourceIdDraft, datasourceId, datasources.length]);

  const effectiveRightTable = useMemo(() => {
    if (rightTableDraft && secondaryTables.some((t) => t.tableName === rightTableDraft)) {
      return rightTableDraft;
    }
    return (
      secondaryTables.find((t) => t.tableName !== primaryTables[0]?.tableName)?.tableName ??
      secondaryTables[0]?.tableName ??
      ""
    );
  }, [rightTableDraft, secondaryTables, primaryTables]);

  const selectedSecondaryTable = useMemo(
    () =>
      secondaryTables.find((t) => t.tableName === effectiveRightTable) ??
      secondaryTables[0] ??
      null,
    [secondaryTables, effectiveRightTable],
  );

  const rightFieldOptions = useMemo(() => {
    const cols = selectedSecondaryTable?.columns ?? [];
    return cols.map((c) => ({
      name: c.name,
      dataType: normalizeCanonicalDataType(c.dataType),
    }));
  }, [selectedSecondaryTable]);

  const effectiveLeftKey = useMemo(
    () => leftKeyDraft || leftFieldOptions[0]?.name || "",
    [leftKeyDraft, leftFieldOptions],
  );

  const effectiveRightKey = useMemo(() => {
    if (
      rightKeyDraft &&
      (rightFieldOptions.length === 0 || rightFieldOptions.some((c) => c.name === rightKeyDraft))
    ) {
      return rightKeyDraft;
    }
    return rightFieldOptions[0]?.name ?? "";
  }, [rightKeyDraft, rightFieldOptions]);

  const loadTablesForDatasource = useCallback(async (dsId: string) => {
    if (!dsId || typeof datasourceService.listTables !== "function") return [];
    try {
      const tables = await datasourceService.listTables(dsId);
      if (Array.isArray(tables)) {
        setTablesByDs((prev) => ({ ...prev, [dsId]: tables }));
        return tables;
      }
    } catch {
      // Ignore table lookup failures
    }
    return [];
  }, []);

  const refreshPreview = useCallback(
    async (
      nextSteps: PrepStepDto[],
      targetFlowId?: string | null,
      options?: { suppressError?: boolean },
    ) => {
      const activeId = targetFlowId ?? flowId ?? datasourceId;
      const localErr = findFirstStepValidationError(nextSteps);
      try {
        const preview = await prepService.previewFlow(activeId, { steps: nextSteps });
        if (Array.isArray(preview?.profile) && (preview.profile.length > 0 || preview.rowCount === 0)) {
          setProfiles(preview.profile);
        }
        if (
          Array.isArray(preview?.rows) &&
          (preview.rows.length > 0 ||
            (Array.isArray(preview.profile) && preview.profile.length > 0) ||
            preview.rowCount === 0)
        ) {
          setPreviewRows(preview.rows);
        }
        if (localErr) {
          setFailedStepIndex(localErr.index);
          setErrorMessage(localErr.message);
        } else {
          setFailedStepIndex(null);
          setErrorMessage(null);
        }
      } catch (err) {
        if (options?.suppressError) return;
        const anyErr = err as Error & { details?: Record<string, unknown> };
        const formatted = formatApiErrorMessage(
          err,
          "Bước xử lý trong luồng chuẩn bị dữ liệu không hợp lệ (ERR-DAT-05).",
        );
        const stepIdx =
          typeof anyErr?.details?.stepIndex === "number"
            ? anyErr.details.stepIndex
            : (localErr?.index ?? nextSteps.findIndex((s) => s.id === selectedStepId));
        setFailedStepIndex(stepIdx >= 0 ? stepIdx : 0);
        setErrorMessage(localErr?.message ?? formatted.message);
      }
    },
    [flowId, datasourceId, selectedStepId],
  );

  const hydrateStepDraft = useCallback(
    (step: PrepStepDto, leftOpts = leftFieldOptions, rightTables = secondaryTables) => {
      setSelectedStepId(step.id);
      setStepTypeDraft(step.type);
      const cfg = step.config ?? {};
      const defaultField = leftOpts[0]?.name ?? "Doanh số";
      setFieldDraft(String(cfg.field ?? defaultField));
      setConditionDraft(String(cfg.condition ?? cfg.expression ?? "Doanh_so IS NULL → 0"));
      setCastTypeDraft(normalizeCanonicalDataType(String(cfg.targetType ?? "STRING")));
      setFailOnRunDraft(Boolean(cfg.failOnRun));

      setJoinTypeDraft(String(cfg.joinType ?? "INNER").toUpperCase());
      const nextRightDs = String(cfg.rightDatasourceId ?? rightDatasourceIdDraft ?? datasourceId);
      setRightDatasourceIdDraft(nextRightDs);
      const fallbackRightTable =
        rightTables.find((t) => t.tableName !== primaryTables[0]?.tableName)?.tableName ??
        rightTables[0]?.tableName ??
        "";
      const nextRightTable = String(cfg.rightTable ?? fallbackRightTable);
      setRightTableDraft(nextRightTable);

      const nextLeftKey = String(cfg.leftKey ?? leftOpts[0]?.name ?? "");
      setLeftKeyDraft(nextLeftKey);
      const matchedLeftCol = leftOpts.find((c) => c.name === nextLeftKey);
      setLeftKeyTypeDraft(
        normalizeCanonicalDataType(String(cfg.leftKeyType ?? matchedLeftCol?.dataType ?? "STRING")),
      );

      const matchedTable =
        rightTables.find((t) => t.tableName === nextRightTable) ?? rightTables[0];
      const nextRightKey = String(cfg.rightKey ?? matchedTable?.columns[0]?.name ?? "");
      setRightKeyDraft(nextRightKey);
      const matchedRightCol = matchedTable?.columns.find((c) => c.name === nextRightKey);
      setRightKeyTypeDraft(
        normalizeCanonicalDataType(
          String(cfg.rightKeyType ?? matchedRightCol?.dataType ?? "STRING"),
        ),
      );
    },
    [leftFieldOptions, secondaryTables, rightDatasourceIdDraft, datasourceId, primaryTables],
  );

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      let effectiveDsId = routeId;
      let loadedFlow: Awaited<ReturnType<typeof prepService.getFlow>> | null = null;

      if (isFlowRoute && typeof prepService.getFlow === "function") {
        try {
          loadedFlow = await prepService.getFlow(routeId);
          if (loadedFlow?.datasourceId) {
            effectiveDsId = loadedFlow.datasourceId;
          }
        } catch {
          // Ignore flow load fallback
        }
      } else {
        let listedSuccessfully = false;
        if (typeof prepService.listFlows === "function") {
          try {
            const flows = await prepService.listFlows(routeId);
            if (Array.isArray(flows)) {
              listedSuccessfully = true;
              if (flows.length > 0) {
                loadedFlow = flows[0];
              }
            }
          } catch {
            // Fall through when listFlows is unavailable/offline
          }
        }
        if (!listedSuccessfully && !loadedFlow && typeof prepService.getFlow === "function") {
          try {
            const maybeFlow = await prepService.getFlow(routeId);
            if (maybeFlow && maybeFlow.id) {
              loadedFlow = maybeFlow;
              if (maybeFlow.datasourceId) effectiveDsId = maybeFlow.datasourceId;
            }
          } catch {
            // New datasource without saved flow yet
          }
        }
      }

      if (cancelled) return;
      setDatasourceId(effectiveDsId);

      let resolvedDsName = "";
      if (typeof datasourceService.getById === "function") {
        try {
          const ds = await datasourceService.getById(effectiveDsId);
          if (!cancelled && ds?.name) {
            resolvedDsName = ds.name;
            setDatasourceName(ds.name);
          }
        } catch {
          // Ignore metadata lookup failure
        }
      }

      const dsTables = await loadTablesForDatasource(effectiveDsId);
      if (cancelled) return;

      if (typeof datasourceService.list === "function") {
        try {
          const list = await datasourceService.list();
          if (!cancelled && Array.isArray(list)) {
            setDatasources(list);
            if (dsTables.length <= 1) {
              const other = list.find((d) => d.id !== effectiveDsId);
              if (other) {
                setRightDatasourceIdDraft(other.id);
                void loadTablesForDatasource(other.id);
              }
            }
          }
        } catch {
          // Ignore catalog lookup failure
        }
      }

      if (dsTables.length > 0) {
        if (dsTables[0].columns.length > 0) {
          setProfiles(buildProfilesFromTable(dsTables[0]));
        }
        if (dsTables[0].previewRows.length > 0) {
          setPreviewRows(dsTables[0].previewRows);
        }
      }

      const realColumns = dsTables[0]?.columns ?? [];
      const hasLegacyDemoColumn = realColumns.some(
        (c) => c.name.toLowerCase() === "sales" || c.name.toLowerCase() === "doanh_so",
      );
      let activeSteps: PrepStepDto[] = INITIAL_STEPS;

      if (loadedFlow && loadedFlow.steps && loadedFlow.steps.length > 0) {
        activeSteps = loadedFlow.steps;
      } else if (!loadedFlow && realColumns.length > 0 && !hasLegacyDemoColumn) {
        const firstCol = realColumns[0].name;
        activeSteps = [
          {
            id: "step-1",
            type: "FILTER",
            name: "Lọc",
            config: {
              field: firstCol,
              operator: "NOT_NULL",
              condition: `${firstCol} IS NOT NULL`,
            },
          },
        ];
        setFlowName(`Chuẩn hóa ${resolvedDsName || dsTables[0].tableName}`);
        setSteps(activeSteps);
        setSelectedStepId("step-1");
        setStepTypeDraft("FILTER");
        setFieldDraft(firstCol);
        setConditionDraft(`${firstCol} IS NOT NULL`);
      }

      if (loadedFlow) {
        setFlowId(loadedFlow.id);
        setFlowName(loadedFlow.name);
        setSteps(activeSteps);
        setSelectedStepId(activeSteps[0].id);
        setStepTypeDraft(activeSteps[0].type);
        const firstCfg = activeSteps[0].config ?? {};
        if (typeof firstCfg.field === "string" && firstCfg.field) {
          setFieldDraft(firstCfg.field);
        }
        if (typeof firstCfg.condition === "string") {
          setConditionDraft(firstCfg.condition);
        }
      }

      if (loadedFlow || dsTables.length > 0) {
        await refreshPreview(activeSteps, loadedFlow?.id ?? effectiveDsId, {
          suppressError: !loadedFlow,
        });
      }
    }

    void loadInitial();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeId, isFlowRoute]);

  const selectedStep = steps.find((s) => s.id === selectedStepId) ?? steps[0] ?? null;

  function selectStep(step: PrepStepDto) {
    hydrateStepDraft(step);
    const cfgDs = String(step.config?.rightDatasourceId ?? "");
    if (cfgDs && !tablesByDs[cfgDs]) {
      void loadTablesForDatasource(cfgDs);
    }
  }

  function handleStepTypeChange(nextType: PrepStepType) {
    setStepTypeDraft(nextType);
    if (nextType === "JOIN" || nextType === "UNION") {
      if (!leftKeyDraft && leftFieldOptions[0]) {
        setLeftKeyDraft(leftFieldOptions[0].name);
        setLeftKeyTypeDraft(normalizeCanonicalDataType(leftFieldOptions[0].dataType));
      }
      const tbl = selectedSecondaryTable ?? secondaryTables[0];
      if (tbl) {
        if (!rightTableDraft) setRightTableDraft(tbl.tableName);
        if (!rightKeyDraft && tbl.columns[0]) {
          setRightKeyDraft(tbl.columns[0].name);
          setRightKeyTypeDraft(normalizeCanonicalDataType(tbl.columns[0].dataType));
        }
      }
    }
  }

  function commitSteps(nextSteps: PrepStepDto[]) {
    setUndoStack((prev) => [...prev, steps]);
    setRedoStack([]);
    setSteps(nextSteps);
    void refreshPreview(nextSteps);
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, steps]);
    setSteps(previous);
    void refreshPreview(previous);
  }

  function handleRedo() {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, steps]);
    setSteps(next);
    void refreshPreview(next);
  }

  function handleInsertStepAfter(index: number, presetType: PrepStepType = "AGGREGATE") {
    const label = STEP_TYPES.find((t) => t.type === presetType)?.label.split(" (")[0] ?? presetType;
    const newStep: PrepStepDto = {
      id: `step-${++stepIdCounterRef.current}-${steps.length + 1}`,
      type: presetType,
      name: label,
      config:
        presetType === "JOIN"
          ? {
              joinType: joinTypeDraft,
              rightDatasourceId: rightDatasourceIdDraft,
              rightTable: effectiveRightTable,
              leftKey: effectiveLeftKey,
              leftKeyType: leftKeyTypeDraft,
              rightKey: effectiveRightKey,
              rightKeyType: rightKeyTypeDraft,
            }
          : {
              field: leftFieldOptions[0]?.name ?? "Doanh số",
              condition: presetType === "AGGREGATE" ? "SUM(sales)" : "",
            },
    };
    const nextSteps = [...steps.slice(0, index + 1), newStep, ...steps.slice(index + 1)];
    commitSteps(nextSteps);
    hydrateStepDraft(newStep);
  }

  function handleDeleteStep(stepId: string) {
    if (steps.length <= 1) return;
    const nextSteps = steps.filter((s) => s.id !== stepId);
    commitSteps(nextSteps);
    if (selectedStepId === stepId && nextSteps[0]) {
      hydrateStepDraft(nextSteps[0]);
    }
  }

  function buildUpdatedStep(baseStep: PrepStepDto): PrepStepDto {
    const stepLabel =
      STEP_TYPES.find((t) => t.type === stepTypeDraft)?.label.split(" (")[0] ?? baseStep.name;

    if (stepTypeDraft === "JOIN") {
      return {
        ...baseStep,
        type: "JOIN",
        name: stepLabel,
        config: {
          field: `${effectiveRightTable || "Bảng 2"} (${effectiveLeftKey} = ${effectiveRightKey})`,
          joinType: joinTypeDraft,
          rightDatasourceId: rightDatasourceIdDraft,
          rightTable: effectiveRightTable,
          leftKey: effectiveLeftKey,
          leftKeyType: leftKeyTypeDraft,
          rightKey: effectiveRightKey,
          rightKeyType: rightKeyTypeDraft,
          failOnRun: failOnRunDraft,
        },
      };
    }

    if (stepTypeDraft === "UNION") {
      return {
        ...baseStep,
        type: "UNION",
        name: stepLabel,
        config: {
          field: effectiveRightTable || "Bảng hợp",
          rightDatasourceId: rightDatasourceIdDraft,
          rightTable: effectiveRightTable,
          failOnRun: failOnRunDraft,
        },
      };
    }

    const isInvalidExpr =
      conditionDraft.toUpperCase().includes("INVALID") ||
      conditionDraft.toUpperCase().includes("SYNTAX_ERROR");

    const trimmedCond = conditionDraft.trim();
    const extraCfg: Record<string, unknown> = {};

    if (stepTypeDraft === "RENAME") {
      let targetColName = trimmedCond;
      if (trimmedCond.includes("->")) {
        targetColName = trimmedCond.slice(trimmedCond.indexOf("->") + 2).trim();
      } else if (trimmedCond.includes("→")) {
        targetColName = trimmedCond.slice(trimmedCond.indexOf("→") + 1).trim();
      }
      targetColName = targetColName.replace(/^['"]|['"]$/g, "");
      if (targetColName) {
        extraCfg.newName = targetColName;
      }
    } else if (stepTypeDraft === "FILTER") {
      if (!trimmedCond || trimmedCond.toUpperCase().includes("IS NOT NULL")) {
        extraCfg.operator = "NOT_NULL";
        extraCfg.value = "";
      } else {
        let rhs = trimmedCond;
        if (fieldDraft && rhs.toLowerCase().startsWith(fieldDraft.toLowerCase())) {
          rhs = rhs.slice(fieldDraft.length).trim();
        }
        const cleanVal = (s: string) => s.trim().replace(/^['"]|['"]$/g, "");
        if (rhs.startsWith(">=")) {
          extraCfg.operator = "GTE";
          extraCfg.value = cleanVal(rhs.slice(2));
        } else if (rhs.startsWith("<=")) {
          extraCfg.operator = "LTE";
          extraCfg.value = cleanVal(rhs.slice(2));
        } else if (rhs.startsWith("!=")) {
          extraCfg.operator = "NOT_EQUALS";
          extraCfg.value = cleanVal(rhs.slice(2));
        } else if (rhs.startsWith(">")) {
          extraCfg.operator = "GT";
          extraCfg.value = cleanVal(rhs.slice(1));
        } else if (rhs.startsWith("<")) {
          extraCfg.operator = "LT";
          extraCfg.value = cleanVal(rhs.slice(1));
        } else if (rhs.startsWith("=")) {
          extraCfg.operator = "EQUALS";
          extraCfg.value = cleanVal(rhs.slice(1));
        } else {
          extraCfg.operator = "EQUALS";
          extraCfg.value = cleanVal(rhs);
        }
      }
    } else if (stepTypeDraft === "REPLACE_NULL") {
      let repVal = trimmedCond;
      if (trimmedCond.includes("->")) {
        repVal = trimmedCond.slice(trimmedCond.indexOf("->") + 2).trim();
      } else if (trimmedCond.includes("→")) {
        repVal = trimmedCond.slice(trimmedCond.indexOf("→") + 1).trim();
      }
      extraCfg.value = repVal.replace(/^['"]|['"]$/g, "");
    }

    return {
      ...baseStep,
      type: stepTypeDraft,
      name: stepLabel,
      config: {
        ...baseStep.config,
        ...extraCfg,
        field: fieldDraft,
        targetType: stepTypeDraft === "CAST" ? castTypeDraft : baseStep.config?.targetType,
        condition: conditionDraft,
        invalid: isInvalidExpr,
        failOnRun: failOnRunDraft,
      },
    };
  }

  function handleApplyStepConfig() {
    if (!selectedStep) return;
    const updated = buildUpdatedStep(selectedStep);
    const idx = steps.findIndex((s) => s.id === selectedStep.id);
    const nextSteps = steps.map((s) => (s.id === selectedStep.id ? updated : s));
    const validationErr = validateStepConfig(updated, idx);

    if (validationErr) {
      setFailedStepIndex(idx);
      setErrorMessage(validationErr);
      commitSteps(nextSteps);
      toast(validationErr, "error");
      return;
    }

    setFailedStepIndex(null);
    setErrorMessage(null);
    commitSteps(nextSteps);
    toast(`Đã áp dụng bước "${updated.name}"`);
  }

  async function persistFlow(stepsToSave: PrepStepDto[], published?: boolean): Promise<string> {
    if (flowId) {
      const updated = await prepService.updateFlow(flowId, {
        datasourceId,
        name: flowName,
        steps: stepsToSave,
        ...(published !== undefined ? { published } : {}),
      });
      setFlowId(updated.id);
      return updated.id;
    }
    const created = await prepService.createFlow({
      datasourceId,
      name: flowName,
      steps: stepsToSave,
      ...(published !== undefined ? { published } : {}),
    });
    setFlowId(created.id);
    return created.id;
  }

  async function handleSaveFlow() {
    if (savingFlowRef.current) return;
    const localErr = findFirstStepValidationError(steps);
    if (localErr) {
      setFailedStepIndex(localErr.index);
      setErrorMessage(localErr.message);
      toast(localErr.message, "error");
      return;
    }

    savingFlowRef.current = true;
    setSavingFlow(true);
    try {
      await persistFlow(steps, true);
      setFailedStepIndex(null);
      setErrorMessage(null);
      toast("Đã lưu và xuất bản luồng");
    } catch (err) {
      const anyErr = err as Error & { details?: Record<string, unknown> };
      const formatted = formatApiErrorMessage(err, "Không thể lưu luồng chuẩn bị dữ liệu");
      const stepIdx = typeof anyErr?.details?.stepIndex === "number" ? anyErr.details.stepIndex : 0;
      setFailedStepIndex(stepIdx);
      setErrorMessage(formatted.message);
      toast(formatted.message, "error");
    } finally {
      savingFlowRef.current = false;
      setSavingFlow(false);
    }
  }

  async function pollRunCompletion(activeFlowId: string, initialRunId: string) {
    for (let attempt = 0; attempt < 6; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 450));
      try {
        const runs = await prepService.listRuns(activeFlowId);
        const match = runs.find((r) => r.runId === initialRunId);
        if (match && match.status !== "PENDING" && match.status !== "RUNNING") {
          return match;
        }
      } catch {
        break;
      }
    }
    return null;
  }

  async function handleRunFlow() {
    const localErr = findFirstStepValidationError(steps);
    if (localErr && localErr.message.includes("ERR-DAT-06")) {
      setFailedStepIndex(localErr.index);
      setErrorMessage(localErr.message);
      toast(localErr.message, "error");
      return;
    }

    setRunning(20);
    setFailedStepIndex(null);
    setErrorMessage(null);
    try {
      const currentId = await persistFlow(steps);
      setRunning(60);
      let runResult = await prepService.runFlow(currentId);
      if (
        (runResult.status === "PENDING" || runResult.status === "RUNNING") &&
        typeof prepService.listRuns === "function"
      ) {
        const settled = await pollRunCompletion(currentId, runResult.runId);
        if (settled) {
          runResult = settled;
        }
      }
      setRunning(100);

      if (runResult.status === "FAILED") {
        const codePrefix = runResult.errorCode ? `[${runResult.errorCode}] ` : "[ERR-DAT-05] ";
        const msg =
          runResult.errorMessage && runResult.errorMessage.includes("ERR-")
            ? runResult.errorMessage
            : `${codePrefix}${runResult.errorMessage || "Làm mới dữ liệu thất bại. Dữ liệu trước đó được giữ nguyên."}`;
        const failIdx = steps.findIndex(
          (s) => Boolean(s.config?.failOnRun) || Boolean(s.config?.invalid),
        );
        setFailedStepIndex(failIdx >= 0 ? failIdx : 0);
        setErrorMessage(msg);
        toast(msg, "error");
        return;
      }

      await refreshPreview(steps, currentId);
      toast(
        `Đã xử lý ${(runResult.outputRows ?? previewRows.length).toLocaleString("vi-VN")} dòng, loại ${(runResult.removedDuplicates ?? 0).toLocaleString("vi-VN")} dòng trùng, thay ${(runResult.replacedNulls ?? 0).toLocaleString("vi-VN")} giá trị Null`,
      );
    } catch (err) {
      setRunning(0);
      const anyErr = err as Error & { details?: Record<string, unknown> };
      const formatted = formatApiErrorMessage(
        err,
        "Không thể chạy luồng chuẩn bị dữ liệu (ERR-DAT-05).",
      );
      const stepIdx =
        typeof anyErr?.details?.stepIndex === "number"
          ? anyErr.details.stepIndex
          : (localErr?.index ?? 0);
      setFailedStepIndex(stepIdx);
      setErrorMessage(formatted.message);
      toast(formatted.message, "error");
    }
  }

  const previewColumns = useMemo(() => {
    const keys: string[] = [];
    for (const row of previewRows.slice(0, 5)) {
      for (const k of Object.keys(row)) {
        if (!keys.includes(k)) keys.push(k);
      }
    }
    if (keys.length === 0) {
      for (const p of profiles) {
        if (!keys.includes(p.fieldName)) keys.push(p.fieldName);
      }
    }
    return keys;
  }, [previewRows, profiles]);

  const top = (
    <div className="p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => nav("/datasources")}
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Nguồn dữ liệu
          </button>
          <span>›</span>
          <span className="font-medium text-foreground">{datasourceName}</span>
          <span>›</span>
          <span>Chuẩn bị dữ liệu</span>
        </div>
        <Button
          className="h-8 px-3 text-xs"
          onClick={() => nav(`/datasources/${datasourceId}/model`)}
        >
          <GitFork className="size-3.5" />
          Mô hình hóa dữ liệu
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input
          aria-label="Tên luồng dữ liệu"
          className="max-w-72 font-semibold"
          value={flowName}
          onChange={(e) => setFlowName(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button onClick={handleUndo} disabled={undoStack.length === 0} aria-label="Hoàn tác">
            <Undo2 className="size-4" />
            Hoàn tác
          </Button>
          <Button onClick={handleRedo} disabled={redoStack.length === 0} aria-label="Làm lại">
            <Redo2 className="size-4" />
            Làm lại
          </Button>
          <Button onClick={() => handleInsertStepAfter(steps.length - 1, "JOIN")}>
            <Link2 className="size-4" />
            Thêm bước Join
          </Button>
          <Button onClick={() => void handleRunFlow()}>
            <Play className="size-4" />
            Chạy luồng
          </Button>
          <Button
            variant="primary"
            disabled={savingFlow}
            loading={savingFlow}
            onClick={() => void handleSaveFlow()}
          >
            <Save className="size-4" />
            Lưu và xuất bản
          </Button>
        </div>
      </div>

      {errorMessage && (
        <div className="mt-4">
          <Alert role="alert">{errorMessage}</Alert>
        </div>
      )}

      {running > 0 && (
        <div className="mt-4">
          <Progress value={running} />
        </div>
      )}

      <div className="dot-grid mt-5 flex min-h-72 items-center overflow-x-auto rounded-xl border bg-muted p-8">
        <div className="flex items-center">
          <div className="w-28 rounded-lg border bg-white p-4 text-center text-xs font-semibold">
            Đầu vào
          </div>
          <div className="h-px w-10 bg-muted-foreground" />
        </div>

        {steps.map((s, i) => {
          const isFailed =
            failedStepIndex === i ||
            Boolean(s.config?.invalid) ||
            validateStepConfig(s, i) !== null;
          const isSelected = selectedStep?.id === s.id;
          return (
            <div key={s.id} className="flex items-center">
              <button
                type="button"
                onClick={() => selectStep(s)}
                className={`w-40 rounded-lg border bg-white p-4 text-left text-sm font-medium transition ${
                  isFailed
                    ? "border-2 border-red-600 bg-red-50 text-red-900"
                    : isSelected
                      ? "border-primary ring-2 ring-primary/20"
                      : ""
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate">{s.name}</span>
                  {isFailed && (
                    <span className="shrink-0 rounded bg-red-600 px-1.5 py-0.5 text-[10px] text-white">
                      Lỗi
                    </span>
                  )}
                </div>
                <div className="mt-1 truncate text-[10px] text-muted-foreground">
                  {String(s.config?.field ?? s.type)}
                </div>
              </button>
              <div className="relative h-px w-16 bg-muted-foreground">
                <button
                  type="button"
                  aria-label={`Thêm bước sau ${s.name}`}
                  onClick={() => handleInsertStepAfter(i)}
                  className="absolute -top-3 left-5 flex size-7 items-center justify-center rounded-full border bg-white"
                >
                  <Plus className="size-3" />
                </button>
              </div>
            </div>
          );
        })}

        <div className="w-28 rounded-lg border bg-white p-4 text-center text-xs font-semibold">
          Đầu ra
        </div>
      </div>
    </div>
  );

  const right = (
    <div className="h-full overflow-y-auto p-5">
      <div className="flex items-center justify-between">
        <div className="font-semibold">Cấu hình · {selectedStep?.name ?? "Bước"}</div>
        {selectedStep && steps.length > 1 && (
          <Button
            className="h-8 px-2 text-xs"
            onClick={() => handleDeleteStep(selectedStep.id)}
            aria-label="Xóa bước"
          >
            <Trash2 className="size-3.5" />
          </Button>
        )}
      </div>

      <div className="mt-5 space-y-4">
        <div>
          <div className="mb-1 text-xs font-medium">Loại bước</div>
          <Select
            aria-label="Loại bước"
            className="w-full"
            value={stepTypeDraft}
            onChange={(e) => handleStepTypeChange(e.target.value as PrepStepType)}
          >
            {STEP_TYPES.map((st) => (
              <option key={st.type} value={st.type}>
                {st.label}
              </option>
            ))}
          </Select>
        </div>

        {stepTypeDraft === "JOIN" ? (
          <>
            <div>
              <div className="mb-1 text-xs font-medium">Loại Join</div>
              <Select
                aria-label="Loại Join"
                className="w-full"
                value={joinTypeDraft}
                onChange={(e) => setJoinTypeDraft(e.target.value)}
              >
                {JOIN_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>

            {datasources.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-medium">Nguồn dữ liệu bảng thứ 2</div>
                <Select
                  aria-label="Nguồn dữ liệu bảng thứ 2"
                  className="w-full"
                  value={rightDatasourceIdDraft}
                  onChange={(e) => {
                    const nextDsId = e.target.value;
                    setRightDatasourceIdDraft(nextDsId);
                    setRightTableDraft("");
                    setRightKeyDraft("");
                    if (!tablesByDs[nextDsId]) {
                      void loadTablesForDatasource(nextDsId);
                    }
                  }}
                >
                  {datasources.map((ds) => (
                    <option key={ds.id} value={ds.id}>
                      {ds.id === datasourceId ? `${ds.name} (Hiện tại)` : ds.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div>
              <div className="mb-1 text-xs font-medium">Bảng thứ 2</div>
              <Select
                aria-label="Bảng thứ 2"
                className="w-full"
                value={effectiveRightTable}
                onChange={(e) => {
                  const tblName = e.target.value;
                  setRightTableDraft(tblName);
                  const tbl = secondaryTables.find((t) => t.tableName === tblName);
                  if (tbl && tbl.columns[0]) {
                    setRightKeyDraft(tbl.columns[0].name);
                    setRightKeyTypeDraft(normalizeCanonicalDataType(tbl.columns[0].dataType));
                  } else {
                    setRightKeyDraft("");
                  }
                }}
              >
                <option value="">-- Chọn bảng thứ 2 --</option>
                {secondaryTables.map((tbl) => (
                  <option key={`${tbl.schemaName}.${tbl.tableName}`} value={tbl.tableName}>
                    {tbl.tableName} ({tbl.columns.length} cột)
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="mb-1 text-xs font-medium">Khóa bảng trái</div>
                <Select
                  aria-label="Khóa bảng trái"
                  className="w-full"
                  value={effectiveLeftKey}
                  onChange={(e) => {
                    const colName = e.target.value;
                    setLeftKeyDraft(colName);
                    const found = leftFieldOptions.find((f) => f.name === colName);
                    if (found) setLeftKeyTypeDraft(found.dataType);
                  }}
                >
                  <option value="">-- Khóa trái --</option>
                  {leftFieldOptions.map((col) => (
                    <option key={col.name} value={col.name}>
                      {col.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <div className="mb-1 text-xs font-medium">Kiểu khóa trái</div>
                <Select
                  aria-label="Kiểu khóa trái"
                  className="w-full"
                  value={leftKeyTypeDraft}
                  onChange={(e) => setLeftKeyTypeDraft(e.target.value)}
                >
                  {VAL_DAT_17_DATA_TYPES.map((dt) => (
                    <option key={dt.value} value={dt.value}>
                      {dt.shortLabel}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="mb-1 text-xs font-medium">Khóa bảng phải</div>
                {rightFieldOptions.length > 0 ? (
                  <Select
                    aria-label="Khóa bảng phải"
                    className="w-full"
                    value={effectiveRightKey}
                    onChange={(e) => {
                      const colName = e.target.value;
                      setRightKeyDraft(colName);
                      const found = rightFieldOptions.find((f) => f.name === colName);
                      if (found) setRightKeyTypeDraft(found.dataType);
                    }}
                  >
                    <option value="">-- Khóa phải --</option>
                    {rightFieldOptions.map((col) => (
                      <option key={col.name} value={col.name}>
                        {col.name}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Input
                    aria-label="Khóa bảng phải"
                    placeholder="Nhập tên khóa phải"
                    value={rightKeyDraft}
                    onChange={(e) => setRightKeyDraft(e.target.value)}
                  />
                )}
              </div>
              <div>
                <div className="mb-1 text-xs font-medium">Kiểu khóa phải</div>
                <Select
                  aria-label="Kiểu khóa phải"
                  className="w-full"
                  value={rightKeyTypeDraft}
                  onChange={(e) => setRightKeyTypeDraft(e.target.value)}
                >
                  {VAL_DAT_17_DATA_TYPES.map((dt) => (
                    <option key={dt.value} value={dt.value}>
                      {dt.shortLabel}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </>
        ) : stepTypeDraft === "UNION" ? (
          <>
            {datasources.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-medium">Nguồn dữ liệu bảng hợp</div>
                <Select
                  aria-label="Nguồn dữ liệu bảng thứ 2"
                  className="w-full"
                  value={rightDatasourceIdDraft}
                  onChange={(e) => {
                    const nextDsId = e.target.value;
                    setRightDatasourceIdDraft(nextDsId);
                    setRightTableDraft("");
                    if (!tablesByDs[nextDsId]) {
                      void loadTablesForDatasource(nextDsId);
                    }
                  }}
                >
                  {datasources.map((ds) => (
                    <option key={ds.id} value={ds.id}>
                      {ds.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <div>
              <div className="mb-1 text-xs font-medium">Bảng cần hợp (Union)</div>
              <Select
                aria-label="Bảng thứ 2"
                className="w-full"
                value={effectiveRightTable}
                onChange={(e) => setRightTableDraft(e.target.value)}
              >
                <option value="">-- Chọn bảng --</option>
                {secondaryTables.map((tbl) => (
                  <option key={tbl.tableName} value={tbl.tableName}>
                    {tbl.tableName}
                  </option>
                ))}
              </Select>
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="mb-1 text-xs font-medium">Trường</div>
              <Select
                aria-label="Trường áp dụng"
                className="w-full"
                value={fieldDraft}
                onChange={(e) => setFieldDraft(e.target.value)}
              >
                {leftFieldOptions.map((col) => (
                  <option key={col.name} value={col.name}>
                    {col.name}
                  </option>
                ))}
                {!leftFieldOptions.some((c) => c.name === fieldDraft) && fieldDraft && (
                  <option value={fieldDraft}>{fieldDraft}</option>
                )}
              </Select>
            </div>
            {stepTypeDraft === "CAST" ? (
              <div>
                <div className="mb-1 text-xs font-medium">Kiểu dữ liệu đích</div>
                <Select
                  aria-label="Kiểu dữ liệu đích"
                  className="w-full"
                  value={castTypeDraft}
                  onChange={(e) => setCastTypeDraft(e.target.value)}
                >
                  {VAL_DAT_17_DATA_TYPES.map((dt) => (
                    <option key={dt.value} value={dt.value}>
                      {dt.label}
                    </option>
                  ))}
                </Select>
              </div>
            ) : (
              <div>
                <div className="mb-1 text-xs font-medium">Điều kiện / Giá trị thay</div>
                <Input
                  aria-label="Điều kiện hoặc giá trị thay"
                  value={conditionDraft}
                  onChange={(e) => setConditionDraft(e.target.value)}
                />
              </div>
            )}
          </>
        )}

        <div className="pt-1">
          <Checkbox
            id="prep-fail-on-run"
            label="Mô phỏng lỗi thực thi khi chạy (ERR-DAT-05)"
            checked={failOnRunDraft}
            onChange={(e) => setFailOnRunDraft(e.target.checked)}
          />
        </div>

        <Button variant="primary" className="w-full" onClick={handleApplyStepConfig}>
          <Check className="size-4" />
          Áp dụng bước
        </Button>
      </div>
    </div>
  );

  return (
    <>
      <div className="max-md:hidden">
        <SplitScreen left={top} right={right} />
        <div className="mt-4 grid gap-4 md:grid-cols-[340px_1fr]">
          <Card>
            <div className="font-semibold">Hồ sơ dữ liệu</div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {profiles.map((col) => {
                const isMeasure =
                  col.role === "MEASURE" || normalizeCanonicalDataType(col.dataType) === "NUMBER";
                return (
                  <div key={col.fieldName} className="rounded-lg border p-3">
                    <FieldPill name={col.fieldName} kind={isMeasure ? "measure" : "dimension"} />
                    <div className="mt-2 text-[10px] text-muted-foreground">
                      {(col.rowCount ?? 0).toLocaleString("vi-VN")} dòng ·{" "}
                      <span className={(col.nullPercent ?? 0) > 5 ? "text-primary" : ""}>
                        {String(col.nullPercent ?? 0).replace(".", ",")}% Null
                      </span>{" "}
                      · {col.duplicateCount ?? 0} trùng
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
          <Card>
            <div className="mb-3 flex justify-between">
              <b>Xem trước 1.000 dòng ({previewRows.length} dòng mẫu)</b>
              <span className="text-xs text-muted-foreground">Xem trước theo thời gian thực</span>
            </div>
            <div className="max-h-64 overflow-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted text-left">
                  <tr>
                    {previewColumns.map((colName) => (
                      <th key={colName} className="whitespace-nowrap border p-2.5">
                        {colName}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewRows.slice(0, 15).map((r, i) => (
                    <tr key={i}>
                      {previewColumns.map((colName) => (
                        <td key={colName} className="whitespace-nowrap border p-2.5">
                          {formatPreviewCell(r[colName])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
      <div className="rounded-xl border border-primary-border bg-primary-tint p-6 text-center md:hidden">
        Vui lòng dùng máy tính để chỉnh sửa
      </div>
    </>
  );
}
