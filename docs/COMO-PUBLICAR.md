# Como colocar o site no ar (para o Clóvis)

Tudo é gratuito: o site fica no GitHub Pages e o painel grava direto no repositório.
Os passos abaixo são feitos uma vez só.

## 1. Conta e repositório
1. Crie a conta GitHub do Marcelo com o e-mail profissional (ex.: usuário `marcelocorretor`).
2. Crie um repositório **público** chamado **`<usuario>.github.io`** (ex.: `marcelocorretor.github.io`).
   Com esse nome, o site responde na raiz, igual vai ficar no domínio.
   O GitHub Pages gratuito exige repositório público, e Actions em repositório público não têm limite de minutos.
3. Envie esta pasta `site/` para o repositório (branch `main`):
   ```bash
   cd site
   git init -b main
   git add .
   git commit -m "Site do corretor"
   git remote add origin https://github.com/<usuario>/<usuario>.github.io.git
   git push -u origin main
   ```
4. No repositório: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
5. Em **Actions**, a execução "Publicar site" roda sozinha (1–2 min). Depois disso, o site abre em `https://<usuario>.github.io`.

## 2. Chave de acesso do painel (token)
Em **Settings (do perfil) → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**:
- **Repository access:** *Only select repositories* → o repositório do site.
- **Permissions → Repository permissions:**
  - **Contents:** Read and write
  - **Actions:** Read-only (para o painel mostrar "Publicado ✓")
  - (Metadata: Read-only entra sozinho)
- **Expiration:** o maior prazo oferecido. **Anote a data na agenda**: quando vencer, o painel avisa "A chave de acesso expirou", e é só gerar outra e colar de novo.

A chave só mexe neste repositório. Se o celular for perdido, apague a chave no GitHub, e ela deixa de funcionar na hora.

## 3. Primeiro acesso no celular dele
1. Abra `https://<site>/admin/` no celular (há também o link "Área do corretor" no rodapé).
2. Cole a chave, crie um PIN de 4 a 8 números e toque em **Entrar**.
3. No menu do navegador, toque em **Adicionar à tela inicial**. Vira um ícone "Meus imóveis".
4. Em **Meus dados e textos do site**, preencha nome, CRECI, WhatsApp (com 55 e DDD), e-mail, cidade, redes, textos e fotos.
5. Apague os 4 imóveis de exemplo (cada um: abrir → Excluir).

## 4. Domínio próprio
1. No repositório: **Settings → Pages → Custom domain** → digite o domínio (ex.: `marcelocorretor.com.br`) → Save.
2. No painel DNS do domínio, **sem mexer nos registros MX, SPF (TXT) e DKIM do e-mail**:
   | Tipo | Nome | Valor |
   |---|---|---|
   | A | @ | 185.199.108.153 |
   | A | @ | 185.199.109.153 |
   | A | @ | 185.199.110.153 |
   | A | @ | 185.199.111.153 |
   | AAAA | @ | 2606:50c0:8000::153 |
   | AAAA | @ | 2606:50c0:8001::153 |
   | AAAA | @ | 2606:50c0:8002::153 |
   | AAAA | @ | 2606:50c0:8003::153 |
   | CNAME | www | `<usuario>.github.io` |

   Apague antes os registros A/AAAA/CNAME antigos de `@` e `www` que apontem para outro lugar (ex.: página de "domínio estacionado").
3. Espere o DNS propagar (de minutos a algumas horas) e marque **Enforce HTTPS**.
4. Recomendado: em **Settings (do perfil) → Pages → Verified domains**, verifique o domínio. Isso impede que outra pessoa use o domínio em outro repositório.
5. Rode de novo a Action "Publicar site" (Actions → Publicar site → Run workflow) para os links de prévia usarem o domínio.

## Como funciona por dentro
- `src/content/imoveis/*.json`: um arquivo por imóvel.
- `public/fotos/<id>/`: fotos (`xxx.webp` grande e `xxx-p.webp` pequena), já reduzidas no celular.
- `site.config.json`: dados e textos do corretor.
- `src/data/opcoes.json`: listas de finalidade, tipo, situação e características. Para mudar uma lista, edite aqui; o painel lê o mesmo arquivo.
- Cada "Salvar" no painel vira um commit, e a Action `.github/workflows/publicar.yml` gera o site de novo.
- Se uma publicação falhar (faixa vermelha no painel), veja o erro em **Actions**.

## Rodar no computador
```bash
npm install
npm run dev        # http://localhost:4321
npm run build && npm run preview
```
Para testar o painel localmente, ponha `"repositorio": "usuario/repo"` em `site.config.json` (no GitHub isso vem sozinho).
