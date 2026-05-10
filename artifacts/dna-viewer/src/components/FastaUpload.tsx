import { useRef, useState, useCallback } from "react";

interface Props {
  currentFile: string;
  onLoad: (text: string, filename: string) => void;
  onReset: () => void;
}

export function FastaUpload({ currentFile, onLoad, onReset }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isCustom = currentFile !== "bundled";

  const processFile = useCallback(
    (file: File) => {
      setError(null);
      if (file.size > 200 * 1024 * 1024) {
        setError("Arquivo muito grande (máx 200 MB)");
        return;
      }
      const ext = file.name.split(".").pop()?.toLowerCase();
      if (!["fasta", "fa", "fna", "txt"].includes(ext ?? "")) {
        setError("Formato inválido — use .fasta, .fa ou .fna");
        return;
      }
      const reader = new FileReader();
      reader.onload = (e) => {
        const text = (e.target?.result as string) ?? "";
        if (!text.trim().startsWith(">")) {
          setError("Arquivo não parece ser FASTA (deve começar com '>')");
          return;
        }
        onLoad(text, file.name);
      };
      reader.onerror = () => setError("Erro ao ler arquivo");
      reader.readAsText(file);
    },
    [onLoad],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) processFile(file);
    },
    [processFile],
  );

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) processFile(file);
      e.target.value = "";
    },
    [processFile],
  );

  return (
    <div className="px-4 py-3 border-b border-[#1a1a35]">
      <p className="text-[10px] text-[#556688] uppercase tracking-wider mb-2">
        FASTA
      </p>

      {isCustom ? (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 px-2.5 py-2 bg-[#0d1a2a] border border-[#1a4060] rounded text-[10px]">
            <span className="text-green-400">✓</span>
            <span className="text-blue-200 truncate flex-1 font-mono">{currentFile}</span>
          </div>
          <button
            onClick={onReset}
            className="w-full text-[10px] px-2 py-1.5 rounded bg-[#111128] text-[#556688] hover:text-[#889abc] hover:bg-[#181836] transition-colors border border-[#1a1a35]"
          >
            ← Voltar ao genoma padrão
          </button>
        </div>
      ) : (
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded border-2 border-dashed px-3 py-3 text-center transition-colors ${
            dragging
              ? "border-blue-400 bg-blue-900/20"
              : "border-[#223355] bg-[#0d0d1c] hover:border-[#334466] hover:bg-[#101025]"
          }`}
        >
          <div className="text-[10px] text-[#556688] space-y-0.5">
            <div className="text-base mb-1">🧬</div>
            <div className="text-[#889abc]">Arraste um FASTA aqui</div>
            <div className="text-[#334455]">ou clique para selecionar</div>
            <div className="text-[#223344] mt-1">.fasta · .fa · .fna</div>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".fasta,.fa,.fna,.txt"
            className="hidden"
            onChange={handleChange}
          />
        </div>
      )}

      {error && (
        <p className="mt-1.5 text-[10px] text-red-400 font-mono">{error}</p>
      )}
    </div>
  );
}
