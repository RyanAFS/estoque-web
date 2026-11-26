# Papelaria João Branco — loja + admin de estoque (HTML + CSS + JavaScript)

📍 **Loja física: Rua Suíça, 31** (aparece na faixa amarela e no rodapé da loja, e na confirmação do pedido).

Dois lados no mesmo app, usando o mesmo banco local:

- **Loja** (`index.html`): clientes (pagam com Pix na hora ou na retirada) veem os produtos separados por categoria, buscam, montam o carrinho e fazem o pedido. Cada compra **baixa o estoque** e vira uma saída em Movimentações.
- **Admin** (`admin.html`): cadastro de produtos (com **foto**), categorias e fornecedores, entradas/saídas, alerta de estoque baixo e lista de vendas. PIN padrão: **1234**.

É um **PWA**: instala na tela inicial do celular, abre sem internet e guarda tudo no **IndexedDB** do aparelho.

> PHP não é necessário: o Apache do XAMPP só entrega os arquivos.
> **Limite importante:** os dados ficam no navegador de cada aparelho. A loja e o admin só enxergam os mesmos produtos quando abertos **no mesmo navegador/aparelho**. Para clientes em outros aparelhos verem o estoque, seria preciso um servidor (PHP + MySQL) — próximo passo possível.
> O PIN só esconde a tela; sem servidor, não é segurança de verdade.

## Rodar no XAMPP

1. Copie a pasta `estoque-web` para `C:\xampp\htdocs\` (Linux: `/opt/lampp/htdocs/`).
2. No XAMPP Control Panel, inicie o **Apache**.
3. Loja: `http://localhost/estoque-web/` · Admin: `http://localhost/estoque-web/admin.html`

Primeira vez: no Admin → Produtos → **Carregar produtos de exemplo** (28 itens em 6 categorias e 2 fornecedores, já com imagem) ou cadastre os seus.

## Pagamento com Pix

Na loja, ao escolher **Pix** no checkout e confirmar, aparece na hora o **QR Code** e o **Pix copia e cola** com o valor do pedido. O dinheiro cai direto na chave Pix da loja (CPF `545.426.168-86`), sem intermediário. O código é montado no próprio aparelho (padrão BR Code do Banco Central), então a tela funciona até sem internet; quem paga precisa de internet no app do banco.

- **Confirmar o pagamento:** o app não consegue saber sozinho que o Pix entrou (isso exigiria um banco/PSP com API). Confira no app do seu banco e, no Admin → Vendas, abra o pedido e toque em **Confirmar pagamento recebido**. A tela do cliente passa a mostrar "Pagamento confirmado". Em Vendas há os totais **Recebido** e **A receber**, e o botão **Mostrar QR Code Pix** para exibir o QR de um pedido no balcão.
- **Trocar a chave/nome/cidade:** edite `PIX_CONFIG` em `js/pix.js` (e `CACHE_VERSION` em `sw.js`).
- O QR identifica o pedido (`PJB` + número) no campo de identificação, mas bancos nem sempre devolvem esse dado: confira também o valor e o horário.
- A chave aparece mascarada na tela, mas o código copia e cola contém a chave inteira (é assim que o Pix funciona).

## Imagens dos produtos

- **Foto de um produto:** ao criar/editar, use **Escolher ou tirar foto** (no celular abre a câmera/galeria). A foto é reduzida para no máximo 640 px e guardada no aparelho; **Remover imagem** volta ao ícone da categoria.
- Os produtos de exemplo usam desenhos em `img/demo/` (não são fotos reais). Para fotos reais, edite cada produto e envie a foto.
- Use fotos suas, do seu fornecedor ou de bancos com licença livre.

## Usar no celular

Celular na mesma Wi-Fi do computador: abra `http://IP-DO-PC/estoque-web/` (use `ipconfig` para achar o IP; libere o Apache no firewall se pedir).

**Offline no celular:** o navegador só deixa o app abrir sem rede (service worker) em `https` ou `localhost`. Por `http://IP` ele funciona e guarda os dados, mas para abrir offline use:

- **Chrome Android:** `chrome://flags/#unsafely-treat-insecure-origin-as-secure` → ativar → escrever `http://IP-DO-PC` → reiniciar o Chrome. Abra o app uma vez com Wi-Fi e use ⋮ → *Instalar app*.
- **Pelo computador:** `http://localhost/estoque-web/` (F12 → modo celular; Network → *Offline*).
- **HTTPS no XAMPP:** `https://localhost/estoque-web/`.

## Rodar com Docker

```bash
docker compose up --build
```
Loja em `http://localhost:8080`, admin em `http://localhost:8080/admin.html`.

## Testes

```bash
node --test test/*.test.js      # regras de validação (Node 20+)
```

## Estrutura

```
index.html  css/store.css  js/store.js     loja (catálogo, busca, carrinho, pedido)
admin.html  css/style.css  js/admin.js     admin (CRUDs, movimentações, vendas)
img/demo/         ilustrações dos produtos de exemplo
js/db.js          banco IndexedDB (produtos, categorias, fornecedores, movimentações, pedidos)
js/pix.js  js/qr.js   Pix (BR Code) e gerador de QR Code
js/validation.js  validações        js/ui.js  utilidades comuns
sw.js             service worker (cache offline)
manifest.webmanifest  .htaccess  Dockerfile  docker-compose.yml
```

Ao mudar qualquer arquivo, troque `CACHE_VERSION` em `sw.js` para o celular baixar a versão nova.

## Roteiro de demonstração

1. Admin → entrar com o PIN → Produtos → carregar exemplos (ou cadastrar produto escolhendo categoria e foto).
2. Loja: ver as seções por categoria; buscar "lapis" (acha "Lápis"), "cadernos"; filtrar pelos botões de categoria.
3. Adicionar itens ao carrinho (limitado ao estoque; item zerado aparece "Esgotado") → Confirmar pedido.
4. Admin → Vendas (pedido), Movimentações (saída "Venda #…") e Produtos (estoque menor, alerta de baixo).
5. Fechar tudo, ativar modo avião, reabrir loja e admin: dados continuam; compra também funciona offline.
6. Pix: na loja, pedido com Pix → QR Code/copia e cola; no Admin → Vendas → Confirmar pagamento recebido.
7. Validações: pedido sem nome/pagamento, telefone inválido, produto sem categoria, categoria repetida, saída maior que o saldo.
