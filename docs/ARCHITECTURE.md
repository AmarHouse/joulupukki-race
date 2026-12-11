# Arquitetura do Sistema — Joulupukki Race

Este documento descreve a arquitetura técnica completa do **Joulupukki Race**, incluindo o motor 3D em Three.js, física de voo determinística, sistema de vaga-lumes em GPU, trilha sonora procedural, Estúdio de Vídeo HD 30fps e pipeline de publicação contínua no GitHub + Cloudflare Pages.

---

## 1. Visão Geral da Arquitetura

O sistema segue uma arquitetura modular **React + Motor 3D imperativo isolado**:

* **Camada de UI (`src/App.tsx`, `src/components/GameHUD.tsx`)**: React 19 + Tailwind CSS v4 renderiza a HUD sobreposta ao canvas WebGL, joystick virtual touch, minimapa 2D, modal do Estúdio de Vídeo HD e bloco de apoio opcional via PIX.
* **Camada de Motor 3D (`src/components/GameCanvas.tsx`)**: Mantém o `WebGLRenderer`, `EffectComposer` (`RenderPass` + `UnrealBloomPass` + `OutputPass`), câmera principal, loop de animação `requestAnimationFrame` com passo de física fixo e exportação frame a frame do Estúdio.
* **Acoplamento leve entre 3D e React**: O motor envia snapshots leves (`HudSnapshot`) à HUD apenas em intervalos controlados (~15 Hz ou em mudanças de estado críticas), evitando re-renderizações React a 60 fps.

---

## 2. Máquina de Estados (`GamePhase`)

Definida em `src/types/game.ts`:

```text
  welcome ──▶ playing (Entrega Manual ou Voo Livre)
                │  ▲
                ├──┼──▶ paused
                ├──┼──▶ studio (Estúdio de Vídeo HD 30fps a qualquer momento)
                └──────▶ finished (14/14 casas concluídas + Estúdio aberto)
```

* **`welcome`**: Cena 3D viva em órbita cinematográfica ao fundo enquanto o jogador escolhe entre **Voar e Entregar Presentes** ou **Voo Livre na Mantiqueira**.
* **`playing`**: Voo ativo com simulação física, gravação contínua de telemetria (`replayLog`) e controles de teclado/touch.
* **`paused`**: Pausa simulação e permite retomar, alternar para Voo Livre, abrir o Estúdio ou reiniciar.
* **`studio`**: Pausa o voo atual e abre o Estúdio de Vídeo HD 30fps usando o percurso gravado até aquele instante; permite voltar exatamente para o ponto do voo (`Voltar ao Voo`) ou iniciar um novo voo.
* **`finished`**: Disparado quando as 14 casas são atendidas; celebra a conclusão e abre o Estúdio de Vídeo.

---

## 3. Cenário 3D, Shaders e Otimizações (`src/scene/`)

### `BrazilWorldBuilder.ts`
Constrói proceduralmente um vale circular (~2,4 km de circuito) representando a **Serra da Mantiqueira / Região das Agulhas Negras** (estritamente sem neve e sem igrejas):

* **Terreno e Picos**: Malha procedural com função determinística de relevo (`getMantiqueiraHeight(x, z)`), coloração por altitude/encosta e leito escavado do **Rio das Pedras**.
* **Pico das Agulhas Negras & Cachoeira**: Maciço granítico ao fundo com estrias verticais e cachoeira animada.
* **Rio das Pedras & Ponte de Madeira**: Água noturna com reflexo de luar, 320 pedras instanciadas, anéis de espuma e ponte de madeira iluminada por guirlandas natalinas.
* **Mata Atlântica Instanciada**: Araucárias, Ipês, Quaresmeiras, Palmeiras Juçara e samambaias renderizadas via `THREE.InstancedMesh` com `onBeforeCompile` no shader para balanço orgânico no vento em GPU (`uTime`).
* **Vagalumes (Pirilampos) em GPU (`THREE.Points` + `ShaderMaterial`)**:
  * Aproximadamente **1.000 vagalumes** em um único draw call, distribuídos entre os vales centrais, vales distantes, margens do rio, ponte de madeira e **78 pontos ao longo do circuito** (substituindo integralmente antigos postes de luz).
  * Animação orbital suave e pulso bioluminescente em tons dourado e lima diretamente no vertex/fragment shader.
* **14 Casinhas Acesas e Crianças**:
  * Pátios frontais nivelados para garantir posicionamento correto dos personagens GLB/procedurais.
  * Anel dourado de entrega no solo + indicador luminoso (ocultados automaticamente quando `setFreeFlightVisuals(true)` está ativo).
  * Ao receber o presente, dispara o brinquedo desejado na varanda, balão festivo de fogos e lanterna subindo ao céu.
