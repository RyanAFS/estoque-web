import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPixPayload, crc16, isValidCpf, maskedKey, PIX_CONFIG } from '../js/pix.js';
import { qrMatrix } from '../js/qr.js';

test('chave Pix configurada é um CPF válido', () => {
  assert.equal(PIX_CONFIG.key, '54542616886');
  assert.ok(isValidCpf(PIX_CONFIG.key));
  assert.ok(!isValidCpf('11111111111'));
  assert.ok(!isValidCpf('54542616887'));
});

test('crc16 CCITT-FALSE: vetor de teste padrão', () => {
  assert.equal(crc16('123456789'), '29B1');
});

test('payload Pix: estrutura, valor, txid e CRC', () => {
  const p = buildPixPayload({ amount: 17.3, txid: 'PJB1' });
  assert.ok(p.startsWith('000201010211'));
  assert.ok(p.includes('0014BR.GOV.BCB.PIX011154542616886'));
  assert.ok(p.includes('540517.30'));
  assert.ok(p.includes('5921PAPELARIA JOAO BRANCO'));
  assert.ok(p.includes('0504PJB1'));
  assert.equal(p.slice(-4), crc16(p.slice(0, -4)));
});

test('payload Pix: rejeita valor inválido', () => {
  assert.throws(() => buildPixPayload({ amount: 0, txid: 'X' }));
  assert.throws(() => buildPixPayload({ amount: -5, txid: 'X' }));
});

test('chave mascarada não mostra o CPF inteiro', () => {
  assert.equal(maskedKey('54542616886'), '•••.426.168-••');
});

test('QR: gera matriz quadrada e recusa texto grande demais', () => {
  const m = qrMatrix(buildPixPayload({ amount: 1, txid: 'A' }));
  assert.equal(m.length, m[0].length);
  assert.ok(m.length >= 41 && (m.length - 17) % 4 === 0);
  assert.throws(() => qrMatrix('x'.repeat(400)));
});
