# Nova Safra

Planejamento financeiro para quem trabalha por safra: salário com INSS e IR de 2026, escala (6x1, 5x2, 12x36), cartão alimentação, despesas, contas fixas automáticas, cartão de crédito com fatura e parcelas, reserva para a entressafra e metas.

## Como funciona

- Site estático (`index.html` + `assets/`), sem build. Funciona offline depois da primeira visita (`sw.js`) e pode ser instalado na tela inicial (`manifest.webmanifest`).
- **Os dados de cada pessoa ficam só no celular dela** (localStorage). A cópia de segurança é feita em “Meus dados”.
- Avisos de contas fixas com o app fechado usam Web Push:
  - `api/push.js` guarda a inscrição do celular com **só o nome, o dia e o tipo** de cada conta fixa (Vercel Blob, privado).
  - `api/cron.js` roda todo dia às 8h de Brasília (`vercel.json`) e avisa as contas que vencem hoje e amanhã.

## Variáveis de ambiente (Vercel)

| Nome | Para quê |
|---|---|
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Chaves dos avisos (gere com `npx web-push generate-vapid-keys`) |
| `VAPID_SUBJECT` | Contato do remetente, ex.: `https://nova-safra.vercel.app` |
| `CRON_SECRET` | Protege a rota diária; a Vercel envia sozinha |
| `BLOB_READ_WRITE_TOKEN` | Criada ao conectar o armazenamento Blob ao projeto |

## Atualizar o app

Ao mudar qualquer arquivo do site, aumente `VERSAO` em `sw.js` para os celulares baixarem a versão nova.

Teste manual dos avisos: `curl -H "Authorization: Bearer $CRON_SECRET" "https://SEU-SITE/api/cron?teste=1"`.
