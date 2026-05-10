/**
 * CellViewer.tsx
 * Full-screen 3-D visualiser that derives cell types from the loaded FASTA
 * and animates: DNA → Nucleus → Organelles → Mitosis → Tissue → Organism
 */
import {
  useRef, useState, useEffect, useMemo, useCallback,
} from "react";
import { Canvas, useFrame, ThreeEvent } from "@react-three/fiber";
import { OrbitControls, Stars, Html, Text, Torus } from "@react-three/drei";
import * as THREE from "three";
import { ChromosomeGeometry, ParsedFasta } from "@/lib/bdna";

// ── Types ─────────────────────────────────────────────────────────────────────
export type CellType = "neural" | "plant" | "muscle" | "stem" | "secretory";

interface CellProfile {
  type: CellType;
  label: string;
  color: string;
  gcMean: number;
  totalBp: number;
  chrId: string;
  organelles: string[];
}

// ── DNA → Cell type mapping ──────────────────────────────────────────────────
function deriveCellProfiles(
  chromosomes: ChromosomeGeometry[],
  records: ParsedFasta[],
): CellProfile[] {
  if (!chromosomes.length) return DEFAULT_PROFILES;

  return chromosomes.map((c) => {
    const gc = c.gcMean;
    const id = c.id.toLowerCase();

    let type: CellType;
    let label: string;
    let color: string;
    let organelles: string[];

    if (id.includes("neuro") || id.includes("neural") || id.includes("hack")) {
      type = "neural"; label = "Célula Neural (Neurônio)"; color = "#38a0ff";
      organelles = ["Núcleo", "Nucléolo", "Mitocôndrias", "Ribossomos", "Ret. Endoplas. Rugoso", "Axônio", "Dendritos", "Vesículas sinápticas"];
    } else if (id.includes("photo") || id.includes("plant") || gc < 0.44) {
      type = "plant"; label = "Célula Vegetal"; color = "#26d98c";
      organelles = ["Núcleo", "Cloroplasto", "Vacúolo central", "Parede celular", "Mitocôndrias", "Ret. Endoplas. Liso", "Ribossomos"];
    } else if (id.includes("struct") || id.includes("muscle") || gc > 0.56) {
      type = "muscle"; label = "Célula Muscular"; color = "#ff7333";
      organelles = ["Núcleo", "Miofilamentos", "Mitocôndrias", "Ret. Sarcoplasmático", "Túbulos T", "Ribossomos"];
    } else if (id.includes("secret") || id.includes("liver") || (gc > 0.5 && gc < 0.56)) {
      type = "secretory"; label = "Célula Secretora"; color = "#d940c0";
      organelles = ["Núcleo", "Ap. de Golgi", "Ret. Endoplas. Rugoso", "Mitocôndrias", "Grânulos de secreção", "Ribossomos"];
    } else {
      type = "stem"; label = "Célula-Tronco"; color = "#f5d933";
      organelles = ["Núcleo", "Nucléolo", "Mitocôndrias", "Ribossomos", "Ret. Endoplas.", "Ap. de Golgi", "Centríolo"];
    }

    return { type, label, color, gcMean: gc, totalBp: c.totalBp, chrId: c.id, organelles };
  });
}

const DEFAULT_PROFILES: CellProfile[] = [
  { type: "neural",    label: "Célula Neural",    color: "#38a0ff", gcMean: 0.5, totalBp: 2e6, chrId: "CHR_1", organelles: ["Núcleo","Axônio","Dendritos","Mitocôndrias","Ribossomos"] },
  { type: "plant",     label: "Célula Vegetal",   color: "#26d98c", gcMean: 0.45, totalBp: 1.8e6, chrId: "CHR_2", organelles: ["Núcleo","Cloroplasto","Vacúolo","Parede celular"] },
  { type: "muscle",    label: "Célula Muscular",  color: "#ff7333", gcMean: 0.52, totalBp: 1.6e6, chrId: "CHR_3", organelles: ["Núcleo","Miofilamentos","Mitocôndrias","Ret. Sarcoplasmático"] },
  { type: "secretory", label: "Célula Secretora", color: "#d940c0", gcMean: 0.53, totalBp: 1.4e6, chrId: "CHR_4", organelles: ["Núcleo","Ap. de Golgi","Ret. Endoplas. Rugoso","Grânulos"] },
  { type: "stem",      label: "Célula-Tronco",    color: "#f5d933", gcMean: 0.5,  totalBp: 1.2e6, chrId: "CHR_5", organelles: ["Núcleo","Mitocôndrias","Ribossomos"] },
];

// ── Organelle Components ──────────────────────────────────────────────────────

function CellMembrane({ color, radius = 100, plant = false, opacity = 0.18 }: {
  color: string; radius?: number; plant?: boolean; opacity?: number;
}) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current) {
      ref.current.scale.setScalar(1 + Math.sin(clock.getElapsedTime() * 0.5) * 0.008);
    }
  });
  return (
    <group>
      {/* Outer membrane */}
      <mesh ref={ref}>
        <sphereGeometry args={[radius, 48, 48]} />
        <meshStandardMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide}
          roughness={0.4} metalness={0.1} />
      </mesh>
      {/* Cell wall (plant only) — box slightly larger */}
      {plant && (
        <mesh>
          <boxGeometry args={[radius * 2.12, radius * 2.12, radius * 2.12]} />
          <meshStandardMaterial color="#4a7c35" transparent opacity={0.07} wireframe />
        </mesh>
      )}
    </group>
  );
}

