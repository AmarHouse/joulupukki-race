# Joulupukki Race

Jogo 3D para navegador e celular onde **Joulupukki (Papai Noel)** pilota seu trenó mágico puxado por quatro renas sobre a **Serra da Mantiqueira**, a **Mata Atlântica** e o **Pico das Agulhas Negras** em uma noite estrelada de verão brasileiro (sem neve!).

O jogador pode cumprir a jornada de entregas manuais para as **14 casinhas iluminadas** ou explorar livremente as montanhas no modo **Voo Livre na Mantiqueira** — e entrar a qualquer momento no **Estúdio de Vídeo HD 30fps** para gerar um filme cinematográfico pronto para YouTube (`16:9`) ou Instagram/TikTok (`9:16`).

**Criado por Pedro Luz** · [Penedotrip.com.br](https://penedotrip.com.br)

---

## Principais Recursos

### 1. Cenário Noturno da Serra da Mantiqueira (~2,4 km)
* **14 localidades** distribuídas em três setores da jornada: **Penedo & Encosta**, **Vale do Paraíba** e **Alta Serra da Mantiqueira** (*Penedo, Itatiaia, Vale dos Reis, Jardim Martinelli, Resende, Quatis, Porto Real, Cidade Alegria, Jambeiro, Engenheiro Passos, Fazenda da Serra, Capelinha, Serrinha e Visconde de Mauá*).
* **Céu Estrelado & Cruzeiro do Sul:** Cúpula estrelada, constelação do Cruzeiro do Sul e estrelas cadentes ocasionais.
* **Vagalumes no Chão:** Quase mil vaga-lumes bioluminescentes animados em GPU (`THREE.Points` com shader próprio) espalhados pelos vales, margens do Rio das Pedras, ponte de madeira e trilhas entre as comunidades (substituindo completamente postes de luz artificiais).
* **Rio das Pedras & Cachoeira das Agulhas:** Rio serpenteando pelo vale com 320 pedras de granito e musgo, marolas, reflexo do luar e ponte natalina de madeira com guirlanda iluminada.
* **Vegetação da Mata Atlântica em GPU Instanciada:** Araucárias, Ipês, Quaresmeiras, Palmeiras Juçara e samambaias com balanço suave na brisa de verão.
* **14 Arcos Estrelados & 18 Estrelas Coletáveis:** Portais com borda de luz e estrelas no céu que recarregam o Turbo e adicionam bônus de combo.

### 2. Modos de Jogo
* **Jornada de Entregas (14 Casinhas):** Entrega manual em duas etapas visuais claras — **PREPARAR** (amarelo) quando perto da casa e **LANÇAR!** (verde) ao alinhar na Zona Perfeita sobre o anel dourado, liberando o presente de paraquedas até a varanda onde as crianças comemoram.
* **Voo Livre na Mantiqueira:** Voo aberto sem marcadores de entrega nas casas, corredor de voo ampliado, teto mais alto sobre os picos e recarga rápida de Turbo e Giro 360° para gravar manobras livres.

### 3. Estúdio de Vídeo HD 30fps (16:9 e 9:16)
* **Acesso a qualquer momento:** Disponível pelo botão **Estúdio** na barra superior durante o voo, pelo menu de Pausa ou automaticamente ao concluir as 14 entregas.
* **Replay Determinístico:** Todo o percurso (posição, atitude, giros 360°, lançamentos e entregas) é gravado em memória a passo fixo para ser re-renderizado com qualidade máxima em **30 fps reais**.
* **Direção Cinematográfica com 20+ tipos de plano:** O diretor escolhe entre **nível do chão** (*ground pass*, *river skim*, *forest corridor*, *ground sky*), **drone** (*orbit*, *reveal*, *top-down*), **perseguição**, **frontal**, **travelling lateral**, **câmera na asa**, **1ª pessoa**, **teleobjetiva**, **portal estelar**, **paraquedas do presente**, **varanda da criança** e **grande finale**. Cada corte respeita os momentos de entrega e a grade musical.
* **Controle de Ritmo:** Opções de duração **15s**, **30s**, **45s**, **1m** ou **Tudo**, com duração final **exata** (15,000 s / 30,000 s etc.). Todo o movimento é preservado em **1,0x (velocidade real)**; em voos longos, o diretor monta um compacto cronológico de destaques, nunca aceleração. Voos curtos são preenchidos com planos reais de paisagem (B-roll), sem congelar nem desacelerar o jogo.
* **Áudio AAC garantido no iPhone:** O pipeline usa `WebCodecs` (`H.264` + `AAC`) quando o navegador expõe `AudioEncoder`. Em iPhones com iOS anterior ao Safari 26 — onde só o vídeo existe no WebCodecs — o áudio é codificado por um **encoder AAC-LC em WebAssembly** carregado sob demanda, e o MP4 final é validado para garantir a trilha `soun`. Se nenhum caminho de áudio existir, o app avisa em vez de entregar um vídeo mudo.
* **Pipeline MP4 + Fallback:** Empacota `.mp4` em `1280×720` (`16:9`) ou `720×1280` (`9:16`) via `mp4-muxer`, com validação de trilhas e fallback para `MediaRecorder` caso o navegador não suporte WebCodecs de vídeo.
* **Apoio Opcional via PIX:** Durante a renderização frame a frame do vídeo, exibe um bloco integrado com QR Code PIX estático (EMV) opcional para ajudar a manter a hospedagem e evolução independente do projeto.

### 4. Trilha Sonora Estrelada Procedural (Web Audio API)
* Trilha instrumental contínua de **16 compassos** composta por **pads de cordas noturnas**, **arpejos de harpa/violão**, **melodia de celesta**, **cintilações estereofônicas de vaga-lumes/estrelas** e **reverberação por convolução (`ConvolverNode`)**, acompanhada por vento suave da serra, grilos, guizos das renas sincronizados ao galope e efeitos festivos.
* Renderizada também offline via `OfflineAudioContext` para sincronizar música e efeitos diretamente na trilha AAC do vídeo MP4 exportado.

### 5. Desempenho Adaptativo
* **Detecção de GPU/software:** em máquinas sem aceleração gráfica o jogo entra em modo de desempenho, limita a renderização a 24 FPS, reduz a resolução interna e faz culling de casas distantes.
* **Qualidade ajustável:** no menu de pausa, **Auto** busca a maior resolução que mantém 24 FPS; **Alta** (100%), **Média** (75%) e **Baixa** (50%) fixam a escala.
* **LODs CC0:** no modo de desempenho, as renas usam o modelo low-poly do **Kenney Holiday Kit** (870 tris) e os presentes das casas usam os presents de 238 tris; o modo Alto mantém os modelos detalhados.
* **Menu Principal** acessível pela pausa, pelo Estúdio e pela tela final, além de Reiniciar/Novo Voo.

---

## Controles

### Computador (Teclado)
* **`W` / `S` ou `↑` / `↓`:** Subir e descer
* **`A` / `D` ou `←` / `→`:** Virar para esquerda e direita
* **`B` ou `F`:** Frear para mirar com precisão
* **`Espaço`:** Lançar presente de paraquedas
* **`Shift`:** Ativar Turbo
* **`E`:** Manobra Giro 360° (*Barrel Roll*)
* **`C` (ou `1`, `2`, `3`):** Alternar câmeras (*Trenó*, *1ª Pessoa*, *Drone*)
* **`M`:** Silenciar / ativar som
* **`P` ou `Esc`:** Pausar / retomar

### Celular (Touch)
* **Joystick Virtual (canto inferior esquerdo):** Direção e altitude
* **Botões à direita:** **GIRAR**, **FREAR**, **TURBO** e **PREPARAR / LANÇAR!** (no modo de entregas)

---

## Estrutura do Projeto

```text
├── .github/workflows/ci.yml          # Validação automática (typecheck + build) no GitHub
├── .node-version                     # Versão Node.js 20 LTS para Cloudflare Pages
├── wrangler.toml                     # Configuração Cloudflare Pages (output: dist)
├── index.html                        # Entrada HTML, fontes e metadados OpenGraph/Twitter
├── metadata.json                     # Metadados do aplicativo
├── package.json                      # Scripts Vite/TypeScript e dependências
├── tsconfig.json                     # Configuração TypeScript (include: src)
├── vite.config.ts                    # Configuração Vite 6 + Tailwind CSS v4
├── docs/
│   └── ARCHITECTURE.md               # Documentação técnica detalhada do sistema
├── public/
│   ├── _headers                      # Headers HTTP de segurança e cache para Cloudflare Pages
│   ├── _redirects                    # Fallback SPA para Cloudflare Pages
│   └── assets/
│       ├── aistudio/                 # Arte de capa / OpenGraph
│       └── christmas/                # Modelos FBX/GLB e atlas de textura
└── src/
    ├── main.tsx                      # Ponto de entrada React
    ├── App.tsx                       # Estado da HUD e orquestração Canvas + HUD
    ├── index.css                     # Estilos base responsivos (100dvh, safe-areas)
    ├── types/game.ts                 # Tipos globais (fases, HUD, replay, estúdio de vídeo)
    ├── audio/
    │   └── ChristmasAudio.ts         # Motor musical procedural + reverb + OfflineAudioContext
    ├── physics/
    │   └── FlightController.ts       # Física de voo, combo, paraquedas e gravação de replay
    ├── scene/
    │   ├── ChristmasAssetLoader.ts   # Carregador assíncrono FBX/GLB com fallback seguro
    │   ├── ProceduralMaterials.ts    # Texturas procedurais (telhas, céu, fogo, brilho)
    │   ├── BrazilWorldBuilder.ts     # Terreno, rio, floresta, casinhas, vaga-lumes e portais
    │   └── SleighBuilder.ts          # Trenó, Papai Noel, presentes, 4 renas e rastro estelar
    ├── video/
    │   ├── EditPlan.ts               # Timeline exata, grade musical, 1.0x e shot planner
    │   ├── CameraRigs.ts             # 20+ rigs (chão, drone, frontal, POV, portal...)
    │   ├── CameraSafety.ts           # Terreno, casas e linha de visão
    │   ├── CinematicDirector.ts      # Orquestração dos planos, cortes e damping
    │   ├── AacTrackEncoder.ts        # AAC WebCodecs + fallback WASM (iOS < 26)
    │   └── Mp4Encoder.ts             # Pipeline H.264/AAC + validação de trilhas
    ├── utils/
    │   └── pix.ts                    # Gerador de payload PIX estático (EMV + CRC16)
    └── components/
        ├── GameCanvas.tsx            # Loop Three.js, Bloom GPU, renderização estúdio e gravação
        └── GameHUD.tsx               # HUD responsiva, minimapa, joystick, Estúdio e PIX
```

Para detalhes profundos de arquitetura, fluxo de dados, shaders e pipeline de vídeo, consulte [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Como Rodar Localmente

Pré-requisito: **Node.js 20+** (ou **Bun**).

```bash
npm install
npm run dev
```

Acesse `http://localhost:3000` no navegador (ou pelo IP da rede local no celular).

Para validar tipagem TypeScript e gerar o build de produção:

```bash
npm run lint
npm run build
npm run preview
```

---

## Publicação no GitHub com Deploy Automático na Cloudflare Pages

O projeto é uma aplicação estática **100% client-side** (sem backend e sem chaves secretas de API). Todo processamento 3D, áudio procedural, geração de QR Code PIX e codificação de vídeo MP4 acontece diretamente no navegador do usuário.

### 1. Subir o código para o GitHub
```bash
git init
git add .
git commit -m "Release Joulupukki Race"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/joulupukki-race.git
git push -u origin main
```

A workflow `.github/workflows/ci.yml` executará automaticamente `npm run lint` e `npm run build` a cada `push` ou `pull_request` na branch `main`.

### 2. Conectar automaticamente na Cloudflare Pages
1. Acesse o painel da **Cloudflare** -> **Workers & Pages** -> **Create** -> **Pages** -> **Connect to Git**.
2. Autorize sua conta GitHub e selecione o repositório `joulupukki-race`.
3. Configure o build (os arquivos `.node-version` e `wrangler.toml` já vêm prontos no repositório):
   * **Production branch:** `main`
   * **Framework preset:** `Vite`
   * **Build command:** `npm run build`
   * **Build output directory:** `dist`
   * **Variáveis de ambiente:** nenhuma obrigatória.
4. Clique em **Save and Deploy**.

A partir desse momento:
* Cada `git push` em `main` gera automaticamente um novo deploy em produção na CDN global da Cloudflare (`*.pages.dev` ou domínio próprio).
* Cada Pull Request ganha automaticamente uma URL de preview isolada.
* Os arquivos `public/_headers` e `public/_redirects` aplicam cache otimizado para `/assets/*` (modelos FBX/GLB e texturas) e fallback SPA.

---

## Testes Automatizados

O plano de edição (duração exata, 1,0x, cobertura cronológica, mix de planos e cues de áudio) é validado por testes unitários:

```bash
npm test
```

O CI do GitHub executa `npm run lint`, `npm test` e `npm run build` em todo push/PR para `main`.

---

## Créditos e Licenças

O encoder AAC de fallback usa `@audio/encode-aac` (MIT + LGPL-2.1-or-later, com o encoder AAC do FFmpeg em WebAssembly). O pacote é carregado sob demanda apenas em navegadores sem `AudioEncoder` nativo. Consulte [`docs/THIRD_PARTY_NOTICES.md`](docs/THIRD_PARTY_NOTICES.md) para os detalhes de licença e a fonte correspondente.

Os modelos 3D CC0 e a arte de capa estão em `public/assets/` e mantêm suas licenças originais.
