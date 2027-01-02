import React, { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import OverallRankingAnimatedView from './OverallRankingAnimatedView';
import OverallRankingEditorPanel from './OverallRankingEditorPanel';
import { OVERALL_RANKING_SOURCE_TYPE } from './overallRankingConfig';

export default function OverallRankingStudioSection({
  config,
  replaySignal = 0,
  onReplayReveal,
  onChangeOverallStyle,
  onOpenPlayerCutout,
  onUpdateStandingsRow,
}) {
  const previewHostRef = useRef(null);
  const [stageScale, setStageScale] = useState(0.45);
  const [localReplay, setLocalReplay] = useState(0);

  useEffect(() => {
    const el = previewHostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      setStageScale((entries[0]?.contentRect?.width || 800) / 1920);
    });
    ro.observe(el);
    setStageScale((el.clientWidth || 800) / 1920);
    return () => ro.disconnect();
  }, []);

  const sourceObj =
    (config?.scenes || [])
      .flatMap((sc) => sc.sources || [])
      .find((s) => s?.type === OVERALL_RANKING_SOURCE_TYPE) || {
      id: 'overall-studio',
      visible: true,
      type: OVERALL_RANKING_SOURCE_TYPE,
    };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-4">
      <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.08]">
          <span className="text-xs font-bold text-white">Animasi Overall Ranking</span>
          <button
            type="button"
            onClick={() => {
              setLocalReplay((n) => n + 1);
              onReplayReveal?.();
            }}
            className="h-8 px-3 rounded-full bg-[#D7FF00] hover:bg-[#c5e800] text-zinc-950 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Replay Reveal
          </button>
        </div>
        <div
          ref={previewHostRef}
          data-um-dark="1"
          className="relative w-full aspect-video bg-[radial-gradient(circle_at_center,#1b1f27_0%,#08090c_100%)] overflow-hidden"
        >
          <div
            className="absolute inset-0 w-[1920px] h-[1080px] origin-top-left"
            style={{ transform: `scale(${stageScale})` }}
          >
            <OverallRankingAnimatedView
              config={config}
              sourceConfig={config?.overallRankingSource}
              replaySignal={replaySignal + localReplay}
            />
          </div>
        </div>
      </div>

      <OverallRankingEditorPanel
        config={config}
        sourceObj={sourceObj}
        selectedBlock="all"
        onSelectBlock={() => {}}
        onUpdateSource={() => {}}
        onRemoveSource={() => {}}
        onUpdateStyle={onChangeOverallStyle}
        onReplayReveal={() => {
          setLocalReplay((n) => n + 1);
          onReplayReveal?.();
        }}
        onOpenPlayerCutout={onOpenPlayerCutout}
        onUpdateStandingsRow={onUpdateStandingsRow}
      />
    </div>
  );
}
