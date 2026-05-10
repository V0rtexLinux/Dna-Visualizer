import { Router } from "express";

const router = Router();

const OLLAMA_URL = process.env.OLLAMA_URL ?? "http://localhost:11434";

const CANDIDATE_MODELS = [
  "tinyllama",
  "phi3:mini",
  "phi3.5:mini",
  "llama3.2:1b",
  "llama3.2:3b",
  "mistral",
  "llama3",
];

async function getAvailableModels(): Promise<string[]> {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, {
      signal: AbortSignal.timeout(3000),
    });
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

function buildChromosomePrompt(
  chrId: string,
  gcMean: number,
  totalBp: number,
): string {
  const gcPct = (gcMean * 100).toFixed(1);
  const mbp = (totalBp / 1_000_000).toFixed(2);

  return `You are a genomics and molecular biology expert analyzing a chromosome from a fictional organism called "Vitisneuro" — a synthetic neural-plant hybrid studied in computational biology. Answer in Brazilian Portuguese (pt-BR). Be detailed, scientific but readable.

Chromosome: ${chrId}
Length: ${mbp} Mbp (${totalBp.toLocaleString()} bp)
GC content: ${gcPct}%

Based on the chromosome NAME and its biometric data, provide a comprehensive analysis covering:
1. **Função provável** — what biological role this chromosome likely plays based on its name and properties
2. **Conteúdo GC de ${gcPct}%** — what this GC fraction suggests about gene density, chromatin compaction, and expression activity
3. **Tamanho e complexidade** — what ${mbp} Mbp implies about gene count, regulatory regions, and genomic complexity
4. **Regiões de interesse** — likely centromeric, telomeric, or euchromatic features
5. **Relevância biológica** — why this chromosome matters for the organism's biology

Write in flowing paragraphs (not bullet points). Use bold for key terms. Around 150-200 words total.`;
}

// GET /api/dna/ollama-status
router.get("/dna/ollama-status", async (_req, res) => {
  const models = await getAvailableModels();
  res.json({ available: models.length > 0, models });
});

// POST /api/dna/analyze-chromosome  (SSE streaming)
router.post("/dna/analyze-chromosome", async (req, res) => {
  const { chrId, gcMean, totalBp } = req.body as {
    chrId?: string;
    gcMean?: number;
    totalBp?: number;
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

  const prompt = buildChromosomePrompt(chrId, gcMean, totalBp);

  // Set up SSE so the proxy never times out — tokens arrive continuously
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // disable nginx buffering
  res.flushHeaders();

  // Send model name first so UI can display it
  res.write(`data: ${JSON.stringify({ type: "meta", model })}\n\n`);

  try {
    const ollamaRes = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt, stream: true }),
      signal: AbortSignal.timeout(120_000),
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
          // skip malformed line
        }
      }
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    res.write(`data: ${JSON.stringify({ type: "error", message: msg })}\n\n`);
  }

  res.end();
});

export default router;
