// Banco local IndexedDB, compartilhado pela loja (index.html) e pelo admin (admin.html).
// Fica no navegador do aparelho: funciona offline e persiste ao fechar/reabrir.

const DB_NAME = 'estoque';
const DB_VERSION = 2;
let dbPromise = null;

export const DEFAULT_CATEGORIES = [
  { name: 'Cadernos', icon: '📓' },
  { name: 'Canetas e Lápis', icon: '✏️' },
  { name: 'Papéis', icon: '📄' },
  { name: 'Escritório', icon: '🗂️' },
  { name: 'Arte e Desenho', icon: '🎨' },
  { name: 'Mochilas e Estojos', icon: '🎒' },
];

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = (e) => {
      const db = r.result;
      const old = e.oldVersion;
      if (old < 1) {
        db.createObjectStore('suppliers', { keyPath: 'id', autoIncrement: true });
        db.createObjectStore('products', { keyPath: 'id', autoIncrement: true });
        const m = db.createObjectStore('movements', { keyPath: 'id', autoIncrement: true });
        m.createIndex('productId', 'productId');
      }
      if (old < 2) {
        const cats = db.createObjectStore('categories', { keyPath: 'id', autoIncrement: true });
        DEFAULT_CATEGORIES.forEach((c) => cats.add({ ...c, createdAt: new Date().toISOString() }));
        db.createObjectStore('orders', { keyPath: 'id', autoIncrement: true });
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbPromise;
}

const req = (r) =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

const txDone = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Operação cancelada.'));
  });

const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
const nowIso = () => new Date().toISOString();

/* ------------------------------ Categorias ------------------------------ */

export async function listCategories() {
  const db = await openDb();
  const tx = db.transaction(['categories', 'products'], 'readonly');
  const [cats, products] = await Promise.all([
    req(tx.objectStore('categories').getAll()),
    req(tx.objectStore('products').getAll()),
  ]);
  return cats
    .map((c) => ({ ...c, productCount: products.filter((p) => p.categoryId === c.id).length }))
    .sort(byName);
}

export async function getCategory(id) {
  const db = await openDb();
  return req(db.transaction('categories').objectStore('categories').get(id));
}

export async function saveCategory({ id, name, icon }) {
  const db = await openDb();
  const tx = db.transaction('categories', 'readwrite');
  const store = tx.objectStore('categories');
  const old = id ? await req(store.get(id)) : null;
  store.put({ ...(old ?? { createdAt: nowIso() }), name: name.trim(), icon: icon.trim() || '📦' });
  await txDone(tx);
}

export async function deleteCategory(id) {
  const db = await openDb();
  const tx = db.transaction(['categories', 'products'], 'readwrite');
  const products = tx.objectStore('products');
  for (const p of await req(products.getAll())) {
    if (p.categoryId === id) products.put({ ...p, categoryId: null });
  }
  tx.objectStore('categories').delete(id);
  await txDone(tx);
}

/* ---------------------------- Fornecedores ---------------------------- */

export async function listSuppliers() {
  const db = await openDb();
  const tx = db.transaction(['suppliers', 'products'], 'readonly');
  const [suppliers, products] = await Promise.all([
    req(tx.objectStore('suppliers').getAll()),
    req(tx.objectStore('products').getAll()),
  ]);
  return suppliers
    .map((s) => ({ ...s, productCount: products.filter((p) => p.supplierId === s.id).length }))
    .sort(byName);
}

export async function getSupplier(id) {
  const db = await openDb();
  return req(db.transaction('suppliers').objectStore('suppliers').get(id));
}

export async function saveSupplier({ id, name, phone, email }) {
  const db = await openDb();
  const tx = db.transaction('suppliers', 'readwrite');
  const store = tx.objectStore('suppliers');
  const old = id ? await req(store.get(id)) : null;
  store.put({
    ...(old ?? { createdAt: nowIso() }),
    name: name.trim(),
    phone: phone.trim(),
    email: email.trim(),
  });
  await txDone(tx);
}

export async function deleteSupplier(id) {
  const db = await openDb();
  const tx = db.transaction(['suppliers', 'products'], 'readwrite');
  const products = tx.objectStore('products');
  for (const p of await req(products.getAll())) {
    if (p.supplierId === id) products.put({ ...p, supplierId: null });
  }
  tx.objectStore('suppliers').delete(id);
  await txDone(tx);
}

/* ------------------------------ Produtos ------------------------------ */

