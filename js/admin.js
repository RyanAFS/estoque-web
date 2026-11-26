import * as db from './db.js';
import {
  validateProduct,
  validateSupplier,
  validateMovement,
  validateCategory,
  hasErrors,
  parseDecimal,
  parseInteger,
} from './validation.js';
import { $, esc, normalize, toast, confirmBox, watchConnection, registerOffline, imageFileToDataUrl } from './ui.js';

// PIN do admin. ATENÇÃO: protege só a interface; como não há servidor, não é segurança de verdade.
const ADMIN_PIN = '1234';
const SESSION_KEY = 'pjb-admin';
const isAuthed = () => sessionStorage.getItem(SESSION_KEY) === '1';

const view = $('#view');
const titleEl = $('#title');
const backBtn = $('#back');
const logoutBtn = $('#logout');
const fab = $('#fab');
const tabs = $('#tabs');

const go = (hash) => {
  location.hash = hash;
};

/* ------------------------- Componentes de formulário ------------------------- */

function field({ name, label, value = '', error, required, type = 'text', attrs = '' }) {
  return `
    <div class="field ${error ? 'invalid' : ''}">
      <label for="f-${name}">${esc(label)}${required ? ' <span class="req">*</span>' : ''}</label>
      <input id="f-${name}" name="${name}" type="${type}" value="${esc(value)}" ${attrs}
             ${error ? 'aria-invalid="true"' : ''}>
      ${error ? `<div class="err">${esc(error)}</div>` : ''}
    </div>`;
}