function Nucleus({ radius = 35, color = "#6644cc", opacity = 1 }: {
  radius?: number; color?: string; opacity?: number;
}) {
  return (
    <group>
      {/* Nuclear envelope */}
      <mesh>
        <sphereGeometry args={[radius * 1.08, 32, 32]} />
        <meshStandardMaterial color="#8866ee" transparent opacity={0.22} side={THREE.DoubleSide} />
      </mesh>
      {/* Nucleus body */}
      <mesh>
        <sphereGeometry args={[radius, 32, 32]} />
        <meshStandardMaterial color={color} transparent opacity={opacity * 0.85}
          roughness={0.3} metalness={0.2} emissive={color} emissiveIntensity={0.1} />
      </mesh>
      {/* Nucleolus */}
      <mesh position={[radius * 0.25, radius * 0.1, radius * 0.15]}>
        <sphereGeometry args={[radius * 0.35, 16, 16]} />
        <meshStandardMaterial color="#cc44aa" roughness={0.4} emissive="#440022" emissiveIntensity={0.5} />
      </mesh>
      {/* DNA inside nucleus — tiny helix suggestion */}
      {Array.from({ length: 8 }, (_, i) => {
        const t = (i / 8) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(t) * radius * 0.5, Math.sin(t * 0.5) * radius * 0.3, Math.sin(t) * radius * 0.5]}>
            <sphereGeometry args={[2.5, 6, 6]} />
            <meshStandardMaterial color="#ff88cc" emissive="#cc0066" emissiveIntensity={0.6} />
          </mesh>
        );
      })}
    </group>
  );
}

