// Funções puras de validação. Sem dependência do React Native (testáveis com node).

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Aceita "12,50" ou "12.50". Retorna número ou NaN.
export function parseDecimal(text) {
  const t = String(text ?? '').trim().replace(',', '.');
  if (t === '' || !/^\d+(\.\d+)?$/.test(t)) return NaN;
  return Number(t);
}

// Aceita só dígitos. Retorna inteiro ou NaN.
export function parseInteger(text) {
  const t = String(text ?? '').trim();
  if (!/^\d+$/.test(t)) return NaN;
  return Number(t);
}

export function validateProduct(values, { isNew }) {
  const errors = {};
  const name = (values.name ?? '').trim();

  if (!name) errors.name = 'Informe o nome do produto.';
  else if (name.length < 2) errors.name = 'O nome precisa ter ao menos 2 letras.';
  else if (name.length > 80) errors.name = 'O nome pode ter no máximo 80 caracteres.';

  if (!values.categoryId) errors.categoryId = 'Escolha uma categoria.';

  if ((values.description ?? '').length > 120)
    errors.description = 'A descrição pode ter no máximo 120 caracteres.';

  if (String(values.price ?? '').trim() === '') errors.price = 'Informe o preço.';
  else if (Number.isNaN(parseDecimal(values.price)))
    errors.price = 'Preço inválido. Use números, ex.: 12,50.';

  if (String(values.minStock ?? '').trim() === '')
    errors.minStock = 'Informe o estoque mínimo.';
  else if (Number.isNaN(parseInteger(values.minStock)))
    errors.minStock = 'Use um número inteiro maior ou igual a 0.';

  if (isNew) {
    if (String(values.quantity ?? '').trim() === '')
      errors.quantity = 'Informe a quantidade inicial (pode ser 0).';
    else if (Number.isNaN(parseInteger(values.quantity)))
      errors.quantity = 'Use um número inteiro maior ou igual a 0.';
  }

  return errors;
}

export function validateSupplier(values) {
  const errors = {};
  const name = (values.name ?? '').trim();
  const phone = (values.phone ?? '').trim();
  const email = (values.email ?? '').trim();

  if (!name) errors.name = 'Informe o nome do fornecedor.';
  else if (name.length < 2) errors.name = 'O nome precisa ter ao menos 2 letras.';
  else if (name.length > 80) errors.name = 'O nome pode ter no máximo 80 caracteres.';

  if (phone) {
    const digits = phone.replace(/\D/g, '');
    if (!/^[\d\s()+-]+$/.test(phone) || digits.length < 8 || digits.length > 13)
      errors.phone = 'Telefone inválido. Use de 8 a 13 dígitos.';
  }

  if (email && !EMAIL_RE.test(email)) errors.email = 'E-mail inválido.';

  return errors;
}

export function validateMovement(values, { available }) {
  const errors = {};

  if (!values.productId) errors.productId = 'Escolha um produto.';

  if (String(values.quantity ?? '').trim() === '')
    errors.quantity = 'Informe a quantidade.';
  else {
    const q = parseInteger(values.quantity);
    if (Number.isNaN(q) || q <= 0)
      errors.quantity = 'Use um número inteiro maior que 0.';
    else if (values.type === 'out' && values.productId && q > available)
      errors.quantity = `Estoque insuficiente. Disponível: ${available}.`;
  }

  if ((values.note ?? '').length > 120)
    errors.note = 'A observação pode ter no máximo 120 caracteres.';

  return errors;
}

// otherNames: nomes das OUTRAS categorias (para não repetir).
export function validateCategory(values, { otherNames = [] } = {}) {
  const errors = {};
  const name = (values.name ?? '').trim();
  if (!name) errors.name = 'Informe o nome da categoria.';
  else if (name.length < 2) errors.name = 'O nome precisa ter ao menos 2 letras.';
  else if (name.length > 40) errors.name = 'O nome pode ter no máximo 40 caracteres.';
  else if (otherNames.some((n) => n.trim().toLowerCase() === name.toLowerCase()))
    errors.name = 'Já existe uma categoria com esse nome.';

  if ([...(values.icon ?? '').trim()].length > 4) errors.icon = 'Use no máximo 4 caracteres (um emoji).';
  return errors;
}

// Dados do cliente no checkout da loja.
export function validateCustomer(values) {
  const errors = {};
  const name = (values.customerName ?? '').trim();
  const phone = (values.phone ?? '').trim();

  if (!name) errors.customerName = 'Informe seu nome.';
  else if (name.length < 2) errors.customerName = 'O nome precisa ter ao menos 2 letras.';
  else if (name.length > 60) errors.customerName = 'O nome pode ter no máximo 60 caracteres.';

  if (phone) {
    const digits = phone.replace(/\D/g, '');
    if (!/^[\d\s()+-]+$/.test(phone) || digits.length < 8 || digits.length > 13)
      errors.phone = 'Telefone inválido. Use de 8 a 13 dígitos.';
  }

  if (!['pix', 'dinheiro', 'cartao'].includes(values.payment))
    errors.payment = 'Escolha a forma de pagamento.';
  return errors;
}

export const hasErrors = (errors) => Object.keys(errors).length > 0;
