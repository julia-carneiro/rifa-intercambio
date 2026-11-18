# Rifa do intercâmbio (Salzburg)

Rifa online para arrecadar dinheiro para o intercâmbio da Júlia na Universidade de Salzburg (Áustria, semestre de verão 2027). Ela vende sozinha, sem vendedores.

## Preferências da Júlia

- É engenheira de computação (fullstack e jogos). Respostas diretas, código pragmático, poucos comentários.
- Commits sem nenhuma linha "Co-Authored-By" ou atribuição a IA.
- Tudo em português do Brasil.
- Não pode haver cobrança de nenhum serviço: só plano gratuito, sem cartão e sem domínio pago por enquanto.

## Regras da rifa

- 500 números (000–499), R$ 10 cada, sem desconto nem combo (Painel B6 = 0). Prêmio: R$ 500 no Pix.
- Sorteio em 20/01/2027 pela Loteria Federal: 3 últimos dígitos do 1º prêmio. Se passar de 499, subtrai 500. Se o número não foi vendido, vale o 2º prêmio, e assim por diante.
- A reserva vale 24h. Sem Pix nesse prazo, os números são liberados sozinhos.
- O pagamento é Pix direto para a conta dela, sem gateway (há risco de bloqueio de conta em gateways por causa de rifa). A confirmação é manual: ela marca "Pago" na planilha.

## Arquitetura

```
site/ (estático, Cloudflare Pages)  --GET status / POST reservar-->  Apps Script Web App  -->  Google Sheets
```

- `site/index.html`, `styles.css`, `app.js`: página mobile-first, JS puro e sem build.
  - `app.js` tem `CONFIG.API_URL` (link `/exec` do Web App) e `CONFIG.TURNSTILE_SITEKEY`.
  - Com `API_URL` vazio, roda em modo demonstração, com dados falsos e outros compradores simulados.
  - A grade é dividida em faixas de 100 números, com filtro "só disponíveis", busca e "Surpresinha".
  - A barra fixa mostra o carrinho. O checkout pede nome e WhatsApp e mostra o Pix (QR Code e copia e cola com valor), um botão de comprovante via wa.me e a seção "Meus números".
  - Faz polling do status a cada 20s e quando a aba volta ao foco (timeout de 15s; até carregar, tenta de novo em 3/6/12/20s e bloqueia cliques com aviso). Números do carrinho que forem comprados por outra pessoa saem com aviso.
- `site/pix.js`: gera o BR Code estático com valor (EMV + CRC16-CCITT). Usa o ID da reserva como txid. Testado contra o exemplo do manual do BCB.
- `site/vendor/qrcode.js`: QR Code de Kazuhiko Arase (MIT), empacotado para o navegador.
- `apps-script/Code.gs`: a API.
  - `doGet?action=status`: devolve a config e uma string com 500 caracteres L/R/P, sem dados pessoais. O status vem dos dados das duas abas (Números!E com o Pago da venda, e a lista de números de toda venda ativa em Vendas; `statusNumeros_`), não do texto da coluna B. Qualquer edição em Vendas ou Números limpa o cache. Cache de 30s com chave de versão (`limparCache_` troca a versão; leitura lenta não grava dado velho).
  - `doGet?action=meus&zap=`: devolve as reservas daquele WhatsApp.
  - `doPost` com `action=reservar`: o body é JSON enviado como `text/plain`, para evitar o preflight de CORS.
  - **Concorrência:** a reserva roda dentro do `LockService`. Ela confere se todos os números estão livres; se algum não estiver, a reserva inteira é recusada e a resposta traz `conflito: [...]`.
  - **Proteção:** Turnstile validado no servidor (secret em Script Properties `TURNSTILE_SECRET`, hostname em `HOSTS_PERMITIDOS`), campo oculto contra bots, até 50 números por reserva, até 3 reservas abertas por WhatsApp e freio de 150 reservas a cada 10 minutos no site. Nome só aceita letras, espaço, apóstrofo, ponto e hífen (contra injeção de fórmula na planilha).
  - **Acionadores** (criados por `setup()`):
    - `aoEditar` (onEdit instalável): só limpa o cache quando ela mexe no Pago (o Status já muda pela fórmula).
    - `liberarExpirados`, a cada 15 minutos.
  - IDs: `proximoId_` = maior `R####` existente + 1 (não depende do número da linha). `gravarVenda_` é a gravação única (site e venda manual), sempre dentro do lock.
  - `aoEditar`: marcar Pago numa venda EXPIRADA chama `reativarSePago_` (devolve os números se ainda livres; senão anota na Obs). Editar a coluna B de Números reinstala a fórmula.
  - A aba Vendas é a fonte da verdade e o script nunca escreve na aba Números. Números!C:F são fórmulas (uma por linha, em C, com ARRAY_CONSTRAIN/FILTER/REGEXMATCH) que acham a primeira venda ativa (status OK ou vazio) que lista o número; instaladas por `setup()` (`instalarFormulasNumeros_`). Editar C:F reinstala. Editar a aba Vendas chama `completarVendasManuais_` (linha sem ID ganha ID, data, status, checkbox, qtd e valor; número repetido em duas vendas ativas gera aviso na Obs).
  - **Menu Rifa:** registrar venda manual, cancelar reserva e liberar vencidas/sincronizar abas.
  - Limitação: edição manual em Números!C:F no mesmo instante de uma reserva pode ser sobrescrita.