function selectField({ name, label, value, options, error, required, placeholder }) {
  const opts = options
    .map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(value ?? '') ? 'selected' : ''}>${esc(o.label)}</option>`)
    .join('');
  return `
    <div class="field ${error ? 'invalid' : ''}">
      <label for="f-${name}">${esc(label)}${required ? ' <span class="req">*</span>' : ''}</label>
      <select id="f-${name}" name="${name}" ${error ? 'aria-invalid="true"' : ''}>
        <option value="">${esc(placeholder)}</option>${opts}
      </select>
      ${error ? `<div class="err">${esc(error)}</div>` : ''}
    </div>`;
}

const formValues = (form) => Object.fromEntries(new FormData(form));

function chrome({ title, tab, back = false, fabTo = null, locked = false }) {
  titleEl.textContent = title;
  document.title = `${title} · Admin · Papelaria João Branco`;
  backBtn.hidden = !back;
  logoutBtn.hidden = locked;
  tabs.classList.toggle('hidden', back || locked);
  document.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  fab.hidden = !fabTo;
  fab.onclick = fabTo ? () => go(fabTo) : null;
  fab.setAttribute('aria-label', title);
}

const thumb = (p) =>
  `<span class="thumb">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : esc(p.categoryIcon)}</span>`;

const empty = (title, hint) => `<div class="empty"><strong>${esc(title)}</strong>${esc(hint)}</div>`;

/* ----------------------------------- Login ---------------------------------- */

function viewLogin() {
  chrome({ title: 'Área administrativa', locked: true });
  view.innerHTML = `
    <form id="form" class="login" novalidate>
      <p class="hint">Digite o PIN para gerenciar produtos, categorias, fornecedores e vendas.</p>
      ${field({ name: 'pin', label: 'PIN', type: 'password', required: true, attrs: 'inputmode="numeric" autocomplete="off"' })}
      <button class="btn" type="submit">Entrar</button>
      <a class="btn secondary" href="index.html">Voltar para a loja</a>
      <p class="hint" style="margin-top:16px">PIN padrão do projeto: <strong>1234</strong></p>
    </form>`;
  $('#form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (formValues(e.target).pin === ADMIN_PIN) {
      sessionStorage.setItem(SESSION_KEY, '1');
      if (!location.hash || location.hash === '#/') go('#/products');
      render();
    } else {
      view.querySelector('.field').classList.add('invalid');
      if (!view.querySelector('.err'))
        view.querySelector('.field').insertAdjacentHTML('beforeend', '<div class="err">PIN incorreto.</div>');
    }
  });
}

/* --------------------------------- Produtos --------------------------------- */

let searchText = '';
let onlyLow = false;
let catFilter = '';

async function viewProducts() {
  chrome({ title: 'Produtos', tab: 'products', fabTo: '#/products/new' });
  const [all, cats] = await Promise.all([db.listProducts(), db.listCategories()]);
  const lowCount = all.filter(db.isLowStock).length;

  view.innerHTML = `
    <div class="filters">
      <input id="search" type="search" placeholder="Buscar produto..." aria-label="Buscar produto" value="${esc(searchText)}">
      <select id="catfilter" aria-label="Filtrar por categoria">
        <option value="">Todas as categorias</option>
        ${cats.map((c) => `<option value="${c.id}" ${String(c.id) === catFilter ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('')}
        <option value="none" ${catFilter === 'none' ? 'selected' : ''}>Sem categoria</option>
      </select>
    </div>
    <div id="banner"></div>
    <div id="list"></div>`;

  const banner = $('#banner');
  const list = $('#list');

  function draw() {
    banner.innerHTML =
      lowCount > 0
        ? `<button class="alert" id="lowbtn">⚠ <strong>${lowCount} ${lowCount === 1 ? 'produto com estoque baixo' : 'produtos com estoque baixo'}</strong>
             <small>${onlyLow ? 'Toque para mostrar todos' : 'Toque para filtrar'}</small></button>`
        : '';
    const q = normalize(searchText.trim());
    const shown = all.filter(
      (p) =>
        (!onlyLow || db.isLowStock(p)) &&
        (catFilter === '' || (catFilter === 'none' ? p.categoryId === null : String(p.categoryId) === catFilter)) &&
        normalize(`${p.name} ${p.categoryName} ${p.description}`).includes(q)
    );
    if (shown.length === 0) {
      list.innerHTML =
        all.length === 0
          ? `${empty('Nenhum produto cadastrado', 'Toque no + para cadastrar o primeiro.')}
             <button class="btn secondary" id="seed">Carregar produtos de exemplo</button>`
          : empty('Nada encontrado', 'Tente outro filtro.');
      return;
    }
    list.innerHTML = shown
      .map((p) => {
        const low = db.isLowStock(p);
        return `
        <div class="card" data-id="${p.id}">
          <a class="edit prod" href="#/products/${p.id}" aria-label="Editar ${esc(p.name)}">
            ${thumb(p)}
            <span class="pinfo">
              <span class="row"><span class="name">${esc(p.name)}</span><strong>${esc(db.money(p.price))}</strong></span>
              <span class="muted">${esc(p.categoryName || 'Sem categoria')}${p.supplierName ? ' · ' + esc(p.supplierName) : ''}</span>
            </span>
          </a>
          <div class="actions">
            <span><span class="badge ${low ? 'low' : 'ok'}">${p.quantity} em estoque${low ? ' · BAIXO' : ''}</span>
              <span class="muted"> mín. ${p.minStock}</span></span>
            <button class="btn-del" data-del="${p.id}" aria-label="Excluir ${esc(p.name)}">🗑 Excluir</button>
          </div>
        </div>`;
      })
      .join('');
  }

  $('#search').addEventListener('input', (e) => {
    searchText = e.target.value;
    draw();
  });
  $('#catfilter').addEventListener('change', (e) => {
    catFilter = e.target.value;
    draw();
  });
  view.onclick = async (e) => {
    if (e.target.closest('#lowbtn')) {
      onlyLow = !onlyLow;
      draw();
      return;
    }
    if (e.target.closest('#seed')) {
      const r = await db.seedDemo();
      toast(`${r.products} produtos e ${r.suppliers} fornecedor(es) adicionados`);
      viewProducts();
      return;
    }
    const del = e.target.closest('[data-del]');
    if (del) {
      const p = all.find((x) => x.id === Number(del.dataset.del));
      if (await confirmBox(`Excluir "${p.name}"? O histórico de movimentações dele também será apagado.`)) {
        await db.deleteProduct(p.id);
        toast('Produto excluído');
        viewProducts(); // atualiza a listagem
      }
    }
  };
  draw();
}

async function viewProductForm(idArg) {
  const isNew = idArg === 'new';
  const id = isNew ? null : Number(idArg);
  chrome({ title: isNew ? 'Novo produto' : 'Editar produto', back: true });

  const [suppliers, cats] = await Promise.all([db.listSuppliers(), db.listCategories()]);
  let values = {
    name: '', description: '', image: '', price: '', minStock: '5', quantity: '0', supplierId: '', categoryId: '',
  };
  if (!isNew) {
    const p = await db.getProduct(id);
    if (!p) {
      toast('Produto não encontrado');
      return go('#/products');
    }
    values = {
      name: p.name,
      description: p.description ?? '',
      image: p.image ?? '',
      price: String(p.price).replace('.', ','),
      minStock: String(p.minStock),
      quantity: String(p.quantity),
      supplierId: p.supplierId ?? '',
      categoryId: p.categoryId ?? '',
    };
  }

  function draw(errors = {}) {
    view.innerHTML = `
      <form id="form" novalidate>
        ${field({ name: 'name', label: 'Nome', value: values.name, error: errors.name, required: true, attrs: 'maxlength="80" placeholder="Ex.: Caderno universitário" autocomplete="off"' })}
        ${selectField({ name: 'categoryId', label: 'Categoria', value: values.categoryId, error: errors.categoryId, required: true, placeholder: 'Escolha uma categoria', options: cats.map((c) => ({ value: c.id, label: `${c.icon} ${c.name}` })) })}
        ${cats.length === 0 ? '<p class="hint">Nenhuma categoria cadastrada. <a href="#/categories/new">Criar categoria</a></p>' : ''}
        ${field({ name: 'description', label: 'Descrição (aparece na loja)', value: values.description, error: errors.description, attrs: 'maxlength="120" placeholder="Ex.: Capa dura, 200 folhas"' })}
        <div class="field ${errors.image ? 'invalid' : ''}">
          <label for="f-image">Imagem do produto</label>
          <div class="imgpick">
            <div class="imgprev" id="imgprev">${values.image ? `<img src="${esc(values.image)}" alt="Imagem do produto">` : '<span>Sem imagem</span>'}</div>
            <div class="imgbtns">
              <label class="pick-btn" for="f-image">📷 ${values.image ? 'Trocar imagem' : 'Escolher ou tirar foto'}</label>
              <input id="f-image" type="file" accept="image/*" hidden>
              ${values.image ? '<button type="button" class="link-danger" id="rmimg">Remover imagem</button>' : ''}
            </div>
          </div>
          ${errors.image ? `<div class="err">${esc(errors.image)}</div>` : ''}
        </div>
        ${field({ name: 'price', label: 'Preço de venda (R$)', value: values.price, error: errors.price, required: true, attrs: 'inputmode="decimal" placeholder="Ex.: 24,90"' })}
        ${field({ name: 'minStock', label: 'Estoque mínimo (alerta)', value: values.minStock, error: errors.minStock, required: true, attrs: 'inputmode="numeric"' })}
        ${
          isNew
            ? field({ name: 'quantity', label: 'Quantidade inicial', value: values.quantity, error: errors.quantity, required: true, attrs: 'inputmode="numeric"' })
            : `<p class="hint">Quantidade atual: <strong>${esc(values.quantity)}</strong>. Para alterar, registre uma entrada ou saída.</p>`
        }
        ${selectField({ name: 'supplierId', label: 'Fornecedor', value: values.supplierId, placeholder: 'Nenhum', options: suppliers.map((s) => ({ value: s.id, label: s.name })) })}
        <button class="btn" type="submit">Salvar</button>
        <a class="btn secondary" href="#/products">Cancelar</a>
        ${isNew ? '' : '<button class="btn danger-outline" type="button" id="delete">🗑 Excluir produto</button>'}
      </form>`;
    $('#form').addEventListener('submit', onSubmit);
    $('#f-image').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      values = { ...values, ...formValues($('#form')) }; // guarda o que já foi digitado
      try {
        values.image = await imageFileToDataUrl(file);
        draw();
      } catch (err) {
        draw({ image: err.message });
      }
    });
    $('#rmimg')?.addEventListener('click', () => {
      values = { ...values, ...formValues($('#form')), image: '' };
      draw();
    });
    $('#delete')?.addEventListener('click', async () => {
      if (await confirmBox(`Excluir "${values.name}"? O histórico de movimentações dele também será apagado.`)) {
        await db.deleteProduct(id);
        toast('Produto excluído');
        go('#/products');
      }
    });
  }

  async function onSubmit(e) {
    e.preventDefault();
    values = { ...values, ...formValues(e.target) };
    const errors = validateProduct(values, { isNew });
    if (hasErrors(errors)) return draw(errors);
    try {
      await db.saveProduct({
        id,
        name: values.name,
        description: values.description,
        image: values.image,
        price: parseDecimal(values.price),
        minStock: parseInteger(values.minStock),
        quantity: isNew ? parseInteger(values.quantity) : undefined,
        supplierId: values.supplierId === '' ? null : Number(values.supplierId),
        categoryId: Number(values.categoryId),
      });
      toast(isNew ? 'Produto cadastrado' : 'Produto atualizado');
      go('#/products');
    } catch (err) {
      toast('Erro ao salvar: ' + err.message);
    }
  }

  draw();
}

