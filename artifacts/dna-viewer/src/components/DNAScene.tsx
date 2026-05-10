import { Suspense, useEffect, useState, useCallback } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Stars } from "@react-three/drei";
import { ChromosomeHelix } from "./ChromosomeHelix";
import { GcBar } from "./GcBar";
import { ChromosomeGeometry, parseFasta, buildAllChromosomes } from "@/lib/bdna";
import { HoverRegion } from "./HoverTooltip";

interface Props {
  fastaText: string;
  colourMode: "gc" | "base" | "chain";
  visibleChrs: boolean[];
  onLoaded: (chrs: ChromosomeGeometry[]) => void;
  onHover: (region: HoverRegion | null) => void;
}

function Scene({
  chromosomes, colourMode, visibleChrs, onHover,
}: {
  chromosomes: ChromosomeGeometry[];
  colourMode: "gc" | "base" | "chain";
  visibleChrs: boolean[];
  onHover: (region: HoverRegion | null) => void;
}) {
  return (
    <>
      <color attach="background" args={["#080812"]} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[300, 600, 400]}  intensity={2.0} color="#ffffff" castShadow={false} />
      <directionalLight position={[-400, -200, 200]} intensity={0.8} color="#88bbff" />
      <pointLight position={[0, 0, 600]} intensity={0.6} color="#ffffff" />
      <Stars radius={1400} depth={90} count={2500} factor={5} fade speed={0.2} />

      {chromosomes.map((chr, i) => (
        <group key={chr.id}>
          <ChromosomeHelix
            chr={chr}
            colourMode={colourMode}
            chainIndex={i}
            visible={visibleChrs[i] ?? true}
            onHover={onHover}
          />
          <GcBar chr={chr} visible={visibleChrs[i] ?? true} />
        </group>
      ))}

      <OrbitControls
        makeDefault
        enablePan
        enableZoom
        enableRotate
        autoRotate
        autoRotateSpeed={0.4}
        minDistance={80}
        maxDistance={3500}
      />
    </>
  );
}

export function DNAScene({ fastaText, colourMode, visibleChrs, onLoaded, onHover }: Props) {
  const [chromosomes, setChromosomes] = useState<ChromosomeGeometry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!fastaText) return;
    setLoading(true);
    const id = setTimeout(() => {
      const records = parseFasta(fastaText);
      const chrs = buildAllChromosomes(records, 300, 200, 300);
      setChromosomes(chrs);
      onLoaded(chrs);
      setLoading(false);
    }, 50);
    return () => clearTimeout(id);
  }, [fastaText]);

  // Stop auto-rotate while tooltip is showing so the user can inspect
  const handlePointerMissed = useCallback(() => onHover(null), [onHover]);

  return (
    <div className="w-full h-full relative">
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center z-10 bg-[#080812]">
          <div className="text-center">
            <div className="inline-block w-12 h-12 border-2 border-blue-400 border-t-transparent rounded-full animate-spin mb-4" />
            <p className="text-blue-300 text-sm font-mono">Construindo geometria B-DNA...</p>
            <p className="text-[#445566] text-xs mt-1 font-mono">parâmetros dinucleotídeos Olson et al. 1998</p>
          </div>
        </div>
      )}

      <Canvas
        camera={{ position: [0, 0, 900], fov: 45, near: 1, far: 8000 }}
        gl={{ antialias: true, alpha: false }}
        style={{ background: "#080812" }}
        onPointerMissed={handlePointerMissed}
      >
        <Suspense fallback={null}>
          {!loading && chromosomes.length > 0 && (
            <Scene
              chromosomes={chromosomes}
              colourMode={colourMode}
              visibleChrs={visibleChrs}
              onHover={onHover}
            />
          )}
        </Suspense>
      </Canvas>
    </div>
  );
}