## Planilha "Rifa Intercâmbio Salzburg"

ID: `1CqaLWqCBuR9bqShH9lJ_cfBIsAy_-4cZ2DnaVnSCyaI` (Drive de juliacgsouza@gmail.com). O locale é pt_BR: fórmulas digitadas na planilha usam `;`. Fórmulas gravadas por API ou `setFormula` também precisam de `;` (com `,` dá "Formula parse error").

- **Painel:** a configuração em B5:B15 é o que o site lê.
  - B5 preço, B6 quantidade do combo, B7 preço do combo, B8 prêmio, B9 total.
  - B10 chave Pix, B11 nome no Pix, B12 cidade no Pix, B13 WhatsApp, B14 data do sorteio, B15 horas de reserva.
  - B18 guarda o link da API.
  - B19 em diante são fórmulas de resultado.
- **Números:** A Número (texto 000–499) | B Status (ARRAYFORMULA em B2: sem venda = Livre, senão olha o Pago da venda) | C:F Comprador, WhatsApp, Venda (ID ou "linha N"), Data — fórmulas que leem a aba Vendas. Nada nesta aba é escrito pelo script.
- **Vendas:** A ID (R0001…) | B Data | C Comprador | D WhatsApp | E Números | F Qtd | G Valor (número gravado pelo script) | H Status (OK/CONFLITO/EXPIRADA/CANCELADA) | I Pago (checkbox) | J Obs.
- Existe também uma apresentação antiga, "Rifa Intercâmbio - Imagem", no Drive. Ela não é mais usada.

## Estado atual

No ar em https://julianaaustria.pages.dev (Cloudflare Pages, projeto `julianaaustria`, deploy: `npx wrangler pages deploy ./site --project-name=julianaaustria --branch=main`). Turnstile widget `julianaaustria` aceita `julianaaustria.pages.dev` e `localhost`. Planilha zerada em 18/11/2026 para o lançamento.

Peças de divulgação em `divulgacao/`: os modelos `og.html` (prévia de link → `site/og.png`, 1200×630) e `story.html` (→ `story-instagram.png`, 1080×1920) usam `foto.jpg` da mesma pasta. O comando de render está no comentário do topo de cada HTML (Chrome headless).

Pendente:
1. Colar o `Code.gs` atual no Apps Script, preencher as Script Properties (`TURNSTILE_SECRET`, `HOSTS_PERMITIDOS=julianaaustria.pages.dev`, `NOTIFICAR_EMAIL` opcional), rodar `setup()` e publicar nova versão da implantação.
2. Teste de ponta a ponta no endereço publicado (reservar, pagar, marcar Pago, cancelar).
3. Confirmar nome/cidade do Pix e o prazo de pagamento do prêmio ("em até 2 dias").