function Mitochondrion({ position, scale = 1 }: { position: [number,number,number]; scale?: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.z = clock.getElapsedTime() * 0.3 * scale;
  });
  return (
    <group position={position}>
      {/* Outer membrane */}
      <mesh ref={ref} rotation={[Math.PI / 2, 0, 0]}>
        <capsuleGeometry args={[5 * scale, 14 * scale, 8, 16]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.35} metalness={0.15}
          emissive="#7c4a00" emissiveIntensity={0.3} />
      </mesh>
      {/* Cristae — inner folds */}
      {Array.from({ length: 3 }, (_, i) => (
        <mesh key={i} position={[0, (i - 1) * 5 * scale, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[3.5 * scale, 0.8 * scale, 6, 12]} />
          <meshStandardMaterial color="#dc8a00" roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

function Ribosomes({ count = 40, radius = 90 }: { count?: number; radius?: number }) {
  const positions = useMemo(() => {
    const pts: [number,number,number][] = [];
    for (let i = 0; i < count; i++) {
      const phi   = Math.acos(-1 + (2 * i) / count);
      const theta = Math.sqrt(count * Math.PI) * phi;
      const r = (50 + Math.random() * (radius - 55));
      pts.push([r * Math.sin(phi) * Math.cos(theta), r * Math.sin(phi) * Math.sin(theta), r * Math.cos(phi)]);
    }
    return pts;
  }, [count, radius]);
  return (
    <>
      {positions.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[2.2, 6, 6]} />
          <meshStandardMaterial color="#e8c87a" roughness={0.6} emissive="#5a4000" emissiveIntensity={0.4} />
        </mesh>
      ))}
    </>
  );
}

function RoughER({ position = [40, 0, 20] as [number,number,number] }) {
  return (
    <group position={position} rotation={[0.3, 0.5, 0.1]}>
      {Array.from({ length: 5 }, (_, i) => (
        <group key={i} position={[0, (i - 2) * 7, 0]}>
          <mesh>
            <boxGeometry args={[40, 1.5, 18]} />
            <meshStandardMaterial color="#c8a060" transparent opacity={0.75} roughness={0.6} />
          </mesh>
          {/* Ribosomes on ER */}
          {Array.from({ length: 6 }, (_, j) => (
            <mesh key={j} position={[(j - 2.5) * 7, 2.5, (Math.random() - 0.5) * 14]}>
              <sphereGeometry args={[2, 5, 5]} />
              <meshStandardMaterial color="#e8c87a" roughness={0.6} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function SmoothER({ position = [-40, 10, -20] as [number,number,number] }) {
  return (
    <group position={position} rotation={[-0.2, -0.4, 0.2]}>
      {Array.from({ length: 5 }, (_, i) => (
        <mesh key={i} position={[0, (i - 2) * 7, 0]}>
          <boxGeometry args={[35, 1.5, 14]} />
          <meshStandardMaterial color="#a07840" transparent opacity={0.6} roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}

function GolgiApparatus({ position = [0, -50, 30] as [number,number,number] }) {
  return (
    <group position={position} rotation={[0.2, 0, 0.1]}>
      {Array.from({ length: 6 }, (_, i) => {
        const scale = 1 - i * 0.06;
        return (
          <mesh key={i} position={[0, i * 5 - 12, 0]}>
            <torusGeometry args={[18 * scale, 3, 8, 24]} />
            <meshStandardMaterial
              color={i < 2 ? "#e8b860" : i < 4 ? "#d09048" : "#b87030"}
              roughness={0.4} metalness={0.1}
              emissive={i === 5 ? "#3a2000" : "#000"}
              emissiveIntensity={i === 5 ? 0.3 : 0}
            />
          </mesh>
        );
      })}
      {/* Secretory vesicles budding off */}
      {[30, -30].map((x, i) => (
        <mesh key={i} position={[x, -10, 0]}>
          <sphereGeometry args={[6, 10, 10]} />
          <meshStandardMaterial color="#f0b050" transparent opacity={0.85}
            emissive="#3a2000" emissiveIntensity={0.2} />
        </mesh>
      ))}
    </group>
  );
}

function Lysosome({ position }: { position: [number,number,number] }) {
  return (
    <mesh position={position}>
      <sphereGeometry args={[7, 12, 12]} />
      <meshStandardMaterial color="#9966cc" transparent opacity={0.8}
        roughness={0.5} emissive="#330066" emissiveIntensity={0.4} />
    </mesh>
  );
}

function Chloroplast({ position }: { position: [number,number,number] }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.y = clock.getElapsedTime() * 0.2;
  });
  return (
    <group ref={ref} position={position}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <capsuleGeometry args={[7, 18, 10, 20]} />
        <meshStandardMaterial color="#22aa44" roughness={0.4} metalness={0.05}
          emissive="#004422" emissiveIntensity={0.4} />
      </mesh>
      {/* Thylakoid discs */}
      {Array.from({ length: 5 }, (_, i) => (
        <mesh key={i} position={[0, (i - 2) * 5, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[5, 5, 1.5, 16]} />
          <meshStandardMaterial color="#00cc44" emissive="#006622" emissiveIntensity={0.5} />
        </mesh>
      ))}
    </group>
  );
}

function Vacuole({ radius = 50 }: { radius?: number }) {
  return (
    <mesh>
      <sphereGeometry args={[radius, 24, 24]} />
      <meshStandardMaterial color="#66ccff" transparent opacity={0.25} roughness={0.1} />
    </mesh>
  );
}

function Centrosome({ position }: { position: [number,number,number] }) {
  return (
    <group position={position}>
      {[0, Math.PI / 2].map((rot, i) => (
        <mesh key={i} rotation={[rot, 0, 0]}>
          <cylinderGeometry args={[2.5, 2.5, 15, 9]} />
          <meshStandardMaterial color="#aaccff" roughness={0.3} emissive="#001144" emissiveIntensity={0.3} />
        </mesh>
      ))}
    </group>
  );
}

function Flagellum({ position }: { position: [number,number,number] }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current) {
      ref.current.rotation.z = Math.sin(clock.getElapsedTime() * 3) * 0.4;
    }
  });
  return (
    <mesh ref={ref} position={position} rotation={[0, 0, -Math.PI / 4]}>
      <cylinderGeometry args={[1.5, 0.5, 80, 6]} />
      <meshStandardMaterial color="#ccddff" roughness={0.5} />
    </mesh>
  );
}

// ── Neuron axon + dendrites ────────────────────────────────────────────────
function Axon({ length = 200, position }: { length?: number; position: [number,number,number] }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current) {
      const t = clock.getElapsedTime();
      ref.current.material instanceof THREE.MeshStandardMaterial &&
        (ref.current.material.emissiveIntensity = 0.3 + Math.sin(t * 2) * 0.2);
    }
  });
  return (
    <group position={position}>
      {/* Main axon */}
      <mesh ref={ref} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[3, 2, length, 8]} />
        <meshStandardMaterial color="#5599ff" roughness={0.3} emissive="#002266" emissiveIntensity={0.3} />
      </mesh>
      {/* Myelin sheath segments */}
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={i} position={[i * (length / 8) - length / 2 + 10, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[5, 5, 12, 8]} />
          <meshStandardMaterial color="#ffffff" transparent opacity={0.6} roughness={0.2} />
        </mesh>
      ))}
      {/* Synaptic terminals */}
      {[0, 15, -15].map((offset, i) => (
        <mesh key={i} position={[length / 2 + 8, offset, 0]}>
          <sphereGeometry args={[5, 10, 10]} />
          <meshStandardMaterial color="#88aaff" roughness={0.3} emissive="#001144" emissiveIntensity={0.5} />
        </mesh>
      ))}
    </group>
  );
}

function Dendrites({ position }: { position: [number,number,number] }) {
  return (
    <group position={position}>
      {Array.from({ length: 6 }, (_, i) => {
        const angle = (i / 6) * Math.PI * 2 + Math.PI;
        const len = 30 + Math.random() * 25;
        return (
          <mesh key={i} position={[Math.cos(angle) * 30, Math.sin(angle) * 30, 0]}
            rotation={[0, 0, angle + Math.PI / 2]}>
            <cylinderGeometry args={[1.5, 0.5, len, 5]} />
            <meshStandardMaterial color="#3377ee" roughness={0.4} emissive="#001133" emissiveIntensity={0.3} />
          </mesh>
        );
      })}
    </group>
  );
}

// ── Label tooltip in 3D space ────────────────────────────────────────────────
function OrgLabel({ position, text, color = "#c8d8ff" }: {
  position: [number,number,number]; text: string; color?: string;
}) {
  return (
    <Html position={position} center distanceFactor={400} zIndexRange={[100, 0]}>
      <div className="pointer-events-none select-none px-1.5 py-0.5 rounded text-[10px] font-mono whitespace-nowrap"
        style={{ color, background: "rgba(4,4,20,0.75)", border: `1px solid ${color}33` }}>
        {text}
      </div>
    </Html>
  );
}

// ── Single detailed cell ──────────────────────────────────────────────────────
function DetailedCell({
  profile, showLabels, opacity = 1,
}: { profile: CellProfile; showLabels: boolean; opacity?: number }) {
  const groupRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (groupRef.current) {
      groupRef.current.rotation.y = clock.getElapsedTime() * 0.06;
    }
  });

  const isNeural    = profile.type === "neural";
  const isPlant     = profile.type === "plant";
  const isMuscle    = profile.type === "muscle";
  const isSecretory = profile.type === "secretory";

  const MITO_POSITIONS: [number,number,number][] = [
    [55, 30, 25], [-60, -20, 30], [30, -55, -20],
    [-25, 45, -50], [50, -25, -45], [-40, 50, 10],
  ];

  return (
    <group ref={groupRef}>
      {/* Cell membrane */}
      <CellMembrane color={profile.color} plant={isPlant} opacity={opacity * 0.18} />
      {showLabels && <OrgLabel position={[0, 108, 0]} text="Membrana Plasmática" color={profile.color} />}

      {/* Nucleus */}
      <Nucleus color={isNeural ? "#3355cc" : isPlant ? "#2266aa" : "#6644cc"} />
      {showLabels && <OrgLabel position={[0, 42, 0]} text="Núcleo" color="#cc99ff" />}

      {/* Ribosomes */}
      <Ribosomes count={isPlant ? 30 : 45} />
      {showLabels && <OrgLabel position={[72, 50, 0]} text="Ribossomos" color="#e8c87a" />}

      {/* Mitochondria */}
      {MITO_POSITIONS.slice(0, isPlant ? 3 : isMuscle ? 6 : 4).map((pos, i) => (
        <Mitochondrion key={i} position={pos} scale={isMuscle ? 1.4 : 1} />
      ))}
      {showLabels && <OrgLabel position={[62, 32, 25]} text="Mitocôndria" color="#f59e0b" />}

      {/* Rough ER */}
      {!isMuscle && <RoughER position={[38, 5, 22]} />}
      {showLabels && !isMuscle && <OrgLabel position={[68, 8, 28]} text="Ret. Endoplas. Rugoso" color="#c8a060" />}

      {/* Smooth ER */}
      {!isPlant && !isMuscle && <SmoothER position={[-38, 12, -18]} />}

      {/* Golgi */}
      {(isSecretory || !isNeural) && !isMuscle && <GolgiApparatus position={[0, -52, 28]} />}
      {showLabels && !isMuscle && !isNeural && <OrgLabel position={[0, -72, 28]} text="Ap. de Golgi" color="#e8b860" />}

      {/* Lysosomes */}
      {(isSecretory || profile.type === "stem") && (
        <>
          {[[-68, 10, 0] as [number,number,number], [-55, -35, 20] as [number,number,number]].map((p, i) => (
            <Lysosome key={i} position={p} />
          ))}
          {showLabels && <OrgLabel position={[-72, 12, 0]} text="Lisossomo" color="#9966cc" />}
        </>
      )}

      {/* Centrosome */}
      {!isPlant && <Centrosome position={[-28, 48, 0]} />}
      {showLabels && !isPlant && <OrgLabel position={[-35, 60, 0]} text="Centríolo" color="#aaccff" />}

      {/* Plant-specific */}
      {isPlant && (
        <>
          <Vacuole radius={48} />
          {showLabels && <OrgLabel position={[0, 52, 0]} text="Vacúolo Central" color="#66ccff" />}
          {([[-60, 20, 0], [50, -30, 20], [-30, -50, 15], [60, 30, -20]] as [number,number,number][]).map((p, i) => (
            <Chloroplast key={i} position={p} />
          ))}
          {showLabels && <OrgLabel position={[-65, 25, 0]} text="Cloroplasto" color="#22aa44" />}
        </>
      )}

      {/* Neural-specific */}
      {isNeural && (
        <>
          <Axon length={210} position={[100, 0, 0]} />
          {showLabels && <OrgLabel position={[200, 15, 0]} text="Axônio + Bainha de Mielina" color="#5599ff" />}
          <Dendrites position={[-80, 0, 0]} />
          {showLabels && <OrgLabel position={[-110, 40, 0]} text="Dendritos" color="#3377ee" />}
          {/* Action potential travelling along axon */}
        </>
      )}

      {/* Muscle-specific — myofilaments */}
      {isMuscle && (
        <>
          {Array.from({ length: 12 }, (_, i) => (
            <mesh key={i} position={[(i - 5.5) * 12, 0, (i % 3 - 1) * 18]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[2, 2, 90, 6]} />
              <meshStandardMaterial color="#ff9955" roughness={0.4} emissive="#330a00" emissiveIntensity={0.2} />
            </mesh>
          ))}
          {showLabels && <OrgLabel position={[0, 50, 0]} text="Miofilamentos (Actina/Miosina)" color="#ff9955" />}
        </>
      )}

      {/* Secretory vesicles */}
      {isSecretory && (
        <>
          {([[ 70, -10, 40], [-70, 20, -30], [30, 60, -50]] as [number,number,number][]).map((p, i) => (
            <mesh key={i} position={p}>
              <sphereGeometry args={[9, 12, 12]} />
              <meshStandardMaterial color="#f0b050" transparent opacity={0.85}
                emissive="#3a2000" emissiveIntensity={0.3} />
            </mesh>
          ))}
          {showLabels && <OrgLabel position={[76, -8, 42]} text="Grânulos de Secreção" color="#f0b050" />}
        </>
      )}
    </group>
  );
}

// ── Tissue view — grid of cells ──────────────────────────────────────────────
function TissueCell({ pos, color, type, t }: {
  pos: [number,number,number]; color: string; type: CellType; t: number;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const pulse = 1 + Math.sin(clock.getElapsedTime() * 1.5 + pos[0] * 0.01) * 0.03;
    ref.current.scale.setScalar(pulse);
  });
  const isPlant = type === "plant";
  const isNeural = type === "neural";
  return (
    <group ref={ref} position={pos}>
      {/* Membrane */}
      <mesh>
        {isPlant
          ? <boxGeometry args={[55, 55, 55]} />
          : <sphereGeometry args={[28, 20, 20]} />
        }
        <meshStandardMaterial color={color} transparent opacity={0.22}
          side={THREE.DoubleSide} roughness={0.4} />
      </mesh>
      {/* Nucleus */}
      <mesh>
        <sphereGeometry args={[10, 14, 14]} />
        <meshStandardMaterial color="#6644cc" roughness={0.4} emissive="#221144" emissiveIntensity={0.4} />
      </mesh>
      {/* 2-3 mitochondria */}
      {[[14,8,5],[-12,-8,6],[8,-12,-6]].map((p, i) => (
        <mesh key={i} position={p as [number,number,number]} rotation={[Math.PI/2,0,0]}>
          <capsuleGeometry args={[2, 5, 4, 8]} />
          <meshStandardMaterial color="#f59e0b" emissive="#7c4a00" emissiveIntensity={0.3} />
        </mesh>
      ))}
      {/* Chloroplast for plant */}
      {isPlant && (
        <mesh position={[-14, 12, 0]} rotation={[Math.PI/2,0,0]}>
          <capsuleGeometry args={[4, 10, 6, 12]} />
          <meshStandardMaterial color="#22aa44" emissive="#004422" emissiveIntensity={0.5} />
        </mesh>
      )}
      {/* Axon stub for neural */}
      {isNeural && (
        <mesh position={[35, 0, 0]} rotation={[0,0,Math.PI/2]}>
          <cylinderGeometry args={[1.5, 0.8, 50, 5]} />
          <meshStandardMaterial color="#5599ff" emissive="#001133" emissiveIntensity={0.4} />
        </mesh>
      )}
    </group>
  );
}

function TissueView({ profiles }: { profiles: CellProfile[] }) {
  const ROWS = 4, COLS = 8;
  const allCells: { pos: [number,number,number]; profile: CellProfile; }[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const pIndex = Math.floor((r * COLS + c) / (ROWS * COLS) * profiles.length * 1.5) % profiles.length;
      allCells.push({
        pos: [c * 75 - COLS * 37, r * 75 - ROWS * 37, (Math.random() - 0.5) * 30],
        profile: profiles[pIndex],
      });
    }
  }
  const groupRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (groupRef.current) groupRef.current.rotation.y = clock.getElapsedTime() * 0.06;
  });
  return (
    <group ref={groupRef}>
      {allCells.map(({ pos, profile }, i) => (
        <TissueCell key={i} pos={pos} color={profile.color} type={profile.type} t={i} />
      ))}
    </group>
  );
}

