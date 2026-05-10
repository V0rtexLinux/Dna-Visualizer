import { useRef, useState, useEffect, useMemo } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Stars, Text } from "@react-three/drei";
import * as THREE from "three";

// ── Darwin stages ────────────────────────────────────────────────────────────
const STAGES = [
  {
    id: 0,
    name: "Variação",
    subtitle: "Nucleotídeos primordiais — moléculas de RNA simples surgem no oceano primitivo",
    darwin: "Darwin: Variação hereditária aleatória é o ponto de partida da evolução",
    color: "#ff9933",
  },
  {
    id: 1,
    name: "Hereditariedade",
    subtitle: "RNA auto-replicante — a informação genética começa a ser transmitida",
    darwin: "Darwin: A herança garante que características passem de geração em geração",
    color: "#22ccff",
  },
  {
    id: 2,
    name: "Seleção Natural",
    subtitle: "Múltiplas linhagens competem — apenas a mais apta sobrevive",
    darwin: "Darwin: Apenas os organismos mais adaptados sobrevivem e se reproduzem",
    color: "#ff3366",
  },
  {
    id: 3,
    name: "Mutação",
    subtitle: "Erros na replicação criam variabilidade — motor da diversidade genética",
    darwin: "Darwin: Mutações são a fonte de novas variações sobre as quais a seleção atua",
    color: "#aa44ff",
  },
  {
    id: 4,
    name: "Especiação",
    subtitle: "Populações isoladas divergem — cromossomos se especializam",
    darwin: "Darwin: O isolamento geográfico e reprodutivo cria novas espécies",
    color: "#33ffbb",
  },
  {
    id: 5,
    name: "Adaptação",
    subtitle: "Cromatina se organiza em nuclessomos — genoma complexo emerge",
    darwin: "Darwin: Adaptações são características favoráveis fixadas pela seleção",
    color: "#ffdd22",
  },
  {
    id: 6,
    name: "Fitness Máximo",
    subtitle: "Vitisneuro — genoma de 5 cromossomos totalmente evoluído",
    darwin: "Darwin: O produto final é um organismo com máxima aptidão ao seu ambiente",
    color: "#44ffaa",
  },
];

const STAGE_DURATION = 7000; // ms per stage

// ── Stage 0: Nucleotide particle cloud ──────────────────────────────────────
function StageVariacao({ opacity }: { opacity: number }) {
  const ref = useRef<THREE.Points>(null);
  const N = 600;
  const { positions, colors } = useMemo(() => {
    const positions = new Float32Array(N * 3);
    const colors = new Float32Array(N * 3);
    const BASE_RGB: [number, number, number][] = [
      [0.95, 0.25, 0.20], [0.15, 0.55, 0.97],
      [0.20, 0.75, 0.30], [1.00, 0.75, 0.05],
    ];
    for (let i = 0; i < N; i++) {
      positions[i * 3]     = (Math.random() - 0.5) * 400;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 400;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 400;
      const c = BASE_RGB[i % 4];
      colors[i * 3] = c[0]; colors[i * 3 + 1] = c[1]; colors[i * 3 + 2] = c[2];
    }
    return { positions, colors };
  }, []);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.rotation.y = t * 0.08;
    ref.current.rotation.x = Math.sin(t * 0.05) * 0.3;
    (ref.current.material as THREE.PointsMaterial).opacity = opacity;
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial size={6} vertexColors transparent opacity={opacity} sizeAttenuation />
    </points>
  );
}

