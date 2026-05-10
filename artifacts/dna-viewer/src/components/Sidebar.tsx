import { ChromosomeGeometry } from "@/lib/bdna";

interface Props {
  chromosomes: ChromosomeGeometry[];
  colourMode: "gc" | "base" | "chain";
  onColourMode: (m: "gc" | "base" | "chain") => void;
  visibleChrs: boolean[];
  onToggle: (i: number) => void;
}

const MODE_LABELS = {
  gc:    "Conteúdo GC",
  base:  "Tipo de base",
  chain: "Cromossomo",
};

const CHAIN_HEX = ["#38a0ff", "#26d98c", "#ff7333", "#d940c0", "#f5d933"];

function GcGradient() {
  return (
    <div
      className="h-3 w-full rounded mt-1 mb-0.5"
      style={{
        background:
          "linear-gradient(to right, #144fff, #00cc66, #ff2200)",
      }}
    />
  );
}

function BaseRow({ base, color, label }: { base: string; color: string; label: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: color }} />
      <span className="font-mono text-blue-100">{base}</span>
      <span className="text-[#667799]">{label}</span>
    </div>
  );
}

export function Sidebar({ chromosomes, colourMode, onColourMode, visibleChrs, onToggle }: Props) {
  const totalBp = chromosomes.reduce((s, c) => s + c.totalBp, 0);

  return (
    <aside className="w-64 shrink-0 bg-[#0c0c1e] border-r border-[#1a1a35] flex flex-col overflow-y-auto text-white select-none">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#1a1a35]">
        <h1 className="text-sm font-bold text-blue-200 tracking-wide">Visualizador 3-D de DNA</h1>
        <p className="text-[10px] text-[#445577] mt-0.5 font-mono">B-DNA · Olson et al. 1998</p>
      </div>

      {/* Summary */}
      {chromosomes.length > 0 && (
        <div className="px-4 py-2 border-b border-[#1a1a35] space-y-0.5">
          <Row label="Cromossomos" value={String(chromosomes.length)} />
          <Row label="Total de pb" value={totalBp.toLocaleString()} />
        </div>
      )}

      {/* Colour mode */}
      <div className="px-4 py-3 border-b border-[#1a1a35]">
        <p className="text-[10px] text-[#556688] uppercase tracking-wider mb-2">Modo de cor</p>
        <div className="flex flex-col gap-1">
          {(["gc", "base", "chain"] as const).map((m) => (
            <button
              key={m}
              onClick={() => onColourMode(m)}
              className={`text-xs px-3 py-1.5 rounded text-left transition-colors ${
                colourMode === m
                  ? "bg-blue-700 text-white"
                  : "bg-[#111128] text-[#889abc] hover:bg-[#181836]"
              }`}
            >
              {MODE_LABELS[m]}
            </button>
          ))}
        </div>

        {/* Legend */}
        <div className="mt-3">
          {colourMode === "gc" && (
            <>
              <div className="flex justify-between text-[9px] text-[#556688]">
                <span>GC baixo</span><span>GC médio</span><span>GC alto</span>
              </div>
              <GcGradient />
            </>
          )}
          {colourMode === "base" && (
            <div className="space-y-1 mt-1">
              <BaseRow base="A" color="#f34033" label="Adenina" />
              <BaseRow base="T" color="#268cf8" label="Timina" />
              <BaseRow base="G" color="#33c04d" label="Guanina" />
              <BaseRow base="C" color="#ffbf08" label="Citosina" />
            </div>
          )}
          {colourMode === "chain" && (
            <div className="space-y-1 mt-1">
              {chromosomes.map((c, i) => (
                <div key={c.id} className="flex items-center gap-2 text-xs">
                  <span className="w-3 h-3 rounded-full" style={{ background: CHAIN_HEX[i % CHAIN_HEX.length] }} />
                  <span className="font-mono text-[#aabbdd] text-[10px] truncate">{c.id.replace("CHR_", "Chr ")}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Chromosomes list */}
      {chromosomes.length > 0 && (
        <div className="px-4 py-3 flex-1">
          <p className="text-[10px] text-[#556688] uppercase tracking-wider mb-2">Cromossomos</p>
          <div className="space-y-2">
            {chromosomes.map((c, i) => {
              const gcPct = (c.gcMean * 100).toFixed(1);
              const on = visibleChrs[i] ?? true;
              return (
                <button
                  key={c.id}
                  onClick={() => onToggle(i)}
                  className={`w-full text-left rounded px-2.5 py-2 text-[10px] transition-colors border ${
                    on
                      ? "bg-[#111228] border-[#223355] text-blue-100"
                      : "bg-[#0d0d1c] border-[#151525] text-[#445566] opacity-60"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-0.5">
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{ background: on ? CHAIN_HEX[i % CHAIN_HEX.length] : "#334" }}
                    />
                    <span className="font-semibold truncate">
                      {c.id.replace("CHR_", "Chr ").replace(/_/g, " ")}
                    </span>
                  </div>
                  <div className="pl-4 font-mono text-[#667799]">
                    {c.totalBp.toLocaleString()} pb · GC {gcPct}%
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="px-4 py-2 border-t border-[#1a1a35] text-[9px] text-[#334455] font-mono">
        Arraste para rotacionar · Scroll para zoom · Clique direito para pan
      </div>
    </aside>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-[10px]">
      <span className="text-[#556688]">{label}</span>
      <span className="text-blue-200 font-mono">{value}</span>
    </div>
  );
}
