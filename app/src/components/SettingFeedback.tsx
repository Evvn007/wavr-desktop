import { Check, Loader2 } from 'lucide-react';
import { create } from 'zustand';

interface FeedbackState {
  phase: 'idle' | 'saving' | 'applied';
  label: string;
  seq: number;
}

const useSettingFeedback = create<FeedbackState>()(() => ({
  phase: 'idle',
  label: 'Applied',
  seq: 0,
}));

let timerA: number | null = null;
let timerB: number | null = null;

function clearTimers() {
  if (timerA !== null) {
    window.clearTimeout(timerA);
    timerA = null;
  }
  if (timerB !== null) {
    window.clearTimeout(timerB);
    timerB = null;
  }
}

/** Shows a sleek frosted Saving… → Applied check pill whenever a setting changes. */
export function flashSettingApplied(label = 'Applied', withSaving = false): void {
  clearTimers();
  const nextSeq = useSettingFeedback.getState().seq + 1;
  if (withSaving) {
    useSettingFeedback.setState({ phase: 'saving', label: 'Saving…', seq: nextSeq });
    timerA = window.setTimeout(() => {
      timerA = null;
      if (useSettingFeedback.getState().seq !== nextSeq) return;
      useSettingFeedback.setState({ phase: 'applied', label });
    }, 180);
    timerB = window.setTimeout(() => {
      timerB = null;
      if (useSettingFeedback.getState().seq !== nextSeq) return;
      useSettingFeedback.setState({ phase: 'idle' });
    }, 1350);
  } else {
    useSettingFeedback.setState({ phase: 'applied', label, seq: nextSeq });
    timerB = window.setTimeout(() => {
      timerB = null;
      if (useSettingFeedback.getState().seq !== nextSeq) return;
      useSettingFeedback.setState({ phase: 'idle' });
    }, 1050);
  }
}

export function SettingFeedback() {
  const phase = useSettingFeedback((s) => s.phase);
  const label = useSettingFeedback((s) => s.label);
  const visible = phase !== 'idle';

  return (
    <div
      aria-live="polite"
      className={`pointer-events-none fixed top-14 left-1/2 z-(--z-modal) flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/14 bg-black/62 px-3.5 py-1.5 text-[12px] font-medium text-white shadow-[0_12px_32px_rgba(0,0,0,0.38),inset_0_0.5px_0_rgba(255,255,255,0.22)] backdrop-blur-xl transition-[opacity,transform,filter] duration-240 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        visible
          ? 'translate-y-0 scale-100 opacity-100 blur-0'
          : '-translate-y-2 scale-95 opacity-0 blur-[4px]'
      }`}
    >
      {phase === 'saving' ? (
        <Loader2 size={13} className="animate-spin text-white/80" aria-hidden="true" />
      ) : (
        <span className="grid size-4 place-items-center rounded-full bg-emerald-500/22 text-emerald-300" aria-hidden="true">
          <Check size={11} strokeWidth={2.8} />
        </span>
      )}
      <span>{label}</span>
    </div>
  );
}
