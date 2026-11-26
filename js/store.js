import * as db from './db.js';
import { validateCustomer, hasErrors } from './validation.js';
import { $, esc, normalize, toast, watchConnection, registerOffline } from './ui.js';
import { qrSvg } from './qr.js';
import { buildPixPayload, maskedKey, PIX_CONFIG } from './pix.js';

const view = $('#view');
const controls = $('#controls');
const searchEl = $('#search');
const chipsEl = $('#chips');
const cartCountEl = $('#cartcount');

const go = (hash) => {
  location.hash = hash;
};

/* --------------------------------- Carrinho --------------------------------- */
// Guardado no aparelho (localStorage): { [productId]: quantidade }

const CART_KEY = 'pjb-cart';

function getCart() {
  try {
    const c = JSON.parse(localStorage.getItem(CART_KEY) ?? '{}');
    return c && typeof c === 'object' ? c : {};
  } catch {
    return {};
  }
}
function setCart(cart) {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  } catch {
    /* armazenamento indisponível: segue sem persistir */
  }
  updateCartBadge();
}
function updateCartBadge() {
  const n = Object.values(getCart()).reduce((s, q) => s + q, 0);
  cartCountEl.textContent = n;
  cartCountEl.hidden = n === 0;
}
function changeQty(productId, delta, max) {
  const cart = getCart();
  const next = Math.min(max, Math.max(0, (cart[productId] ?? 0) + delta));
  if (next === 0) delete cart[productId];
  else cart[productId] = next;
  setCart(cart);
}

/* --------------------------------- Catálogo --------------------------------- */

let query = '';
let selCat = ''; // '' = todas | id | 'none'

const catKey = (p) => (p.categoryId == null ? 'none' : String(p.categoryId));

