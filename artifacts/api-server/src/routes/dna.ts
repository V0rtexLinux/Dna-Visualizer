import { Router } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const router = Router();

const OLLAMA_URL = process.env.OLLAMA_URL ?? "http://localhost:11434";

// ── Load bundled FASTA on startup ────────────────────────────────────────────
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FASTA_PATH = path.resolve(__dirname, "../../../../../attached_assets/Vitisneuro_Stable_1778423456321.fasta");

let _fastaText = "";
try {
  _fastaText = fs.readFileSync(FASTA_PATH, "utf8");
} catch {
  // bundled FASTA not available — analysis will use client-side stats only
}

function parseFastaBundled(): Map<string, string> {
  const map = new Map<string, string>();
  let cur = "";
  let seq = "";
  for (const line of _fastaText.split("\n")) {
    const l = line.trim();
    if (!l) continue;
    if (l.startsWith(">")) {
      if (cur) map.set(cur, seq);
      cur = l.slice(1).split(/\s+/)[0];
      seq = "";
    } else {
      seq += l.toUpperCase();
    }
  }
  if (cur) map.set(cur, seq);
  return map;
}

const bundledFasta = parseFastaBundled();

// ── Ollama helpers ───────────────────────────────────────────────────────────
const CANDIDATE_MODELS = [
  "tinyllama", "phi3:mini", "phi3.5:mini",
  "llama3.2:1b", "llama3.2:3b", "mistral", "llama3",
];

async function getAvailableModels(): Promise<string[]> {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { models?: { name: string }[] };
    return (data.models ?? []).map((m) => m.name);
  } catch {
    return [];
  }
}

async function pickModel(available: string[]): Promise<string | null> {
  for (const candidate of CANDIDATE_MODELS) {
    const match = available.find((m) => m.startsWith(candidate));
    if (match) return match;
  }
  return available[0] ?? null;
}

// ── Prompt builders ───────────────────────────────────────────────────────────
interface SeqStats {
  totalBp: number;
  gcContent: number;
  atContent: number;
  gcSkew: number;
  atSkew: number;
  cpgRatio: number;
  tataDensity: number;
  homopolymerDensity: number;
  nucleotideCounts: { A: number; T: number; G: number; C: number; N: number };
  dinucleotideCounts: Record<string, number>;
  gcVariance: number;
  gcMin: number;
  gcMax: number;
  estimatedGenes: number;
  repeatPercent: number;
}

