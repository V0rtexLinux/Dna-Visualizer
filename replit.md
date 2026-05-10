# DNA 3-D Renderer

Renderizador 3-D de DNA em Python que lê arquivos FASTA/multi-FASTA e produz uma animação mostrando as hélices duplas de cada cromossomo e as fases de formação celular.

## Run & Operate

```bash
# Render padrão (usa o FASTA bundled, salva dna_animation.gif)
python render_dna.py

# FASTA personalizado
python render_dna.py meu_genoma.fasta

# Salvar como MP4 (requer ffmpeg)
python render_dna.py genoma.fasta --output render.mp4

# Mais frames e maior qualidade
python render_dna.py genoma.fasta --frames 300 --resolution 30 --dpi 160

# Colorir por tipo de nucleotídeo (A/T/G/C) em vez de conteúdo GC
python render_dna.py genoma.fasta --colour base

# Janela interativa (requer display gráfico)
python render_dna.py genoma.fasta --interactive
```

### Parâmetros completos

| Flag | Padrão | Descrição |
|------|--------|-----------|
| `fasta` | bundled | Caminho para FASTA ou multi-FASTA |
| `--output / -o` | `dna_animation.gif` | Arquivo de saída (`.gif` ou `.mp4`) |
| `--frames / -f` | `180` | Total de frames |
| `--fps` | `24` | Frames por segundo |
| `--resolution / -r` | `50` | Pares de bases por bead (menor = mais detalhe) |
| `--max-beads` | `600` | Máximo de beads por cromossomo |
| `--colour / -c` | `gc` | `gc` = gradiente GC, `base` = nucleotídeo |
| `--dpi` | `120` | DPI da saída |
| `--interactive` | false | Abre janela matplotlib em vez de salvar |

## Stack

- Python 3.11
- Biopython (parsing FASTA)
- NumPy + SciPy (geometria 3-D da hélice)
- Matplotlib / mplot3d (renderização e animação)
- Pillow (exportação GIF)
- ffmpeg (exportação MP4, opcional)

## Where things live

```
render_dna.py              — ponto de entrada CLI
dna_renderer/
  __init__.py
  fasta_parser.py          — parser FASTA/multi-FASTA, perfil GC, cores por base
  helix_geometry.py        — geometria paramétrica da dupla hélice B-DNA
  cell_simulation.py       — simulação das fases celulares (5 estágios)
  renderer.py              — renderizador 3-D principal + exportação de animação
attached_assets/
  Vitisneuro_Stable_*.fasta — FASTA de exemplo (5 cromossomos, ~8.5 Mbp totais)
dna_animation.gif          — animação gerada (regenerada a cada execução)
dna_preview.png            — preview estático
```

## Architecture decisions

- **Modelo matemático B-DNA**: hélice paramétrica destra com pitch 3,57 nm e rise 0,34 nm/bp — os mesmos parâmetros físicos usados pelo pyTADbit internamente.
- **Coarse-graining ajustável**: `--resolution` controla quantos bp cada bead representa; `--max-beads` evita explosão de memória para genomas grandes.
- **Cor por conteúdo GC** (padrão): gradiente azul→verde→vermelho ao longo da sequência, revelando regiões ricas em GC. Alternativa `--colour base` mostra A/T/G/C individualmente.
- **5 estágios de animação**: Condensação → Formação do núcleo → Interfase → Metáfase → Citocinese — cada estágio usa easing smoothstep para transições suaves.
- **pyTADbit hook**: o script documenta onde substituir a geometria por coordenadas 3-D produzidas pelo IMP modeling do pyTADbit (quando dados Hi-C estiverem disponíveis).

## Product

Renderizador científico que aceita qualquer FASTA (organismo simples ou complexo, uno ou multi-cromossomo) e produz:
1. Animação GIF/MP4 mostrando todos os cromossomos como duplas hélices coloridas dentro de uma célula simulada
2. As 5 fases do ciclo celular animadas com rotação de câmera contínua

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Para MP4 o `ffmpeg` precisa estar disponível no PATH.
- Arquivos FASTA muito grandes (>50 Mbp por cromossomo) → aumentar `--resolution` e reduzir `--max-beads` para manter a renderização rápida.
- O pyTADbit real (modelagem 3-D via Hi-C) requer dados de contato Hi-C, não apenas FASTA.
