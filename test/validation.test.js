import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDecimal,
  parseInteger,
  validateProduct,
  validateSupplier,
  validateMovement,
  validateCategory,
  validateCustomer,
  hasErrors,
} from '../js/validation.js';

test('parseDecimal aceita vírgula e ponto, rejeita lixo', () => {
  assert.equal(parseDecimal('12,50'), 12.5);
  assert.equal(parseDecimal('12.5'), 12.5);
  assert.equal(parseDecimal('0'), 0);
  assert.ok(Number.isNaN(parseDecimal('abc')));
  assert.ok(Number.isNaN(parseDecimal('-3')));
  assert.ok(Number.isNaN(parseDecimal('')));
  assert.ok(Number.isNaN(parseDecimal('1,2,3')));
});

test('parseInteger só aceita inteiros não negativos', () => {
  assert.equal(parseInteger('10'), 10);
  assert.ok(Number.isNaN(parseInteger('1.5')));
  assert.ok(Number.isNaN(parseInteger('-1')));
  assert.ok(Number.isNaN(parseInteger('')));
});

test('produto: campos vazios geram erros', () => {
  const e = validateProduct({ name: '', price: '', minStock: '', quantity: '' }, { isNew: true });
  assert.deepEqual(Object.keys(e).sort(), ['categoryId', 'minStock', 'name', 'price', 'quantity']);
});

test('produto: entradas inválidas', () => {
  const e = validateProduct({ name: 'A', price: 'abc', minStock: '-1', quantity: '2.5', categoryId: '1' }, { isNew: true });
  assert.ok(e.name && e.price && e.minStock && e.quantity);
});

test('produto: válido não gera erros; edição ignora quantidade', () => {
  assert.equal(hasErrors(validateProduct({ name: 'Arroz', price: '24,90', minStock: '5', quantity: '10', categoryId: '1' }, { isNew: true })), false);
  assert.equal(hasErrors(validateProduct({ name: 'Arroz', price: '24,90', minStock: '5', quantity: '', categoryId: '1' }, { isNew: false })), false);
});

test('fornecedor: nome obrigatório, e-mail e telefone opcionais mas validados', () => {
  assert.ok(validateSupplier({ name: '', phone: '', email: '' }).name);
  assert.equal(hasErrors(validateSupplier({ name: 'Silva', phone: '', email: '' })), false);
  assert.ok(validateSupplier({ name: 'Silva', phone: '', email: 'sem-arroba' }).email);
  assert.ok(validateSupplier({ name: 'Silva', phone: '123', email: '' }).phone);
  assert.equal(hasErrors(validateSupplier({ name: 'Silva', phone: '(11) 91234-5678', email: 'a@b.com' })), false);
});

test('movimentação: produto, quantidade e saldo', () => {
  assert.ok(validateMovement({ type: 'in', productId: null, quantity: '1' }, { available: 0 }).productId);
  assert.ok(validateMovement({ type: 'in', productId: 1, quantity: '0' }, { available: 0 }).quantity);
  assert.ok(validateMovement({ type: 'in', productId: 1, quantity: '' }, { available: 0 }).quantity);
  assert.ok(validateMovement({ type: 'out', productId: 1, quantity: '6' }, { available: 5 }).quantity);
  assert.equal(hasErrors(validateMovement({ type: 'out', productId: 1, quantity: '5' }, { available: 5 })), false);
  assert.equal(hasErrors(validateMovement({ type: 'in', productId: 1, quantity: '999' }, { available: 5 })), false);
});

test('produto: categoria obrigatória e descrição limitada', () => {
  const base = { name: 'Caneta', price: '2', minStock: '1', quantity: '1' };
  assert.ok(validateProduct({ ...base, categoryId: '' }, { isNew: true }).categoryId);
  assert.ok(validateProduct({ ...base, categoryId: '2', description: 'x'.repeat(121) }, { isNew: true }).description);
});

test('categoria: nome obrigatório, sem repetir, ícone curto', () => {
  assert.ok(validateCategory({ name: '' }).name);
  assert.ok(validateCategory({ name: 'cadernos' }, { otherNames: ['Cadernos'] }).name);
  assert.equal(hasErrors(validateCategory({ name: 'Cadernos', icon: '📓' }, { otherNames: ['Papéis'] })), false);
  assert.ok(validateCategory({ name: 'Ok', icon: 'abcde' }).icon);
});

test('cliente: nome e pagamento obrigatórios, telefone opcional validado', () => {
  const e = validateCustomer({ customerName: '', phone: '12', payment: '' });
  assert.deepEqual(Object.keys(e).sort(), ['customerName', 'payment', 'phone']);
  assert.equal(hasErrors(validateCustomer({ customerName: 'Maria', phone: '', payment: 'pix' })), false);
});