/* -------------------------------- Categorias -------------------------------- */

async function viewCategories() {
  chrome({ title: 'Categorias', tab: 'categories', fabTo: '#/categories/new' });
  const all = await db.listCategories();

  view.innerHTML = all.length
    ? all
        .map(
          (c) => `
      <div class="card">
        <a class="edit" href="#/categories/${c.id}" aria-label="Editar ${esc(c.name)}">
          <div class="name">${esc(c.icon)} ${esc(c.name)}</div>
        </a>
        <div class="actions">
          <span class="muted">${c.productCount} ${c.productCount === 1 ? 'produto' : 'produtos'}</span>
          <button class="btn-del" data-del="${c.id}" aria-label="Excluir ${esc(c.name)}">🗑 Excluir</button>
        </div>
      </div>`
        )
        .join('')
    : empty('Nenhuma categoria', 'Toque no + para criar. Os produtos da loja são separados por categoria.');

  view.onclick = async (e) => {
    const del = e.target.closest('[data-del]');
    if (!del) return;
    const c = all.find((x) => x.id === Number(del.dataset.del));
    const extra = c.productCount > 0 ? ` ${c.productCount} produto(s) ficarão sem categoria.` : '';
    if (await confirmBox(`Excluir a categoria "${c.name}"?${extra}`)) {
      await db.deleteCategory(c.id);
      toast('Categoria excluída');
      viewCategories();
    }
  };
}