function productCard(p, qtyInCart) {
  const out = p.quantity <= 0;
  const last = !out && p.quantity <= p.minStock;
  const tag = out ? '<span class="p-tag">Esgotado</span>' : last ? `<span class="p-tag warn">Últimas ${p.quantity}</span>` : '';
  let ctrl;
  if (out) ctrl = '<button class="btn" disabled>Esgotado</button>';
  else if (qtyInCart > 0)
    ctrl = `<div class="stepper">
        <button data-dec="${p.id}" aria-label="Diminuir ${esc(p.name)}">−</button>
        <span aria-live="polite">${qtyInCart} no carrinho</span>
        <button data-inc="${p.id}" aria-label="Aumentar ${esc(p.name)}" ${qtyInCart >= p.quantity ? 'disabled' : ''}>+</button>
      </div>`;
  else ctrl = `<button class="btn accent" data-add="${p.id}" aria-label="Adicionar ${esc(p.name)} ao carrinho">Adicionar</button>`;

  return `
    <article class="p-card ${out ? 'out' : ''}" data-id="${p.id}">
      ${
        p.image
          ? `<div class="p-img"><img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">${tag}</div>`
          : `<div class="p-icon" aria-hidden="true">${esc(p.categoryIcon)}${tag}</div>`
      }
      <div class="p-body">
        <span class="p-cat">${esc(p.categoryName || 'Outros')}</span>
        <h3>${esc(p.name)}</h3>
        <p class="p-desc">${esc(p.description)}</p>
        <div class="price">${esc(db.money(p.price))}</div>
        ${ctrl}
      </div>
    </article>`;
}

async function viewCatalog() {
  controls.classList.remove('hidden');
  document.title = 'Papelaria João Branco';
  const [products, cats] = await Promise.all([db.listProducts(), db.listCategories()]);
  const hasOthers = products.some((p) => p.categoryId == null);
  // categorias sem nenhum produto não aparecem na loja
  const visibleCats = cats.filter((c) => products.some((p) => p.categoryId === c.id));
  if (selCat !== '' && selCat !== 'none' && !visibleCats.some((c) => String(c.id) === selCat)) selCat = '';
  if (selCat === 'none' && !hasOthers) selCat = '';

  // Os botões de categoria são montados uma vez; depois só muda qual está ativo
  // (assim a barra não pisca nem volta para o começo ao trocar de categoria).
  const keepScroll = chipsEl.scrollLeft;
  const chip = (key, label) => `<button class="chip" data-cat="${key}" aria-pressed="false">${label}</button>`;
  chipsEl.innerHTML =
    chip('', 'Todas') +
    visibleCats.map((c) => chip(String(c.id), `${esc(c.icon)} ${esc(c.name)}`)).join('') +
    (hasOthers ? chip('none', 'Outros') : '');
  chipsEl.scrollLeft = keepScroll;

  function markChips() {
    chipsEl.querySelectorAll('.chip').forEach((b) => {
      const on = b.dataset.cat === selCat;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  // Sempre o mesmo formato: uma seção por categoria (com o mesmo título e grade);
  // busca e filtro só escondem seções/itens. Assim a tela não muda de estrutura.
  function draw() {
    markChips();
    const cart = getCart();
    const q = normalize(query.trim());

    if (products.length === 0) {
      view.innerHTML = `<div class="empty"><strong>A loja ainda está sem produtos</strong>
        Cadastre os itens na <a href="admin.html">área administrativa</a>.</div>`;
      return;
    }

    const matches = products.filter(
      (p) =>
        (selCat === '' || catKey(p) === selCat) &&
        normalize(`${p.name} ${p.description} ${p.categoryName}`).includes(q)
    );

    if (matches.length === 0) {
      view.innerHTML = `<div class="empty"><strong>Nenhum produto encontrado</strong>
        ${q ? `Nada para “${esc(query.trim())}”${selCat !== '' ? ' nesta categoria' : ''}.` : 'Nada nesta categoria.'}
        <button class="btn ghost" data-clear>Limpar busca e filtros</button></div>`;
      return;
    }

    const groups = [
      ...visibleCats.map((c) => ({ title: `${c.icon} ${c.name}`, items: matches.filter((p) => p.categoryId === c.id) })),
      { title: '📦 Outros', items: matches.filter((p) => p.categoryId == null) },
    ].filter((g) => g.items.length);

    const label = selCat === '' ? '' : selCat === 'none' ? 'Outros' : visibleCats.find((c) => String(c.id) === selCat)?.name;
    const info = [`${matches.length} ${matches.length === 1 ? 'produto' : 'produtos'}`];
    if (q) info.push(`para “${esc(query.trim())}”`);
    if (label) info.push(`em ${esc(label)}`);

    view.innerHTML =
      `<p class="result-info">${info.join(' ')}</p>` +
      groups
        .map(
          (g) => `
        <h2 class="sec-title">${esc(g.title)} <small>${g.items.length} ${g.items.length === 1 ? 'produto' : 'produtos'}</small></h2>
        <div class="grid">${g.items.map((p) => productCard(p, cart[p.id] ?? 0)).join('')}</div>`
        )
        .join('');
  }

  chipsEl.onclick = (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    selCat = b.dataset.cat;
    draw();
    window.scrollTo(0, 0); // sempre começa no topo da lista, igual para todas as categorias
  };
  searchEl.oninput = () => {
    query = searchEl.value;
    draw();
  };
  view.onclick = (e) => {
    const add = e.target.closest('[data-add],[data-inc],[data-dec]');
    if (add) {
      const id = Number(add.dataset.add ?? add.dataset.inc ?? add.dataset.dec);
      const p = products.find((x) => x.id === id);
      changeQty(id, add.dataset.dec ? -1 : 1, p.quantity);
      if (add.dataset.add) toast(`${p.name} no carrinho`);
      draw();
      return;
    }
    if (e.target.closest('[data-clear]')) {
      query = '';
      selCat = '';
      searchEl.value = '';
      draw();
    }
  };
  searchEl.value = query;
  draw();
}

/* --------------------------------- Carrinho --------------------------------- */

const PAYMENT_LABEL = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão' };
const PAY_HINT = {
  pix: 'Ao confirmar, aparece o QR Code do Pix para você pagar na hora.',
  dinheiro: 'Pague em dinheiro na retirada, na loja (Rua Suíça, 31).',
  cartao: 'Pague com cartão na retirada, na loja (Rua Suíça, 31).',
  '': 'Escolha como prefere pagar. Pix: pague na hora pelo QR Code.',
};

async function viewCart() {
  controls.classList.add('hidden');
  document.title = 'Carrinho · Papelaria João Branco';
  view.onclick = null;
  let products = await db.listProducts();
  let notice = '';

  // Remove itens que sumiram/esgotaram e limita a quantidade ao estoque.
  function reconcile() {
    const cart = getCart();
    const notes = [];
    for (const [id, qty] of Object.entries(cart)) {
      const p = products.find((x) => x.id === Number(id));
      if (!p || p.quantity <= 0) {
        notes.push(`${p ? p.name : 'Um item'} não está mais disponível e saiu do carrinho.`);
        delete cart[id];
      } else if (qty > p.quantity) {
        notes.push(`${p.name}: ajustado para ${p.quantity} (estoque disponível).`);
        cart[id] = p.quantity;
      }
    }
    if (notes.length) {
      setCart(cart);
      notice = notes.join(' ');
    }
    return cart;
  }

  const lines = () =>
    Object.entries(getCart())
      .map(([id, qty]) => ({ p: products.find((x) => x.id === Number(id)), qty }))
      .filter((l) => l.p);
  const totalOf = (ls) => ls.reduce((s, l) => s + l.p.price * l.qty, 0);

  reconcile();
  if (lines().length === 0) {
    view.innerHTML = `<div class="empty"><strong>${notice ? 'Seu carrinho ficou vazio' : 'Seu carrinho está vazio'}</strong>
      ${esc(notice) || 'Escolha alguns itens na loja.'}<a class="btn accent" href="#/">Ver produtos</a></div>`;
    return;
  }

  let values = { customerName: '', phone: '', payment: '' };

  function drawItems() {
    const ls = lines();
    if (ls.length === 0) return viewCart();
    $('#items').innerHTML = `
      ${notice ? `<div class="notice">${esc(notice)}</div>` : ''}
      ${ls
        .map(
          ({ p, qty }) => `
        <div class="line">
          <div class="ico" aria-hidden="true">${p.image ? `<img src="${esc(p.image)}" alt="">` : esc(p.categoryIcon)}</div>
          <div><div class="nm">${esc(p.name)}</div><div class="sub">${esc(db.money(p.price))} cada · ${esc(db.money(p.price * qty))}</div></div>
          <div class="ctrl">
            <div class="stepper">
              <button data-dec="${p.id}" aria-label="Diminuir ${esc(p.name)}">−</button><span>${qty}</span>
              <button data-inc="${p.id}" aria-label="Aumentar ${esc(p.name)}" ${qty >= p.quantity ? 'disabled' : ''}>+</button>
            </div>
            <button class="link-del" data-rm="${p.id}" aria-label="Remover ${esc(p.name)}">Remover</button>
          </div>
        </div>`
        )
        .join('')}
      <div class="total"><span>Total</span><span id="total">${esc(db.money(totalOf(ls)))}</span></div>`;
  }

  function drawForm(errors = {}) {
    const f = (name, label, extra = '', type = 'text', required = false) => `
      <div class="field ${errors[name] ? 'invalid' : ''}">
        <label for="c-${name}">${label}${required ? ' <span class="req">*</span>' : ''}</label>
        <input id="c-${name}" name="${name}" type="${type}" value="${esc(values[name])}" ${extra}>
        ${errors[name] ? `<div class="err">${esc(errors[name])}</div>` : ''}
      </div>`;
    $('#checkout').innerHTML = `
      <form id="form" novalidate>
        <h2>Finalizar pedido</h2>
        ${f('customerName', 'Seu nome', 'maxlength="60" autocomplete="name" placeholder="Ex.: Maria Silva"', 'text', true)}
        ${f('phone', 'Telefone (opcional)', 'inputmode="tel" autocomplete="tel" placeholder="(11) 91234-5678"', 'tel')}
        <div class="field ${errors.payment ? 'invalid' : ''}">
          <label for="c-payment">Forma de pagamento <span class="req">*</span></label>
          <select id="c-payment" name="payment">
            <option value="">Escolha...</option>
            ${Object.entries(PAYMENT_LABEL).map(([k, v]) => `<option value="${k}" ${values.payment === k ? 'selected' : ''}>${k === 'pix' ? 'Pix (pagar na hora)' : v + ' (na retirada)'}</option>`).join('')}
          </select>
          ${errors.payment ? `<div class="err">${esc(errors.payment)}</div>` : ''}
        </div>
        <p class="hint" id="payhint">${PAY_HINT[values.payment] ?? PAY_HINT['']}</p>
        <button class="btn accent" type="submit">Confirmar pedido</button>
        <a class="btn ghost" href="#/">Continuar comprando</a>
      </form>`;
    $('#form').addEventListener('submit', onSubmit);
    $('#c-payment').addEventListener('change', (e) => {
      $('#payhint').textContent = PAY_HINT[e.target.value] ?? PAY_HINT[''];
    });
  }

  async function onSubmit(e) {
    e.preventDefault();
    values = { ...values, ...Object.fromEntries(new FormData(e.target)) };
    const errors = validateCustomer(values);
    if (hasErrors(errors)) return drawForm(errors);
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const order = await db.placeOrder({
        ...values,
        items: lines().map((l) => ({ productId: l.p.id, quantity: l.qty })),
      });
      setCart({});
      go(`#/done/${order.id}`);
    } catch (err) {
      toast(err.message);
      products = await db.listProducts(); // mostra o estoque atual
      notice = '';
      reconcile();
      drawItems();
      btn.disabled = false;
    }
  }

  view.innerHTML = `
    <div class="checkout">
      <section class="panel"><h2>Seu carrinho</h2><div id="items"></div></section>
      <section class="panel" id="checkout"></section>
    </div>`;
  drawItems();
  drawForm();

  $('#items').onclick = (e) => {
    const b = e.target.closest('[data-inc],[data-dec],[data-rm]');
    if (!b) return;
    const id = Number(b.dataset.inc ?? b.dataset.dec ?? b.dataset.rm);
    const p = products.find((x) => x.id === id);
    if (b.dataset.rm !== undefined) {
      const c = getCart();
      delete c[id];
      setCart(c);
    } else changeQty(id, b.dataset.dec !== undefined ? -1 : 1, p.quantity);
    notice = '';
    drawItems();
  };
}

