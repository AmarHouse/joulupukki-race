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

* **Passo fixo de simulação (`FIXED_DT = 1 / 60`)** dentro de `GameCanvas.tsx` para estabilidade física independente da taxa de atualização do monitor.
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

### `CinematicDirector.ts`
Responsável por transformar qualquer duração de voo em um vídeo de **15s, 30s, 45s, 1m ou Tudo**, respeitando o teto estrito de velocidade **`MAX_REPLAY_SPEEDUP = 1.45`**:

1. **Modo `Tudo` (`full`)**: Reproduz 100% do percurso em **1,0x** (tempo real).
2. **Presets curtos (`15s`–`60s`)**:
   * Se `flightDuration <= targetDuration`: reproduz inteiro em **1,0x**.
   * Se `flightDuration <= targetDuration * 1.45`: aplica aceleração contínua suave até no máximo **1,45x**, desacelerando para **1,08x** durante entregas e manobras.
   * Se o voo for mais longo: ativa **Montagem de Destaques (*Highlight Montage*)** dividindo o tempo disponível em janelas cronológicas ao longo do voo (priorizando entregas, giros 360°, portais estelares e picos de curva/manobra), sempre abaixo de **1,45x**.
3. **Planos de Câmera Dinâmicos**:
   * `Abertura Panorâmica`, `Perseguição Épica`, `Travelling Lateral`, `Mergulho da Entrega`, `Plano da Varanda`, `Manobra · Giro 360°` e `Portal Estelar`.
   * Na primeira atualização após um corte (`isJumpCut`), a câmera e a posição do rastro estelar saltam instantaneamente sem interpolação residual.

### `Mp4Encoder.ts`
* **Caminho Principal (WebCodecs + `mp4-muxer`)**:
  * Configura `VideoEncoder` H.264 (`avc1.640028` e fallbacks) em **`1280×720` (`16:9`)** ou **`720×1280` (`9:16`)** a exatos **30.000 fps** (`8 Mbps`).
  * Renderiza cada quadro off-screen com compositor WebGL dedicado + vinhetas, título de abertura, *lower-thirds* das entregas e card final em `CanvasRenderingContext2D`, sem dividir GPU com a visualização ao vivo.
  * Codifica a trilha estéreo pré-renderizada via `AudioEncoder` (`mp4a.40.2`, AAC `128 kbps`, `44.1 kHz`) e empacota com `fastStart: 'in-memory'`.
* **Fallback (`MediaRecorder`)**:
  * Caso o navegador não disponha de WebCodecs H.264/AAC, grava o stream do canvas exportado em tempo controlado junto com `MediaStreamAudioDestinationNode`.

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
