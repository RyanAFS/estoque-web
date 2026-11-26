// Pix "copia e cola" / QR Code estático (BR Code, padrão do Banco Central). Funciona offline:
// o código é montado no próprio aparelho e o dinheiro cai direto na chave abaixo.

export const PIX_CONFIG = {
  key: '54542616886', // chave Pix (CPF) — só dígitos
  name: 'Papelaria João Branco', // nome do recebedor (máx. 25 caracteres, sem acento no código)
  city: 'São Paulo', // cidade do recebedor (máx. 15 caracteres)
};

// Mostra a chave de forma parcial na tela (o código Pix em si leva a chave completa).
export function maskedKey(key = PIX_CONFIG.key) {
  return /^\d{11}$/.test(key) ? `•••.${key.slice(3, 6)}.${key.slice(6, 9)}-••` : key;
}

const ascii = (s, max) =>
  String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .trim()
    .slice(0, max);

const tlv = (id, value) => id + String(value.length).padStart(2, '0') + value;

// CRC-16/CCITT-FALSE (poly 0x1021, início 0xFFFF), exigido no fim do código.
export function crc16(text) {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

// CPF válido (dígitos verificadores) — usado para conferir a chave configurada.
export function isValidCpf(cpf) {
  const d = String(cpf).replace(/\D/g, '');
  if (!/^\d{11}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const dv = (len) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

/**
 * Monta o texto do Pix (o mesmo que vai dentro do QR e do "copia e cola").
 * amount: valor em reais (ex.: 17.3). txid: identificador do pedido (letras/números, até 25).
 */
export function buildPixPayload({ amount, txid, key = PIX_CONFIG.key, name = PIX_CONFIG.name, city = PIX_CONFIG.city }) {
  const value = Number(amount);
  if (!(value > 0) || value > 9999999) throw new Error('Valor do Pix inválido.');
  const id = String(txid ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';

  const payload =
    tlv('00', '01') +
    tlv('01', '11') + // QR estático (reutilizável)
    tlv('26', tlv('00', 'BR.GOV.BCB.PIX') + tlv('01', key)) +
    tlv('52', '0000') +
    tlv('53', '986') +
    tlv('54', value.toFixed(2)) +
    tlv('58', 'BR') +
    tlv('59', ascii(name, 25) || 'LOJA') +
    tlv('60', ascii(city, 15) || 'BRASIL') +
    tlv('62', tlv('05', id)) +
    '6304';
  return payload + crc16(payload);
}