* **14 Arcos Estrelados & 18 Estrelas Coletáveis**:
  * Portais com aro luminoso branco-azulado + aura aditiva para atravessar e ganhar impulso/combo.

### `SleighBuilder.ts` e `ChristmasAssetLoader.ts`
* Carrega modelos `.fbx` e `.glb` de `/public/assets/christmas/` via `Promise.allSettled` com fallback procedural automático caso algum ativo falhe.
* Monta o trenó com Papai Noel, saco de presentes (cuja escala acompanha a proporção de presentes restantes), 4 renas animadas em galope, rédeas e rastro de estrelas atrás do trenó.
* Posiciona o offset da câmera de **1ª Pessoa** acima da linha dos olhos (`(0, 2.26, -0.80)`) olhando levemente para baixo, garantindo campo de visão desobstruído com apenas a borda inferior do trenó visível.

---

## 4. Física de Voo e Telemetria (`src/physics/FlightController.ts`)

* **Passo fixo de simulação (`FLIGHT_FIXED_DT = 1 / 60`)** dentro de `GameCanvas.tsx`, com acumulador de tempo real para produzir a mesma velocidade a 10, 30, 60, 120 ou 144 fps. O acumulador é limpo na pausa/estúdio e uma suspensão longa da aba é limitada a `0,25s` para evitar um salto físico ao retomar.
* **Controles de voo**:
  * Curvas com inclinação (*banking*), arfagem (*pitch*), freio aerodinâmico para precisão sobre casas, Turbo recarregável e manobra **Giro 360°** (*Barrel Roll*).
  * **Voo Livre (`freeFlightMode`)**: Amplia corredor lateral (`260m` vs `120m`), eleva o teto de voo (`215m` vs `168m`), acelera recarga do Turbo (`0.14/s`) e reduz cooldown do Giro 360° (`1.15s`).
* **Entrega em paraquedas**:
  * O presente herda parte da velocidade inicial e desce com balanço pendular até o pátio da casa-alvo, avaliando distância do anel dourado (*Zona Perfeita* vs entrega padrão).
* **Gravação determinística de replay (`ReplayData`)**:
  * Registra `FlightKeyframe` a cada `0.05s` (posição, rotação Euler, velocidade normalizada, comandos, turbo, ângulo de roll).
  * Registra eventos discretos: `DeliveryEvent` (lançamento + pouso), `ReplayEvent` (`star_ring`, `star_collect`, `barrel_roll`).

---

## 5. Estúdio de Vídeo HD 30fps (`src/video/` + `GameCanvas.tsx`)

### `EditPlan.ts` — Timeline exata e shot planner
Transforma o replay em um plano de edição determinístico antes de renderizar qualquer quadro:

* **Duração exata:** `15s`, `30s`, `45s`, `60s` ou `Tudo` (= voo + 2,2 s de finale). O arquivo final tem exatamente a duração escolhida, validada em testes.
* **Grade musical de 1,875 s:** 8 compassos = 15 s, 16 = 30 s, 24 = 45 s, 32 = 60 s. Os cortes caem nos compassos da trilha.
* **Invariante 1,0x:** em todo segmento de gameplay, `flightSpan === videoSpan`. Nunca há aceleração, câmera lenta ou frame congelado.
* **Cobertura:** voos longos viram um compacto cronológico que percorre o percurso inteiro. Voos curtos são preenchidos com B-roll real de paisagem (pico, rio, casinhas, vale), não com o jogo parado.
* **Gramática de planos:** reveal → entrega → ação → cenário → chão, com no máximo ~25% de entregas e sem repetir o mesmo tipo em sequência. Entregas usam janela protegida de 2 compassos entre lançamento e pouso.

### `CameraRigs.ts` — 20+ tipos de câmera
Cada rig devolve pose, FOV e roll em função do tempo do plano:

* **Chão:** `ground-pass`, `ground-sky`, `ridge-tele`, `river-skim`, `forest-corridor`, `delivery-kid`.
* **Aéreos:** `chase`, `front`, `side-dolly`, `wing-mount`, `pov`, `drone-orbit`, `drone-reveal`, `top-down`.
* **Ação:** `roll-arc`, `portal-flythrough`, `delivery-approach`, `delivery-drop`, `finale-orbit`.
* **B-roll:** `broll-peak`, `broll-river`, `broll-houses`, `broll-village`.

### `CameraSafety.ts`
Garante 1,15 m de folga sobre o terreno, afasta a câmera das casas e testa a linha de visão. Se um plano de chão ficar obstruído, o diretor troca automaticamente por uma perseguição segura.

