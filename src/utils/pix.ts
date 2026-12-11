export const PIX_CONFIG = {
  key: '2c14ae98-03f8-4ee2-977b-f92f45c0d7a4',
  merchant: 'JOULUPUKKI RACE',
  city: 'SAO PAULO',
  defaultMessage: 'Obrigado por manter a magia do Natal',
};

export const PIX_PRESET_VALUES = [5, 10, 20, 50, 100] as const;

function tlv(tag: string, value: string): string {
  const v = String(value);
  if (v.length > 99) {
    throw new Error(`TLV ${tag}: valor excede 99 bytes (${v.length})`);
  }
  return `${tag.padStart(2, '0')}${String(v.length).padStart(2, '0')}${v}`;
}

function crc16(payload: string): string {
  let c = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    c ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      c = c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1;
    }
    c &= 0xffff;
  }
  return c.toString(16).toUpperCase().padStart(4, '0');
}

export function buildPixPayload(options?: { amount?: number | null; message?: string }): string {
  const amount = options?.amount && options.amount > 0 ? options.amount : null;
  const rawMessage = (options?.message || PIX_CONFIG.defaultMessage).trim();

  let payload = tlv('00', '01') + tlv('01', '11');
  let merchantInfo = tlv('00', 'br.gov.bcb.pix') + tlv('01', PIX_CONFIG.key);

  const sanitizedMsg = rawMessage
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 $%*+\-./:]/g, '');

  if (sanitizedMsg) {
    const maxMsg = 99 - (merchantInfo.length + 4);
    const clipped = sanitizedMsg.substring(0, maxMsg).trim();
    if (clipped) {
      merchantInfo += tlv('02', clipped);
    }
  }

  payload += tlv('26', merchantInfo) + tlv('52', '0000') + tlv('53', '986');
  if (amount !== null) {
    payload += tlv('54', amount.toFixed(2));
  }
  payload +=
    tlv('58', 'BR') +
    tlv('59', PIX_CONFIG.merchant.substring(0, 25)) +
    tlv('60', PIX_CONFIG.city.substring(0, 15));
  payload += tlv('62', tlv('05', '***'));

  const withCrcPrefix = `${payload}6304`;
  return `${withCrcPrefix}${crc16(withCrcPrefix)}`;
}
