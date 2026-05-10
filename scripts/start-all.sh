#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# start-all.sh  —  DNA 3-D Viewer: inicializa todos os serviços
# Serviços: Ollama (LLM local) · API Server (:8080) · DNA Viewer (:5000)
# ─────────────────────────────────────────────────────────────────────────────

set -uo pipefail

# ── Cores ────────────────────────────────────────────────────────────────────
G='\033[0;32m'; Y='\033[1;33m'; R='\033[0;31m'; C='\033[0;36m'; NC='\033[0m'

log()  { echo -e "${G}[INIT]${NC}  $*"; }
warn() { echo -e "${Y}[WARN]${NC}  $*"; }
err()  { echo -e "${R}[ERR]${NC}   $*"; }
step() { echo -e "${C}━━━ $* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"; }

PIDS=()

cleanup() {
  echo ""
  warn "Desligando serviços..."
  for pid in "${PIDS[@]}"; do
    kill "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
  log "Encerrado."
  exit 0
}
trap cleanup SIGTERM SIGINT EXIT

# ── Configuração Ollama ───────────────────────────────────────────────────────
OLLAMA_BIN="/home/runner/ollama_tmp/bin/ollama"
OLLAMA_MODELS="/home/runner/ollama_tmp/models"
OLLAMA_VER="v0.6.8"
OLLAMA_URL="https://github.com/ollama/ollama/releases/download/${OLLAMA_VER}/ollama-linux-amd64.tgz"
OLLAMA_MODEL="tinyllama"

step "1 / 4  Ollama — verificar binário"

mkdir -p "$(dirname "$OLLAMA_BIN")" "$OLLAMA_MODELS"

if [ ! -f "$OLLAMA_BIN" ]; then
  warn "Binário não encontrado — baixando Ollama ${OLLAMA_VER}..."
  TGZ="/tmp/ollama_setup_$$.tgz"

  if curl -fL --progress-bar "$OLLAMA_URL" -o "$TGZ"; then
    log "Download concluído — extraindo binário via Python..."
    python3 - <<PYEOF
import tarfile, os, sys
tgz = "$TGZ"
dest = "$OLLAMA_BIN"
print(f"Abrindo {tgz}...", flush=True)
with tarfile.open(tgz, 'r:gz') as tf:
    for m in tf:
        name = m.name
        if name == 'bin/ollama' or name.endswith('/ollama') and '/' not in name.lstrip('./'):
            print(f"Encontrado: {name} ({m.size/1e6:.1f} MB)", flush=True)
            fobj = tf.extractfile(m)
            with open(dest, 'wb') as out:
                out.write(fobj.read())
            os.chmod(dest, 0o755)
            print("Extraído com sucesso!", flush=True)
            sys.exit(0)
    print("ERRO: binário ollama não encontrado no arquivo!", flush=True)
    sys.exit(1)
PYEOF
    rm -f "$TGZ"
  else
    err "Falha no download do Ollama. Continuando sem LLM local."
    OLLAMA_BIN=""
  fi
fi

if [ -n "$OLLAMA_BIN" ] && [ -f "$OLLAMA_BIN" ]; then
  log "Binário OK: $OLLAMA_BIN ($(du -sh "$OLLAMA_BIN" | cut -f1))"

  step "2 / 4  Ollama — iniciando servidor"
  OLLAMA_MODELS="$OLLAMA_MODELS" "$OLLAMA_BIN" serve &
  OLLAMA_PID=$!
  PIDS+=("$OLLAMA_PID")
  log "Ollama serve iniciado (pid $OLLAMA_PID)"

  # Aguardar Ollama ficar pronto
  log "Aguardando Ollama ficar disponível em :11434..."
  for i in $(seq 1 40); do
    if curl -sf http://localhost:11434/api/tags > /dev/null 2>&1; then
      log "Ollama pronto após ${i}s"
      break
    fi
    sleep 1
    if [ "$i" -eq 40 ]; then
      warn "Ollama não respondeu em 40s — continuando mesmo assim"
    fi
  done

  # Puxar modelo se ainda não estiver disponível
  if OLLAMA_MODELS="$OLLAMA_MODELS" "$OLLAMA_BIN" list 2>/dev/null | grep -q "$OLLAMA_MODEL"; then
    log "Modelo ${OLLAMA_MODEL} já disponível"
  else
    step "  ↳ Baixando modelo ${OLLAMA_MODEL}..."
    OLLAMA_MODELS="$OLLAMA_MODELS" "$OLLAMA_BIN" pull "$OLLAMA_MODEL" && \
      log "Modelo ${OLLAMA_MODEL} pronto" || \
      warn "Falha ao baixar ${OLLAMA_MODEL} — tooltips de IA estarão offline"
  fi
else
  warn "Ollama indisponível — análise de IA desativada (tooltips usarão fallback)"
  step "2 / 4  Ollama — ignorado"
fi

# ── API Server ────────────────────────────────────────────────────────────────
step "3 / 4  API Server — porta 8080"
PORT=8080 pnpm --filter @workspace/api-server run dev &
API_PID=$!
PIDS+=("$API_PID")
log "API Server iniciado (pid $API_PID)"

# Aguardar API estar pronta
for i in $(seq 1 30); do
  if curl -sf http://localhost:8080/api/health > /dev/null 2>&1 || \
     curl -sf http://localhost:8080/api/dna/analyze-region -X OPTIONS > /dev/null 2>&1; then
    log "API Server pronto após ${i}s"; break
  fi
  sleep 1
done

# ── DNA Viewer ────────────────────────────────────────────────────────────────
step "4 / 4  DNA 3-D Viewer — porta 5000"
log "Iniciando Visualizador 3-D de DNA..."
PORT=5000 BASE_PATH=/dna-viewer/ pnpm --filter @workspace/dna-viewer run dev &
VIEWER_PID=$!
PIDS+=("$VIEWER_PID")

echo ""
echo -e "${G}╔══════════════════════════════════════════════════════════╗${NC}"
echo -e "${G}║  DNA 3-D Viewer — todos os serviços iniciados            ║${NC}"
echo -e "${G}║  🧬 Visualizador:   http://localhost:5000/dna-viewer/    ║${NC}"
echo -e "${G}║  ⚙️  API Server:     http://localhost:8080/api/           ║${NC}"
echo -e "${G}║  🤖 Ollama LLM:     http://localhost:11434/              ║${NC}"
echo -e "${G}╚══════════════════════════════════════════════════════════╝${NC}"
echo ""

# Manter o script vivo — morrer apenas se o Viewer morrer
wait "$VIEWER_PID"