async function viewCategoryForm(idArg) {
  const isNew = idArg === 'new';
  const id = isNew ? null : Number(idArg);
  chrome({ title: isNew ? 'Nova categoria' : 'Editar categoria', back: true });

  const all = await db.listCategories();
  let values = { name: '', icon: '📦' };
  if (!isNew) {
    const c = await db.getCategory(id);
    if (!c) {
      toast('Categoria não encontrada');
      return go('#/categories');
    }
    values = { name: c.name, icon: c.icon };
  }
  const otherNames = all.filter((c) => c.id !== id).map((c) => c.name);

  function draw(errors = {}) {
    view.innerHTML = `
      <form id="form" novalidate>
        ${field({ name: 'name', label: 'Nome', value: values.name, error: errors.name, required: true, attrs: 'maxlength="40" placeholder="Ex.: Cadernos" autocomplete="off"' })}
        ${field({ name: 'icon', label: 'Ícone (emoji)', value: values.icon, error: errors.icon, attrs: 'maxlength="8" placeholder="📓"' })}
        <button class="btn" type="submit">Salvar</button>
        <a class="btn secondary" href="#/categories">Cancelar</a>
        ${isNew ? '' : '<button class="btn danger-outline" type="button" id="delete">🗑 Excluir categoria</button>'}
      </form>`;
    $('#form').addEventListener('submit', onSubmit);
    $('#delete')?.addEventListener('click', async () => {
      if (await confirmBox(`Excluir a categoria "${values.name}"? Os produtos dela ficarão sem categoria.`)) {
        await db.deleteCategory(id);
        toast('Categoria excluída');
        go('#/categories');
      }
    });
  }

  async function onSubmit(e) {
    e.preventDefault();
    values = { ...values, ...formValues(e.target) };
    const errors = validateCategory(values, { otherNames });
    if (hasErrors(errors)) return draw(errors);
    try {
      await db.saveCategory({ id, ...values });
      toast(isNew ? 'Categoria criada' : 'Categoria atualizada');
      go('#/categories');
    } catch (err) {
      toast('Erro ao salvar: ' + err.message);
    }
  }

  draw();
}

