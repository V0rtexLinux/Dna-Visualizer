import { useState, useCallback } from "react";
import { DNAScene } from "@/components/DNAScene";
import { Sidebar } from "@/components/Sidebar";
import { HoverTooltip, HoverRegion } from "@/components/HoverTooltip";
import { ChromosomeGeometry } from "@/lib/bdna";
import fastaRaw from "@assets/Vitisneuro_Stable_1778423456321.fasta?raw";

// In dev the Vite dev-server proxies /api via the Replit shared proxy;
// BASE_URL already includes the artifact prefix (/dna-viewer/).
const API_BASE = import.meta.env.BASE_URL; // e.g. "/dna-viewer/"

export default function App() {
  const [chromosomes, setChromosomes] = useState<ChromosomeGeometry[]>([]);
  const [colourMode, setColourMode] = useState<"gc" | "base" | "chain">("gc");
  const [visibleChrs, setVisibleChrs] = useState<boolean[]>([]);
  const [hoverRegion, setHoverRegion] = useState<HoverRegion | null>(null);

  const handleLoaded = useCallback((chrs: ChromosomeGeometry[]) => {
    setChromosomes(chrs);
    setVisibleChrs(chrs.map(() => true));
  }, []);

  const handleToggle = useCallback((i: number) => {
    setVisibleChrs((prev) => prev.map((v, idx) => (idx === i ? !v : v)));
  }, []);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#080812]">
      <Sidebar
        chromosomes={chromosomes}
        colourMode={colourMode}
        onColourMode={setColourMode}
        visibleChrs={visibleChrs}
        onToggle={handleToggle}
      />
      <main className="flex-1 relative">
        <DNAScene
          fastaText={fastaRaw}
          colourMode={colourMode}
          visibleChrs={visibleChrs}
          onLoaded={handleLoaded}
          onHover={setHoverRegion}
        />
        <HoverTooltip region={hoverRegion} baseUrl={API_BASE} />
      </main>
    </div>
  );
}
