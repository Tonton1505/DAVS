import { create } from "zustand";
import type { Field } from "../common/constants/types";

export type MarkSlot = "color" | "size" | "label" | "detail" | "tooltip";
export type MarksState = Record<MarkSlot, Field | null>;

type Snap = {
  columns: Field[];
  rows: Field[];
  marks: MarksState;
  chartType: string | null;
};

type State = Snap & {
  past: Snap[];
  future: Snap[];
  drop: (s: "columns" | "rows", f: Field) => void;
  remove: (s: "columns" | "rows", index: number) => void;
  dropMark: (slot: MarkSlot, f: Field) => void;
  removeMark: (slot: MarkSlot) => void;
  setChartType: (chartType: string | null) => void;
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

const initial: Snap = {
  columns: [{ name: "MONTH(Ngày đặt hàng)", kind: "dimension" }],
  rows: [{ name: "SUM(Doanh số)", kind: "measure" }],
  marks: { ...emptyMarks },
  chartType: null,
};

function snapshotOf(x: State): Snap {
  return {
    columns: x.columns,
    rows: x.rows,
    marks: { ...x.marks },
    chartType: x.chartType,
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
  undo: () => {
    const x = get();
    const prev = x.past.at(-1);
    if (!prev) return;
    set({
      columns: prev.columns,
      rows: prev.rows,
      marks: { ...prev.marks },
      chartType: prev.chartType,
      past: x.past.slice(0, -1),
      future: [snapshotOf(x), ...x.future],
    });
  },
  redo: () => {
    const x = get();
    const next = x.future[0];
    if (!next) return;
    set({
      columns: next.columns,
      rows: next.rows,
      marks: { ...next.marks },
      chartType: next.chartType,
      past: [...x.past, snapshotOf(x)],
      future: x.future.slice(1),
    });
  },
  reset: () => set({ ...initial, marks: { ...emptyMarks }, past: [], future: [] }),
}));