// ── Organism view ────────────────────────────────────────────────────────────
// Arrange cell masses in a rough silhouette of the Vitisneuro hybrid organism
const ORGANISM_REGIONS: { pos: [number,number,number]; scale: number; color: string; label: string }[] = [
  // Head/brain (neural)
  { pos: [0, 200, 0],    scale: 1.6, color: "#38a0ff",  label: "Cérebro Neural" },
  // Torso center
  { pos: [0, 80, 0],     scale: 2.0, color: "#f5d933",  label: "Núcleo Metabólico" },
  // Photosynthetic leaves
  { pos: [-180, 120, 0], scale: 1.3, color: "#26d98c",  label: "Folha Fotossintética" },
  { pos: [180, 120, 0],  scale: 1.3, color: "#26d98c",  label: "Folha Fotossintética" },
  { pos: [-140, 200, 30], scale: 1.0, color: "#22cc55", label: "Clorênquima" },
  { pos: [140, 200, 30],  scale: 1.0, color: "#22cc55", label: "Clorênquima" },
  // Vascular
  { pos: [0, 0, 0],      scale: 1.2, color: "#ff7333",  label: "Sistema Vascular" },
  // Roots/base
  { pos: [0, -100, 0],   scale: 1.8, color: "#a08060",  label: "Sistema Radicular" },
  { pos: [-80, -160, 0], scale: 0.9, color: "#9a7050",  label: "Raiz" },
  { pos: [80, -160, 0],  scale: 0.9, color: "#9a7050",  label: "Raiz" },
  { pos: [-40, -220, 0], scale: 0.7, color: "#886040",  label: "Raíz fina" },
  { pos: [40, -220, 0],  scale: 0.7, color: "#886040",  label: "Raíz fina" },
  // Secretory glands
  { pos: [-60, 80, 60],  scale: 0.8, color: "#d940c0",  label: "Glândula Secretora" },
  { pos: [60, 80, 60],   scale: 0.8, color: "#d940c0",  label: "Glândula Secretora" },
  // Muscle/structural
  { pos: [-100, 0, 0],   scale: 1.0, color: "#ff7333",  label: "Tecido Muscular" },
  { pos: [100, 0, 0],    scale: 1.0, color: "#ff7333",  label: "Tecido Muscular" },
];