// ── Stage 1: Single helix (RNA) ──────────────────────────────────────────────
function StageHereditariedade({ opacity }: { opacity: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const { pts, colors } = useMemo(() => {
    const N = 120;
    const pts: [number, number, number][] = [];
    const colors: number[] = [];
    for (let i = 0; i < N; i++) {
      const t = (i / N) * Math.PI * 8;
      const y = (i / N) * 320 - 160;
      pts.push([Math.cos(t) * 30, y, Math.sin(t) * 30]);
      const gc = i / N;
      colors.push(gc < 0.33 ? 0.08 : gc < 0.66 ? 0 : 1);
      colors.push(gc < 0.33 ? 0.5 : gc < 0.66 ? 0.8 : 0.5);
      colors.push(gc < 0.33 ? 1 : gc < 0.66 ? 0 : 0);
    }
    return { pts, colors };
  }, []);

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    groupRef.current.rotation.y = clock.getElapsedTime() * 0.5;
  });

  const positions = new Float32Array(pts.flat());
  const colorArr = new Float32Array(colors);

  return (
    <group ref={groupRef}>
      <line>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-color" args={[colorArr, 3]} />
        </bufferGeometry>
        <lineBasicMaterial vertexColors transparent opacity={opacity} linewidth={2} />
      </line>
      {pts.filter((_, i) => i % 8 === 0).map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[5, 8, 8]} />
          <meshStandardMaterial color="#22ccff" transparent opacity={opacity * 0.9} emissive="#004488" emissiveIntensity={0.5} />
        </mesh>
      ))}
    </group>
  );
}

// ── Stage 2: Natural selection — 5 helices, 4 fade out ──────────────────────
function StageSelecaoNatural({ opacity, progress }: { opacity: number; progress: number }) {
  const groupRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    groupRef.current.rotation.y = clock.getElapsedTime() * 0.3;
  });

  const helices = [
    { x: -200, color: "#ff4444", survive: false },
    { x: -100, color: "#ff8800", survive: false },
    { x: 0,    color: "#44ff88", survive: true  },
    { x: 100,  color: "#ff4488", survive: false },
    { x: 200,  color: "#ff2244", survive: false },
  ];

  return (
    <group ref={groupRef}>
      {helices.map((h, hi) => {
        const dead = !h.survive && progress > 0.3;
        const helixOpacity = dead
          ? opacity * Math.max(0, 1 - (progress - 0.3) / 0.7)
          : opacity;
        const N = 60;
        return (
          <group key={hi}>
            {Array.from({ length: N }, (_, i) => {
              const t = (i / N) * Math.PI * 6;
              const y = (i / N) * 200 - 100;
              return (
                <mesh key={i} position={[h.x + Math.cos(t) * 20, y, Math.sin(t) * 20]}>
                  <sphereGeometry args={[3, 6, 6]} />
                  <meshStandardMaterial color={h.color} transparent opacity={helixOpacity}
                    emissive={h.survive ? "#004422" : "#000000"} emissiveIntensity={h.survive ? 0.4 : 0} />
                </mesh>
              );
            })}
          </group>
        );
      })}
    </group>
  );
}

// ── Stage 3: Double helix with mutations ────────────────────────────────────
function StageMutacao({ opacity, progress }: { opacity: number; progress: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const clock2 = useRef(0);

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    groupRef.current.rotation.y = clock.getElapsedTime() * 0.6;
    clock2.current = clock.getElapsedTime();
  });

  const N = 80;
  const nodes1 = useMemo(() => Array.from({ length: N }, (_, i) => {
    const t = (i / N) * Math.PI * 10;
    return { pos: [Math.cos(t) * 35, (i / N) * 280 - 140, Math.sin(t) * 35] as [number, number, number], t };
  }), []);
  const nodes2 = useMemo(() => Array.from({ length: N }, (_, i) => {
    const t = (i / N) * Math.PI * 10 + Math.PI;
    return { pos: [Math.cos(t) * 35, (i / N) * 280 - 140, Math.sin(t) * 35] as [number, number, number], t };
  }), []);

  return (
    <group ref={groupRef}>
      {nodes1.map((n, i) => {
        const mutated = Math.sin(i * 1.7 + progress * 15) > 0.7;
        return (
          <mesh key={i} position={n.pos}>
            <sphereGeometry args={[mutated ? 7 : 4, 8, 8]} />
            <meshStandardMaterial
              color={mutated ? "#ff00ff" : "#1188ff"}
              transparent opacity={opacity}
              emissive={mutated ? "#660066" : "#001144"}
              emissiveIntensity={mutated ? 1.0 : 0.3}
            />
          </mesh>
        );
      })}
      {nodes2.map((n, i) => (
        <mesh key={i} position={n.pos}>
          <sphereGeometry args={[3.5, 8, 8]} />
          <meshStandardMaterial color="#ff3322" transparent opacity={opacity * 0.8} emissive="#330011" emissiveIntensity={0.3} />
        </mesh>
      ))}
      {nodes1.filter((_, i) => i % 5 === 0).map((n, i) => (
        <mesh key={i} position={[
          (n.pos[0] + nodes2[i * 5]?.pos[0] || 0) / 2,
          n.pos[1],
          (n.pos[2] + nodes2[i * 5]?.pos[2] || 0) / 2,
        ]}>
          <cylinderGeometry args={[1, 1, 70, 6]} />
          <meshStandardMaterial color="#ffffff" transparent opacity={opacity * 0.4} />
        </mesh>
      ))}
    </group>
  );
}

