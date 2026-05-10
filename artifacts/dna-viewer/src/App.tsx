import { useState, useCallback, useEffect } from "react";
import { DNAScene } from "@/components/DNAScene";
import { Sidebar } from "@/components/Sidebar";
import { HoverTooltip, HoverRegion } from "@/components/HoverTooltip";
import { AnalysisPanel } from "@/components/AnalysisPanel";
import { EvolutionViewer } from "@/components/EvolutionViewer";
import { CellViewer } from "@/components/CellViewer";
import { ChromosomeGeometry, parseFasta, ParsedFasta } from "@/lib/bdna";
import fastaRaw from "@assets/Vitisneuro_Stable_1778423456321.fasta?raw";

const API_BASE = import.meta.env.BASE_URL;

export default function App() {
  const [fastaText, setFastaText]           = useState<string>(fastaRaw);
  const [customFastaName, setCustomFastaName] = useState<string>("bundled");
  const [parsedRecords, setParsedRecords]   = useState<ParsedFasta[]>([]);
  const [chromosomes, setChromosomes]       = useState<ChromosomeGeometry[]>([]);
  const [colourMode, setColourMode]         = useState<"gc" | "base" | "chain">("gc");
  const [visibleChrs, setVisibleChrs]       = useState<boolean[]>([]);
  const [hoverRegion, setHoverRegion]       = useState<HoverRegion | null>(null);
  const [analysisChrIndex, setAnalysisChrIndex] = useState<number | null>(null);
  const [showEvolution, setShowEvolution]   = useState(false);
  const [showCells, setShowCells]           = useState(false);

  useEffect(() => {
    if (!fastaText) return;
    setParsedRecords(parseFasta(fastaText));
  }, [fastaText]);

  const handleLoaded = useCallback((chrs: ChromosomeGeometry[]) => {
    setChromosomes(chrs);
    setVisibleChrs(chrs.map(() => true));
  }, []);

  const handleToggle = useCallback((i: number) => {
    setVisibleChrs((prev) => prev.map((v, idx) => (idx === i ? !v : v)));
  }, []);

  const handleFastaLoad = useCallback((text: string, filename: string) => {
    setFastaText(text);
    setCustomFastaName(filename);
    setAnalysisChrIndex(null);
    setHoverRegion(null);
  }, []);

  const handleFastaReset = useCallback(() => {
    setFastaText(fastaRaw);
    setCustomFastaName("bundled");
    setAnalysisChrIndex(null);
    setHoverRegion(null);
  }, []);

  const analysisChr = analysisChrIndex !== null ? (chromosomes[analysisChrIndex] ?? null) : null;
  const analysisSeq = analysisChrIndex !== null
    ? (parsedRecords.find((r) => r.id === chromosomes[analysisChrIndex]?.id)?.seq ?? null)
    : null;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#080812]">
      <Sidebar
        chromosomes={chromosomes}
        colourMode={colourMode}
        onColourMode={setColourMode}
        visibleChrs={visibleChrs}
        onToggle={handleToggle}
        currentFasta={customFastaName}
        onFastaLoad={handleFastaLoad}
        onFastaReset={handleFastaReset}
        onAnalyse={(i) => setAnalysisChrIndex(i)}
        onShowEvolution={() => setShowEvolution(true)}
        onShowCells={() => setShowCells(true)}
      />
      <main className="flex-1 relative">
        <DNAScene
          fastaText={fastaText}
          colourMode={colourMode}
          visibleChrs={visibleChrs}
          onLoaded={handleLoaded}
          onHover={setHoverRegion}
        />
        <HoverTooltip region={hoverRegion} baseUrl={API_BASE} />
      </main>

      {analysisChr && (
        <AnalysisPanel
          chr={analysisChr}
          seqText={analysisSeq}
          baseUrl={API_BASE}
          onClose={() => setAnalysisChrIndex(null)}
        />
      )}

      {showEvolution && (
        <EvolutionViewer onClose={() => setShowEvolution(false)} />
      )}

      {showCells && (
        <CellViewer
          chromosomes={chromosomes}
          parsedRecords={parsedRecords}
          onClose={() => setShowCells(false)}
        />
      )}
    </div>
  );
}