export async function listProducts() {
  const db = await openDb();
  const tx = db.transaction(['products', 'suppliers', 'categories'], 'readonly');
  const [products, suppliers, cats] = await Promise.all([
    req(tx.objectStore('products').getAll()),
    req(tx.objectStore('suppliers').getAll()),
    req(tx.objectStore('categories').getAll()),
  ]);
  const sup = new Map(suppliers.map((s) => [s.id, s.name]));
  const cat = new Map(cats.map((c) => [c.id, c]));
  return products
    .map((p) => ({
      ...p,
      categoryId: p.categoryId ?? null,
      description: p.description ?? '',
      image: p.image ?? '',
      supplierName: sup.get(p.supplierId) ?? '',
      categoryName: cat.get(p.categoryId)?.name ?? '',
      categoryIcon: cat.get(p.categoryId)?.icon ?? '📦',
    }))
    .sort(byName);
}

export async function getProduct(id) {
  const db = await openDb();
  return req(db.transaction('products').objectStore('products').get(id));
}

// Na criação, a quantidade inicial vira uma movimentação de entrada.
export async function saveProduct({ id, name, description, image, price, minStock, supplierId, categoryId, quantity }) {
  const db = await openDb();
  const tx = db.transaction(['products', 'movements'], 'readwrite');
  const products = tx.objectStore('products');
  const data = {
    name: name.trim(),
    description: (description ?? '').trim(),
    image: image ?? '',
    price,
    minStock,
    supplierId,
    categoryId,
  };
  if (id) {
    const old = await req(products.get(id));
    products.put({ ...old, ...data });
  } else {
    const newId = await req(products.add({ ...data, quantity, createdAt: nowIso() }));
    if (quantity > 0) {
      tx.objectStore('movements').add({
        productId: newId,
        type: 'in',
        quantity,
        note: 'Estoque inicial',
        createdAt: nowIso(),
      });
    }
  }
  await txDone(tx);
}

export async function deleteProduct(id) {
  const db = await openDb();
  const tx = db.transaction(['products', 'movements'], 'readwrite');
  const movements = tx.objectStore('movements');
  const keys = await req(movements.index('productId').getAllKeys(id));
  keys.forEach((k) => movements.delete(k));
  tx.objectStore('products').delete(id);
  await txDone(tx);
}

export const isLowStock = (p) => p.quantity <= p.minStock;

/* --------------------------- Movimentações ---------------------------- */

export async function listMovements() {
  const db = await openDb();
  const tx = db.transaction(['movements', 'products'], 'readonly');
  const [movs, products] = await Promise.all([
    req(tx.objectStore('movements').getAll()),
    req(tx.objectStore('products').getAll()),
  ]);
  const names = new Map(products.map((p) => [p.id, p.name]));
  return movs
    .map((m) => ({ ...m, productName: names.get(m.productId) ?? '(produto removido)' }))
    .sort((a, b) => b.id - a.id);
}

// Registra entrada/saída e atualiza o saldo na mesma transação.
export async function addMovement({ productId, type, quantity, note }) {
  const db = await openDb();
  const tx = db.transaction(['products', 'movements'], 'readwrite');
  const finished = txDone(tx);
  finished.catch(() => {}); // evita "unhandled rejection" quando abortamos de propósito

  const products = tx.objectStore('products');
  const p = await req(products.get(productId));
  if (!p) {
    tx.abort();
    throw new Error('Produto não encontrado.');
  }
  if (type === 'out' && quantity > p.quantity) {
    tx.abort();
    throw new Error(`Estoque insuficiente. Disponível: ${p.quantity}.`);
  }
  products.put({ ...p, quantity: p.quantity + (type === 'in' ? quantity : -quantity) });
  tx.objectStore('movements').add({
    productId,
    type,
    quantity,
    note: (note ?? '').trim(),
    createdAt: nowIso(),
  });
  await finished;
}

/* -------------------------------- Vendas -------------------------------- */

