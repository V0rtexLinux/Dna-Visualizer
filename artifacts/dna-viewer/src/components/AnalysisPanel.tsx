import { useEffect, useRef, useState } from "react";
import { ChromosomeGeometry } from "@/lib/bdna";
import { computeSeqStats, SeqStats } from "@/lib/seqstats";

interface Props {
  chr: ChromosomeGeometry | null;
  seqText: string | null;
  baseUrl: string;
  onClose: () => void;
}

const CHAIN_HEX = ["#38a0ff", "#26d98c", "#ff7333", "#d940c0", "#f5d933"];

function parseMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "<strong class=\"text-blue-200\">$1</strong>")
    .replace(/^#{1,3}\s+(.+)$/gm, "<span class=\"block text-purple-300 font-bold mt-3 mb-1\">$1</span>")
    .replace(/^-\s+(.+)$/gm, "<span class=\"block pl-3 before:content-['·'] before:mr-2 before:text-blue-400\">$1</span>");
}

function StatBadge({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="flex flex-col items-center px-2 py-1.5 rounded-lg bg-[#0a0a1e] border border-[#1a1a35] min-w-0">
      <span className="text-[9px] text-[#445577] uppercase tracking-wide truncate w-full text-center">{label}</span>
      <span className="text-xs font-bold font-mono mt-0.5" style={{ color }}>{value}</span>
    </div>
  );
}

export function AnalysisPanel({ chr, seqText, baseUrl, onClose }: Props) {
  const [tokens, setTokens] = useState<string>("");
  const [model, setModel] = useState<string>("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<SeqStats | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!chr) return;
    setTokens("");
    setModel("");
    setDone(false);
    setError(null);
    setLoading(true);
    setStats(null);

    // Compute seq stats if we have the raw sequence
    let seqStats: SeqStats | null = null;
    if (seqText && seqText.length > 0) {
      seqStats = computeSeqStats(seqText);
      setStats(seqStats);
    }

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    (async () => {
      try {
        const body: Record<string, unknown> = {
          chrId: chr.id,
          gcMean: chr.gcMean,
          totalBp: chr.totalBp,
        };
        if (seqStats) body.seqStats = seqStats;

        const res = await fetch(`${baseUrl}api/dna/analyze-chromosome`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });

        if (!res.ok || !res.body) {
          setError("Não foi possível conectar ao servidor.");
          setLoading(false);
          return;
        }

        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";

        while (true) {
          const { done: streamDone, value } = await reader.read();
          if (streamDone) break;
          buf += dec.decode(value, { stream: true });

          const lines = buf.split("\n");
          buf = lines.pop() ?? "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            try {
              const payload = JSON.parse(line.slice(6)) as {
                type: string;
                token?: string;
                model?: string;
                message?: string;
              };
              if (payload.type === "meta" && payload.model) {
                setModel(payload.model);
                setLoading(false);
              }
              if (payload.type === "token" && payload.token) {
                setTokens((t) => t + payload.token);
              }
              if (payload.type === "done") {
                setDone(true);
              }
              if (payload.type === "error") {
                setError(payload.message ?? "Erro desconhecido");
                setLoading(false);
              }
            } catch {
              // skip malformed
            }
          }
        }
      } catch (e: unknown) {
        if ((e as Error).name !== "AbortError") {
          setError(String(e));
        }
      } finally {
        setLoading(false);
      }
    })();

    return () => ctrl.abort();
  }, [chr, seqText, baseUrl]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [tokens]);

  if (!chr) return null;

  const chrIndex = parseInt(chr.id.match(/\d+/)?.[0] ?? "1", 10) - 1;
  const accentColor = CHAIN_HEX[chrIndex % CHAIN_HEX.length];
  const shortId = chr.id.replace("CHR_", "Chr ").replace(/_/g, " ");
  const gcPct = (chr.gcMean * 100).toFixed(1);
  const mbp = (chr.totalBp / 1_000_000).toFixed(2);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl bg-[#0d0d22] border border-[#2a2a55] rounded-2xl shadow-2xl flex flex-col max-h-[92vh]">

        {/* Header */}
        <div className="flex items-start justify-between p-4 border-b border-[#1a1a35]">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-3 h-3 rounded-full animate-pulse" style={{ background: accentColor }} />
              <h2 className="text-sm font-bold text-white">{shortId}</h2>
              <span className="text-[10px] text-[#334455] font-mono">análise genômica completa</span>
            </div>
            <div className="flex gap-3 text-[10px] text-[#556688] font-mono flex-wrap">
              <span>{mbp} Mbp</span>
              <span>GC {gcPct}%</span>
              {stats && <span className="text-blue-400">~{stats.estimatedGenes.toLocaleString()} genes est.</span>}
              {model && <span className="text-purple-400">⬡ {model}</span>}
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-[#445577] hover:text-white transition-colors text-lg leading-none pl-4 shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Seq stats badges */}
        {stats && (
          <div className="px-4 py-3 border-b border-[#1a1a35]">
            <p className="text-[9px] text-[#445577] uppercase tracking-wider mb-2">Estatísticas reais da sequência</p>
            <div className="grid grid-cols-4 gap-1.5 mb-1.5">
              <StatBadge label="GC Skew" value={stats.gcSkew >= 0 ? `+${stats.gcSkew.toFixed(3)}` : stats.gcSkew.toFixed(3)} color={stats.gcSkew > 0 ? "#22cc66" : "#ff4444"} />
              <StatBadge label="AT Skew" value={stats.atSkew >= 0 ? `+${stats.atSkew.toFixed(3)}` : stats.atSkew.toFixed(3)} color={stats.atSkew > 0 ? "#22aaff" : "#ff8822"} />
              <StatBadge label="CpG Ratio" value={stats.cpgRatio.toFixed(2)} color={stats.cpgRatio > 0.6 ? "#ff4477" : "#44aaff"} />
              <StatBadge label="TATA/kb" value={stats.tataDensity.toFixed(2)} color="#ffcc22" />
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              <StatBadge label="Repetições %" value={`${stats.repeatPercent.toFixed(1)}%`} color="#aa66ff" />
              <StatBadge label="Homopl./kb" value={stats.homopolymerDensity.toFixed(1)} color="#ff6644" />
              <StatBadge label="GC min→max" value={`${(stats.gcMin*100).toFixed(0)}→${(stats.gcMax*100).toFixed(0)}%`} color="#44ddcc" />
              <StatBadge label="Var. GC" value={stats.gcVariance.toFixed(4)} color="#dd88ff" />
            </div>
          </div>
        )}

        {/* Body */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4">
          {loading && (
            <div className="flex items-center gap-3 text-[#556688]">
              <div className="w-4 h-4 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs font-mono">Consultando Ollama ({model || "selecionando modelo"})...</span>
            </div>
          )}

          {error && (
            <div className="text-red-400 text-xs p-3 bg-red-900/20 rounded-lg border border-red-800/40">
              <strong>Erro:</strong> {error}
            </div>
          )}

          {tokens && (
            <div
              className="text-[13px] text-[#c8d8ee] leading-relaxed"
              dangerouslySetInnerHTML={{ __html: parseMarkdown(tokens) }}
            />
          )}

          {!done && !error && tokens && (
            <span className="inline-block w-0.5 h-3.5 bg-purple-400 animate-pulse ml-0.5 align-middle" />
          )}

          {done && (
            <div className="mt-4 pt-3 border-t border-[#1a1a35] flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-green-400" />
              <span className="text-[10px] text-[#445577] font-mono">
                Análise concluída · {model} · {tokens.length.toLocaleString()} caracteres gerados
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