function buildChromosomePrompt(
  chrId: string,
  gcMean: number,
  totalBp: number,
  seqStats?: SeqStats,
): string {
  const gcPct = (gcMean * 100).toFixed(1);
  const mbp = (totalBp / 1_000_000).toFixed(2);

  let statsBlock = "";
  if (seqStats) {
    const top3Dinuc = Object.entries(seqStats.dinucleotideCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([d, c]) => `${d}(${c})`)
      .join(", ");
    statsBlock = `
## Dados biométricos reais da sequência (calculados pelo cliente):
- Nucleotídeos: A=${seqStats.nucleotideCounts.A.toLocaleString()} T=${seqStats.nucleotideCounts.T.toLocaleString()} G=${seqStats.nucleotideCounts.G.toLocaleString()} C=${seqStats.nucleotideCounts.C.toLocaleString()}
- GC Skew (G-C)/(G+C): ${seqStats.gcSkew.toFixed(4)} — ${seqStats.gcSkew > 0 ? "orientação leading strand enriquecida em G" : "orientação lagging strand enriquecida em C"}
- AT Skew (A-T)/(A+T): ${seqStats.atSkew.toFixed(4)}
- CpG ratio (obs/exp): ${seqStats.cpgRatio.toFixed(3)} — ${seqStats.cpgRatio < 0.6 ? "depleção de CpG (metilação provável)" : seqStats.cpgRatio > 0.9 ? "ilhas CpG preservadas (promotores ativos)" : "CpG intermediário"}
- Densidade de TATA-box: ${seqStats.tataDensity.toFixed(3)} por 1000 bp
- Heterogeneidade GC: min=${(seqStats.gcMin * 100).toFixed(1)}% → max=${(seqStats.gcMax * 100).toFixed(1)}% (var=${seqStats.gcVariance.toFixed(5)})
- Repetições simples: ${seqStats.repeatPercent.toFixed(2)}%
- Homopolímeros ≥5: ${seqStats.homopolymerDensity.toFixed(2)}/kb
- Dinucleotídeos mais frequentes: ${top3Dinuc}
- Genes estimados (heurística ATG): ~${seqStats.estimatedGenes.toLocaleString()}
`;
  }

  return `Você é um especialista em genômica e biologia molecular analisando um cromossomo de "Vitisneuro" — um híbrido neuro-vegetal sintético estudado em biologia computacional. Responda em português brasileiro (pt-BR). Seja extremamente detalhado e científico.

## Cromossomo: ${chrId}
- Tamanho: ${mbp} Mbp (${totalBp.toLocaleString()} pb)
- Conteúdo GC global: ${gcPct}%
${statsBlock}

Forneça uma análise genômica abrangente e ultra-detalhada cobrindo TODOS os pontos abaixo:

**1. Identidade e função cromossômica** — com base no ID e tamanho, qual papel biológico este cromossomo provavelmente desempenha no organismo Vitisneuro?

**2. Análise do conteúdo GC (${gcPct}%)** — o que essa fração GC implica sobre: densidade gênica, compactação da cromatina, regiões de eucromatina vs heterocromatina, atividade transcricional, eficiência de reparo de DNA e temperatura de fusão (Tm)?

**3. Skew GC e AT** — o que os valores de skew revelam sobre a orientação da replicação, o sentido das fitas leading/lagging e possíveis pontos de origem de replicação (oriC/ARS)?

**4. Ilhas CpG e metilação** — com base no CpG ratio, descreva o status de metilação provável, a densidade de promotores ativos, e o padrão epigenético esperado para este cromossomo.

**5. Elementos repetitivos e transposons** — com ${seqStats ? seqStats.repeatPercent.toFixed(1) : "~?"}% de repetições simples e a densidade de homopolímeros, quais classes de elementos repetitivos (SINEs, LINEs, tandem repeats, satélites) são prováveis? Qual o impacto na estabilidade genômica?

**6. Arquitetura gênica e regulatória** — estime a densidade de genes, tamanho médio de íntrons, promotores TATA-box (${seqStats ? seqStats.tataDensity.toFixed(3) : "~?"}/kb), enhancers e regiões UTR esperadas.

**7. Organização 3D e TADs** — como este cromossomo provavelmente se organiza no espaço nuclear? Quais são os territórios cromossômicos e domínios topologicamente associados (TADs) esperados?

**8. Características teloméricas e centroméricas** — descreva as estruturas esperadas nas extremidades e no centrômero, incluindo sequências repetitivas características e proteínas associadas.

**9. Sintenia e evolução** — quais cromossomos de espécies reais (Vitis vinifera, Arabidopsis, humano) mostrariam sintenia com este? Qual a história evolutiva provável?

**10. Associações com fenótipos** — que características fenotípicas do organismo Vitisneuro (respostas neurais, metabolismo, desenvolvimento) provavelmente estão codificadas neste cromossomo?

Escreva em parágrafos fluidos com termos técnicos em negrito. Seja detalhado: mínimo 400 palavras.`;
}

function buildRegionPrompt(
  chrId: string,
  bpStart: number,
  bpEnd: number,
  gcContent: number,
  totalBp: number,
  domBase: string,
): string {
  const gcPct = (gcContent * 100).toFixed(1);
  const posPercent = ((bpStart / totalBp) * 100).toFixed(1);
  const regionSize = bpEnd - bpStart;
  const isNearCentromere = Math.abs(bpStart / totalBp - 0.5) < 0.1;
  const isNearTelomere = bpStart / totalBp < 0.05 || bpStart / totalBp > 0.95;
  const regionContext = isNearTelomere ? "região telomérica" : isNearCentromere ? "região centromérica" : "região intersticial";

  return `Você é um especialista em genômica. Analise esta região cromossômica do organismo Vitisneuro em 2-3 frases concisas em português. Seja técnico e específico.

Cromossomo: ${chrId} | Posição: ${bpStart.toLocaleString()}–${bpEnd.toLocaleString()} bp (${posPercent}% do cromossomo)
Tamanho: ${regionSize.toLocaleString()} bp | GC: ${gcPct}% | Base dominante: ${domBase} | Contexto: ${regionContext}

Descreva: (1) o que o conteúdo GC de ${gcPct}% sugere sobre atividade transcricional e compactação; (2) qual função genômica provável para esta posição (${posPercent}% do cromossomo); (3) que elementos regulatórios ou estruturais podem estar presentes. Máximo 80 palavras.`;
}

// ── Routes ────────────────────────────────────────────────────────────────────

// GET /api/dna/ollama-status
router.get("/dna/ollama-status", async (_req, res) => {
  const models = await getAvailableModels();
  res.json({ available: models.length > 0, models });
});

