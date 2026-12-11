/**
 * Stub for the optional HE-AAC encoder.
 *
 * The studio soundtrack is always AAC-LC (`mp4a.40.2`), so the FDK HE-AAC
 * package is never executed. Aliasing it here keeps its 558 KB WASM chunk out
 * of the production bundle.
 */
export default function heAacUnavailable(): never {
  throw new Error('HE-AAC não é utilizado neste projeto (trilha sempre em AAC-LC).');
}