// items: [{ productId, quantity }]. Tudo numa transação: confere estoque, baixa o saldo,
// grava uma saída por item (movimentação) e o pedido. Se faltar estoque, nada é gravado.
export async function placeOrder({ customerName, phone, payment, items }) {
  if (!items?.length) throw new Error('O carrinho está vazio.');
  const db = await openDb();
  const tx = db.transaction(['products', 'movements', 'orders'], 'readwrite');
  const finished = txDone(tx);
  finished.catch(() => {});

  const products = tx.objectStore('products');
  const lines = [];
  for (const it of items) {
    const p = await req(products.get(it.productId));
    if (!p) {
      tx.abort();
      throw new Error('Um dos produtos não existe mais. Revise o carrinho.');
    }
    if (it.quantity > p.quantity) {
      tx.abort();
      throw new Error(
        p.quantity === 0
          ? `"${p.name}" esgotou. Remova do carrinho.`
          : `"${p.name}": só restam ${p.quantity} unidade(s).`
      );
    }
    lines.push({ p, quantity: it.quantity });
  }

  const order = {
    customerName: customerName.trim(),
    phone: (phone ?? '').trim(),
    payment,
    items: lines.map(({ p, quantity }) => ({
      productId: p.id,
      name: p.name,
      price: p.price,
      quantity,
    })),
    total: Math.round(lines.reduce((s, { p, quantity }) => s + p.price * quantity, 0) * 100) / 100,
    paid: false,
    paidAt: null,
    createdAt: nowIso(),
  };
  const orderId = await req(tx.objectStore('orders').add(order));

  const movements = tx.objectStore('movements');
  for (const { p, quantity } of lines) {
    products.put({ ...p, quantity: p.quantity - quantity });
    movements.add({
      productId: p.id,
      type: 'out',
      quantity,
      note: `Venda #${orderId} — ${order.customerName}`,
      createdAt: order.createdAt,
    });
  }
  await finished;
  return { id: orderId, ...order };
}

export async function listOrders() {
  const db = await openDb();
  const all = await req(db.transaction('orders').objectStore('orders').getAll());
  return all.sort((a, b) => b.id - a.id);
}

// A loja confirma manualmente que o pagamento entrou (Pix, dinheiro ou cartão).
export async function setOrderPaid(id, paid) {
  const db = await openDb();
  const tx = db.transaction('orders', 'readwrite');
  const store = tx.objectStore('orders');
  const o = await req(store.get(id));
  if (!o) throw new Error('Pedido não encontrado.');
  store.put({ ...o, paid, paidAt: paid ? nowIso() : null });
  await txDone(tx);
}

export async function getOrder(id) {
  const db = await openDb();
  return req(db.transaction('orders').objectStore('orders').get(id));
}

/* ----------------------------- Dados de exemplo ----------------------------- */

const img = (n) => `img/demo/${n}.svg`;

export const DEMO_SUPPLIERS = [
  { name: 'Distribuidora Papel & Cia', phone: '(11) 4002-8922', email: 'vendas@papelecia.com' },
  { name: 'Atacado Central Papelaria', phone: '(11) 4003-1234', email: 'pedidos@atacadocentral.com.br' },
];

