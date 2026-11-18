# Rifa do intercâmbio: como colocar no ar

Pastas:
- `site/`: a página (HTML, CSS e JS, sem build). Vai para o Cloudflare Pages.
- `apps-script/Code.gs`: a API que lê e grava na planilha "Rifa Intercâmbio Salzburg".

Abrindo `site/index.html` sem configurar nada, a página roda em modo demonstração, com números falsos que mudam sozinhos.

## 1. API na planilha (Apps Script)

1. Na planilha, abra Extensões > Apps Script, apague o código antigo e cole `Code.gs`.
2. Execute a função `setup` uma vez e autorize as permissões.
3. Clique em Implantar > Nova implantação > tipo "App da Web".
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
4. Copie o link que termina em `/exec`:
   - cole em `site/app.js`, no campo `API_URL`;
   - cole também na célula B18 do Painel, para guardar.

Sempre que mudar o código do Apps Script, vá em Implantar > Gerenciar implantações > editar (lápis) > Versão: Nova versão. Assim o link continua o mesmo.

## 2. Proteção contra robôs (Turnstile, gratuito)

1. No painel do Cloudflare, abra Turnstile > Add widget.
   - Hostnames: `SEU-PROJETO.pages.dev` e `localhost`.
   - Mode: Managed.
2. Coloque a **Site Key** em `site/app.js`, no campo `TURNSTILE_SITEKEY`.
3. No Apps Script, abra Configurações do projeto (engrenagem) > Propriedades do script e crie duas propriedades:
   - `TURNSTILE_SECRET` = a Secret Key do widget (nunca coloque essa chave no site);
   - `HOSTS_PERMITIDOS` = `SEU-PROJETO.pages.dev`.

## 3. Publicar no Cloudflare Pages

1. No painel, abra Workers & Pages > Create > Pages > Upload assets.
2. Dê um nome ao projeto, por exemplo `rifa-julia`. Ele vira `rifa-julia.pages.dev`.
3. Arraste a pasta `site/` e clique em Deploy.

Não precisa cadastrar cartão. Não compre domínio e não ative Workers nem Functions: o site é só arquivo estático, que é gratuito.

## 4. Testar antes de divulgar

1. Reserve 1 número pelo site e confira se ele aparece nas abas Vendas e Números.
2. Pague o Pix de teste e confira se o valor e o ID da reserva aparecem no app do banco.
3. Marque **Pago** na aba Vendas e confira se o número fica vendido no site em até 30 segundos.
4. Use o menu Rifa > Cancelar reserva para liberar o número de teste.