function OrganismRegion({ pos, scale, color, label, t }: {
  pos: [number,number,number]; scale: number; color: string; label: string; t: number;
}) {
  const ref = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const s = scale * (1 + Math.sin(clock.getElapsedTime() * 0.8 + t * 0.5) * 0.03);
    ref.current.scale.setScalar(s);
    const mat = ref.current.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = hovered ? 0.5 : 0.15;
  });

  return (
    <group position={pos}>
      <mesh ref={ref}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setHovered(true); }}
        onPointerOut={() => setHovered(false)}
      >
        <sphereGeometry args={[45 * scale, 24, 24]} />
        <meshStandardMaterial color={color} transparent opacity={0.6}
          roughness={0.35} metalness={0.1} emissive={color} emissiveIntensity={0.15} />
      </mesh>
      {/* Mini cells inside region */}
      {Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2;
        const r = 25 * scale;
        return (
          <mesh key={i} position={[Math.cos(a) * r, Math.sin(a) * r * 0.6, Math.sin(a * 1.3) * r * 0.4]}>
            <sphereGeometry args={[5 * scale, 8, 8]} />
            <meshStandardMaterial color={color} roughness={0.4} emissive={color} emissiveIntensity={0.4} />
          </mesh>
        );
      })}
      {hovered && (
        <Html center distanceFactor={500} zIndexRange={[200, 0]}>
          <div className="px-2 py-1 rounded text-[11px] font-bold whitespace-nowrap pointer-events-none"
            style={{ color, background: "rgba(4,4,20,0.9)", border: `1px solid ${color}` }}>
            {label}
          </div>
        </Html>
      )}
    </group>
  );
}