/* ------------------------------- Fornecedores ------------------------------- */

async function viewSuppliers() {
  chrome({ title: 'Fornecedores', tab: 'suppliers', fabTo: '#/suppliers/new' });
  const all = await db.listSuppliers();

  view.innerHTML = all.length
    ? all
        .map(
          (s) => `
      <div class="card">
        <a class="edit" href="#/suppliers/${s.id}" aria-label="Editar ${esc(s.name)}">
          <div class="name">${esc(s.name)}</div>
          ${s.phone ? `<div class="muted">📞 ${esc(s.phone)}</div>` : ''}
          ${s.email ? `<div class="muted">✉ ${esc(s.email)}</div>` : ''}
        </a>
        <div class="actions">
          <span class="muted">${s.productCount} ${s.productCount === 1 ? 'produto' : 'produtos'}</span>
          <button class="btn-del" data-del="${s.id}" aria-label="Excluir ${esc(s.name)}">🗑 Excluir</button>
        </div>
      </div>`
        )
        .join('')
    : empty('Nenhum fornecedor cadastrado', 'Toque no + para cadastrar.');

  view.onclick = async (e) => {
    const del = e.target.closest('[data-del]');
    if (!del) return;
    const s = all.find((x) => x.id === Number(del.dataset.del));
    const extra = s.productCount > 0 ? ` ${s.productCount} produto(s) ficarão sem fornecedor.` : '';
    if (await confirmBox(`Excluir "${s.name}"?${extra}`)) {
      await db.deleteSupplier(s.id);
      toast('Fornecedor excluído');
      viewSuppliers();
    }
  };
}

async function viewSupplierForm(idArg) {
  const isNew = idArg === 'new';
  const id = isNew ? null : Number(idArg);
  chrome({ title: isNew ? 'Novo fornecedor' : 'Editar fornecedor', back: true });

  let values = { name: '', phone: '', email: '' };
  if (!isNew) {
    const s = await db.getSupplier(id);
    if (!s) {
      toast('Fornecedor não encontrado');
      return go('#/suppliers');
    }
    values = { name: s.name, phone: s.phone ?? '', email: s.email ?? '' };
  }

  function draw(errors = {}) {
    view.innerHTML = `
      <form id="form" novalidate>
        ${field({ name: 'name', label: 'Nome', value: values.name, error: errors.name, required: true, attrs: 'maxlength="80" placeholder="Ex.: Distribuidora Silva" autocomplete="off"' })}
        ${field({ name: 'phone', label: 'Telefone', value: values.phone, error: errors.phone, type: 'tel', attrs: 'placeholder="Ex.: (11) 91234-5678"' })}
        ${field({ name: 'email', label: 'E-mail', value: values.email, error: errors.email, type: 'email', attrs: 'placeholder="contato@empresa.com" autocapitalize="none"' })}
        <button class="btn" type="submit">Salvar</button>
        <a class="btn secondary" href="#/suppliers">Cancelar</a>
        ${isNew ? '' : '<button class="btn danger-outline" type="button" id="delete">🗑 Excluir fornecedor</button>'}
      </form>`;
    $('#form').addEventListener('submit', onSubmit);
    $('#delete')?.addEventListener('click', async () => {
      if (await confirmBox(`Excluir "${values.name}"? Os produtos dele ficarão sem fornecedor.`)) {
        await db.deleteSupplier(id);
        toast('Fornecedor excluído');
        go('#/suppliers');
      }
    });
  }

  async function onSubmit(e) {
    e.preventDefault();
    values = { ...values, ...formValues(e.target) };
    const errors = validateSupplier(values);
    if (hasErrors(errors)) return draw(errors);
    try {
      await db.saveSupplier({ id, ...values });
      toast(isNew ? 'Fornecedor cadastrado' : 'Fornecedor atualizado');
      go('#/suppliers');
    } catch (err) {
      toast('Erro ao salvar: ' + err.message);
    }
  }

  draw();
}

