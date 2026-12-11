# Third-Party Notices

## @audio/encode-aac

- Package: `@audio/encode-aac` 1.3.0 (MIT AND LGPL-2.1-or-later)
- Repository: https://github.com/audiojs/encode
- Usage: AAC-LC fallback encoder for browsers that expose `VideoEncoder` but
  not `AudioEncoder` (notably iOS Safari before version 26).
- The bundled WebAssembly encoder is FFmpeg's native `aac` encoder, a slim
  libavcodec build without `--enable-gpl`, licensed under the
  **LGPL-2.1-or-later**. Corresponding source: FFmpeg 7.1.5, commit
  `3978a28d5bdded4ce7eff2535c920326b5c8f2fc`, plus the `build.sh` and
  `src/aac_glue.c` files from the package repository.

The package is loaded lazily by `src/video/AacTrackEncoder.ts`, only when the
browser cannot encode AAC through WebCodecs. The main application bundle does
not include the WASM encoder.

## Kenney Holiday Kit (CC0 1.0)

- Source: https://kenney.nl/assets/holiday-kit
- Author: Kenney (https://kenney.nl)
- License: CC0 1.0 Universal (public domain, no attribution required)
- Files used: `public/assets/christmas/lowpoly/reindeer.glb`,
  `present-a-cube.glb`, `present-b-cube.glb`, `sled-long.glb`.
- Usage: low-poly LODs for the performance mode. Reindeer 870 tris and
  presents 238 tris replace the much heavier FBX props when the game is
  running on software rendering or the user selects the low quality preset.

## mp4-muxer

- Package: `mp4-muxer` 5.2.2 (MIT)
- Repository: https://github.com/Vanilagy/mp4-muxer

## Three.js

- Package: `three` 0.183.x (MIT)
- Repository: https://github.com/mrdoob/three.js

## Fonts

The app loads Outfit, Plus Jakarta Sans and JetBrains Mono from Google Fonts
under the SIL Open Font License.