### `CinematicDirector.ts`
Orquestra o plano: encontra o segmento, avalia o rig, aplica corte seco na troca de plano (sem interpolação residual), damping apenas dentro do plano e roll de câmera para giros/curvas. O primeiro quadro de cada corte é exato.

### `AacTrackEncoder.ts` + `Mp4Encoder.ts`
* **Vídeo:** `VideoEncoder` H.264 a 8 Mbps, 30.000 fps, com `fastStart` por espaço reservado (não segura o arquivo inteiro na memória do iPhone).
* **Áudio nativo:** `AudioEncoder` AAC-LC quando disponível (Chromium, Safari 26+).
* **Fallback iOS:** `@audio/encode-aac` (FFmpeg AAC-LC em WASM, ~560 KB carregado sob demanda) → ADTS convertido para frames AAC crus + `AudioSpecificConfig` → `mp4-muxer.addAudioChunkRaw`.
* **Validação:** depois de `finalize()`, o MP4 é parseado (`moov`/`trak`/`hdlr`) para contar trilhas `vide` e `soun`. O Estúdio só mostra "pronto" com o selo correto de áudio; se a trilha sumir, exibe aviso em vez de entregar um vídeo mudo.

### `Mp4Encoder.ts`
* **Composição de cada quadro:** `VideoEncoder` H.264 (`avc1.640028` e fallbacks) em **`1280×720` (`16:9`)** ou **`720×1280` (`9:16`)** a exatos **30.000 fps** (`8 Mbps`). Cada quadro é renderizado off-screen com compositor WebGL dedicado + vinhetas, título de abertura, *lower-thirds* das entregas e card final em `CanvasRenderingContext2D`.
* **Memória:** `fastStart` reserva espaço para os chunks esperados em vez de manter o arquivo inteiro em memória — essencial para exportações de 60 s no iPhone.
* **Fallback (`MediaRecorder`):** usado apenas se `VideoEncoder` H.264 não existir. Grava o stream do canvas exportado em tempo controlado e mescla a trilha de `MediaStreamAudioDestinationNode`, informando a UI se a trilha de áudio não estiver disponível.

---

## 6. Trilha Sonora Procedural (`src/audio/ChristmasAudio.ts`)

100% sintetizada no navegador via **Web Audio API**, sem dependência de arquivos `.mp3`/`.ogg` externos:

* **Arranjo de 16 compassos (128 passos em Sol Maior / Mi menor / Dó Lídio)**:
  * **Pad de cordas noturnas** (dente-de-serra + triângulo com leve *detune* e filtro passa-baixas dinâmico);
  * **Harpa / violão dedilhado** com estéreo alternado evocando a brisa sobre os vales;
  * **Celesta cristalina** na melodia principal com harmônicos de oitava e sino;
  * **Cintilações de vaga-lumes e estrelas** no registro pentatônico agudo com panning L/R;
  * **Reverberação estereofônica por convolução (`ConvolverNode`)** gerada proceduralmente (`createStarlightReverbImpulse`) aplicada tanto ao vivo quanto na renderização offline (`OfflineAudioContext`).
* **Foley & Efeitos**: Vento noturno filtrado, grilos da Mantiqueira, guizos sincronizados à velocidade de galope das renas, lançamento com *"Ho, Ho, Ho!"*, sino festivo das entregas, portais e fanfarra final.

---

## 7. Apoio Opcional via PIX (`src/utils/pix.ts`)

Implementação pura em TypeScript do padrão **BR Code / EMV QRCPS-MPM** com cálculo **CRC-16/CCITT-FALSE**:

* Gera payloads PIX estáticos dinâmicos conforme o valor selecionado (`Valor livre` ou presets `R$ 5` a `R$ 100`) e mensagem opcional sanitizada (sem acentos/caracteres inválidos para compatibilidade bancária).
* Renderiza o QR Code localmente via biblioteca `qrcode` durante o estado `videoExport.status === 'recording'`.

---

## 8. Deploy Contínuo: GitHub + Cloudflare Pages

* **Build estático**: Vite gera todos os arquivos finais em `dist/` (`npm run build`), copiando automaticamente os modelos 3D, headers e regras de roteamento de `public/`.
* **Arquivos de infraestrutura incluídos**:
  * `.node-version` (`20`) e `wrangler.toml` (`pages_build_output_dir = "dist"`);
  * `public/_headers` (cabeçalhos de segurança + cache de 30 dias para `/assets/*`);
  * `public/_redirects` (fallback SPA para `index.html`);
  * `.github/workflows/ci.yml` (executa `npm run lint` e `npm run build` em todo push/PR para `main`).