/* --------------------------------- Confirmação -------------------------------- */

async function viewDone(idArg) {
  controls.classList.add('hidden');
  view.onclick = null;
  const o = await db.getOrder(Number(idArg));
  if (!o) {
    toast('Pedido não encontrado');
    return go('#/');
  }
  document.title = `Pedido #${o.id} · Papelaria João Branco`;

  let pixPanel = '';
  if (o.payment === 'pix' && !o.paid) {
    // QR e "copia e cola" montados aqui no aparelho (funciona offline); o valor cai direto na chave.
    const code = buildPixPayload({ amount: o.total, txid: `PJB${o.id}` });
    pixPanel = `
      <section class="panel pix">
        <h2>Pague agora com Pix</h2>
        <div class="qr">${qrSvg(code, { label: 'QR Code do Pix' })}</div>
        <div class="pix-amount">${esc(db.money(o.total))}</div>
        <p class="hint">Favorecido: <strong>${esc(PIX_CONFIG.name)}</strong><br>Chave Pix (CPF): ${esc(maskedKey())}</p>
        <label class="lbl" for="pixcode">Pix copia e cola</label>
        <textarea id="pixcode" readonly rows="4">${esc(code)}</textarea>
        <button class="btn accent" id="copypix" type="button">📋 Copiar código Pix</button>
        <ol class="steps">
          <li>No app do seu banco, abra o <strong>Pix</strong>.</li>
          <li>Escolha <strong>Ler QR Code</strong> ou <strong>Pix copia e cola</strong>.</li>
          <li>Confira o valor e o nome do favorecido e pague.</li>
          <li>Mostre o comprovante na retirada. A loja confirma o pagamento.</li>
        </ol>
        <p class="status wait">⏳ Aguardando pagamento</p>
      </section>`;
  }

  const status = o.paid
    ? '<p class="status ok">✅ Pagamento confirmado</p>'
    : o.payment === 'pix'
      ? ''
      : `<p class="hint">Retire na loja e pague em <strong>${esc(PAYMENT_LABEL[o.payment] ?? o.payment)}</strong>.</p>`;

  view.innerHTML = `
    ${pixPanel}
    <section class="panel done">
      <div class="big" aria-hidden="true">✅</div>
      <h2>Pedido #${o.id} confirmado!</h2>
      <p class="hint">Obrigado, ${esc(o.customerName)}.</p>
      ${status}
      <p class="pickup">📍 Retire seu pedido na loja:<br><strong>Rua Suíça, 31</strong></p>
      <ul>
        ${o.items.map((i) => `<li><span>${i.quantity}× ${esc(i.name)}</span><span>${esc(db.money(i.price * i.quantity))}</span></li>`).join('')}
      </ul>
      <div class="total"><span>Total</span><span>${esc(db.money(o.total))}</span></div>
      <a class="btn accent" style="margin-top:16px" href="#/">Voltar à loja</a>
    </section>`;

  view.onclick = async (e) => {
    if (e.target.id === 'pixcode') return e.target.select();
    if (!e.target.closest('#copypix')) return;
    const ta = $('#pixcode');
    try {
      await navigator.clipboard.writeText(ta.value);
    } catch {
      ta.select(); // sem permissão/https: usa o método antigo
      document.execCommand('copy');
    }
    toast('Código Pix copiado. Cole no app do seu banco.');
  };
}

/* --------------------------------- Roteador --------------------------------- */

async function render() {
  const [name, arg] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  view.onclick = null;
  window.scrollTo(0, 0);
  try {
    if (name === 'cart') return await viewCart();
    if (name === 'done' && arg) return await viewDone(arg);
    return await viewCatalog();
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="empty"><strong>Algo deu errado</strong>${esc(err.message)}</div>`;
  }
}

window.addEventListener('hashchange', render);
// Se o admin (outra aba) mudar o estoque, a loja atualiza ao voltar para a aba.
// (não atualiza no carrinho para não apagar o que a pessoa está digitando)
const refresh = () => !location.hash.startsWith('#/cart') && render();
document.addEventListener('visibilitychange', () => !document.hidden && refresh());
if ('BroadcastChannel' in window) new BroadcastChannel('pjb').onmessage = refresh;
window.addEventListener('storage', (e) => e.key === CART_KEY && (updateCartBadge(), render()));
watchConnection($('#net'));
updateCartBadge();
render();
registerOffline();
