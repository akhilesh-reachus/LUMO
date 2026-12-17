import React, { useEffect, useState } from 'react';
import { CheckCircle2, Sliders } from 'lucide-react';
import { formatTokenCount } from '../../../utils/tokenCalculations';

interface UserAllocationSliderProps {
  currentLimit: number;
  maxAllowance?: number;
  onApply: (newLimit: number) => Promise<void>;
  saving?: boolean;
  label?: string;
}

const PRESETS = [
  { label: '10K', value: 10_000 },
  { label: '25K', value: 25_000 },
  { label: '50K', value: 50_000 },
  { label: '100K', value: 100_000 },
];

export const UserAllocationSlider: React.FC<UserAllocationSliderProps> = ({
  currentLimit,
  maxAllowance = 250_000,
  onApply,
  saving = false,
  label = 'ASSIGNED TOKEN ALLOCATION',
}) => {
  const [draft, setDraft] = useState(currentLimit);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    setDraft(currentLimit);
  }, [currentLimit]);

  const sliderPct = maxAllowance > 0 ? Math.min(100, (draft / maxAllowance) * 100) : 0;
  const isCustom = !PRESETS.some((p) => p.value === draft);

  const handleSave = async () => {
    await onApply(draft);
    setConfirmed(true);
    setTimeout(() => setConfirmed(false), 2200);
  };

  return (
    <div className="rounded bg-[#1C2732] border border-[#344252] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-display font-semibold text-xs tracking-wide text-[#F4F0E8] flex items-center gap-2">
          <Sliders className="w-3.5 h-3.5 text-[#FF8A45]" />
          {label}
        </span>
        <span className="text-[10.5px] font-mono-num text-[#A6B0BB]">
          CONFIRMED: {formatTokenCount(currentLimit)}
        </span>
      </div>

      <div className="flex items-baseline justify-between bg-[#111820] border border-[#344252] rounded px-3 py-2">
        <div>
          <div className="text-[9.5px] font-mono-num text-[#728090]">DRAFT LIMIT</div>
          <div className="font-mono-num text-xl font-semibold text-[#FF8A45]">
            {formatTokenCount(draft)}
          </div>
        </div>
        <div className="text-right font-mono-num text-xs text-[#A6B0BB]">
          <div>{maxAllowance > 0 ? ((draft / maxAllowance) * 100).toFixed(1) : '0'}%</div>
          <div className="text-[9.5px] text-[#728090]">OF {formatTokenCount(maxAllowance)} MAX</div>
        </div>
      </div>

      <div className="py-1">
        <input
          type="range"
          min={0}
          max={maxAllowance}
          step={5000}
          value={draft}
          onChange={(e) => setDraft(Number(e.target.value))}
          aria-label="User token allocation slider"
          style={{
            background: `linear-gradient(to right, #FF8A45 0%, #FF8A45 ${sliderPct}%, #344252 ${sliderPct}%, #344252 100%)`,
          }}
          className="obsidian-slider"
        />
        <div className="flex justify-between text-[10px] font-mono-num text-[#728090] mt-1">
          <span>0 TOK</span>
          <span>{formatTokenCount(maxAllowance)} MAX</span>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setDraft(p.value)}
            className={`py-1.5 rounded text-[10.5px] font-mono-num border transition-colors ${
              draft === p.value
                ? 'bg-[#FF8A45]/15 border-[#FF8A45] text-[#FF8A45] font-semibold'
                : 'bg-[#111820] border-[#344252] text-[#A6B0BB] hover:text-[#F4F0E8]'
            }`}
          >
            {p.label}
          </button>
        ))}
        <span
          className={`py-1.5 rounded text-[10.5px] font-mono-num border text-center ${
            isCustom
              ? 'bg-[#FF8A45]/15 border-[#FF8A45] text-[#FF8A45] font-semibold'
              : 'bg-[#111820] border-[#344252]/60 text-[#728090]'
          }`}
        >
          Custom
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDraft((v) => Math.max(0, v - 10_000))}
            className="px-2 py-1 rounded border border-[#344252] bg-[#151E27] text-[10.5px] font-mono-num text-[#A6B0BB] hover:text-[#F4F0E8]"
          >
            -10K
          </button>
          <button
            type="button"
            onClick={() => setDraft((v) => Math.min(maxAllowance, v + 10_000))}
            className="px-2 py-1 rounded border border-[#344252] bg-[#151E27] text-[10.5px] font-mono-num text-[#A6B0BB] hover:text-[#F4F0E8]"
          >
            +10K
          </button>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="px-4 py-1.5 rounded bg-[#FF8A45] text-[#111820] font-display font-semibold text-xs hover:bg-[#ff9c63] disabled:opacity-50 transition-colors"
        >
          {saving ? 'SAVING...' : 'Assign Limit'}
        </button>
      </div>

      {confirmed && (
        <div className="flex items-center gap-1.5 text-[11px] font-mono-num text-[#5DD6C0]">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Backend confirmed limit update. Gauge synced.</span>
        </div>
      )}
    </div>
  );
};