// ── Stage 4: Speciation — 2 diverging chromosomes ───────────────────────────
function StageEspeciacao({ opacity, progress }: { opacity: number; progress: number }) {
  const groupRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    groupRef.current.rotation.y = clock.getElapsedTime() * 0.4;
  });

  const spread = progress * 180;

  const buildHelix = (xOff: number, color1: string, color2: string) => {
    const N = 70;
    return Array.from({ length: N }, (_, i) => {
      const t = (i / N) * Math.PI * 8;
      const y = (i / N) * 260 - 130;
      return (
        <group key={i}>
          <mesh position={[xOff + Math.cos(t) * 25, y, Math.sin(t) * 25]}>
            <sphereGeometry args={[4, 8, 8]} />
            <meshStandardMaterial color={color1} transparent opacity={opacity} emissive={color1} emissiveIntensity={0.2} />
          </mesh>
          <mesh position={[xOff + Math.cos(t + Math.PI) * 25, y, Math.sin(t + Math.PI) * 25]}>
            <sphereGeometry args={[3.5, 8, 8]} />
            <meshStandardMaterial color={color2} transparent opacity={opacity * 0.85} emissive={color2} emissiveIntensity={0.15} />
          </mesh>
        </group>
      );
    });
  };

  return (
    <group ref={groupRef}>
      <group position={[-spread, 0, 0]}>{buildHelix(0, "#33ffbb", "#ff8833")}</group>
      <group position={[spread, 0, 0]}>{buildHelix(0, "#8833ff", "#ffdd22")}</group>
    </group>
  );
}

