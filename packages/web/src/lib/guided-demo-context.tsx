import type { GuidedDemoFlowId } from "@music-player/shared";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
} from "react";
import type { GuidedDemoFlow, GuidedDemoStep } from "./guided-demo-flows.js";
import { GUIDED_FLOWS } from "./guided-demo-flows.js";

// ── State ────────────────────────────────────────────────────────────

type PickerSource = "devtool" | "inline";

interface GuidedDemoState {
  /** Whether guided demo is currently active */
  isActive: boolean;
  /** Whether the flow picker modal is open */
  isPickerOpen: boolean;
  /** Where the picker was opened from — determines dismiss/select behavior */
  pickerSource: PickerSource;
  /** The currently running flow */
  activeFlow: GuidedDemoFlow | null;
  /** Current step index within the active flow */
  stepIndex: number;
}

const INITIAL_STATE: GuidedDemoState = {
  isActive: false,
  isPickerOpen: false,
  pickerSource: "inline",
  activeFlow: null,
  stepIndex: 0,
};

// ── Actions ──────────────────────────────────────────────────────────

type GuidedDemoAction =
  | { type: "OPEN_PICKER"; source?: PickerSource }
  | { type: "CLOSE_PICKER" }
  | { type: "START_FLOW"; flowId: GuidedDemoFlowId }
  | { type: "NEXT_STEP" }
  | { type: "PREV_STEP" }
  | { type: "EXIT" };

function guidedDemoReducer(state: GuidedDemoState, action: GuidedDemoAction): GuidedDemoState {
  switch (action.type) {
    case "OPEN_PICKER":
      return { ...state, isPickerOpen: true, pickerSource: action.source ?? "inline" };
    case "CLOSE_PICKER":
      return { ...state, isPickerOpen: false };
    case "START_FLOW": {
      const flow = GUIDED_FLOWS.find((f) => f.id === action.flowId) ?? null;
      if (!flow) return state;
      return {
        isActive: true,
        isPickerOpen: false,
        pickerSource: "inline",
        activeFlow: flow,
        stepIndex: 0,
      };
    }
    case "NEXT_STEP": {
      if (!state.activeFlow) return state;
      const nextIndex = state.stepIndex + 1;
      if (nextIndex >= state.activeFlow.steps.length) {
        return INITIAL_STATE;
      }
      return { ...state, stepIndex: nextIndex };
    }
    case "PREV_STEP": {
      if (!state.activeFlow || state.stepIndex <= 0) return state;
      return { ...state, stepIndex: state.stepIndex - 1 };
    }
    case "EXIT":
      return INITIAL_STATE;
    default:
      return state;
  }
}

// ── Context ──────────────────────────────────────────────────────────

interface GuidedDemoContextValue {
  state: GuidedDemoState;
  currentStep: GuidedDemoStep | null;
  totalSteps: number;
  openPicker: (source?: PickerSource) => void;
  closePicker: () => void;
  startFlow: (flowId: GuidedDemoFlowId) => void;
  nextStep: () => void;
  prevStep: () => void;
  exit: () => void;
}

const GuidedDemoContext = createContext<GuidedDemoContextValue | null>(null);

// ── Provider ─────────────────────────────────────────────────────────

interface GuidedDemoProviderProps {
  children: ReactNode;
}

/** sessionStorage key used to persist a guided flow selection across hard reloads. */
export const PENDING_FLOW_KEY = "pending_guided_flow";

export function GuidedDemoProvider({ children }: GuidedDemoProviderProps): ReactNode {
  const [state, dispatch] = useReducer(guidedDemoReducer, INITIAL_STATE);

  // Auto-start a guided flow that was queued before a hard reload
  useEffect(() => {
    try {
      const pendingFlow = sessionStorage.getItem(PENDING_FLOW_KEY);
      if (pendingFlow) {
        sessionStorage.removeItem(PENDING_FLOW_KEY);
        dispatch({ type: "START_FLOW", flowId: pendingFlow as GuidedDemoFlowId });
      }
    } catch {
      // sessionStorage unavailable (e.g. SSR or private mode)
    }
  }, []);

  const currentStep = state.activeFlow?.steps[state.stepIndex] ?? null;
  const totalSteps = state.activeFlow?.steps.length ?? 0;

  const openPicker = useCallback(
    (source?: PickerSource) => dispatch({ type: "OPEN_PICKER", source }),
    [],
  );
  const closePicker = useCallback(() => dispatch({ type: "CLOSE_PICKER" }), []);
  const startFlow = useCallback(
    (flowId: GuidedDemoFlowId) => dispatch({ type: "START_FLOW", flowId }),
    [],
  );
  const nextStep = useCallback(() => dispatch({ type: "NEXT_STEP" }), []);
  const prevStep = useCallback(() => dispatch({ type: "PREV_STEP" }), []);
  const exit = useCallback(() => dispatch({ type: "EXIT" }), []);

  const value = useMemo<GuidedDemoContextValue>(
    () => ({
      state,
      currentStep,
      totalSteps,
      openPicker,
      closePicker,
      startFlow,
      nextStep,
      prevStep,
      exit,
    }),
    [state, currentStep, totalSteps, openPicker, closePicker, startFlow, nextStep, prevStep, exit],
  );

  return <GuidedDemoContext.Provider value={value}>{children}</GuidedDemoContext.Provider>;
}

// ── Hook ─────────────────────────────────────────────────────────────

export function useGuidedDemo(): GuidedDemoContextValue {
  const ctx = useContext(GuidedDemoContext);
  if (!ctx) {
    throw new Error("useGuidedDemo must be used within GuidedDemoProvider");
  }
  return ctx;
}

export type { PickerSource };
