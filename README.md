# Rumo.

**Qual é o Rumo?**

Roteiro de viagem: uma linha do tempo por dia, com o próximo evento em destaque, passagens e reservas em cada evento, forma de pagamento, parcelas e quanto foi gasto. O roteiro é compartilhado com quem viaja junto, e os valores ficam privados pra cada pessoa.

Next.js 15 · TypeScript · Tailwind 4 · react-icons (Lucide) · PWA (funciona offline) · Upstash Redis (sincronização)

## Funcionalidades

- **Viagens**: lista com a viagem em andamento ou a próxima em destaque, as futuras e as passadas. Durante uma viagem, o app abre direto nela
- **Agora**: acompanha a data e a hora e destaca o próximo evento com contagem regressiva
- **Concluir**: por check ou sozinho quando o horário passa. Eventos sem horário seguem a ordem em que foram lançados e são concluídos na mão
- **Títulos e tags**: Ônibus, Voo e Uber têm **De** e **Para** (opcional), mostrados como pílula (`Jaraguá → Curitiba`). Hospedagem tem Airbnb, Hotel, Pousada ou Outro (ex.: "Casa da mãe"). Todo título pode ganhar um nome próprio
- **"Outro" vira texto**: no tipo de evento, na hospedagem e na forma de pagamento
- **Valores**: valor ou valor × quantidade (ex.: 4 × R$ 65), estimado ou real, forma de pagamento (Pix, crédito com cartão e parcelas, débito, dinheiro, outro) e mês da fatura
- **Gastos extras**: o que não entra na linha do tempo (pet sitter, seguro...)
- **Listas**: total da viagem por categoria, por forma de pagamento, por mês (com as parcelas nas faturas seguintes) e listas filtradas por tipo
- **Abertura**: "Rumo." e "Qual é o Rumo?" enquanto o app carrega
- **Backup**: copiar e importar tudo em JSON

## Estrutura

```
app/
  page.tsx            → monta o app
  layout.tsx          → metadados, ícones, viewport
  manifest.ts         → instalação na tela de início
  globals.css         → visual (vidro escuro, âmbar e vinho)
  api/sync/route.ts   → salva/lê viagens e documentos pessoais no Upstash
components/
  Rumo.tsx            → estado, navegação, sincronização, ações
  views.tsx           → telas Viagens, Agora, Roteiro e Listas
  sheets.tsx          → detalhe, formulários (evento, valor, gasto extra), viagem, configurações
  ui.tsx              → peças visuais (folha, pílula, valor, status, abertura)
lib/
  types.ts            → tipos (viagem, evento, valor, gasto extra)
  logic.ts            → regras (linha do tempo, títulos, viagens, pagamento, parcelas)
  merge.ts            → juntar dados de dois aparelhos + validação + códigos
  store.ts            → salvar no aparelho (localStorage)
  sync.ts             → conversa com a API
  icons.ts            → ícones de tipos e formas de pagamento (react-icons/lu)
public/
  sw.js               → offline
  icon-*.png, apple-touch-icon.png
css.d.ts              → tipo pra importar .css (evita erro no VS Code)
```

## Rodar no computador

```bash
npm install
npm run dev
```

Abra http://localhost:3000. Sem banco configurado, o app funciona normalmente e salva tudo no navegador. Só a sincronização fica desligada.

## Publicar no Vercel

1. **GitHub:** crie um repositório e suba esta pasta.
2. **Vercel:** *Add New → Project*, importe o repositório e clique em *Deploy*. Nada a configurar.
3. **Banco (grátis):** no projeto, *Storage → Create Database → Upstash for Redis* (plano Free), conectado ao projeto. Ele cria sozinho `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
4. **Redeploy:** *Deployments → ⋯ → Redeploy*.

## Compartilhar

Cada pessoa usa o app no próprio aparelho, com os próprios dados. Pra juntar, existem duas coisas:

| | Onde fica | O que leva | Com quem |
|---|---|---|---|
| **Chave pessoal** | engrenagem da tela de viagens → Seus aparelhos | todas as suas viagens, valores, pagamentos e gastos extras | só os seus aparelhos (funciona como senha) |
| **Convite** | ☰ dentro da viagem → Configurações | o roteiro daquela viagem | quem viaja junto |

- **Seus aparelhos**: crie a chave no celular e digite a mesma chave no tablet ou no computador. Tudo aparece lá, e as viagens novas também.
- **Viajar junto**: crie o convite da viagem e mande pra pessoa. Ela toca em **Entrar com convite** na tela de viagens. Os valores de cada um continuam privados.
- Cada viagem tem o próprio convite, então dá pra compartilhar uma e deixar outra só sua.
- Excluir uma viagem apaga dos seus aparelhos (ou só deste, se você não usa chave pessoal). Quem entrou com o convite continua com ela.
- Os códigos têm 8 letras e números (`ABCD-EF23`). O hífen entra sozinho enquanto você digita.

### Como a sincronização decide

- Sincroniza ao abrir o app, ao voltar pra ele, 1,5 s depois de cada mudança e a cada 30 s com o app aberto.
- Sem internet, tudo fica salvo no aparelho e sobe quando a conexão voltar.
- Cada evento é resolvido separadamente: se duas pessoas mexerem no mesmo evento, vale a alteração mais recente.
- Quem tiver um convite vê e altera o roteiro da viagem. Quem tiver a sua chave vê e altera tudo: trate como uma senha.

## Atualizar

### Mudar as opções do app

Pra adicionar ou mudar um tipo de evento (ex.: "Trem"), uma hospedagem ou uma forma de pagamento:

- a lista fica em `lib/logic.ts`
- o ícone de cada um fica em `lib/icons.ts`

### Quando o app instalado não atualiza

O Rumo funciona offline porque o celular guarda uma cópia do app. Quem cuida dessa cópia é o `public/sw.js`, e o nome dela é a versão na linha 3 (`rumo-v1`).

Na maioria das vezes não precisa fazer nada:

- **Telas, visual e código**: com internet, o app sempre busca a versão nova. Basta publicar.
- **Ícones e manifest**: o celular usa a cópia guardada e não busca de novo. Quem já instalou continua vendo o antigo.

Se trocar o ícone, ou se alguém continuar vendo uma versão velha, aumente o número da versão em `public/sw.js` (`rumo-v1` → `rumo-v2`, depois `rumo-v3`...) e publique. O celular apaga a cópia antiga e baixa tudo de novo na próxima vez que abrir o app com internet.

## Próximos passos

- Anexar PDF/print das passagens (Vercel Blob)
- Exportar eventos para o calendário (.ics)