function OrganismView({ profiles }: { profiles: CellProfile[] }) {
  const groupRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (groupRef.current) {
      groupRef.current.rotation.y = clock.getElapsedTime() * 0.08;
    }
  });

  // Neural connections between brain regions
  const connections: { from: [number,number,number]; to: [number,number,number] }[] = [
    { from: [0, 200, 0], to: [0, 80, 0] },
    { from: [0, 80, 0],  to: [-100, 0, 0] },
    { from: [0, 80, 0],  to: [100, 0, 0] },
    { from: [0, 80, 0],  to: [0, 0, 0] },
    { from: [0, 0, 0],   to: [0, -100, 0] },
  ];

  return (
    <group ref={groupRef}>
      {/* Vascular/neural connections */}
      {connections.map(({ from, to }, i) => {
        const mid: [number,number,number] = [(from[0]+to[0])/2, (from[1]+to[1])/2, (from[2]+to[2])/2];
        const dir = new THREE.Vector3(to[0]-from[0], to[1]-from[1], to[2]-from[2]);
        const len = dir.length();
        dir.normalize();
        const quat = new THREE.Quaternion();
        quat.setFromUnitVectors(new THREE.Vector3(0,1,0), dir);
        return (
          <mesh key={i} position={mid} quaternion={quat}>
            <cylinderGeometry args={[3, 3, len, 6]} />
            <meshStandardMaterial color="#556688" transparent opacity={0.5}
              emissive="#112233" emissiveIntensity={0.3} />
          </mesh>
        );
      })}
      {/* Organ regions */}
      {ORGANISM_REGIONS.map((r, i) => (
        <OrganismRegion key={i} {...r} t={i} />
      ))}
      <Text position={[0, -270, 0]} fontSize={18} color="#c8d8ff"
        anchorX="center" outlineWidth={1} outlineColor="#000">
        Vitisneuro — Organismo Híbrido Neuro-Vegetal
      </Text>
    </group>
  );
}

// ── DNA → Nucleus formation animation ────────────────────────────────────────
function DNAToNucleusAnimation({ progress, color }: { progress: number; color: string }) {
  const groupRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (groupRef.current) groupRef.current.rotation.y = clock.getElapsedTime() * 0.4;
  });
  const N = 60;
  const condensed = Math.min(progress * 2, 1);
  return (
    <group ref={groupRef}>
      {Array.from({ length: N }, (_, i) => {
        const t = (i / N) * Math.PI * 12;
        const r = 80 * (1 - condensed * 0.7);
        const y = (i / N) * 200 - 100;
        const yC = y * (1 - condensed * 0.9);
        return (
          <group key={i}>
            <mesh position={[Math.cos(t) * r, yC, Math.sin(t) * r]}>
              <sphereGeometry args={[4 - condensed * 2, 6, 6]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} />
            </mesh>
            <mesh position={[Math.cos(t + Math.PI) * r, yC, Math.sin(t + Math.PI) * r]}>
              <sphereGeometry args={[3 - condensed * 1.5, 6, 6]} />
              <meshStandardMaterial color="#ff4488" emissive="#880022" emissiveIntensity={0.3} />
            </mesh>
          </group>
        );
      })}
      {/* Nuclear envelope forming */}
      {condensed > 0.3 && (
        <mesh>
          <sphereGeometry args={[35 * Math.min((condensed - 0.3) / 0.7, 1), 24, 24]} />
          <meshStandardMaterial color="#6644cc" transparent opacity={0.4 * Math.min((condensed-0.3)/0.7,1)}
            side={THREE.DoubleSide} roughness={0.3} />
        </mesh>
      )}
    </group>
  );
}

