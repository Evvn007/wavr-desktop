import {
  Palette,
  RotateCcw,
  Sparkles,
  Type,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  formatLyricsOffset,
  LYRICS_OFFSET_STEP_MS,
  useLyricsSettings,
} from '@/lyrics/settings';
import {
  LYRIC_FONTS,
  LYRIC_STYLES,
  useLyricsVisualSettings,
  type LyricStyleCategory,
} from '@/lyrics/visualSettings';

const CATEGORIES: LyricStyleCategory[] = ['Kinetic Type', 'Motion Scenes', 'Magnetic', 'Native Design'];

function SwitchRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/8"
    >
      <span className="min-w-0">
        <span className="block text-[13px] font-medium text-white/92">{label}</span>
        {description && <span className="block text-[11px] text-white/50">{description}</span>}
      </span>
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-white/90' : 'bg-white/18'
        }`}
      >
        <span
          className={`mt-0.5 size-4 rounded-full transition-transform ${
            checked ? 'translate-x-4.5 bg-neutral-950' : 'translate-x-0.5 bg-white/80'
          }`}
        />
      </span>
    </button>
  );
}

function SliderRow({
  label,
  valueLabel,
  min,
  max,
  step = 1,
  value,
  onChange,
}: {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="px-2.5 py-1.5">
      <div className="mb-1 flex items-center justify-between text-[12px]">
        <span className="font-medium text-white/88">{label}</span>
        <span className="tabular-nums text-white/55">{valueLabel}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/18 accent-white"
      />
    </div>
  );
}

function ColorRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 hover:bg-white/8">
      <span className="text-[12.5px] font-medium text-white/88">{label}</span>
      <span className="flex items-center gap-2">
        <span className="font-mono text-[11px] uppercase text-white/55">{value}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-8 cursor-pointer rounded border border-white/25 bg-transparent p-0"
        />
      </span>
    </label>
  );
}

export function LyricsStudioPopover({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'styles' | 'text' | 'ambient'>('styles');
  const s = useLyricsVisualSettings();
  const offsetMs = useLyricsSettings((l) => l.offsetMs);
  const setOffsetMs = useLyricsSettings((l) => l.setOffsetMs);

  return (
    <div
      className="fixed right-5 bottom-16 z-40 flex max-h-[min(76vh,620px)] w-[min(92vw,376px)] flex-col overflow-hidden rounded-3xl border border-white/18 bg-[#0e1017]/82 text-white shadow-[0_24px_70px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
      role="dialog"
      aria-label="Lyrics & Ambient Studio"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <p className="text-[13.5px] font-semibold tracking-tight text-white">Lyrics & Ambient Studio</p>
          <p className="text-[11px] text-white/50">19 styles · 7 fonts · Lumn rim light</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="grid size-7 cursor-pointer place-items-center rounded-full text-white/65 hover:bg-white/12 hover:text-white"
          aria-label="Close studio"
        >
          <X size={15} />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1 border-b border-white/10 p-2">
        {[
          { id: 'styles', label: 'Styles', icon: Sparkles },
          { id: 'text', label: 'Text & Color', icon: Type },
          { id: 'ambient', label: 'Ambient', icon: Palette },
        ].map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id as typeof tab)}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-1.5 text-[12px] font-medium transition-colors ${
                active ? 'bg-white text-neutral-950' : 'text-white/70 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon size={13} />
              {label}
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {tab === 'styles' && (
          <div className="flex flex-col gap-4">
            {CATEGORIES.map((category) => (
              <div key={category}>
                <p className="mb-1.5 px-1 text-[10.5px] font-semibold tracking-[0.1em] text-white/45 uppercase">
                  {category}
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {LYRIC_STYLES.filter((item) => item.category === category).map((item) => {
                    const selected = s.style === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => s.set('style', item.id)}
                        className={`cursor-pointer rounded-xl border px-2.5 py-2 text-left transition-all ${
                          selected
                            ? 'border-white/80 bg-white/18 shadow-[0_0_16px_rgba(255,255,255,0.14)]'
                            : 'border-white/10 bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.08]'
                        }`}
                      >
                        <p className="truncate text-[12.5px] font-semibold text-white">{item.label}</p>
                        <p className="truncate text-[10.5px] text-white/52">{item.shortDesc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'text' && (
          <div className="flex flex-col gap-3">
            <div>
              <p className="mb-1.5 px-2.5 text-[10.5px] font-semibold tracking-[0.1em] text-white/45 uppercase">
                Font
              </p>
              <div className="grid grid-cols-2 gap-1.5 px-1">
                {LYRIC_FONTS.map((f) => {
                  const selected = s.font === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => s.set('font', f.id)}
                      className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${
                        selected
                          ? 'border-white/80 bg-white/18 text-white'
                          : 'border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/[0.09]'
                      }`}
                      style={{ fontFamily: f.family }}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl bg-white/[0.04] p-1.5">
              <SliderRow
                label="Text Size"
                valueLabel={`${s.textSize}%`}
                min={70}
                max={150}
                value={s.textSize}
                onChange={(v) => s.set('textSize', v)}
              />
              <div className="flex justify-end px-2.5 pb-1">
                <button
                  type="button"
                  onClick={() => s.set('textSize', 100)}
                  className="cursor-pointer text-[11px] text-white/55 hover:text-white"
                >
                  Reset size
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-white/[0.04] p-1">
              <SwitchRow
                label="Keep Screen Awake"
                description="Prevent display sleep while playing"
                checked={s.keepScreenAwake}
                onChange={(v) => s.set('keepScreenAwake', v)}
              />
              <SwitchRow
                label="Auto Sync"
                description="Follow sung words automatically"
                checked={s.autoSync}
                onChange={(v) => s.set('autoSync', v)}
              />
              <div className="flex items-center justify-between px-2.5 py-1.5 text-[12px]">
                <span className="text-white/80">Timing nudge</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOffsetMs(offsetMs - LYRICS_OFFSET_STEP_MS)}
                    className="cursor-pointer rounded-lg bg-white/12 px-2 py-0.5 hover:bg-white/22"
                  >
                    −0.1s
                  </button>
                  <span className="min-w-[48px] text-center font-mono text-[11.5px] text-white/75">
                    {formatLyricsOffset(offsetMs)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOffsetMs(offsetMs + LYRICS_OFFSET_STEP_MS)}
                    className="cursor-pointer rounded-lg bg-white/12 px-2 py-0.5 hover:bg-white/22"
                  >
                    +0.1s
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white/[0.04] p-1">
              <SwitchRow
                label="Match Album Cover"
                description="Pull glowing colors from artwork"
                checked={s.matchAlbumColor}
                onChange={(v) => s.set('matchAlbumColor', v)}
              />
              <SwitchRow
                label="Multi-Color Lyrics"
                description="Paint words across album hues"
                checked={s.multiColorLyrics}
                onChange={(v) => s.set('multiColorLyrics', v)}
              />
              <ColorRow
                label="Highlight Color"
                value={s.highlightColor}
                onChange={(v) => s.set('highlightColor', v)}
              />
              <ColorRow
                label="Secondary Text Color"
                value={s.secondaryColor}
                onChange={(v) => s.set('secondaryColor', v)}
              />
              <ColorRow
                label="Lyric Text Color"
                value={s.lyricTextColor}
                onChange={(v) => s.set('lyricTextColor', v)}
              />
              <div className="flex justify-end px-2.5 py-1">
                <button
                  type="button"
                  onClick={s.resetColors}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-white/60 hover:text-white"
                >
                  <RotateCcw size={11} /> Reset Colors
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'ambient' && (
          <div className="flex flex-col gap-3">
            <div className="rounded-2xl bg-white/[0.04] p-1">
              <SwitchRow
                label="Ambient Edge Light"
                description="Glow around the full screen perimeter"
                checked={s.ambientEnabled}
                onChange={(v) => s.set('ambientEnabled', v)}
              />
              <div className="px-2.5 py-1.5">
                <p className="mb-1 text-[12px] font-medium text-white/85">Gradient</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['default', 'music-sync'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => s.set('ambientGradient', m)}
                      className={`cursor-pointer rounded-lg py-1.5 text-[12px] font-medium ${
                        s.ambientGradient === m ? 'bg-white text-neutral-950' : 'bg-white/10 text-white/75 hover:bg-white/16'
                      }`}
                    >
                      {m === 'default' ? 'Default' : 'Music Sync'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="px-2.5 py-1.5">
                <p className="mb-1 text-[12px] font-medium text-white/85">Animation</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['idle', 'none'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => s.set('ambientAnimation', m)}
                      className={`cursor-pointer rounded-lg py-1.5 text-[12px] font-medium ${
                        s.ambientAnimation === m ? 'bg-white text-neutral-950' : 'bg-white/10 text-white/75 hover:bg-white/16'
                      }`}
                    >
                      {m === 'idle' ? 'Idle' : 'No Animation'}
                    </button>
                  ))}
                </div>
              </div>
              <SliderRow
                label="Thickness"
                valueLabel={`${s.ambientThickness} px`}
                min={2}
                max={24}
                value={s.ambientThickness}
                onChange={(v) => s.set('ambientThickness', v)}
              />
              <SliderRow
                label="Glow"
                valueLabel={`${s.ambientGlow}%`}
                min={0}
                max={100}
                value={s.ambientGlow}
                onChange={(v) => s.set('ambientGlow', v)}
              />
            </div>

            <div className="rounded-2xl bg-white/[0.04] p-1">
              <SwitchRow
                label="Override Album Color"
                description="Use custom Primary 60% / Secondary 40%"
                checked={s.overrideAlbumColor}
                onChange={(v) => s.set('overrideAlbumColor', v)}
              />
              <ColorRow
                label="Primary (60%)"
                value={s.ambientPrimary}
                onChange={(v) => s.set('ambientPrimary', v)}
              />
              <ColorRow
                label="Secondary (40%)"
                value={s.ambientSecondary}
                onChange={(v) => s.set('ambientSecondary', v)}
              />
            </div>

            <div className="rounded-2xl bg-white/[0.04] p-1">
              <div className="px-2.5 py-1.5">
                <p className="mb-1 text-[12px] font-medium text-white/85">Lyrics Stage</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['overlay', 'split'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => s.set('stageLayout', m)}
                      className={`cursor-pointer rounded-lg py-1.5 text-[12px] font-medium ${
                        s.stageLayout === m ? 'bg-white text-neutral-950' : 'bg-white/10 text-white/75 hover:bg-white/16'
                      }`}
                    >
                      {m === 'overlay' ? 'Full Overlay' : 'Side by Side'}
                    </button>
                  ))}
                </div>
              </div>
              <SliderRow
                label="Album Art Size"
                valueLabel={`${s.albumArtSize}%`}
                min={60}
                max={160}
                value={s.albumArtSize}
                onChange={(v) => s.set('albumArtSize', v)}
              />
              <SliderRow
                label="Album Art Glow"
                valueLabel={`${s.albumArtGlow}%`}
                min={0}
                max={100}
                value={s.albumArtGlow}
                onChange={(v) => s.set('albumArtGlow', v)}
              />
              <SwitchRow
                label="3D Camera Drift"
                description="Subtle handheld depth motion"
                checked={s.camera3d}
                onChange={(v) => s.set('camera3d', v)}
              />
            </div>

            <div className="rounded-2xl bg-white/[0.04] p-1">
              <SwitchRow
                label="Lock Screen Player"
                description="Minimal full-bleed clock & transport"
                checked={s.lockScreenPlayer}
                onChange={(v) => s.set('lockScreenPlayer', v)}
              />
              <SwitchRow
                label="Show in Dock"
                description="Keep wavr visible in Dock / taskbar"
                checked={s.showInDock}
                onChange={(v) => s.set('showInDock', v)}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