// [categoria, nome, descrição, preço, quantidade, mínimo, imagem, índice do fornecedor]
export const DEMO = [
  ['Cadernos', 'Caderno universitário 10 matérias', 'Capa dura, 200 folhas', 24.9, 30, 5, img('caderno-universitario'), 0],
  ['Cadernos', 'Caderno brochura 96 folhas', 'Capa flexível, pautado', 9.5, 40, 8, img('caderno-brochura'), 0],
  ['Cadernos', 'Bloco de anotações A6', '80 folhas, espiral', 6.9, 4, 6, img('bloco-a6'), 0],
  ['Cadernos', 'Caderno de desenho A4', 'Capa dura, 96 folhas, papel 90 g', 18.9, 22, 5, img('caderno-desenho'), 1],
  ['Canetas e Lápis', 'Caneta esferográfica azul', 'Ponta 1.0 mm', 2.5, 120, 20, img('caneta-azul'), 0],
  ['Canetas e Lápis', 'Lápis preto HB', 'Madeira certificada', 1.8, 200, 30, img('lapis-hb'), 0],
  ['Canetas e Lápis', 'Marca-texto amarelo', 'Ponta chanfrada', 4.2, 3, 10, img('marca-texto'), 1],
  ['Canetas e Lápis', 'Caneta gel preta', 'Ponta 0,7 mm, secagem rápida', 4.9, 60, 15, img('caneta-gel'), 1],
  ['Canetas e Lápis', 'Lapiseira 0,7 mm', 'Corpo resistente, acompanha grafite', 8.9, 35, 8, img('lapiseira'), 0],
  ['Canetas e Lápis', 'Borracha branca macia', 'Não mancha o papel', 2.2, 90, 20, img('borracha'), 0],
  ['Papéis', 'Papel sulfite A4 500 folhas', '75 g/m²', 29.9, 25, 6, img('papel-a4'), 0],
  ['Papéis', 'Papel colorset A4 (20 folhas)', 'Cores sortidas', 12.0, 15, 5, img('colorset'), 1],
  ['Papéis', 'Bloco adesivo 76x76 (100 folhas)', 'Amarelo, cola e remove fácil', 9.9, 45, 10, img('post-it'), 1],
  ['Papéis', 'Papel fotográfico A4 (20 folhas)', 'Glossy 180 g, secagem rápida', 24.9, 12, 4, img('papel-foto'), 1],
  ['Escritório', 'Grampeador médio', 'Até 25 folhas', 18.5, 12, 3, img('grampeador'), 0],
  ['Escritório', 'Pasta com elástico', 'Plástico, cores sortidas', 7.5, 0, 5, img('pasta-elastico'), 0],
  ['Escritório', 'Tesoura escolar 13 cm', 'Ponta arredondada, cabo emborrachado', 7.9, 28, 6, img('tesoura'), 0],
  ['Escritório', 'Cola em bastão 20 g', 'Não tóxica, lavável', 4.5, 3, 12, img('cola-bastao'), 1],
  ['Escritório', 'Fita adesiva transparente 12 mm', 'Rolo com 30 m', 3.9, 40, 10, img('fita-adesiva'), 0],
  ['Escritório', 'Clips galvanizado (100 un)', 'Tamanho 2/0', 3.5, 70, 15, img('clips'), 0],
  ['Escritório', 'Régua acrílica 30 cm', 'Transparente, escala em cm e mm', 3.5, 50, 10, img('regua'), 0],
  ['Arte e Desenho', 'Caixa de lápis de cor 24 cores', 'Cores vivas', 22.0, 18, 4, img('lapis-de-cor'), 1],
  ['Arte e Desenho', 'Tinta guache 6 cores', 'Atóxica', 15.9, 10, 3, img('guache'), 1],
  ['Arte e Desenho', 'Giz de cera 12 cores', 'Atóxico, ponta grossa', 7.5, 40, 8, img('giz-de-cera'), 1],
  ['Arte e Desenho', 'Pincel chato nº 12', 'Cerdas macias, cabo de madeira', 6.5, 20, 5, img('pincel'), 1],
  ['Mochilas e Estojos', 'Estojo escolar duplo', 'Dois compartimentos', 19.9, 14, 4, img('estojo'), 0],
  ['Mochilas e Estojos', 'Mochila escolar média', 'Reforçada, 20 L', 89.9, 6, 2, img('mochila'), 1],
  ['Mochilas e Estojos', 'Lancheira térmica', 'Com zíper e alça', 29.9, 9, 3, img('lancheira'), 1],
];

// Cadastra os fornecedores e produtos de exemplo que ainda não existem (pode repetir sem duplicar).
export async function seedDemo() {
  const db = await openDb();
  const tx = db.transaction(['suppliers', 'categories', 'products', 'movements'], 'readwrite');
  const suppliers = tx.objectStore('suppliers');
  const existingSuppliers = await req(suppliers.getAll());
  const supplierIds = [];
  let addedSuppliers = 0;
  for (const sup of DEMO_SUPPLIERS) {
    const found = existingSuppliers.find((x) => x.name === sup.name);
    if (found) supplierIds.push(found.id);
    else {
      supplierIds.push(await req(suppliers.add({ ...sup, createdAt: nowIso() })));
      addedSuppliers++;
    }
  }
  const cats = await req(tx.objectStore('categories').getAll());
  const catId = (name) => cats.find((c) => c.name === name)?.id ?? null;
  const have = new Set((await req(tx.objectStore('products').getAll())).map((p) => p.name));
  let addedProducts = 0;
  for (const [cat, name, description, price, quantity, minStock, image, sup] of DEMO) {
    if (have.has(name)) continue;
    const id = await req(
      tx.objectStore('products').add({
        name, description, price, quantity, minStock, image,
        supplierId: supplierIds[sup], categoryId: catId(cat), createdAt: nowIso(),
      })
    );
    addedProducts++;
    if (quantity > 0) {
      tx.objectStore('movements').add({
        productId: id, type: 'in', quantity, note: 'Estoque inicial', createdAt: nowIso(),
      });
    }
  }
  await txDone(tx);
  return { suppliers: addedSuppliers, products: addedProducts };
}

/* ------------------------------ Formatação ---------------------------- */

export const money = (v) =>
  Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const formatDate = (iso) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
