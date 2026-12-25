import { create } from "zustand";
import type { Field } from "../common/constants/types";
import type {
  AggregationType,
  ChartType,
  TableCalculationType,
} from "../utils/chart-aggregator";

export type MarkSlot = "color" | "size" | "label" | "detail" | "tooltip";
export type MarksState = Record<MarkSlot, Field | null>;

export interface AnalyticsOptions {
  showAverageLine: boolean;
  constantLine: number | null;
  showTotals: boolean;
}

type Snap = {
  columns: Field[];
  rows: Field[];
  marks: MarksState;
  chartType: ChartType | null;
  aggregation: AggregationType;
  tableCalculation: TableCalculationType;
  sortOrder: "NONE" | "ASC" | "DESC";
  showMarkLabels: boolean;
  analytics: AnalyticsOptions;
};

type State = Snap & {
  past: Snap[];
  future: Snap[];
  drop: (s: "columns" | "rows", f: Field) => void;
  remove: (s: "columns" | "rows", index: number) => void;
  setShelves: (columns: Field[], rows: Field[], recordHistory?: boolean) => void;
  swapAxes: () => void;
  dropMark: (slot: MarkSlot, f: Field) => void;
  removeMark: (slot: MarkSlot) => void;
  setChartType: (chartType: ChartType | null) => void;
  setAggregation: (aggregation: AggregationType) => void;
  setTableCalculation: (tableCalculation: TableCalculationType) => void;
  setSortOrder: (sortOrder: "NONE" | "ASC" | "DESC") => void;
  setShowMarkLabels: (show: boolean) => void;
  setAnalytics: (patch: Partial<AnalyticsOptions>) => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
};

const emptyMarks: MarksState = {
  color: null,
  size: null,
  label: null,
  detail: null,
  tooltip: null,
};

const defaultAnalytics: AnalyticsOptions = {
  showAverageLine: false,
  constantLine: null,
  showTotals: false,
};

const initial: Snap = {
  columns: [],
  rows: [],
  marks: { ...emptyMarks },
  chartType: null,
  aggregation: "SUM",
  tableCalculation: "NONE",
  sortOrder: "NONE",
  showMarkLabels: false,
  analytics: { ...defaultAnalytics },
};

function snapshotOf(x: State): Snap {
  return {
    columns: x.columns,
    rows: x.rows,
    marks: { ...x.marks },
    chartType: x.chartType,
    aggregation: x.aggregation,
    tableCalculation: x.tableCalculation,
    sortOrder: x.sortOrder,
    showMarkLabels: x.showMarkLabels,
    analytics: { ...x.analytics },
  };
}

export const useBuilderStore = create<State>((set, get) => ({
  ...initial,
  past: [],
  future: [],
  drop: (s, f) => {
    const x = get();
    set({
      past: [...x.past, snapshotOf(x)],
      future: [],
      [s]: [...x[s], f],
    });
  },
  remove: (s, index) => {
    const x = get();
    set({
      past: [...x.past, snapshotOf(x)],
      future: [],
      [s]: x[s].filter((_, i) => i !== index),
    });
  },
  setShelves: (columns, rows, recordHistory = false) => {
    const x = get();
    if (recordHistory) {
      set({
        past: [...x.past, snapshotOf(x)],
        future: [],
        columns,
        rows,
      });
    } else {
      set({ columns, rows });
    }
  },
  swapAxes: () => {
    const x = get();
    set({
      past: [...x.past, snapshotOf(x)],
      future: [],
      columns: x.rows,
      rows: x.columns,
    });
  },
  dropMark: (slot, f) => {
    const x = get();
    set({
      past: [...x.past, snapshotOf(x)],
      future: [],
      marks: { ...x.marks, [slot]: f },
    });
  },
  removeMark: (slot) => {
    const x = get();
    if (!x.marks[slot]) return;
    set({
      past: [...x.past, snapshotOf(x)],
      future: [],
      marks: { ...x.marks, [slot]: null },
    });
  },
  setChartType: (chartType) => {
    const x = get();
    if (x.chartType === chartType) return;
    set({
      past: [...x.past, snapshotOf(x)],
      future: [],
      chartType,
    });
  },
  setAggregation: (aggregation) => {
    const x = get();
    if (x.aggregation === aggregation) return;
    set({
      past: [...x.past, snapshotOf(x)],
      future: [],
      aggregation,
    });
  },
  setTableCalculation: (tableCalculation) => {
    const x = get();
    if (x.tableCalculation === tableCalculation) return;
    set({
      past: [...x.past, snapshotOf(x)],
      future: [],
      tableCalculation,
    });
  },
  setSortOrder: (sortOrder) => {
    const x = get();
    if (x.sortOrder === sortOrder) return;
    set({
      past: [...x.past, snapshotOf(x)],
      future: [],
      sortOrder,
    });
  },
  setShowMarkLabels: (showMarkLabels) => {
    const x = get();
    if (x.showMarkLabels === showMarkLabels) return;
    set({
      past: [...x.past, snapshotOf(x)],
      future: [],
      showMarkLabels,
    });
  },
  setAnalytics: (patch) => {
    const x = get();
    set({
      past: [...x.past, snapshotOf(x)],
      future: [],
      analytics: { ...x.analytics, ...patch },
    });
  },
  undo: () => {
    const x = get();
    const prev = x.past.at(-1);
    if (!prev) return;
    set({
      ...prev,
      marks: { ...prev.marks },
      analytics: { ...prev.analytics },
      past: x.past.slice(0, -1),
      future: [snapshotOf(x), ...x.future],
    });
  },
  redo: () => {
    const x = get();
    const next = x.future[0];
    if (!next) return;
    set({
      ...next,
      marks: { ...next.marks },
      analytics: { ...next.analytics },
      past: [...x.past, snapshotOf(x)],
      future: x.future.slice(1),
    });
  },
  reset: () =>
    set({
      ...initial,
      marks: { ...emptyMarks },
      analytics: { ...defaultAnalytics },
      past: [],
      future: [],
    }),
}));
