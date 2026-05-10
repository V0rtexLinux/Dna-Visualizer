import { useEffect, useRef, useState } from "react";

export interface HoverRegion {
  chrId: string;
  nodeIndex: number;
  totalNodes: number;
  bpStart: number;
  bpEnd: number;
  gcContent: number;
  domBase: string;
  totalBp: number;
  screenX: number;
  screenY: number;
}

interface AnalysisResult {
  analysis: string;
  model: string;
  regionLabel: string;
}

interface Props {
  region: HoverRegion | null;
  baseUrl: string;
}

const BASE_COLORS: Record<string, string> = {
  A: "#f5cc00", T: "#22c040", C: "#22ccee", G: "#ee2277", N: "#888899",
};

function GcBar({ gc }: { gc: number }) {
  const pct = Math.round(gc * 100);
  const color = gc < 0.33 ? "#1188ff" : gc < 0.66 ? "#22cc66" : "#ff3322";
  return (
    <div className="mt-1">
      <div className="flex justify-between text-[9px] text-[#556688] mb-0.5">
        <span>GC</span><span>{pct}%</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-[#1a1a35] overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

export function HoverTooltip({ region, baseUrl }: Props) {
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastKey = useRef<string | null>(null);

  useEffect(() => {
    if (!region) { setAnalysis(null); setError(null); return; }

    const key = `${region.chrId}:${region.bpStart}`;
    if (key === lastKey.current) return;
    lastKey.current = key;

    setLoading(true);
    setAnalysis(null);
    setError(null);

    const ctrl = new AbortController();
    fetch(`${baseUrl}api/dna/analyze-region`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chrId:      region.chrId,
        bpStart:    region.bpStart,
        bpEnd:      region.bpEnd,
        gcContent:  region.gcContent,
        totalBp:    region.totalBp,
        domBase:    region.domBase,
      }),
      signal: ctrl.signal,
    })
      .then((r) => r.json())
      .then((data: AnalysisResult & { error?: string }) => {
        if (data.error) { setError(data.error); }
        else { setAnalysis(data); }
      })
      .catch((e) => { if (e.name !== "AbortError") setError(String(e)); })
      .finally(() => setLoading(false));

    return () => ctrl.abort();
  }, [region, baseUrl]);

  if (!region) return null;

  // Clamp to viewport
  const TOOLTIP_W = 280;
  const TOOLTIP_H = 260;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = region.screenX + 16;
  let top  = region.screenY - 20;
  if (left + TOOLTIP_W > vw - 10) left = region.screenX - TOOLTIP_W - 16;
  if (top + TOOLTIP_H > vh - 10) top  = vh - TOOLTIP_H - 10;
  if (top < 10) top = 10;

  const shortId   = region.chrId.replace("CHR_", "Chr ").replace(/_/g, " ");
  const bpLabel   = `${region.bpStart.toLocaleString()} – ${region.bpEnd.toLocaleString()} bp`;
  const posLabel  = `${((region.bpStart / region.totalBp) * 100).toFixed(1)}% ao longo do cromossomo`;
  const baseColor = BASE_COLORS[region.domBase] ?? BASE_COLORS.N;

  return (
    <div
      className="fixed z-50 pointer-events-none select-none"
      style={{ left, top, width: TOOLTIP_W }}
    >
      <div className="rounded-xl border border-[#2a2a55] bg-[#0d0d22]/95 backdrop-blur-sm shadow-2xl p-3 text-white">
        {/* Header */}
        <div className="flex items-center gap-2 mb-2 pb-2 border-b border-[#1a1a35]">
          <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: baseColor }} />
          <span className="text-xs font-bold text-blue-200 truncate">{shortId}</span>
        </div>

        {/* Position info */}
        <div className="space-y-1 mb-2 text-[10px]">
          <InfoRow label="Região" value={bpLabel} />
          <InfoRow label="Posição" value={posLabel} />
          <InfoRow label="Base dominante">
            <span className="font-bold font-mono" style={{ color: baseColor }}>{region.domBase}</span>
          </InfoRow>
        </div>

        <GcBar gc={region.gcContent} />

        {/* AI Analysis */}
        <div className="mt-2.5 pt-2 border-t border-[#1a1a35]">
          <div className="flex items-center gap-1.5 mb-1.5">
            <span className="text-[9px] font-semibold text-purple-400 uppercase tracking-wider">Análise IA · Ollama</span>
            {analysis && (
              <span className="text-[8px] text-[#445566] font-mono">{analysis.model}</span>
            )}
          </div>

          {loading && (
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 border border-purple-400 border-t-transparent rounded-full animate-spin flex-shrink-0" />
              <span className="text-[10px] text-[#556688] italic">Gerando análise...</span>
            </div>
          )}

          {error && !loading && (
            <p className="text-[10px] text-red-400/80 italic leading-snug">{error}</p>
          )}

          {analysis && !loading && (
            <p className="text-[10px] text-[#aabbdd] leading-relaxed">{analysis.analysis}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value, children }: { label: string; value?: string; children?: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="text-[#556688]">{label}</span>
      {children ?? <span className="text-blue-100 font-mono text-right">{value}</span>}
    </div>
  );
}
