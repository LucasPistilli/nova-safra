/* Nova Safra — inscrição para avisos (Web Push)
   GET    → chave pública para o celular se inscrever
   POST   → salva/atualiza a inscrição e as contas fixas (só nome e dia)
   DELETE → apaga a inscrição
   Nada de valores ou gastos chega aqui. */
const crypto = require('crypto');
const { put, del } = require('@vercel/blob');
const webpush = require('web-push');

const SERVICOS = [/\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
const MODOS = ['auto', 'perguntar', 'lembrar'];

const chave = endpoint => 'subs/' + crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 40) + '.json';

function lerCorpo(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch (e) { return {}; }
}

function endpointValido(ep) {
  try {
    const u = new URL(ep);
    return u.protocol === 'https:' && ep.length < 1000 && SERVICOS.some(r => r.test(u.hostname));
  } catch (e) { return false; }
}

function fusoValido(tz) {
  try { new Intl.DateTimeFormat('pt-BR', { timeZone: tz }); return true; } catch (e) { return false; }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    return res.status(200).json({ publicKey: process.env.VAPID_PUBLIC_KEY || null });
  }

  const body = lerCorpo(req);

  if (req.method === 'DELETE') {
    const ep = body.endpoint;
    if (!ep || !endpointValido(ep)) return res.status(400).json({ erro: 'inscrição inválida' });
    try { await del(chave(ep)); } catch (e) { /* já não existia */ }
    return res.status(200).json({ ok: true });
  }

  if (req.method !== 'POST') return res.status(405).json({ erro: 'método não permitido' });

  const sub = body.subscription || {};
  const keys = sub.keys || {};
  if (!endpointValido(sub.endpoint) || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string' || keys.p256dh.length > 200 || keys.auth.length > 100) {
    return res.status(400).json({ erro: 'inscrição inválida' });
  }
  const contas = (Array.isArray(body.contas) ? body.contas : []).slice(0, 40)
    .map(c => ({ titulo: String(c.titulo || '').slice(0, 50).trim(), dia: parseInt(c.dia, 10), modo: MODOS.includes(c.modo) ? c.modo : 'lembrar' }))
    .filter(c => c.titulo && c.dia >= 1 && c.dia <= 31);
  const tz = typeof body.tz === 'string' && fusoValido(body.tz) ? body.tz : 'America/Sao_Paulo';

  const registro = { subscription: { endpoint: sub.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } }, contas, tz, atualizado: new Date().toISOString() };
  await put(chave(sub.endpoint), JSON.stringify(registro), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });

  // primeira inscrição: manda um aviso de teste para a pessoa ver que funcionou
  if (body.boasVindas && process.env.VAPID_PRIVATE_KEY) {
    try {
      webpush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
      await webpush.sendNotification(registro.subscription, JSON.stringify({
        title: 'Avisos do Nova Safra ativados',
        body: contas.length ? 'Vamos te avisar na véspera e no dia de cada conta fixa.' : 'Cadastre suas contas fixas para receber os avisos de vencimento.',
        tag: 'boas-vindas',
      }), { TTL: 3600 });
    } catch (e) { /* o aviso de teste é só cortesia */ }
  }

  return res.status(200).json({ ok: true, contas: contas.length });
};
