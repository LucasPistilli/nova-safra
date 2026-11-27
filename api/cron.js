/* Nova Safra — envio diário dos avisos de contas fixas.
   A Vercel chama esta rota uma vez por dia (vercel.json) com o CRON_SECRET.
   Para cada inscrição: avisa as contas que vencem hoje e amanhã, no fuso da pessoa. */
const webpush = require('web-push');
const { list, get, del } = require('@vercel/blob');

function hojeNoFuso(tz, extraDias) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const v = t => +p.find(x => x.type === t).value;
  const d = new Date(Date.UTC(v('year'), v('month') - 1, v('day') + (extraDias || 0)));
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth(), dia: d.getUTCDate(), iso: d.toISOString().slice(0, 10) };
}
const ultimoDia = (ano, mes) => new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
const venceEm = (conta, d) => Math.min(conta.dia, ultimoDia(d.ano, d.mes)) === d.dia;

function mensagem(contas, tz) {
  const hoje = hojeNoFuso(tz, 0), amanha = hojeNoFuso(tz, 1);
  const h = contas.filter(c => venceEm(c, hoje)), a = contas.filter(c => venceEm(c, amanha));
  if (!h.length && !a.length) return null;
  const nomes = l => l.map(c => c.titulo).join(', ');
  const title = h.length === 1 ? h[0].titulo + ' vence hoje'
    : h.length > 1 ? h.length + ' contas vencem hoje'
    : a.length === 1 ? 'Amanhã vence: ' + a[0].titulo : a.length + ' contas vencem amanhã';
  const linhas = [];
  if (h.length > 1) linhas.push('Hoje: ' + nomes(h) + '.');
  if (h.some(c => c.modo === 'perguntar')) linhas.push('Abra o app e diga quanto deu.');
  else if (h.some(c => c.modo === 'auto')) linhas.push('Já entra sozinha no app.');
  if (h.length && a.length) linhas.push('Amanhã: ' + nomes(a) + '.');
  if (!h.length && a.length > 1) linhas.push(nomes(a) + '.');
  if (!h.length) linhas.push('Separe o dinheiro hoje.');
  return { title, body: linhas.join(' '), tag: 'contas-' + hoje.iso };
}

module.exports = async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== 'Bearer ' + process.env.CRON_SECRET) {
    return res.status(401).json({ erro: 'não autorizado' });
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  const teste = req.query && req.query.teste === '1';
  let cursor, total = 0, enviados = 0, removidos = 0, falhas = 0;
  do {
    const r = await list({ prefix: 'subs/', cursor, limit: 1000 });
    for (const b of r.blobs) {
      total++;
      try {
        const g = await get(b.pathname, { access: 'private', useCache: false });
        if (!g) continue;
        const reg = JSON.parse(await new Response(g.stream).text());
        const msg = teste ? { title: 'Teste do Nova Safra', body: 'Se você está vendo isto, os avisos estão funcionando.', tag: 'teste' } : mensagem(reg.contas || [], reg.tz || 'America/Sao_Paulo');
        if (!msg) continue;
        await webpush.sendNotification(reg.subscription, JSON.stringify(msg), { TTL: 6 * 3600 });
        enviados++;
      } catch (e) {
        // inscrição que o celular cancelou: apaga
        if (e && (e.statusCode === 404 || e.statusCode === 410)) { await del(b.pathname).catch(() => {}); removidos++; }
        else falhas++;
      }
    }
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return res.status(200).json({ total, enviados, removidos, falhas });
};

module.exports.mensagem = mensagem;