// ── Mitosis animation ────────────────────────────────────────────────────────
function MitosisAnimation({ progress, color }: { progress: number; color: string }) {
  const separation = progress * 130;
  const cellRadius = 70 + progress * 10;

  return (
    <group>
      {[-1, 1].map((side, si) => (
        <group key={si} position={[side * separation, 0, 0]}>
          {/* Mother → daughter cell */}
          <mesh>
            <sphereGeometry args={[cellRadius, 28, 28]} />
            <meshStandardMaterial color={color} transparent opacity={0.18} side={THREE.DoubleSide} />
          </mesh>
          <Nucleus radius={28} />
          <Ribosomes count={25} radius={70} />
          {si === 0 && progress < 0.5 && (
            <mesh position={[separation * 0.5, 0, 0]}>
              <cylinderGeometry args={[12 - progress * 20, 12 - progress * 20, separation, 8]} />
              <meshStandardMaterial color={color} transparent opacity={0.3} />
            </mesh>
          )}
        </group>
      ))}
      {/* Cleavage furrow */}
      {progress < 0.7 && (
        <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[(1 - progress) * 60, 4, 8, 24]} />
          <meshStandardMaterial color="#ffffff" transparent opacity={0.3 * (1 - progress)} />
        </mesh>
      )}
    </group>
  );
}

// ── Stages ──────────────────────────────────────────────────────────────────
const CELL_STAGES = [
  { id: 0, name: "Formação do Núcleo", icon: "🔵", desc: "DNA se condensa em cromossomos — envelope nuclear se fecha" },
  { id: 1, name: "Organelas",          icon: "⚙️",  desc: "Mitocôndrias, retículo endoplasmático, Golgi e organelas especializadas" },
  { id: 2, name: "Divisão Celular",    icon: "✂️",  desc: "Mitose completa: cromátides separam, duas células-filhas idênticas" },
  { id: 3, name: "Tecidos",            icon: "🧱", desc: "Células se aderem e comunicam — formam tecidos funcionais especializados" },
  { id: 4, name: "Órgãos e Sistemas",  icon: "🫀", desc: "Tecidos se organizam em órgãos — sistema nervoso, vascular e fotossintético" },
  { id: 5, name: "Organismo Completo", icon: "🌿", desc: "Vitisneuro — híbrido neuro-vegetal com todos os sistemas integrados" },
];

const STAGE_DURATION = 8000;

// ── Main Component ───────────────────────────────────────────────────────────
interface Props {
  chromosomes: ChromosomeGeometry[];
  parsedRecords: ParsedFasta[];
  onClose: () => void;
}