// POST /api/dna/analyze-chromosome  (SSE streaming)
router.post("/dna/analyze-chromosome", async (req, res) => {
  const { chrId, gcMean, totalBp, seqStats } = req.body as {
    chrId?: string;
    gcMean?: number;
    totalBp?: number;
    seqStats?: SeqStats;
  };

  if (!chrId || gcMean == null || totalBp == null) {
    res.status(400).json({ error: "chrId, gcMean and totalBp are required" });
    return;
  }

  const models = await getAvailableModels();
  if (models.length === 0) {
    res.status(503).json({ error: "Ollama não está disponível." });
    return;
  }

  const model = await pickModel(models);
  if (!model) {
    res.status(503).json({ error: "Nenhum modelo disponível." });
    return;
  }

  const prompt = buildChromosomePrompt(chrId, gcMean, totalBp, seqStats);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  res.write(`data: ${JSON.stringify({ type: "meta", model })}\n\n`);

  try {
    const ollamaRes = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt, stream: true }),
      signal: AbortSignal.timeout(180_000),
    });

    if (!ollamaRes.ok || !ollamaRes.body) {
      res.write(`data: ${JSON.stringify({ type: "error", message: "Ollama retornou erro" })}\n\n`);
      res.end();
      return;
    }

    const reader = ollamaRes.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        try {
          const chunk = JSON.parse(line) as { response?: string; done?: boolean };
          if (chunk.response) {
            res.write(`data: ${JSON.stringify({ type: "token", token: chunk.response })}\n\n`);
          }
          if (chunk.done) {
            res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
          }
        } catch {
          // skip malformed
        }
      }
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    res.write(`data: ${JSON.stringify({ type: "error", message: msg })}\n\n`);
  }

  res.end();
});

// POST /api/dna/analyze-region  (sync JSON — used by hover tooltip)
router.post("/dna/analyze-region", async (req, res) => {
  const { chrId, bpStart, bpEnd, gcContent, totalBp, domBase } = req.body as {
    chrId?: string;
    bpStart?: number;
    bpEnd?: number;
    gcContent?: number;
    totalBp?: number;
    domBase?: string;
  };

  if (!chrId || bpStart == null || bpEnd == null || gcContent == null || totalBp == null) {
    res.status(400).json({ error: "Missing required fields" });
    return;
  }

  const models = await getAvailableModels();
  if (models.length === 0) {
    res.json({
      analysis: `Região em ${((bpStart / totalBp) * 100).toFixed(1)}% do cromossomo. GC ${(gcContent * 100).toFixed(1)}% — ${gcContent > 0.55 ? "provável região de eucromatina ativa" : gcContent < 0.4 ? "possível heterocromatina ou região pobre em genes" : "região de transição cromossômica"}. Ollama offline.`,
      model: "offline",
      regionLabel: `${chrId}:${bpStart.toLocaleString()}–${bpEnd.toLocaleString()}`,
    });
    return;
  }

  const model = await pickModel(models);
  if (!model) {
    res.json({ error: "Nenhum modelo disponível" });
    return;
  }

  const prompt = buildRegionPrompt(
    chrId, bpStart, bpEnd, gcContent, totalBp, domBase ?? "N",
  );

  try {
    const ollamaRes = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt, stream: false }),
      signal: AbortSignal.timeout(45_000),
    });

    if (!ollamaRes.ok) {
      res.json({ error: "Ollama retornou erro" });
      return;
    }

    const data = (await ollamaRes.json()) as { response?: string };
    res.json({
      analysis: data.response ?? "Análise não disponível",
      model,
      regionLabel: `${chrId}:${bpStart.toLocaleString()}–${bpEnd.toLocaleString()}`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    // Fallback — useful when Ollama times out on tooltip hover
    const gcPct = (gcContent * 100).toFixed(1);
    const pos = ((bpStart / totalBp) * 100).toFixed(1);
    res.json({
      analysis: `GC ${gcPct}% nesta posição (${pos}% do cromossomo). Base dominante: ${domBase ?? "N"}. ${gcContent > 0.55 ? "Região de alta densidade gênica, provável eucromatina ativa com transcrição elevada." : gcContent < 0.4 ? "Região de baixo GC — possível heterocromatina constitutiva ou região rica em elementos repetitivos." : "Transição de domínios cromossômicos."} [timeout: ${msg.slice(0, 40)}]`,
      model: model + " (timeout)",
      regionLabel: `${chrId}:${bpStart.toLocaleString()}–${bpEnd.toLocaleString()}`,
    });
  }
});

export default router;
