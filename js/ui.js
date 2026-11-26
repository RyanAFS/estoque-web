// Utilidades compartilhadas pela loja e pelo admin.

export const $ = (sel, root = document) => root.querySelector(sel);

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Texto sem acento e minúsculo, para busca ("lapis" encontra "Lápis").
export const normalize = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

let toastTimer;
export function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

// Confirmação própria (o confirm() do navegador pode ser bloqueado). Retorna Promise<boolean>.
export function confirmBox(message, okLabel = 'Excluir') {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'confirm';
    dlg.innerHTML = `
      <p>${esc(message)}</p>
      <div class="confirm-actions">
        <button type="button" class="btn secondary" data-r="no">Cancelar</button>
        <button type="button" class="btn danger" data-r="yes">${esc(okLabel)}</button>
      </div>`;
    const finish = (r) => {
      dlg.close();
      dlg.remove();
      resolve(r);
    };
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (b) finish(b.dataset.r === 'yes');
    });
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      finish(false);
    });
    document.body.appendChild(dlg);
    dlg.showModal();
  });
}

// Lê uma imagem escolhida/fotografada e reduz (máx. 640 px, JPEG) para caber bem no banco local.
// Retorna uma data URL. Lança Error com mensagem em português se o arquivo não servir.
export async function imageFileToDataUrl(file, max = 640, quality = 0.82) {
  if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem (JPG, PNG, WebP...).');
  if (file.size > 10 * 1024 * 1024) throw new Error('Imagem muito grande. O máximo é 10 MB.');
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error('Não consegui abrir essa imagem. Tente JPG ou PNG.');
  }
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // PNG transparente vira fundo branco
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return canvas.toDataURL('image/jpeg', quality);
}

export function watchConnection(el) {
  const update = () => el.classList.toggle('off', !navigator.onLine);
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  update();
}

export function registerOffline() {
  if ('serviceWorker' in navigator) {
    // Só funciona em contexto seguro (https ou http://localhost). Ver README.
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker não registrado:', e));
  }
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
}