// ── Stage 5: Chromatin / nucleosomes ────────────────────────────────────────
function StageAdaptacao({ opacity }: { opacity: number }) {
  const groupRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    groupRef.current.rotation.y = clock.getElapsedTime() * 0.35;
    groupRef.current.rotation.x = Math.sin(clock.getElapsedTime() * 0.2) * 0.2;
  });

  const nucleosomes = useMemo(() => {
    const items = [];
    for (let i = 0; i < 20; i++) {
      const t = (i / 20) * Math.PI * 4;
      const r = 80 + Math.sin(i * 0.8) * 30;
      items.push({
        pos: [Math.cos(t) * r, Math.sin(t * 0.5) * 60, Math.sin(t) * r] as [number, number, number],
        scale: 0.7 + Math.sin(i * 1.3) * 0.3,
      });
    }
    return items;
  }, []);

  return (
    <group ref={groupRef}>
      {nucleosomes.map((n, i) => (
        <group key={i}>
          <mesh position={n.pos}>
            <sphereGeometry args={[18 * n.scale, 12, 12]} />
            <meshStandardMaterial color="#ffdd22" transparent opacity={opacity * 0.7}
              emissive="#332200" emissiveIntensity={0.4} roughness={0.3} metalness={0.6} />
          </mesh>
          {i > 0 && (
            <mesh position={[
              (n.pos[0] + nucleosomes[i - 1].pos[0]) / 2,
              (n.pos[1] + nucleosomes[i - 1].pos[1]) / 2,
              (n.pos[2] + nucleosomes[i - 1].pos[2]) / 2,
            ]}>
              <sphereGeometry args={[3, 6, 6]} />
              <meshStandardMaterial color="#88aaff" transparent opacity={opacity * 0.6} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

// ── Stage 6: Full Vitisneuro 5 chromosomes ───────────────────────────────────
function StageFitnessMaximo({ opacity }: { opacity: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const COLORS = ["#38a0ff", "#26d98c", "#ff7333", "#d940c0", "#f5d933"];

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    groupRef.current.rotation.y = clock.getElapsedTime() * 0.25;
  });

  return (
    <group ref={groupRef}>
      {COLORS.map((col, ci) => {
        const xOff = (ci - 2) * 140;
        const N = 90;
        return (
          <group key={ci}>
            {Array.from({ length: N }, (_, i) => {
              const t = (i / N) * Math.PI * 10;
              const y = (i / N) * 300 - 150;
              return (
                <group key={i}>
                  <mesh position={[xOff + Math.cos(t) * 22, y, Math.sin(t) * 22]}>
                    <sphereGeometry args={[4, 8, 8]} />
                    <meshStandardMaterial color={col} transparent opacity={opacity} emissive={col} emissiveIntensity={0.25} />
                  </mesh>
                  <mesh position={[xOff + Math.cos(t + Math.PI) * 22, y, Math.sin(t + Math.PI) * 22]}>
                    <sphereGeometry args={[3, 8, 8]} />
                    <meshStandardMaterial color={col} transparent opacity={opacity * 0.6} />
                  </mesh>
                  {i % 8 === 0 && (
                    <mesh position={[xOff, y, 0]}>
                      <sphereGeometry args={[1.5, 6, 6]} />
                      <meshBasicMaterial color="#ffffff" transparent opacity={opacity * 0.3} />
                    </mesh>
                  )}
                </group>
              );
            })}
          </group>
        );
      })}
    </group>
  );
}

// ── Scene controller ─────────────────────────────────────────────────────────
function EvolutionScene({ stageIndex, progress }: { stageIndex: number; progress: number }) {
  const opacity = (s: number) => {
    if (s === stageIndex) return Math.min(1, progress < 0.1 ? progress * 10 : 1);
    return 0;
  };

  return (
    <>
      <color attach="background" args={["#030310"]} />
      <ambientLight intensity={0.4} />
      <directionalLight position={[300, 500, 300]} intensity={2.5} color="#ffffff" />
      <directionalLight position={[-300, -200, 200]} intensity={1.0} color="#4466ff" />
      <pointLight position={[0, 0, 500]} intensity={0.8} color="#ffffff" />
      <Stars radius={1200} depth={100} count={3000} factor={6} fade speed={0.3} />

      {stageIndex === 0 && <StageVariacao opacity={opacity(0)} />}
      {stageIndex === 1 && <StageHereditariedade opacity={opacity(1)} />}
      {stageIndex === 2 && <StageSelecaoNatural opacity={opacity(2)} progress={progress} />}
      {stageIndex === 3 && <StageMutacao opacity={opacity(3)} progress={progress} />}
      {stageIndex === 4 && <StageEspeciacao opacity={opacity(4)} progress={progress} />}
      {stageIndex === 5 && <StageAdaptacao opacity={opacity(5)} />}
      {stageIndex === 6 && <StageFitnessMaximo opacity={opacity(6)} />}

      <OrbitControls enablePan={false} enableZoom autoRotate={false} />
    </>
  );
}

// ── Main component ───────────────────────────────────────────────────────────
interface Props {
  onClose: () => void;
}

export function EvolutionViewer({ onClose }: Props) {
  const [stageIndex, setStageIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const startRef = useRef(Date.now());
  const stageStartRef = useRef(Date.now());

  useEffect(() => {
    startRef.current = Date.now();
    stageStartRef.current = Date.now();
    setStageIndex(0);
    setProgress(0);
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      const elapsed = Date.now() - stageStartRef.current;
      const p = Math.min(elapsed / STAGE_DURATION, 1);
      setProgress(p);

      if (p >= 1) {
        setStageIndex((prev) => {
          if (prev < STAGES.length - 1) {
            stageStartRef.current = Date.now();
            return prev + 1;
          }
          return prev;
        });
        setProgress(0);
      }
    }, 50);
    return () => clearInterval(id);
  }, []);

  const stage = STAGES[stageIndex];
  const totalProgress = (stageIndex + progress) / STAGES.length;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#030310]">
      {/* Top bar */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-[#1a1a35] bg-[#04041a]/80 backdrop-blur-sm z-10">
        <div className="flex items-center gap-3">
          <div className="w-3 h-3 rounded-full animate-pulse" style={{ background: stage.color }} />
          <div>
            <h2 className="text-sm font-bold text-white">Evolução do DNA — Teoria de Darwin</h2>
            <p className="text-[10px] text-[#445577] font-mono">Visualização 3-D das 7 etapas evolutivas</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="text-[#445577] hover:text-white transition-colors text-xl leading-none px-2"
        >
          ✕
        </button>
      </div>

      {/* 3D Canvas */}
      <div className="flex-1 relative">
        <Canvas
          camera={{ position: [0, 0, 600], fov: 50, near: 1, far: 5000 }}
          gl={{ antialias: true, alpha: false }}
        >
          <EvolutionScene stageIndex={stageIndex} progress={progress} />
        </Canvas>

        {/* Stage info overlay */}
        <div className="absolute bottom-28 left-0 right-0 flex justify-center pointer-events-none">
          <div className="max-w-xl mx-4 text-center">
            <div
              className="text-2xl font-bold mb-2 transition-all"
              style={{ color: stage.color, textShadow: `0 0 30px ${stage.color}66` }}
            >
              {stage.name}
            </div>
            <p className="text-sm text-[#c8d8ee] mb-1 leading-relaxed">{stage.subtitle}</p>
            <p className="text-[11px] text-[#667799] italic">{stage.darwin}</p>
          </div>
        </div>
      </div>

      {/* Stage timeline */}
      <div className="px-6 py-4 border-t border-[#1a1a35] bg-[#04041a]/80 backdrop-blur-sm">
        {/* Progress bar */}
        <div className="h-1 w-full rounded-full bg-[#1a1a35] mb-4 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-100"
            style={{
              width: `${totalProgress * 100}%`,
              background: `linear-gradient(to right, #1188ff, ${stage.color})`,
            }}
          />
        </div>

        {/* Stage buttons */}
        <div className="flex gap-1 justify-between">
          {STAGES.map((s, i) => (
            <button
              key={s.id}
              onClick={() => {
                setStageIndex(i);
                setProgress(0);
                stageStartRef.current = Date.now();
              }}
              className={`flex-1 flex flex-col items-center gap-1 py-2 px-1 rounded-lg transition-all border ${
                i === stageIndex
                  ? "border-opacity-100 bg-[#111128]"
                  : i < stageIndex
                  ? "border-[#223344] bg-[#0a0a1c] opacity-70"
                  : "border-[#111122] bg-transparent opacity-40"
              }`}
              style={{
                borderColor: i === stageIndex ? s.color : i < stageIndex ? "#223344" : "#111122",
              }}
            >
              <div
                className="w-2 h-2 rounded-full"
                style={{ background: i <= stageIndex ? s.color : "#223344" }}
              />
              <span
                className="text-[8px] font-medium leading-tight text-center hidden sm:block"
                style={{ color: i === stageIndex ? s.color : "#445566" }}
              >
                {s.name}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
