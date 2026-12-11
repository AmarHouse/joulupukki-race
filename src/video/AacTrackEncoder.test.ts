import { describe, expect, it } from 'vitest';
import { normalizeAudioSpecificConfig } from './AacTrackEncoder';

describe('normalizeAudioSpecificConfig', () => {
  it('keeps a bare 2-byte AudioSpecificConfig (Chrome)', () => {
    const asc = new Uint8Array([0x12, 0x10]); // AAC-LC, 44.1 kHz, stereo
    expect(Array.from(normalizeAudioSpecificConfig(asc))).toEqual([0x12, 0x10]);
  });

  it('extracts the ASC from a WebKit MPEG-4 ES_Descriptor', () => {
    // 0x03 (ES_Descriptor) -> ES_ID/flags -> 0x04 (DecoderConfig) -> 13 bytes
    // -> 0x05 (DecoderSpecificInfo) -> 2-byte ASC.
    const descriptor = new Uint8Array([
      0x03,
      0x00,
      0x00,
      0x01,
      0x00,
      0x04,
      0x00,
      ...new Uint8Array(13),
      0x05,
      0x02,
      0x12,
      0x10,
    ]);

    expect(Array.from(normalizeAudioSpecificConfig(descriptor))).toEqual([0x12, 0x10]);
  });

  it('truncates a longer config to the 2-byte base ASC', () => {
    expect(Array.from(normalizeAudioSpecificConfig(new Uint8Array([0x12, 0x10, 0x56, 0xe5])))).toEqual([
      0x12, 0x10,
    ]);
  });
});
