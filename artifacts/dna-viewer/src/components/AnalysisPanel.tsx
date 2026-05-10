import { useEffect, useRef, useState } from "react";
import { ChromosomeGeometry } from "@/lib/bdna";

interface Props {
  chr: ChromosomeGeometry | null;
  baseUrl: string;
  onClose: () => void;
}

const CHAIN_HEX = ["#38a0ff", "#26d98c", "#ff7333", "#d940c0", "#f5d933"];

function parseMarkdown(text: string): string {
  // Very simple: bold (**text**) → <strong>
  return text.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

export function AnalysisPanel({ chr, baseUrl, onClose }: Props) {
  const [tokens, setTokens] = useState<string>("");
  const [model, setModel] = useState<string>("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!chr) return;
    // Reset
    setTokens("");
    setModel("");
    setDone(false);
    setError(null);
    setLoading(true);

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    (async () => {
      try {
        const res = await fetch(`${baseUrl}api/dna/analyze-chromosome`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chrId: chr.id,
            gcMean: chr.gcMean,
            totalBp: chr.totalBp,
          }),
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
  }, [chr, baseUrl]);

  // Auto-scroll as tokens arrive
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-[#0d0d22] border border-[#2a2a55] rounded-2xl shadow-2xl flex flex-col max-h-[90vh]">

        {/* Header */}
        <div className="flex items-start justify-between p-4 border-b border-[#1a1a35]">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-3 h-3 rounded-full" style={{ background: accentColor }} />
              <h2 className="text-sm font-bold text-white">{shortId}</h2>
            </div>
            <div className="flex gap-3 text-[10px] text-[#556688] font-mono">
              <span>{mbp} Mbp</span>
              <span>GC {gcPct}%</span>
              {model && <span className="text-purple-400">{model}</span>}
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-[#445577] hover:text-white transition-colors text-lg leading-none pl-4"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4">
          {/* Loading spinner */}
          {loading && (
            <div className="flex items-center gap-3 text-[#556688]">
              <div className="w-4 h-4 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs font-mono">Analisando com Ollama...</span>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="text-red-400 text-xs p-3 bg-red-900/20 rounded-lg border border-red-800/40">
              <strong>Erro:</strong> {error}
            </div>
          )}

          {/* Streaming text */}
          {tokens && (
            <div
              className="text-[13px] text-[#c8d8ee] leading-relaxed space-y-3"
              dangerouslySetInnerHTML={{ __html: parseMarkdown(tokens) }}
            />
          )}

          {/* Blinking cursor while streaming */}
          {!done && !error && tokens && (
            <span className="inline-block w-0.5 h-3.5 bg-purple-400 animate-pulse ml-0.5 align-middle" />
          )}

          {/* Done indicator */}
          {done && (
            <div className="mt-4 pt-3 border-t border-[#1a1a35] flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-green-400" />
              <span className="text-[10px] text-[#445577] font-mono">Análise concluída · {model}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