/* ------------------------------ Movimentações ------------------------------ */

async function viewMovements() {
  chrome({ title: 'Movimentações', tab: 'movements', fabTo: '#/movements/new' });
  const all = await db.listMovements();
  view.innerHTML = all.length
    ? all
        .map((m) => {
          const isIn = m.type === 'in';
          return `
        <div class="card">
          <div class="row">
            <span class="name">${esc(m.productName)}</span>
            <span class="${isIn ? 'qty-in' : 'qty-out'}">${isIn ? '+' : '−'}${m.quantity}</span>
          </div>
          <div class="muted"><span class="badge ${isIn ? 'ok' : 'low'}">${isIn ? 'ENTRADA' : 'SAÍDA'}</span> ${esc(db.formatDate(m.createdAt))}</div>
          ${m.note ? `<div class="muted">${esc(m.note)}</div>` : ''}
        </div>`;
        })
        .join('')
    : empty('Nenhuma movimentação', 'Toque no + para registrar uma entrada ou saída.');
}

async function viewMovementForm() {
  chrome({ title: 'Nova movimentação', back: true });
  const products = await db.listProducts();
  let values = { type: 'in', productId: '', quantity: '', note: '' };

  function draw(errors = {}) {
    view.innerHTML = `
      <form id="form" novalidate>
        <div class="segmented" role="radiogroup" aria-label="Tipo">
          <label><input type="radio" name="type" value="in" ${values.type === 'in' ? 'checked' : ''}><span>Entrada</span></label>
          <label><input type="radio" name="type" value="out" ${values.type === 'out' ? 'checked' : ''}><span>Saída</span></label>
        </div>
        ${selectField({ name: 'productId', label: 'Produto', value: values.productId, error: errors.productId, required: true, placeholder: 'Escolha um produto', options: products.map((p) => ({ value: p.id, label: `${p.name} (${p.quantity} em estoque)` })) })}
        <p class="hint" id="avail" hidden></p>
        ${field({ name: 'quantity', label: 'Quantidade', value: values.quantity, error: errors.quantity, required: true, attrs: 'inputmode="numeric"' })}
        ${field({ name: 'note', label: 'Observação', value: values.note, error: errors.note, attrs: 'maxlength="120" placeholder="Ex.: Compra NF 123"' })}
        <button class="btn" id="submit" type="submit"></button>
        <a class="btn secondary" href="#/movements">Cancelar</a>
      </form>`;

    const form = $('#form');
    const refresh = () => {
      const v = formValues(form);
      const p = products.find((x) => String(x.id) === v.productId);
      const avail = $('#avail');
      avail.hidden = !p;
      if (p) avail.innerHTML = `Disponível agora: <strong>${p.quantity}</strong>`;
      const btn = $('#submit');
      btn.textContent = v.type === 'in' ? 'Registrar entrada' : 'Registrar saída';
      btn.classList.toggle('danger', v.type === 'out');
    };
    form.addEventListener('change', refresh);
    form.addEventListener('submit', onSubmit);
    refresh();
  }

  async function onSubmit(e) {
    e.preventDefault();
    values = { ...values, ...formValues(e.target) };
    const p = products.find((x) => String(x.id) === values.productId);
    const errors = validateMovement(values, { available: p?.quantity ?? 0 });
    if (hasErrors(errors)) return draw(errors);
    try {
      await db.addMovement({
        productId: Number(values.productId),
        type: values.type,
        quantity: parseInteger(values.quantity),
        note: values.note,
      });
      toast(values.type === 'in' ? 'Entrada registrada' : 'Saída registrada');
      go('#/movements');
    } catch (err) {
      toast(err.message);
    }
  }

  draw();
}

/* ---------------------------------- Vendas ---------------------------------- */

const PAYMENT = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão' };