export function CellViewer({ chromosomes, parsedRecords, onClose }: Props) {
  const [stageIndex, setStageIndex] = useState(0);
  const [progress, setProgress]     = useState(0);
  const [selectedChrIndex, setSelectedChrIndex] = useState(0);
  const [showLabels, setShowLabels] = useState(true);
  const stageStartRef = useRef(Date.now());

  const profiles = useMemo(
    () => deriveCellProfiles(chromosomes, parsedRecords),
    [chromosomes, parsedRecords],
  );

  const activeProfile = profiles[selectedChrIndex % profiles.length];

  useEffect(() => {
    stageStartRef.current = Date.now();
    setProgress(0);
  }, [stageIndex]);

  useEffect(() => {
    const id = setInterval(() => {
      const p = Math.min((Date.now() - stageStartRef.current) / STAGE_DURATION, 1);
      setProgress(p);
      if (p >= 1 && stageIndex < CELL_STAGES.length - 1) {
        setStageIndex((s) => s + 1);
      }
    }, 50);
    return () => clearInterval(id);
  }, [stageIndex]);

  const stage = CELL_STAGES[stageIndex];
  const totalProgress = (stageIndex + progress) / CELL_STAGES.length;

  function SceneContent() {
    return (
      <>
        <color attach="background" args={["#020210"]} />
        <ambientLight intensity={0.45} />
        <directionalLight position={[200, 400, 200]} intensity={2.5} color="#ffffff" />
        <directionalLight position={[-200, -100, 100]} intensity={0.8} color="#6688ff" />
        <pointLight position={[0, 0, 300]} intensity={0.7} color="#ffffff" />
        <Stars radius={1200} depth={80} count={2000} factor={5} fade speed={0.2} />

        {stageIndex === 0 && (
          <DNAToNucleusAnimation progress={progress} color={activeProfile.color} />
        )}
        {stageIndex === 1 && (
          <DetailedCell profile={activeProfile} showLabels={showLabels} />
        )}
        {stageIndex === 2 && (
          <MitosisAnimation progress={progress} color={activeProfile.color} />
        )}
        {stageIndex === 3 && (
          <TissueView profiles={profiles} />
        )}
        {(stageIndex === 4 || stageIndex === 5) && (
          <OrganismView profiles={profiles} />
        )}

        <OrbitControls makeDefault enablePan enableZoom enableRotate
          autoRotate autoRotateSpeed={0.3} minDistance={80} maxDistance={2000} />
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#020210]">
      {/* Top bar */}
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-[#1a1a35] bg-[#040420]/90 backdrop-blur-sm shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-xl">{stage.icon}</span>
          <div>
            <h2 className="text-sm font-bold text-white">Formação de Células — {stage.name}</h2>
            <p className="text-[10px] text-[#445577] font-mono">{stage.desc}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {/* Labels toggle */}
          <button
            onClick={() => setShowLabels((s) => !s)}
            className={`text-[10px] px-2.5 py-1 rounded border transition-colors font-mono ${
              showLabels
                ? "border-blue-500 text-blue-300 bg-blue-900/20"
                : "border-[#223344] text-[#445566] bg-transparent"
            }`}
          >
            {showLabels ? "Ocultar Rótulos" : "Mostrar Rótulos"}
          </button>
          <button
            onClick={onClose}
            className="text-[#445577] hover:text-white transition-colors text-xl leading-none px-2"
          >✕</button>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left panel: cell type selector */}
        <div className="w-52 shrink-0 bg-[#040418]/80 border-r border-[#1a1a35] flex flex-col overflow-y-auto">
          <p className="text-[9px] text-[#445577] uppercase tracking-wider px-3 pt-3 pb-1.5">Tipo de Célula</p>
          {profiles.map((p, i) => (
            <button
              key={p.chrId}
              onClick={() => setSelectedChrIndex(i)}
              className={`mx-2 mb-1.5 rounded-lg px-2.5 py-2 text-left border transition-all ${
                i === selectedChrIndex
                  ? "bg-[#0d0d2a] border-opacity-100"
                  : "bg-transparent border-[#111122] hover:bg-[#080818] hover:border-[#1a1a35]"
              }`}
              style={{ borderColor: i === selectedChrIndex ? p.color : undefined }}
            >
              <div className="flex items-center gap-2 mb-0.5">
                <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: p.color }} />
                <span className="text-[10px] font-semibold text-white truncate">{p.label}</span>
              </div>
              <div className="pl-4 text-[9px] font-mono text-[#445566]">
                GC {(p.gcMean * 100).toFixed(1)}% · {(p.totalBp / 1e6).toFixed(1)} Mbp
              </div>
              {i === selectedChrIndex && (
                <div className="mt-1.5 pl-1 space-y-0.5">
                  {p.organelles.map((org) => (
                    <div key={org} className="flex items-center gap-1.5 text-[9px]">
                      <div className="w-1 h-1 rounded-full" style={{ background: p.color }} />
                      <span className="text-[#667799]">{org}</span>
                    </div>
                  ))}
                </div>
              )}
            </button>
          ))}

          {/* Organ system info (stages 4-5) */}
          {stageIndex >= 3 && (
            <div className="mx-2 mt-2 p-2 rounded-lg border border-[#1a1a35] bg-[#060614]">
              <p className="text-[9px] text-[#445577] uppercase tracking-wider mb-1.5">Sistemas</p>
              {[
                { name: "Sistema Nervoso", color: "#38a0ff" },
                { name: "Sistema Fotossintético", color: "#26d98c" },
                { name: "Sistema Vascular", color: "#ff7333" },
                { name: "Sistema Secretor", color: "#d940c0" },
                { name: "Tecido Estrutural", color: "#f5d933" },
              ].map((s) => (
                <div key={s.name} className="flex items-center gap-1.5 text-[9px] mb-1">
                  <div className="w-2 h-2 rounded-full" style={{ background: s.color }} />
                  <span className="text-[#889abc]">{s.name}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3D Canvas */}
        <div className="flex-1 relative">
          <Canvas
            camera={{ position: [0, 0, 500], fov: 50, near: 0.1, far: 6000 }}
            gl={{ antialias: true, alpha: false }}
          >
            <SceneContent />
          </Canvas>

          {/* Stage info overlay bottom */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 pointer-events-none">
            <div className="text-center">
              <div className="text-[11px] text-[#c8d8ee] font-mono bg-[#020210]/80 px-3 py-1 rounded-full border border-[#1a1a35]">
                {stageIndex < 2
                  ? `Cromossomo: ${activeProfile.chrId.replace("CHR_", "Chr ").replace(/_/g, " ")} · ${activeProfile.label}`
                  : stageIndex === 2
                  ? "Mitose — duplicação do genoma completo"
                  : stageIndex === 3
                  ? `${profiles.length * 8} células · ${profiles.length} tipos especializados`
                  : stageIndex === 4
                  ? "Órgãos e tecidos em formação — passe o mouse sobre cada região"
                  : "Vitisneuro completo — passe o mouse sobre cada sistema"
                }
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom stage timeline */}
      <div className="px-5 py-3 border-t border-[#1a1a35] bg-[#040420]/90 backdrop-blur-sm shrink-0">
        {/* Overall progress bar */}
        <div className="h-1 w-full rounded-full bg-[#1a1a35] mb-3 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-100"
            style={{
              width: `${totalProgress * 100}%`,
              background: `linear-gradient(to right, #1188ff, ${activeProfile.color}, #22cc66)`,
            }}
          />
        </div>

        {/* Stage buttons */}
        <div className="flex gap-1.5">
          {CELL_STAGES.map((s, i) => (
            <button
              key={s.id}
              onClick={() => { setStageIndex(i); setProgress(0); stageStartRef.current = Date.now(); }}
              className={`flex-1 flex flex-col items-center gap-1 py-1.5 px-1 rounded-lg transition-all border text-center ${
                i === stageIndex
                  ? "bg-[#0d0d28] border-blue-500/60"
                  : i < stageIndex
                  ? "bg-[#080818] border-[#223344] opacity-80"
                  : "bg-transparent border-[#111122] opacity-50"
              }`}
            >
              <span className="text-sm">{s.icon}</span>
              <span className="text-[8px] font-medium text-[#889abc] leading-tight hidden sm:block">{s.name}</span>
              {i === stageIndex && (
                <div className="w-full h-0.5 rounded-full bg-[#1a1a35] overflow-hidden mt-0.5">
                  <div className="h-full bg-blue-400 transition-all duration-100" style={{ width: `${progress * 100}%` }} />
                </div>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