async function viewSales() {
  chrome({ title: 'Vendas', tab: 'sales' });
  const orders = await db.listOrders();
  if (orders.length === 0) {
    view.innerHTML = empty('Nenhuma venda ainda', 'As compras feitas na loja aparecem aqui e baixam o estoque.');
    return;
  }
  const sum = (list) => list.reduce((s, o) => s + o.total, 0);
  const units = orders.reduce((s, o) => s + o.items.reduce((n, i) => n + i.quantity, 0), 0);
  const received = sum(orders.filter((o) => o.paid));
  const pending = sum(orders.filter((o) => !o.paid));
  view.innerHTML = `
    <div class="summary">
      <div><span>Vendas</span><strong>${orders.length}</strong></div>
      <div><span>Itens</span><strong>${units}</strong></div>
      <div><span>Recebido</span><strong>${esc(db.money(received))}</strong></div>
      <div><span>A receber</span><strong>${esc(db.money(pending))}</strong></div>
    </div>
    ${orders
      .map(
        (o) => `
      <details class="card sale">
        <summary>
          <span class="name">Pedido #${o.id} · ${esc(o.customerName)}</span>
          <span class="row"><span class="muted">${esc(db.formatDate(o.createdAt))} · ${esc(PAYMENT[o.payment] ?? o.payment)}</span>
          <strong>${esc(db.money(o.total))}</strong></span>
          <span><span class="badge ${o.paid ? 'ok' : 'low'}">${o.paid ? '✔ PAGO' : '⏳ AGUARDANDO PAGAMENTO'}</span></span>
        </summary>
        <ul>
          ${o.items.map((i) => `<li>${i.quantity}× ${esc(i.name)} <span class="muted">(${esc(db.money(i.price))})</span></li>`).join('')}
        </ul>
        ${o.phone ? `<div class="muted">📞 ${esc(o.phone)}</div>` : ''}
        ${o.paid && o.paidAt ? `<div class="muted">Pago em ${esc(db.formatDate(o.paidAt))}</div>` : ''}
        <div class="sale-actions">
          ${
            o.paid
              ? `<button class="btn secondary" data-unpay="${o.id}">Desfazer pagamento</button>`
              : `<button class="btn" data-pay="${o.id}">✔ Confirmar pagamento recebido</button>
                 ${o.payment === 'pix' ? `<a class="btn secondary" href="index.html#/done/${o.id}" target="_blank" rel="noopener">Mostrar QR Code Pix</a>` : ''}`
          }
        </div>
      </details>`
      )
      .join('')}`;

  view.onclick = async (e) => {
    const pay = e.target.closest('[data-pay],[data-unpay]');
    if (!pay) return;
    const id = Number(pay.dataset.pay ?? pay.dataset.unpay);
    const open = [...view.querySelectorAll('details[open]')].map((d) => d.querySelector('.name').textContent);
    await db.setOrderPaid(id, pay.dataset.pay !== undefined);
    if ('BroadcastChannel' in window) new BroadcastChannel('pjb').postMessage('paid'); // avisa a loja aberta
    toast(pay.dataset.pay !== undefined ? 'Pagamento confirmado' : 'Pagamento desfeito');
    await viewSales();
    view.querySelectorAll('details').forEach((d) => {
      if (open.includes(d.querySelector('.name').textContent)) d.open = true;
    });
  };
}

/* --------------------------------- Roteador --------------------------------- */

async function render() {
  if (!isAuthed()) return viewLogin();
  const [name, arg] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  view.onclick = null;
  try {
    if (name === 'products' && arg) return await viewProductForm(arg);
    if (name === 'suppliers' && arg) return await viewSupplierForm(arg);
    if (name === 'categories' && arg) return await viewCategoryForm(arg);
    if (name === 'movements' && arg) return await viewMovementForm();
    if (name === 'suppliers') return await viewSuppliers();
    if (name === 'categories') return await viewCategories();
    if (name === 'movements') return await viewMovements();
    if (name === 'sales') return await viewSales();
    return await viewProducts();
  } catch (err) {
    console.error(err);
    view.innerHTML = empty('Algo deu errado', err.message);
  }
}

backBtn.addEventListener('click', () => history.back());
logoutBtn.addEventListener('click', () => {
  sessionStorage.removeItem(SESSION_KEY);
  render();
});
window.addEventListener('hashchange', render);
watchConnection($('#net'));
render();
registerOffline();
