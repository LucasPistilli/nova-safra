/* Nova Safra — app
   Dados ficam só neste aparelho (localStorage). Cálculos em assets/calc.js. */
(function () {
  'use strict';

  const C = window.Calc;
  const KEY = 'novaSafra.v1';
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  /* ============================================================
     Formatação
     ============================================================ */
  const brl = n => (n < 0 ? '− ' : '') + 'R$ ' + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const brl0 = n => (n < 0 ? '− ' : '') + 'R$ ' + Math.round(Math.abs(n)).toLocaleString('pt-BR');
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const MES_AB = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const nomeMes = mk => MESES[+mk.slice(5, 7) - 1];
  const nomeMesAno = mk => { const n = nomeMes(mk); return n[0].toUpperCase() + n.slice(1) + ' ' + mk.slice(0, 4); };
  const dataBR = s => s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4);
  const dataCurta = s => +s.slice(8, 10) + ' ' + MES_AB[+s.slice(5, 7) - 1];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => {
    if (typeof v === 'number') return v;
    let s = String(v || '').trim().replace(/[^\d.,-]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    const n = parseFloat(s);
    return isFinite(n) ? n : NaN;
  };
  const moneyIn = n => (n == null || isNaN(n)) ? '' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const hoje = () => new Date();
  const hojeISO = () => C.iso(hoje());

  /* ============================================================
     Categorias
     ============================================================ */
  const CATS = [
    { id: 'Mercado', cor: '#0bc48a' },
    { id: 'Comida fora', cor: '#7fdcb9' },
    { id: 'Moradia', cor: '#f5b82e' },
    { id: 'Saúde', cor: '#ef5a4c' },
    { id: 'Transporte', cor: '#4aa3f0' },
    { id: 'Celular', cor: '#b9a6f0' },
    { id: 'Família', cor: '#f08bb4' },
    { id: 'Outros', cor: '#9aa8a2' },
  ];
  const corCat = c => (CATS.find(x => x.id === c) || CATS[CATS.length - 1]).cor;

  /* ============================================================
     Estado
     ============================================================ */
  function vazio() {
    return { versao: 1, perfil: null, meses: {}, despesas: [], ocorrencias: [], recebimentos: [], lembretes: [], reserva: { meses: 4, custoMes: null, movimentos: [] }, metas: [], cartoes: [], avisos: [], notificados: {} };
  }

  function perfilPadrao() {
    // primeiro acesso: tudo em branco, a pessoa preenche com os dados dela
    return {
      nome: '', dependentes: 0, empresa: '', local: '',
      inicio: '', fim: '', safrasAno: null,
      escala: '', valorHora: null, horasMes: null, horasPlantao: null, primeiroPlantao: '', diasTrabalho: null,
      tetoExtra: null, diasPagamento: [], cartaoDia: 0, refeitorioDia: 0, beneficios: [],
    };
  }

  let state = carregar();
  let ui = { view: 'painel', mesPag: null, mesDesp: null, filtro: 'todas' };

  function carregar() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        return Object.assign(vazio(), s, { reserva: Object.assign(vazio().reserva, s.reserva || {}), metas: s.metas || [], cartoes: s.cartoes || [], avisos: s.avisos || [], notificados: s.notificados || {} });
      }
    } catch (e) { /* armazenamento indisponível: segue em memória */ }
    return vazio();
  }

  function salvar() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast('Não consegui salvar neste aparelho. Baixe uma cópia em “Meus dados”.'); }
  }

  function commit(msg, undo) {
    salvar();
    render();
    sincronizarAvisos();
    if (msg) toast(msg, undo);
  }

  /* ============================================================
     Mês de referência
     ============================================================ */
  function mesAtual() {
    const p = state.perfil;
    const mk = C.mesKey(hoje());
    if (!p) return mk;
    const meses = C.mesesDaSafra(p);
    if (mk < meses[0]) return meses[0];
    if (mk > meses[meses.length - 1]) return meses[meses.length - 1];
    return mk;
  }

  function mesAnterior(mk) {
    const d = C.parse(mk + '-01'); d.setMonth(d.getMonth() - 1); return C.mesKey(d);
  }

  function mesesComDados() {
    const set = new Set(state.perfil ? C.mesesDaSafra(state.perfil) : []);
    state.despesas.forEach(d => set.add(d.data.slice(0, 7)));
    set.add(C.mesKey(hoje()));
    return Array.from(set).sort().reverse();
  }

  /* ============================================================
     Helpers de tela
     ============================================================ */
  function bind(key, text) { $$('[data-bind="' + key + '"]').forEach(el => { el.textContent = text; }); }
  function html(key, markup) { $$('[data-render="' + key + '"]').forEach(el => { el.innerHTML = markup; }); }
  function width(key, pct) { $$('[data-bind-width="' + key + '"]').forEach(el => { el.style.width = Math.max(0, Math.min(100, pct)).toFixed(1) + '%'; }); }
  function show(key, on) { $$('[data-bind="' + key + '"]').forEach(el => { el.hidden = !on; }); }

  function donut(itens, total) {
    if (!itens.length || total <= 0) {
      return '<p class="vazio">Nenhuma despesa lançada ainda. Toque em <b>Nova despesa</b> para começar.</p>';
    }
    let off = 25, segs = '';
    itens.forEach(it => {
      const pct = it.valor / total * 100;
      segs += '<circle class="donut__seg" cx="21" cy="21" r="15.9" pathLength="100" stroke="' + corCat(it.cat) + '" stroke-dasharray="' + Math.max(pct - 0.6, 0.4).toFixed(2) + ' ' + (100 - Math.max(pct - 0.6, 0.4)).toFixed(2) + '" stroke-dashoffset="' + off.toFixed(2) + '"/>';
      off -= pct;
    });
    const legenda = itens.slice(0, 5).map(it => '<li><span class="dot" style="--c:' + corCat(it.cat) + '"></span>' + esc(it.cat) + '<b>' + brl0(it.valor) + '</b></li>').join('');
    const resto = itens.slice(5).reduce((s, it) => s + it.valor, 0);
    return '<svg class="donut" viewBox="0 0 42 42" aria-hidden="true"><circle class="donut__track" cx="21" cy="21" r="15.9"/>' + segs + '</svg>' +
      '<ul class="legend">' + legenda + (resto > 0 ? '<li><span class="dot" style="--c:#cfd8d4"></span>Demais<b>' + brl0(resto) + '</b></li>' : '') + '</ul>';
  }

  /* ============================================================
     Render
     ============================================================ */
  function render() {
    const p = state.perfil;
    const temPerfil = !!p;
    document.body.classList.toggle('sem-perfil', !temPerfil);
    $('.nav__tabs').hidden = !temPerfil;
    $('.nav__user').hidden = !temPerfil;
    $('#view-setup').hidden = temPerfil;
    $$('.view:not(.view--setup)').forEach(v => { v.hidden = !temPerfil || v.id !== 'view-' + ui.view; });

    const h = hoje().getHours();
    bind('saudacao', h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite');
    if (!temPerfil) { bind('nome-curto', 'Bem-vindo'); return; }

    const primeiro = p.nome.trim().split(/\s+/)[0] || 'você';
    bind('nome-curto', 'Olá, ' + primeiro);
    bind('iniciais', (p.nome.trim().split(/\s+/).map(x => x[0]).slice(0, 2).join('') || 'NS').toUpperCase());

    renderPainel();
    renderPagamentos();
    renderSafra();
    renderDespesas();
    renderGuardar();
    renderLembretes();
  }

  /* ---------- Painel ---------- */
  function renderPainel() {
    const p = state.perfil;
    const mk = mesAtual();
    const R = C.resumoMes(state, mk);
    const hj = hoje();
    const mkHoje = C.mesKey(hj);

    // aviso de safra fora do período
    const ini = C.parse(p.inicio), fim = C.parse(p.fim);
    let banner = '';
    if (hj < ini) banner = 'Sua safra começa em ' + dataBR(p.inicio) + '. Os valores abaixo são uma prévia do primeiro mês.';
    else if (C.diasEntre(fim, hj) > 0) banner = 'Sua safra terminou em ' + dataBR(p.fim) + '. Agora é entressafra: acompanhe a reserva em “Guardar” e, quando tiver o novo contrato, atualize as datas em “Meus dados”.';
    bind('banner', banner); show('banner', !!banner);

    bind('mes-nome', nomeMes(mk));
    bind('saldo', brl(R.saldo));
    bind('saldo-nota', (R.usandoEstimativa ? 'Salário estimado' : 'Recebido') + ' + cartão alimentação − despesas' + (R.fatura > 0 ? ' − fatura do crédito' : '') + (R.usandoEstimativa ? ' · registre o pagamento quando cair' : ''));
    bind('liquido', brl(R.sal.liquido));
    bind('cartao-saldo', brl(R.saldoCartao));

    // comparação com o mês passado até o mesmo dia
    const ant = mesAnterior(mk);
    const diaLimite = mk === mkHoje ? hj.getDate() : 31;
    const ateDia = (lista, m) => lista.filter(d => d.data.slice(0, 7) === m && +d.data.slice(8, 10) <= diaLimite).reduce((s, d) => s + d.valor, 0);
    const gAgora = ateDia(state.despesas, mk), gAntes = ateDia(state.despesas, ant);
    const cardComp = $('[data-bind-class="comparativo"]');
    const ico = $('.ico', cardComp);
    if (gAntes > 0) {
      const dif = gAgora - gAntes, pct = Math.round(Math.abs(dif) / gAntes * 100);
      bind('comp-titulo', 'Comparado a ' + nomeMes(ant));
      bind('comp-texto', dif <= 0
        ? 'Você gastou ' + pct + '% menos do que no mesmo período de ' + nomeMes(ant) + '.'
        : 'Você gastou ' + pct + '% a mais do que no mesmo período de ' + nomeMes(ant) + '. Vale dar uma olhada em Despesas.');
      ico.className = 'ico ' + (dif <= 0 ? 'ico--ok' : 'ico--alerta');
      cardComp.classList.toggle('card--warn', true);
      cardComp.classList.toggle('is-ruim', dif > 0);
    } else {
      bind('comp-titulo', 'Comparação com o mês passado');
      bind('comp-texto', 'Assim que tiver despesas de dois meses, mostramos aqui se você está gastando mais ou menos.');
      ico.className = 'ico ico--ok';
      cardComp.classList.remove('is-ruim');
    }

    // quanto posso gastar por dia (dinheiro em conta; o cartão é só para comida)
    const [y, m] = mk.split('-').map(Number);
    const fimMes = new Date(y, m, 0);
    const diasRest = mk === mkHoje ? C.diasEntre(hj, fimMes) + 1 : mk > mkHoje ? C.diasNoMes(y, m - 1) : 1;
    const plano = planoDoMes(mk);
    const livre = R.saldoConta - plano.aGuardar;
    const porDia = Math.max(livre, 0) / diasRest;
    bind('por-dia', brl0(porDia));
    const pct = R.entrada > 0 ? Math.max(livre, 0) / R.entrada * 100 : 0;
    bind('guardar-nota', plano.aGuardar > 0
      ? 'Já descontamos ' + brl0(plano.aGuardar) + ' que você planeja guardar este mês (' + plano.itens.filter(i => i.aGuardar > 0).map(i => i.nome === 'reserva' ? 'reserva' : i.nome).join(', ') + ').'
      : '');
    show('guardar-nota', plano.aGuardar > 0);
    $$('[data-bind-ring="ring"]').forEach(c => c.setAttribute('stroke-dasharray', pct.toFixed(1) + ' ' + (100 - pct).toFixed(1)));

    const prox = C.proximoPagamento(p, hj);
    bind('dias-texto', prox
      ? (prox.dias === 0 ? 'Hoje é dia de pagamento' : 'Faltam ' + prox.dias + (prox.dias === 1 ? ' dia' : ' dias') + ' até o próximo pagamento (dia ' + prox.data.getDate() + ')')
      : diasRest + ' dias até o fim do mês');

    // ritmo: média dos últimos 7 dias em dinheiro
    const seteAtras = new Date(hj); seteAtras.setDate(hj.getDate() - 6);
    // só o que saiu da conta (crédito vai para a fatura; cartão alimentação é à parte)
    const ult = state.despesas.filter(d => (d.pagoCom || 'dinheiro') === 'dinheiro' && d.data >= C.iso(seteAtras) && d.data <= C.iso(hj));
    const media = ult.reduce((s, d) => s + d.valor, 0) / 7;
    let ritmo;
    if (R.saldoConta <= 0) ritmo = 'O dinheiro do mês já acabou nas contas. Segure os gastos até o próximo pagamento.';
    else if (livre <= 0) ritmo = 'Separando o que você planeja guardar, não sobra para gastar este mês. Reveja as datas das metas em Guardar.';
    else if (!ult.length) ritmo = 'Divide o que sobrou na conta pelos dias que faltam no mês.';
    else if (media <= porDia) ritmo = 'Você tem gastado em média ' + brl0(media) + '/dia essa semana — dentro do ritmo.';
    else ritmo = 'Você tem gastado em média ' + brl0(media) + '/dia essa semana — acima do que dá pra manter.';
    bind('ritmo-texto', ritmo);

    html('donut-painel', donut(C.porCategoria(R.despesas), R.gastoTotal));
    renderPendencias();
    renderCredito(mk);
  }

  /* ---------- Pagamentos ---------- */
  function renderPagamentos() {
    const p = state.perfil;
    const meses = C.mesesDaSafra(p);
    if (!ui.mesPag || !meses.includes(ui.mesPag)) ui.mesPag = mesAtual();
    const mk = ui.mesPag;
    const sel = $('[data-bind-select="mes-pagamento"]');
    sel.innerHTML = meses.slice().reverse().map(m => '<option value="' + m + '"' + (m === mk ? ' selected' : '') + '>' + nomeMesAno(m) + '</option>').join('');

    const info = state.meses[mk] || {};
    const s = C.salarioMes(p, mk, info, state.ocorrencias);
    bind('pag-titulo', 'Salário · ' + descEscala(p) + (p.tetoExtra > 0 ? ' · até ' + p.tetoExtra + 'h extra' : ''));

    let linhas =
      (s.plantao
        ? '<div><dt>' + s.diasEscala + (s.diasEscala === 1 ? ' plantão' : ' plantões') + ' × ' + fmtH(s.horasPlantao) + ' × ' + brl(p.valorHora) + '</dt><dd>' + brl(s.vNormal) + '</dd></div>'
        : '<div><dt>' + fmtH(s.horasNormais) + ' normais × ' + brl(p.valorHora) + (s.frac < 1 ? ' <span class="muted">(mês parcial)</span>' : '') + '</dt><dd>' + brl(s.vNormal) + '</dd></div>') +
      '<div><dt>' + fmtH(s.extras) + ' extras (+50%)' + (p.tetoExtra > 0 ? ' <span class="muted">teto ' + p.tetoExtra + 'h</span>' : '') + '</dt><dd>' + brl(s.vExtra) + '</dd></div>';
    if (s.descFaltas > 0) linhas += '<div><dt>' + s.faltas + (s.faltas === 1 ? ' falta' : ' faltas') + ' sem atestado <span class="muted">(estimado)</span></dt><dd class="neg">− ' + brl(s.descFaltas) + '</dd></div>';
    linhas +=
      '<div class="rows__total"><dt>Bruto do mês</dt><dd>' + brl(s.bruto) + '</dd></div>' +
      '<div><dt>INSS <span class="muted">(tabela 2026)</span></dt><dd class="neg">− ' + brl(s.inss) + '</dd></div>' +
      (s.ir > 0
        ? '<div><dt>Imposto de renda <span class="muted">(estimado)</span></dt><dd class="neg">− ' + brl(s.ir) + '</dd></div>'
        : '<div><dt>Imposto de renda</dt><dd class="muted">isento</dd></div>') +
      (s.refeitorio > 0 ? '<div><dt>Refeitório <span class="muted">(' + s.diasTrab + ' dias × ' + brl(p.refeitorioDia) + ')</span></dt><dd class="neg">− ' + brl(s.refeitorio) + '</dd></div>' : '') +
      '<div class="rows__liquido"><dt>Líquido estimado</dt><dd>' + brl(s.liquido) + '</dd></div>';
    html('pag-linhas', linhas);

    const inp = $('[data-bind-input="extras"]');
    if (document.activeElement !== inp) inp.value = s.extras;
    if (p.tetoExtra > 0) inp.max = p.tetoExtra; else inp.removeAttribute('max');

    const alerta = $('[data-bind="pag-alerta"]');
    const n = s.faltas + s.atestados;
    if (n > 0) {
      alerta.hidden = false;
      alerta.innerHTML = '<p class="h3">' + n + (n === 1 ? ' falta / atestado' : ' faltas / atestados') + ' no mês</p><p class="t3x">' +
        (s.atestados ? s.atestados + ' com atestado não desconta do salário. ' : '') +
        (s.faltas ? s.faltas + ' sem atestado pode descontar o dia (já estimado acima). ' : '') +
        'Todos tiram crédito do cartão alimentação.</p>';
    } else alerta.hidden = true;

    const recs = state.recebimentos.filter(r => r.data.slice(0, 7) === mk).sort((a, b) => a.data.localeCompare(b.data));
    const totalRec = recs.reduce((x, r) => x + r.valor, 0);
    let rec = '<div class="card__head"><p class="t3">O que caiu na conta em ' + nomeMes(mk) + '</p><button class="lnk" data-open="pagamento">+ registrar</button></div>';
    if (recs.length) {
      rec += '<ul class="historico">' + recs.map(r => '<li><div><p class="t1">' + esc(r.descricao) + '</p><p class="t3x">' + dataCurta(r.data) + '</p></div><b>' + brl(r.valor) + '</b>' + btnDel('recebimentos', r.id) + '</li>').join('') + '</ul>';
      rec += '<p class="t2 recebido__dif">Total que caiu em ' + nomeMes(mk) + ': <b>' + brl(totalRec) + '</b></p>';
    } else rec += '<p class="vazio">Nada registrado ainda. Quando o salário cair, registre o valor para o saldo ficar exato.</p>';
    html('pag-recebido', rec);

    html('meses-lista', meses.filter(m => m !== mk).reverse().map(m => {
      const x = C.salarioMes(p, m, state.meses[m] || {}, state.ocorrencias);
      const det = (x.plantao ? x.diasEscala + ' plantões' : fmtH(x.horasNormais)) + ' + ' + fmtH(x.extras) + ' extras · ' + (x.faltas + x.atestados ? (x.faltas + x.atestados) + ' falta(s)' : 'sem faltas');
      return '<button class="card mes" data-mes-pag="' + m + '"><div><p class="h3">' + nomeMesAno(m) + '</p><p class="t3x">' + det + '</p></div><div class="mes__valor"><p class="num">' + brl0(x.liquido) + '</p><p class="t3x">' + (m > C.mesKey(hoje()) ? 'previsão' : 'líquido estimado') + '</p></div></button>';
    }).join(''));
  }
  function descEscala(p) {
    if (p.escala === '12x36') return '12x36 · ' + fmtH(p.horasPlantao || 12) + ' por plantão';
    if (p.escala === '6x1') return '6x1 · ' + p.horasMes + 'h/mês';
    if (p.escala === '5x2') return '5x2 · ' + p.horasMes + 'h/mês';
    return p.horasMes + 'h/mês' + (p.diasTrabalho ? ' · ' + p.diasTrabalho + ' dias' : '');
  }
  const fmtH = h => (Math.round(h * 10) / 10).toLocaleString('pt-BR') + 'h';

  /* ---------- Safra ---------- */
  function renderSafra() {
    const p = state.perfil;
    const hj = hoje();
    bind('local', [p.empresa, p.local].filter(Boolean).join(' · ') || 'Seu contrato');
    bind('safra-titulo', 'Safra atual' + (p.empresa ? ' · ' + p.empresa : ''));
    bind('safra-periodo', dataBR(p.inicio) + ' a ' + dataBR(p.fim) + ' (previsão)');
    const total = C.diasEntre(C.parse(p.inicio), C.parse(p.fim)) + 1;
    const feitos = Math.min(Math.max(C.diasEntre(C.parse(p.inicio), hj) + 1, 0), total);
    width('safra-prog', feitos / total * 100);
    bind('safra-dias', feitos + ' de ' + total + ' dias · o fim real depende da colheita');

    html('contrato',
      '<div><dt>Início</dt><dd>' + dataBR(p.inicio) + '</dd></div>' +
      '<div><dt>Fim previsto</dt><dd>' + dataBR(p.fim) + '</dd></div>' +
      '<div><dt>Escala</dt><dd>' + descEscala(p) + '</dd></div>' +
      '<div><dt>Valor da hora</dt><dd>' + brl(p.valorHora) + '</dd></div>' +
      '<div><dt>Local</dt><dd>' + esc(p.local || '—') + '</dd></div>' +
      '<div><dt>Pagamento</dt><dd>' + (p.diasPagamento.length ? 'dias ' + p.diasPagamento.join(' e ') : '—') + '</dd></div>');

    const R = C.resumoMes(state, mesAtual());
    const s = R.sal;
    html('cartao-linhas',
      '<div><dt>' + s.diasTrab + ' dias trabalhados × ' + brl(p.cartaoDia) + '</dt><dd>' + brl(s.cartaoCredito) + '</dd></div>' +
      (R.gastoCartao > 0 ? '<div><dt>Gastos lançados no cartão</dt><dd class="neg">− ' + brl(R.gastoCartao) + '</dd></div>' : '') +
      '<div class="rows__liquido"><dt>Saldo do cartão</dt><dd>' + brl(R.saldoCartao) + '</dd></div>');

    const meses = C.mesesDaSafra(p);
    const brutos = meses.map(m => C.salarioMes(p, m, state.meses[m] || {}, state.ocorrencias));
    const cheios = brutos.filter(x => x.frac > 0.99);
    const base = (cheios.length ? cheios : brutos).reduce((a, x) => a + x.bruto, 0) / Math.max((cheios.length ? cheios : brutos).length, 1);
    const f = C.fimDeSafra(p, base);
    html('rescisao',
      '<div><dt>13º proporcional (' + f.meses + '/12)</dt><dd>' + brl(f.decimo) + '</dd></div>' +
      '<div><dt>Férias proporcionais</dt><dd>' + brl(f.ferias) + '</dd></div>' +
      '<div><dt>+ 1/3 de férias</dt><dd>' + brl(f.terco) + '</dd></div>' +
      '<div><dt>FGTS depositado <span class="muted">(8%, para sacar)</span></dt><dd>' + brl(f.fgts) + '</dd></div>' +
      '<div class="rows__liquido"><dt>Total aproximado</dt><dd>' + brl(f.total) + '</dd></div>');

    html('beneficios', p.beneficios.length
      ? p.beneficios.map(b => '<li><span class="ico-box ico-box--soft"><span class="ico ' + icoBeneficio(b) + '"></span></span><span class="t1">' + esc(b) + '</span><span class="tag">incluso</span></li>').join('')
      : '<li class="vazio">Nenhum benefício cadastrado. Adicione em “editar”.</li>');

    // planejamento anual com um mês cheio típico
    const tipico = cheios.length ? cheios.reduce((a, x) => a + x.liquido, 0) / cheios.length : C.salarioMes(Object.assign({}, p, { inicio: '2000-01-01', fim: '2100-01-01' }), '2026-01', {}, []).liquido;
    const dur = C.duracaoMeses(p);
    const porSafra = tipico * dur;
    const ano = porSafra * p.safrasAno;
    bind('anual-mes', brl0(ano / 12));
    bind('anual-conta', p.safrasAno + (p.safrasAno === 1 ? ' safra' : ' safras') + ' de ~' + (Math.round(dur * 10) / 10).toLocaleString('pt-BR') + ' meses (' + brl0(porSafra) + ' cada) = ' + brl0(ano) + ' no ano ÷ 12');
  }
  function icoBeneficio(b) {
    const t = b.toLowerCase();
    if (/sa[uú]de|unimed|m[eé]dic/.test(t)) return 'ico--saude';
    if (/transp|[oô]nibus|van/.test(t)) return 'ico--onibus';
    if (/farm|rem[eé]d/.test(t)) return 'ico--remedio';
    return 'ico--check';
  }

  /* ---------- Despesas ---------- */
  function renderDespesas() {
    const lista = mesesComDados();
    if (!ui.mesDesp || !lista.includes(ui.mesDesp)) ui.mesDesp = mesAtual();
    const mk = ui.mesDesp;
    $('[data-bind-select="mes-despesa"]').innerHTML = lista.map(m => '<option value="' + m + '"' + (m === mk ? ' selected' : '') + '>' + nomeMes(m)[0].toUpperCase() + nomeMes(m).slice(1) + (m.slice(0, 4) !== String(hoje().getFullYear()) ? ' ' + m.slice(0, 4) : '') + '</option>').join('');

    const desp = state.despesas.filter(d => d.data.slice(0, 7) === mk);
    const ant = mesAnterior(mk);
    const despAnt = state.despesas.filter(d => d.data.slice(0, 7) === ant);
    const tot = desp.reduce((s, d) => s + d.valor, 0);
    const totAnt = despAnt.reduce((s, d) => s + d.valor, 0);
    bind('gasto-total', brl(tot));
    if (totAnt > 0) {
      const dif = tot - totAnt;
      bind('gasto-comp', (dif <= 0 ? brl(-dif) + ' a menos' : brl(dif) + ' a mais') + ' que em ' + nomeMes(ant));
      bind('gasto-selo', dif <= 0 ? 'dentro do esperado' : 'acima do mês passado');
      show('gasto-selo', true);
      $('[data-bind="gasto-selo"]').classList.toggle('tag--ruim', dif > 0);
    } else {
      bind('gasto-comp', desp.length ? desp.length + (desp.length === 1 ? ' despesa lançada' : ' despesas lançadas') : 'Nenhuma despesa nesse mês');
      show('gasto-selo', false);
    }

    html('donut-despesas', donut(C.porCategoria(desp), tot));
    renderFixasDespesas(mk, desp);

    const max = Math.max(tot, totAnt, 1);
    html('barras',
      '<div class="bars__col"><span class="t3x">' + brl0(totAnt) + '</span><span class="bars__bar bars__bar--old" style="height:' + Math.max(totAnt / max * 80, 3).toFixed(0) + 'px"></span><span class="t3x">' + cap(nomeMes(ant)) + '</span></div>' +
      '<div class="bars__col is-now"><span class="t3x">' + brl0(tot) + '</span><span class="bars__bar bars__bar--now" style="height:' + Math.max(tot / max * 80, 3).toFixed(0) + 'px"></span><span class="t3x">' + cap(nomeMes(mk)) + '</span></div>');

    const top = desp.slice().sort((a, b) => b.valor - a.valor).slice(0, 3);
    html('ranking', top.length
      ? top.map((d, i) => '<li><span class="rank">' + (i + 1) + 'º</span><span class="t1">' + esc(d.descricao || d.categoria) + '</span><b>' + brl0(d.valor) + '</b></li>').join('')
      : '<li class="vazio">Sem despesas nesse mês.</li>');

    const fsel = $('[data-bind-select="filtro"]');
    fsel.innerHTML = '<option value="todas">todas</option>' + CATS.map(c => '<option' + (ui.filtro === c.id ? ' selected' : '') + '>' + c.id + '</option>').join('');
    fsel.value = ui.filtro;
    const vis = desp.filter(d => ui.filtro === 'todas' || d.categoria === ui.filtro).sort((a, b) => b.data.localeCompare(a.data) || b.criado - a.criado);
    const LIMITE = 15;
    const mostrar = ui.histTudo ? vis : vis.slice(0, LIMITE);
    let out = '', dia = '';
    const hISO = hojeISO();
    const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
    mostrar.forEach(d => {
      if (d.data !== dia) {
        dia = d.data;
        const rot = d.data === hISO ? 'hoje · ' : d.data === C.iso(ontem) ? 'ontem · ' : '';
        out += '<li class="historico__dia">' + rot + dataCurta(d.data) + '</li>';
      }
      out += '<li><span class="dot" style="--c:' + corCat(d.categoria) + '"></span><div><p class="t1">' + esc(d.descricao || d.categoria) + '</p><p class="t3x">' + esc(d.categoria) + (d.pagoCom === 'cartao' ? ' · cartão alimentação' : d.pagoCom === 'credito' ? ' · crédito' + (d.parcelas > 1 ? ' ' + d.parcelas + 'x' : '') + nomeCartao(d.cartao) : '') + (d.automatico ? ' · automático' : '') + '</p></div><b>' + brl(d.valor) + '</b>' + btnDel('despesas', d.id) + '</li>';
    });
    if (vis.length > LIMITE) out += '<li class="historico__mais"><button class="lnk" data-action="hist-tudo">' + (ui.histTudo ? 'mostrar menos' : 'mostrar todas (' + vis.length + ')') + '</button></li>';
    html('historico', out || '<li class="vazio">' + (ui.filtro === 'todas' ? 'Nenhuma despesa nesse mês.' : 'Nenhuma despesa de ' + esc(ui.filtro) + ' nesse mês.') + '</li>');
  }
  const cap = s => s[0].toUpperCase() + s.slice(1);

  /* contas fixas vistas pela aba Despesas: situação de cada uma no mês escolhido */
  function renderFixasDespesas(mk, desp) {
    const hISO = hojeISO();
    const contas = state.lembretes.slice().sort((a, b) => a.dia - b.dia);
    const fixas = desp.filter(d => d.conta);
    const totFixas = fixas.reduce((s2, d) => s2 + d.valor, 0);
    const totDia = desp.reduce((s2, d) => s2 + d.valor, 0) - totFixas;
    bind('gasto-divisao', 'Contas fixas ' + brl0(totFixas) + ' · Gastos do dia a dia ' + brl0(totDia));
    show('gasto-divisao', desp.length > 0 && contas.length > 0);

    // quanto as contas fixas somam por mês: valor fixo, ou o último valor informado nas que mudam
    const ultimo = l => {
      const ds = state.despesas.filter(d => d.conta === l.id).sort((a, b) => b.data.localeCompare(a.data));
      return ds.length ? ds[0].valor : 0;
    };
    const previsto = contas.reduce((s2, l) => s2 + (modoDe(l) === 'auto' ? (l.valor || 0) : modoDe(l) === 'perguntar' ? ultimo(l) : 0), 0);
    bind('fixas-total', contas.length
      ? 'Cerca de ' + brl0(previsto) + ' por mês' + (contas.some(l => modoDe(l) === 'perguntar' && !ultimo(l)) ? ', sem contar as que ainda não têm valor' : '')
      : 'Aluguel, internet, celular… As de valor fixo entram sozinhas todo mês.');

    html('fixas-despesas', contas.length ? contas.map(l => {
      const modo = modoDe(l);
      const venc = vencimentoNoMes(l, mk);
      const ref = (l.lancados || {})[mk];
      const d = ref && ref !== 'pulado' ? state.despesas.find(x => x.id === ref) : null;
      let estado, cls = '';
      if (modo === 'lembrar') { estado = 'só lembrete · dia ' + l.dia; }
      else if (d) { estado = 'lançada em ' + dataCurta(d.data); cls = 'is-ok'; }
      else if (ref === 'pulado') { estado = 'marcada como não paga'; }
      else if (venc > hISO) { estado = (modo === 'auto' ? 'entra sozinha dia ' : 'vence dia ') + l.dia; }
      else if (l.desde && venc < l.desde) { estado = 'cadastrada depois do vencimento'; }
      else if (modo === 'perguntar') { estado = 'esperando o valor (veja o Painel)'; cls = 'is-pendente'; }
      else { estado = 'não lançada'; }
      const valor = d ? brl(d.valor) : modo === 'auto' ? brl(l.valor) : modo === 'perguntar' ? (ultimo(l) ? '~' + brl0(ultimo(l)) : '—') : '';
      return '<li class="' + cls + '"><span class="fixa__status" aria-hidden="true"></span><div><p class="t1">' + esc(l.titulo) + '</p><p class="t3x">' + estado + '</p></div><b>' + valor + '</b></li>';
    }).join('') : '<li class="vazio"><button class="lnk" data-open="lembrete">Cadastrar a primeira conta fixa</button></li>');
  }

  /* ---------- Planejamento de guardar ----------
     Cada movimento guardado tem um destino: a reserva da entressafra (sem campo meta)
     ou uma meta (campo meta = id da meta). */
  const ceil10 = n => Math.ceil(n / 10) * 10;
  const somaMov = (filtro) => state.reserva.movimentos.filter(filtro).reduce((s, m) => s + m.valor, 0);
  const daReserva = m => !m.meta;
  const daMeta = id => m => m.meta === id;
  const metasAtivas = () => (state.metas || []).filter(mt => !mt.usada);

  function mesesEntre(mkA, mkB) { // inclusivo; 0 se B antes de A
    const [ya, ma] = mkA.split('-').map(Number), [yb, mb] = mkB.split('-').map(Number);
    return Math.max((yb - ya) * 12 + (mb - ma) + 1, 0);
  }

  function infoReserva() {
    const r = state.reserva;
    const custo = r.custoMes || custoMesSugerido();
    const alvo = custo * r.meses;
    const guardado = somaMov(daReserva);
    const meses = C.mesesDaSafra(state.perfil);
    const mesesRest = meses.filter(m => m >= C.mesKey(hoje())).length;
    const passados = meses.length - mesesRest;
    return { custo, alvo, guardado, falta: Math.max(alvo - guardado, 0), mesesRest, esperadoAgora: meses.length ? alvo * passados / meses.length : 0 };
  }

  function infoMeta(mt) {
    const guardado = somaMov(daMeta(mt.id));
    const falta = Math.max(mt.valor - guardado, 0);
    const mkHoje = C.mesKey(hoje());
    const meses = mt.prazo ? mesesEntre(mkHoje, mt.prazo.slice(0, 7)) : 0;
    return { guardado, falta, meses, atrasada: !!mt.prazo && meses === 0 && falta > 0, porMes: meses > 0 && falta > 0 ? ceil10(falta / meses) : 0 };
  }

  /* quanto ainda falta separar NESTE mês para cumprir o plano (reserva + metas com data) */
  function planoDoMes(mk) {
    const doMes = m => m.data.slice(0, 7) === mk;
    const itens = [];
    const R = infoReserva();
    if (R.custo > 0 && R.mesesRest > 0) {
      const feito = somaMov(m => daReserva(m) && doMes(m));
      const plano = ceil10((R.falta + Math.max(feito, 0)) / R.mesesRest);
      itens.push({ id: 'reserva', nome: 'reserva', plano, aGuardar: Math.min(Math.max(plano - feito, 0), R.falta) });
    }
    metasAtivas().forEach(mt => {
      const I = infoMeta(mt);
      if (!mt.prazo || I.meses === 0) return;
      const feito = somaMov(m => m.meta === mt.id && doMes(m));
      const plano = ceil10((I.falta + Math.max(feito, 0)) / I.meses);
      itens.push({ id: mt.id, nome: mt.nome, plano, aGuardar: Math.min(Math.max(plano - feito, 0), I.falta) });
    });
    return { itens, aGuardar: itens.reduce((s, i) => s + i.aGuardar, 0) };
  }

  /* ---------- Guardar ---------- */
  function custoMesSugerido() {
    // média do que a pessoa gastou nos meses já fechados; sem histórico, usa o valor de referência do mock
    const mkHoje = C.mesKey(hoje());
    const porMes = {};
    state.despesas.forEach(d => { const m = d.data.slice(0, 7); if (m < mkHoje) porMes[m] = (porMes[m] || 0) + d.valor; });
    const vals = Object.values(porMes);
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length / 10) * 10 : 0;
  }

  function renderGuardar() {
    const r = state.reserva;
    const sugerido = custoMesSugerido();
    const custo = r.custoMes || sugerido;
    const meta = custo * r.meses;
    const guardado = somaMov(daReserva);
    const falta = Math.max(meta - guardado, 0);

    if (!custo) {
      bind('meta-valor', brl0(0));
      width('meta-prog', 0);
      bind('meta-tem', guardado > 0 ? 'Você já tem ' + brl0(guardado) + ' guardado.' : 'Ainda não dá para calcular sua meta.');
      bind('meta-falta', '');
      bind('meta-ritmo', 'Informe abaixo quanto você gasta por mês. Ou lance suas despesas por um mês e calculamos sozinhos.');
      bind('meta-explica', 'A meta é: meses parado entre uma safra e outra × quanto você gasta por mês.');
    } else {
    bind('meta-valor', brl0(meta));
    width('meta-prog', meta > 0 ? guardado / meta * 100 : 0);
    bind('meta-tem', guardado > 0 ? 'Você já tem ' + brl0(guardado) + ' guardado.' : 'Você ainda não registrou nada guardado.');
    bind('meta-falta', falta > 0 ? 'Faltam ' + brl0(falta) + '.' : 'Meta batida!');

    const p = state.perfil;
    const mesesRest = Math.max(C.mesesDaSafra(p).filter(m => m >= C.mesKey(hoje())).length, 0);
    const itemR = planoDoMes(mesAtual()).itens.find(i => i.id === 'reserva');
    bind('meta-ritmo', falta <= 0
      ? 'Você já tem o suficiente para ' + r.meses + ' meses sem renda.'
      : !itemR
        ? 'A safra acabou. Use a reserva com calma e retome a meta na próxima safra.'
        : itemR.aGuardar > 0
          ? 'Guarde ' + brl0(itemR.aGuardar) + ' este mês (' + brl0(itemR.plano) + ' por mês até o fim da safra) para chegar lá.'
          : 'Este mês já está feito. Siga guardando nos próximos meses até o fim da safra.');
    bind('meta-explica', 'Calculamos ' + r.meses + (r.meses === 1 ? ' mês' : ' meses') + ' parado entre uma safra e outra × ' + brl0(custo) + ' por mês' +
      (r.custoMes ? ' (valor que você informou).' : ' (sua média de gastos dos meses anteriores).') +
      ' Se não bate com sua realidade, é só mudar.');
    }

    const padrao = [2, 4, 6].includes(r.meses);
    $$('.chip').forEach(c => {
      const on = padrao ? +c.dataset.meses === r.meses : c.dataset.meses === 'outro';
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-checked', on);
    });
    $('.outro').hidden = padrao;
    if (!padrao && document.activeElement !== $('.outro__input')) $('.outro__input').value = r.meses;
    const ci = $('[data-bind-input="custo-mes"]');
    if (document.activeElement !== ci) { ci.value = r.custoMes ? moneyIn(r.custoMes) : ''; ci.placeholder = sugerido ? moneyIn(sugerido) : 'ex.: 1.200,00'; }

    const nomeDestino = m => {
      if (!m.meta) return 'Reserva da entressafra';
      const mt = (state.metas || []).find(x => x.id === m.meta);
      return mt ? mt.nome : 'Meta apagada';
    };
    const movs = r.movimentos.slice().sort((a, b) => b.data.localeCompare(a.data)).slice(0, 12);
    html('reserva-lista', movs.length
      ? movs.map(m => '<li><div><p class="t1">' + (m.valor >= 0 ? 'Guardei' : 'Tirei') + ' · ' + esc(nomeDestino(m)) + '</p><p class="t3x">' + dataCurta(m.data) + '</p></div><b class="' + (m.valor >= 0 ? 'pos' : 'neg') + '">' + brl(m.valor) + '</b>' + btnDel('reserva', m.id) + '</li>').join('')
      : '<li class="vazio">Quando guardar algum dinheiro, toque em <b>guardei</b> para registrar.</li>');

    renderMetas();
  }

  function renderMetas() {
    const ativas = metasAtivas();
    const plano = planoDoMes(mesAtual()).itens;
    html('metas', ativas.length ? ativas.map(mt => {
      const I = infoMeta(mt);
      const pct = mt.valor > 0 ? I.guardado / mt.valor * 100 : 0;
      const feita = I.falta <= 0;
      let txt;
      if (feita) txt = 'Meta alcançada! Quando usar o dinheiro, marque abaixo.';
      else if (I.atrasada) txt = 'O prazo passou. Faltam ' + brl0(I.falta) + ' — escolha uma nova data ou siga guardando.';
      else if (mt.prazo) {
        const quando = nomeMes(mt.prazo.slice(0, 7)) + (mt.prazo.slice(0, 4) !== String(hoje().getFullYear()) ? ' de ' + mt.prazo.slice(0, 4) : '');
        const it = plano.find(i => i.id === mt.id);
        txt = 'Faltam ' + brl0(I.falta) + '. ' + (it && it.aGuardar > 0
          ? 'Guarde ' + brl0(it.aGuardar) + ' este mês (' + brl0(it.plano) + ' por mês) para chegar lá em ' + quando + '.'
          : 'Este mês já está feito. Siga guardando até ' + quando + '.');
      }
      else txt = 'Faltam ' + brl0(I.falta) + '. Sem data definida.';
      return '<div class="meta-item' + (feita ? ' is-feita' : '') + '">' +
        '<div class="meta-item__top"><p class="h3">' + esc(mt.nome) + '</p>' + btnDel('metas', mt.id) + '</div>' +
        '<p class="num num--lg">' + brl0(I.guardado) + ' <span class="muted">de ' + brl0(mt.valor) + '</span></p>' +
        '<div class="bar bar--meta"><span class="bar__fill" style="width:' + Math.min(pct, 100).toFixed(1) + '%"></span></div>' +
        '<p class="t3x">' + txt + '</p>' +
        '<div class="meta-item__acoes">' +
          (feita ? '<button class="btn btn--primary btn--sm" data-action="meta-usei" data-id="' + mt.id + '">Já usei o dinheiro</button>' : '<button class="btn btn--ghost btn--sm" data-open="guardar" data-meta="' + mt.id + '">Guardei</button>') +
        '</div></div>';
    }).join('') : '<p class="vazio">Ex.: celular novo, moto, curso, presente de Natal. Crie uma meta e veja quanto guardar por mês.</p>');

    const usadas = (state.metas || []).filter(mt => mt.usada);
    bind('metas-feitas', usadas.length ? 'Concluídas: ' + usadas.map(mt => mt.nome + ' (' + brl0(mt.valor) + ')').join(', ') : '');
    show('metas-feitas', usadas.length > 0);

    // a reserva da entressafra vem primeiro
    const R = infoReserva();
    let aviso = '';
    if (ativas.length) {
      if (!R.custo) aviso = 'Antes das metas, defina a reserva da entressafra lá em cima: é ela que paga as contas quando a safra acabar.';
      else if (R.falta > 0 && R.guardado < R.esperadoAgora * 0.9) aviso = 'Sua reserva da entressafra está atrasada: pelo tempo de safra que já passou, o ideal seria ter ' + brl0(R.esperadoAgora) + ' e você tem ' + brl0(R.guardado) + '. Ela vem antes das metas.';
    }
    bind('prioridade', aviso); show('prioridade', !!aviso);
  }

  /* ---------- Contas fixas ----------
     modo 'auto'      → valor fixo: a despesa entra sozinha no dia do vencimento
     modo 'perguntar' → valor muda: no dia, o Painel pergunta quanto deu
     modo 'lembrar'   → só lembra, não lança nada */
  const modoDe = l => l.modo || (l.valor ? 'auto' : 'lembrar');

  function vencimentoNoMes(l, mk) {
    const [y, m] = mk.split('-').map(Number);
    return C.iso(new Date(y, m - 1, Math.min(l.dia, C.diasNoMes(y, m - 1))));
  }

  /* percorre os meses desde que a conta foi criada e devolve os vencimentos já passados */
  function vencimentosPassados(l) {
    const hISO = hojeISO();
    const desde = l.desde || hISO;
    const out = [];
    const d = C.parse(desde.slice(0, 7) + '-01');
    for (let k = 0; k < 36 && C.mesKey(d) <= hISO.slice(0, 7); k++) {
      const mk = C.mesKey(d);
      const venc = vencimentoNoMes(l, mk);
      if (venc >= desde && venc <= hISO) out.push({ mk, venc });
      d.setMonth(d.getMonth() + 1);
    }
    return out;
  }

  /* lança as contas de valor fixo que venceram; roda ao abrir o app e quando o dia vira */
  function processarContas() {
    const novas = [];
    state.lembretes.forEach(l => {
      if (modoDe(l) !== 'auto' || !(l.valor > 0)) return;
      l.lancados = l.lancados || {};
      vencimentosPassados(l).forEach(({ mk, venc }) => {
        if (l.lancados[mk]) return;
        const d = { id: uid(), data: venc, valor: l.valor, categoria: l.categoria || 'Moradia', descricao: l.titulo, pagoCom: 'dinheiro', automatico: true, conta: l.id, criado: Date.now() };
        state.despesas.push(d);
        l.lancados[mk] = d.id;
        novas.push(d);
        state.avisos.push({ id: uid(), despesa: d.id, texto: l.titulo + ' · ' + brl(l.valor), data: venc });
      });
    });
    if (novas.length) {
      salvar();
      notificar(novas.length === 1 ? 'Conta lançada: ' + novas[0].descricao : novas.length + ' contas fixas lançadas',
        novas.map(d => d.descricao + ' · ' + brl(d.valor)).join('\n'), 'auto-' + hojeISO());
    }
    // contas que pedem o valor ou só lembram: avisa no dia (uma vez)
    const hISO = hojeISO();
    state.lembretes.forEach(l => {
      const modo = modoDe(l);
      if (modo === 'auto') return;
      const venc = vencimentoNoMes(l, hISO.slice(0, 7));
      if (venc !== hISO) return;
      notificar(modo === 'perguntar' ? l.titulo + ' vence hoje' : 'Lembrete: ' + l.titulo,
        modo === 'perguntar' ? 'Abra o Nova Safra e diga quanto deu.' : 'Vence hoje, dia ' + l.dia + '.', 'conta-' + l.id + '-' + hISO);
    });
    return novas;
  }

  function pendentesPerguntar() {
    const out = [];
    state.lembretes.forEach(l => {
      if (modoDe(l) !== 'perguntar') return;
      l.lancados = l.lancados || {};
      vencimentosPassados(l).forEach(v => { if (!l.lancados[v.mk]) out.push(Object.assign({ conta: l }, v)); });
    });
    return out;
  }

  function renderPendencias() {
    let out = '';
    pendentesPerguntar().forEach(pd => {
      out += '<form class="pendencia" data-pendencia="' + pd.conta.id + '" data-mk="' + pd.mk + '">' +
        '<p class="t1"><b>' + esc(pd.conta.titulo) + '</b> venceu ' + dataCurta(pd.venc) + '. Quanto deu?</p>' +
        '<div class="pendencia__linha"><span class="money"><span>R$</span><input name="valor" type="text" inputmode="decimal" placeholder="0,00" aria-label="Valor de ' + esc(pd.conta.titulo) + '"></span>' +
        '<button class="btn btn--primary btn--sm" type="submit">Lançar</button>' +
        '<button class="btn btn--ghost btn--sm" type="button" data-action="pular-conta">Não paguei</button></div></form>';
    });
    const avisos = (state.avisos || []).filter(a => state.despesas.some(d => d.id === a.despesa));
    if (avisos.length) {
      out += '<div class="aviso-auto"><span class="ico ico--check"></span><div><p class="t1">Lançamos sozinhos:</p><ul>' +
        avisos.map(a => '<li>' + esc(a.texto) + ' <span class="t3x">(' + dataCurta(a.data) + ')</span> <button class="lnk" data-action="desfazer-auto" data-id="' + a.id + '">desfazer</button></li>').join('') +
        '</ul></div><button class="lnk" data-action="ok-avisos">ok</button></div>';
    }
    html('pendencias', out);
    $$('[data-render="pendencias"]').forEach(el => { el.hidden = !out; });
  }

  function lembretesOrdenados() {
    const hj = hoje();
    return state.lembretes.map(l => {
      let d = new Date(hj.getFullYear(), hj.getMonth(), Math.min(l.dia, C.diasNoMes(hj.getFullYear(), hj.getMonth())));
      if (C.diasEntre(hj, d) < 0) d = new Date(hj.getFullYear(), hj.getMonth() + 1, Math.min(l.dia, C.diasNoMes(hj.getFullYear(), hj.getMonth() + 1)));
      return Object.assign({}, l, { em: C.diasEntre(hj, d) });
    }).sort((a, b) => a.em - b.em);
  }

  function renderLembretes() {
    const ls = lembretesOrdenados();
    const quando = l => l.em === 0 ? '<span class="tag tag--fill">hoje</span>' : l.em === 1 ? '<span class="tag tag--fill">amanhã</span>' : '<span class="t3x">dia ' + l.dia + '</span>';
    const rotulo = l => ({ auto: 'automático', perguntar: 'pergunta o valor', lembrar: 'só lembrete' })[modoDe(l)];
    const ico = l => /sal[aá]rio|parcela|pagamento/i.test(l.titulo) ? 'ico--dinheiro' : /farm|rem[eé]d/i.test(l.titulo) ? 'ico--remedio' : 'ico--agenda';
    const item = (l, del) => '<li><span class="ico-box"><span class="ico ' + ico(l) + '"></span></span><span class="t1">' + esc(l.titulo) +
      '<span class="t3x conta__sub">' + (l.valor && modoDe(l) === 'auto' ? brl0(l.valor) + ' · ' : '') + rotulo(l) + '</span></span>' + quando(l) + (del ? btnDel('lembretes', l.id) : '') + '</li>';
    html('lembretes-painel', ls.length ? ls.slice(0, 4).map(l => item(l, false)).join('') : '<li class="vazio">Cadastre aluguel, celular, parcela da farmácia… As de valor fixo entram sozinhas todo mês. <button class="lnk" data-open="lembrete">+ adicionar</button></li>');
    html('lembretes-todos', ls.length ? ls.map(l => item(l, true)).join('') : '<li class="vazio">Nenhuma conta fixa ainda.</li>');
    const urg = ls.filter(l => l.em <= 3).length + pendentesPerguntar().length;
    const b = $('[data-bind="badge"]');
    b.hidden = !urg; b.textContent = urg;
    renderAvisosCelular();
  }

  /* ---------- Avisos no celular ----------
     Sem servidor, o navegador só mostra o aviso enquanto o app está aberto ou ao abrir. */
  const notaPrivacidade = '<p class="t3x nota-priv">Para avisar com o app fechado, o servidor guarda só o nome e o dia das suas contas fixas. Valores e gastos ficam só no seu celular.</p>';
  function podeNotificar() { return 'Notification' in window && Notification.permission === 'granted'; }

  function notificar(titulo, corpo, chave) {
    if (chave) {
      state.notificados = state.notificados || {};
      if (state.notificados[chave]) return;
      state.notificados[chave] = 1; salvar();
    }
    if (!podeNotificar()) return;
    const opts = { body: corpo, icon: 'assets/app-icons/icon-192.png', badge: 'assets/app-icons/icon-192.png', tag: chave || undefined };
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready.then(reg => reg.showNotification(titulo, opts)).catch(() => {});
    } else {
      try { new Notification(titulo, opts); } catch (e) { /* alguns celulares só aceitam pelo app instalado */ }
    }
  }

  /* ---------- Avisos com o app fechado (Web Push) ----------
     Só funciona com o app publicado num site (https). Vai para o servidor apenas
     o nome, o dia e o tipo de cada conta fixa; valores e gastos ficam no aparelho. */
  const pushSuportado = () => location.protocol === 'https:' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const contasParaAviso = () => state.lembretes.map(l => ({ titulo: l.titulo, dia: l.dia, modo: modoDe(l) }));
  function b64(base64) {
    const pad = '='.repeat((4 - base64.length % 4) % 4);
    const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  }

  async function inscreverAvisos(boasVindas) {
    if (!pushSuportado() || Notification.permission !== 'granted') return false;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const r = await fetch('api/push', { cache: 'no-store' });
      const { publicKey } = await r.json();
      if (!publicKey) return false;
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(publicKey) });
    }
    const contas = contasParaAviso();
    const resp = await fetch('api/push', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub.toJSON(), contas, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, boasVindas: !!boasVindas }),
    });
    if (!resp.ok) return false;
    state.push = { ativo: true, enviado: JSON.stringify(contas) };
    salvar();
    return true;
  }

  // quando as contas fixas mudam, atualiza o servidor (sem pressa, uma vez só)
  let pushTimer;
  function sincronizarAvisos() {
    if (!state.push || !state.push.ativo || !pushSuportado() || Notification.permission !== 'granted') return;
    if (JSON.stringify(contasParaAviso()) === state.push.enviado) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => { inscreverAvisos(false).catch(() => {}); }, 1500);
  }

  async function cancelarAvisos() {
    try {
      if (!('serviceWorker' in navigator)) return;
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && await reg.pushManager.getSubscription();
      if (!sub) return;
      await fetch('api/push', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
      await sub.unsubscribe();
    } catch (e) { /* nada a cancelar */ }
  }

  function renderAvisosCelular() {
    let out;
    if (!('Notification' in window)) out = '<p class="t3x">Este navegador não mostra avisos. No celular, instale o app na tela inicial para receber.</p>';
    else if (Notification.permission === 'granted' && state.push && state.push.ativo) out = '<p class="t3x avisos-ok"><span class="ico ico--check"></span> Avisos ativados: você recebe na véspera e no dia de cada conta, mesmo com o app fechado.</p>' + notaPrivacidade;
    else if (Notification.permission === 'granted' && pushSuportado()) out = '<button class="btn btn--ghost btn--block" type="button" data-action="ativar-avisos"><span class="ico ico--sino"></span> Receber avisos com o app fechado</button>' + notaPrivacidade;
    else if (Notification.permission === 'granted') out = '<p class="t3x avisos-ok"><span class="ico ico--check"></span> Avisos ativados enquanto o app está aberto.' + (/iPhone|iPad/.test(navigator.userAgent) ? ' No iPhone, para receber com o app fechado, adicione o app à Tela de Início.' : '') + '</p>';
    else if (Notification.permission === 'denied') out = '<p class="t3x">Os avisos estão bloqueados. Libere nas configurações do navegador para este site.</p>';
    else out = '<button class="btn btn--ghost btn--block" type="button" data-action="ativar-avisos"><span class="ico ico--sino"></span> Receber avisos no celular</button>' + (pushSuportado() ? notaPrivacidade : '');
    html('avisos-celular', out);
  }

  /* ---------- Cartão de crédito ---------- */
  function nomeCartao(id) {
    const c = (state.cartoes || []).find(x => x.id === id);
    return c ? ' · ' + c.nome : '';
  }
  function proxMes(mk) { const d = C.parse(mk + '-01'); d.setMonth(d.getMonth() + 1); return C.mesKey(d); }

  function renderCredito(mk) {
    const cs = state.cartoes || [];
    if (!cs.length) {
      html('credito', '<p class="vazio">Usa cartão de crédito? Cadastre e veja quanto das próximas faturas já está comprometido do seu salário. <button class="lnk" data-open="cartao">+ cadastrar</button></p>');
      return;
    }
    const hj = hoje();
    const liq = C.resumoMes(state, mk).sal.liquido;
    const mkProx = proxMes(mk);
    let out = '', comprometido = 0, proxTotal = 0;
    cs.forEach(c => {
      const f = C.faturas(state, c.id);
      const atual = f[mk] || 0, prox = f[mkProx] || 0;
      const [y, m] = mk.split('-').map(Number);
      const vencAtual = new Date(y, m - 1, Math.min(c.vencimento, C.diasNoMes(y, m - 1)));
      const venceu = C.diasEntre(vencAtual, hj) > 0;
      const futuro = Object.keys(f).filter(k => k > mk).reduce((s2, k) => s2 + f[k], 0);
      const emAberto = futuro + (venceu ? 0 : atual);
      comprometido += futuro; proxTotal += prox;
      out += '<div class="cartao-cc">' +
        '<div class="cartao-cc__top"><p class="h3">' + esc(c.nome) + '</p>' + btnDel('cartoes', c.id) + '</div>' +
        '<dl class="rows rows--compacto">' +
          '<div><dt>Fatura de ' + nomeMes(mk) + ' <span class="muted">(' + (venceu ? 'venceu' : 'vence') + ' dia ' + c.vencimento + ')</span></dt><dd>' + brl(atual) + '</dd></div>' +
          '<div><dt>Fatura de ' + nomeMes(mkProx) + ' <span class="muted">(aberta, fecha dia ' + c.fechamento + ')</span></dt><dd>' + brl(prox) + '</dd></div>' +
        '</dl>' +
        (c.limite > 0 ? '<div class="bar bar--meta bar--limite' + (emAberto / c.limite > 0.8 ? ' is-alto' : '') + '"><span class="bar__fill" style="width:' + Math.min(emAberto / c.limite * 100, 100).toFixed(1) + '%"></span></div><p class="t3x">' + brl0(emAberto) + ' usados de ' + brl0(c.limite) + ' de limite</p>' : '') +
      '</div>';
    });
    let resumo = '<p class="t2 credito__resumo">Já comprometido dos próximos salários: <b>' + brl0(comprometido) + '</b></p>';
    if (liq > 0 && proxTotal / liq >= 0.3) {
      resumo += '<p class="credito__alerta">A fatura de ' + nomeMes(mkProx) + ' já leva ' + Math.round(proxTotal / liq * 100) + '% do seu salário. Segure as compras no crédito até ela fechar.</p>';
    }
    html('credito', out + resumo);
  }

  function btnDel(lista, id) {
    return '<button class="del" data-del="' + lista + '" data-id="' + id + '" aria-label="Apagar">×</button>';
  }

  /* ============================================================
     Perfil: formulário compartilhado (configuração inicial e “Meus dados”)
     ============================================================ */
  function montarPerfil(host, p) {
    host.innerHTML = '';
    host.appendChild($('#tpl-perfil').content.cloneNode(true));
    const set = (n, v) => { const el = $('[name="' + n + '"]', host); if (el && v != null && v !== '') el.value = v; };
    const money = n => (p[n] > 0 ? moneyIn(p[n]) : '');
    set('nome', p.nome); set('empresa', p.empresa); set('local', p.local);
    if (p.dependentes > 0) set('dependentes', p.dependentes);
    set('inicio', p.inicio); set('fim', p.fim); set('safrasAno', p.safrasAno);
    // perfis antigos, sem escala, abrem como "Outra"
    set('escala', p.escala || (p.inicio ? 'outra' : ''));
    set('valorHora', money('valorHora')); set('horasMes', p.horasMes); set('horasPlantao', p.horasPlantao);
    set('primeiroPlantao', p.primeiroPlantao); set('diasTrabalho', p.diasTrabalho);
    if (p.tetoExtra > 0) set('tetoExtra', p.tetoExtra);
    set('diasPagamento', (p.diasPagamento || []).join(', '));
    set('cartaoDia', money('cartaoDia')); set('refeitorioDia', money('refeitorioDia'));
    set('beneficios', (p.beneficios || []).join(', '));
    sincronizarEscala(host);
    $('[name="escala"]', host).addEventListener('change', () => sincronizarEscala(host));
    // primeiro plantão sugere o início do contrato
    $('[name="inicio"]', host).addEventListener('change', e => {
      const pp = $('[name="primeiroPlantao"]', host);
      if (!pp.value) pp.value = e.target.value;
    });
  }

  /* mostra só os campos da escala escolhida; os escondidos ficam desligados e não bloqueiam o envio */
  function sincronizarEscala(host) {
    const escala = $('[name="escala"]', host).value;
    $$('[data-escala]', host).forEach(el => {
      const on = !!escala && el.dataset.escala.split(' ').includes(escala);
      el.hidden = !on;
      $$('input', el).forEach(i => { i.disabled = !on; });
    });
  }

  function lerPerfil(host) {
    const g = n => { const el = $('[name="' + n + '"]', host); return el && !el.disabled ? el.value : ''; };
    const campos = $$('input:not(:disabled), select', host);
    for (const el of campos) { if (!el.checkValidity()) { el.reportValidity(); return null; } }
    const escala = g('escala');
    const p = {
      nome: g('nome').trim(), dependentes: Math.max(parseInt(g('dependentes'), 10) || 0, 0),
      empresa: g('empresa').trim(), local: g('local').trim(),
      inicio: g('inicio'), fim: g('fim'),
      safrasAno: Math.max(parseInt(g('safrasAno'), 10) || 1, 1),
      escala,
      valorHora: num(g('valorHora')),
      horasMes: escala === '12x36' ? null : parseInt(g('horasMes'), 10),
      horasPlantao: escala === '12x36' ? num(g('horasPlantao')) : null,
      primeiroPlantao: escala === '12x36' ? g('primeiroPlantao') : '',
      diasTrabalho: escala === 'outra' ? parseInt(g('diasTrabalho'), 10) : null,
      tetoExtra: parseInt(g('tetoExtra'), 10) > 0 ? parseInt(g('tetoExtra'), 10) : null,
      diasPagamento: g('diasPagamento').split(/[^\d]+/).map(Number).filter(n => n >= 1 && n <= 31).slice(0, 4),
      cartaoDia: num(g('cartaoDia')) > 0 ? num(g('cartaoDia')) : 0,
      refeitorioDia: num(g('refeitorioDia')) > 0 ? num(g('refeitorioDia')) : 0,
      beneficios: g('beneficios').split(',').map(s => s.trim()).filter(Boolean).slice(0, 8),
    };
    const erro = (n, msg) => { const el = $('[name="' + n + '"]', host); el.setCustomValidity(msg); el.reportValidity(); el.addEventListener('input', () => el.setCustomValidity(''), { once: true }); return null; };
    if (!(p.valorHora > 0 && p.valorHora < 1000)) return erro('valorHora', 'Informe o valor da sua hora, ex.: 13,29');
    if (p.fim < p.inicio) return erro('fim', 'O fim precisa ser depois do início');
    if (C.diasEntre(C.parse(p.inicio), C.parse(p.fim)) > 730) return erro('fim', 'O contrato pode ter no máximo 2 anos aqui');
    if (escala === '12x36' && (p.primeiroPlantao < p.inicio || p.primeiroPlantao > p.fim)) return erro('primeiroPlantao', 'O primeiro plantão precisa estar dentro do contrato');
    return p;
  }

  /* ============================================================
     Folhas (dialogs) e formulários
     ============================================================ */
  function abrir(nome, opts) {
    const dlg = $('#sheet-' + nome);
    if (!dlg) return;
    const f = $('form', dlg);
    if (nome !== 'lembrete-lista' && nome !== 'config') f.reset();
    $$('input[type="date"]:not([data-sem-hoje])', dlg).forEach(i => { i.value = hojeISO(); });
    if (nome === 'guardar') {
      const destino = (opts && opts.meta) || '';
      html('destinos', '<option value="">Reserva da entressafra</option>' + metasAtivas().map(mt => '<option value="' + mt.id + '">' + esc(mt.nome) + '</option>').join(''));
      $('[name="destino"]', dlg).value = destino;
    }
    if (nome === 'meta') $('[name="prazo"]', dlg).min = hojeISO();
    if (nome === 'lembrete') {
      html('cats-opcoes', CATS.map(c => '<option' + (c.id === 'Moradia' ? ' selected' : '') + '>' + c.id + '</option>').join(''));
      sincronizarModo(dlg);
    }
    if (nome === 'despesa') {
      html('cartoes-opcoes', (state.cartoes || []).map(c => '<option value="' + c.id + '">' + esc(c.nome) + '</option>').join(''));
      $('.credito-campos', dlg).hidden = true;
      html('cats', CATS.map((c, i) => '<label class="cat"><input type="radio" name="categoria" value="' + c.id + '"' + (i === 0 ? ' checked' : '') + '><span style="--c:' + c.cor + '">' + c.id + '</span></label>').join(''));
    }
    if (nome === 'ocorrencia') {
      const mk = mesAtual();
      const oc = state.ocorrencias.filter(o => o.data.slice(0, 7) === mk).sort((a, b) => b.data.localeCompare(a.data));
      html('ocorrencias', oc.length ? '<p class="t3">Registrados em ' + nomeMes(mk) + '</p><ul class="historico">' + oc.map(o => '<li><div><p class="t1">' + (o.tipo === 'falta' ? 'Falta sem atestado' : 'Atestado') + '</p><p class="t3x">' + dataCurta(o.data) + '</p></div>' + btnDel('ocorrencias', o.id) + '</li>').join('') + '</ul>' : '');
    }
    if (nome === 'config') montarPerfil($('[data-form-host="perfil"]', dlg), state.perfil || perfilPadrao());
    const aberto = $('dialog[open]');
    if (aberto && aberto !== dlg) aberto.close();
    dlg.showModal();
    const first = $('input[name="valor"], input[name="titulo"]', dlg);
    if (first && window.matchMedia('(pointer: fine)').matches) first.focus();
  }

  function aoEnviar(e) {
    const form = e.target;
    if (form.dataset.pendencia) {
      e.preventDefault();
      const l = state.lembretes.find(x => x.id === form.dataset.pendencia);
      const inp = $('[name="valor"]', form);
      const v = num(inp.value);
      if (!l) return;
      if (!(v > 0)) { inp.setCustomValidity('Digite quanto deu, ex.: 87,40'); inp.reportValidity(); inp.addEventListener('input', () => inp.setCustomValidity(''), { once: true }); return; }
      const mk = form.dataset.mk;
      const d = { id: uid(), data: vencimentoNoMes(l, mk), valor: Math.round(v * 100) / 100, categoria: l.categoria || 'Outros', descricao: l.titulo, pagoCom: 'dinheiro', conta: l.id, criado: Date.now() };
      state.despesas.push(d);
      l.lancados = l.lancados || {}; l.lancados[mk] = d.id;
      commit(l.titulo + ' de ' + brl(d.valor) + ' lançada', () => { state.despesas = state.despesas.filter(x => x.id !== d.id); delete l.lancados[mk]; });
      return;
    }
    const tipo = form.dataset.form;
    if (!tipo || (e.submitter && e.submitter.value === 'cancel')) return;
    e.preventDefault();
    const dlg = form.closest('dialog');
    const fd = new FormData(form);
    const valorOk = () => {
      const el = $('[name="valor"]', form);
      const v = num(el.value);
      if (!(v > 0) || v > 1e6) { el.setCustomValidity('Digite um valor, ex.: 25,90'); el.reportValidity(); el.addEventListener('input', () => el.setCustomValidity(''), { once: true }); return null; }
      return Math.round(v * 100) / 100;
    };

    if (tipo === 'despesa') {
      const v = valorOk(); if (v == null) return;
      const d = { id: uid(), data: fd.get('data'), valor: v, categoria: fd.get('categoria') || 'Outros', descricao: String(fd.get('descricao') || '').trim(), pagoCom: fd.get('pagoCom'), criado: Date.now() };
      let msg = 'Despesa de ' + brl(v) + ' salva';
      if (d.pagoCom === 'credito') {
        const c = (state.cartoes || []).find(x => x.id === fd.get('cartao'));
        if (!c) { toast('Cadastre um cartão de crédito primeiro, no Painel.'); return; }
        d.cartao = c.id; d.parcelas = parseInt(fd.get('parcelas'), 10) || 1;
        const mk = C.mesFatura(d.data, c, 0);
        msg = 'Compra de ' + brl(v) + (d.parcelas > 1 ? ' em ' + d.parcelas + 'x' : '') + ' entra na fatura de ' + nomeMes(mk);
      }
      state.despesas.push(d);
      dlg.close(); commit(msg, () => { state.despesas = state.despesas.filter(x => x.id !== d.id); });
    }
    if (tipo === 'cartao') {
      const fech = parseInt(fd.get('fechamento'), 10), venc = parseInt(fd.get('vencimento'), 10);
      const lim = num(fd.get('limite'));
      const c = { id: uid(), nome: String(fd.get('nome')).trim(), fechamento: Math.min(Math.max(fech, 1), 31), vencimento: Math.min(Math.max(venc, 1), 31), limite: lim > 0 ? Math.round(lim) : null };
      state.cartoes = state.cartoes || [];
      state.cartoes.push(c);
      dlg.close(); commit('Cartão ' + c.nome + ' salvo. Ao lançar uma despesa, escolha “Cartão de crédito”.');
    }
    if (tipo === 'ocorrencia') {
      const o = { id: uid(), data: fd.get('data'), tipo: fd.get('tipo') };
      if (state.perfil && (o.data < state.perfil.inicio || o.data > state.perfil.fim)) { toast('Essa data está fora do período da safra.'); return; }
      state.ocorrencias.push(o);
      dlg.close(); commit((o.tipo === 'falta' ? 'Falta' : 'Atestado') + ' registrado em ' + dataCurta(o.data), () => { state.ocorrencias = state.ocorrencias.filter(x => x.id !== o.id); });
    }
    if (tipo === 'pagamento') {
      const v = valorOk(); if (v == null) return;
      const r = { id: uid(), data: fd.get('data'), valor: v, descricao: fd.get('descricao') };
      state.recebimentos.push(r);
      dlg.close(); commit('Pagamento de ' + brl(v) + ' registrado', () => { state.recebimentos = state.recebimentos.filter(x => x.id !== r.id); });
    }
    if (tipo === 'lembrete') {
      const modo = fd.get('modo');
      const dia = Math.min(Math.max(parseInt(fd.get('dia'), 10), 1), 31);
      let v = null;
      if (modo === 'auto') { v = valorOk(); if (v == null) return; }
      const hISO = hojeISO();
      // "lançar a deste mês": começa a contar do dia 1º; senão só os próximos vencimentos
      const desde = modo === 'auto' && fd.get('lancarJa') ? hISO.slice(0, 7) + '-01' : hISO;
      const l = { id: uid(), titulo: String(fd.get('titulo')).trim(), dia, modo, valor: v, categoria: fd.get('categoria') || 'Outros', desde, lancados: {} };
      state.lembretes.push(l);
      const novas = processarContas().filter(d => d.conta === l.id);
      // o que acabou de ser criado pela própria pessoa não precisa virar aviso
      state.avisos = state.avisos.filter(a => !novas.some(d => d.id === a.despesa));
      dlg.close();
      commit(modo === 'auto' ? l.titulo + ' entra sozinha todo dia ' + dia + (novas.length ? '. A deste mês já foi lançada.' : '.')
        : modo === 'perguntar' ? 'No dia ' + dia + ', vamos perguntar quanto deu.' : 'Lembrete salvo para todo dia ' + dia + '.');
      if (!('Notification' in window) || Notification.permission === 'default') setTimeout(() => abrir('lembrete-lista'), 400);
    }
    if (tipo === 'guardar') {
      const v = valorOk(); if (v == null) return;
      const destino = fd.get('destino') || '';
      const m = { id: uid(), data: fd.get('data'), valor: fd.get('tipo') === 'retirar' ? -v : v };
      if (destino) m.meta = destino;
      const nome = destino ? (state.metas.find(x => x.id === destino) || {}).nome : 'reserva';
      state.reserva.movimentos.push(m);
      dlg.close(); commit(m.valor > 0 ? 'Boa! ' + brl(v) + ' guardado para ' + nome : brl(v) + ' tirado de ' + nome, () => { state.reserva.movimentos = state.reserva.movimentos.filter(x => x.id !== m.id); });
    }
    if (tipo === 'meta') {
      const v = valorOk(); if (v == null) return;
      const mt = { id: uid(), nome: String(fd.get('nome')).trim(), valor: v, prazo: fd.get('prazo') || '', criada: hojeISO() };
      state.metas = state.metas || [];
      state.metas.push(mt);
      dlg.close(); commit('Meta “' + mt.nome + '” criada', () => { state.metas = state.metas.filter(x => x.id !== mt.id); });
    }
    if (tipo === 'config') {
      const p = lerPerfil($('[data-form-host="perfil"]', form)); if (!p) return;
      state.perfil = p;
      dlg.close(); commit('Dados atualizados');
    }
  }

  function apagarItem(lista, id) {
    if (lista === 'cartoes') {
      const i = state.cartoes.findIndex(x => x.id === id);
      if (i < 0) return;
      const [c] = state.cartoes.splice(i, 1);
      const compras = state.despesas.filter(d => d.cartao === id);
      state.despesas = state.despesas.filter(d => d.cartao !== id);
      commit('Cartão ' + c.nome + ' apagado' + (compras.length ? ' com ' + compras.length + ' compra(s)' : ''), () => { state.cartoes.splice(i, 0, c); state.despesas.push(...compras); });
      return;
    }
    if (lista === 'metas') {
      const i = state.metas.findIndex(x => x.id === id);
      if (i < 0) return;
      const [mt] = state.metas.splice(i, 1);
      const movidos = state.reserva.movimentos.filter(m => m.meta === id);
      movidos.forEach(m => { delete m.meta; });
      const total = movidos.reduce((s, m) => s + m.valor, 0);
      commit(total > 0 ? 'Meta apagada. ' + brl0(total) + ' voltou para a reserva' : 'Meta apagada', () => {
        state.metas.splice(i, 0, mt); movidos.forEach(m => { m.meta = id; });
      });
      return;
    }
    const alvo = lista === 'reserva' ? state.reserva.movimentos : state[lista];
    const i = alvo.findIndex(x => x.id === id);
    if (i < 0) return;
    const [item] = alvo.splice(i, 1);
    commit('Apagado', () => { alvo.splice(i, 0, item); });
    // atualiza a lista dentro de uma folha aberta
    const aberto = $('dialog[open]');
    if (aberto && aberto.id === 'sheet-ocorrencia') { abrirListaOcorrencias(); }
  }
  function abrirListaOcorrencias() {
    const mk = mesAtual();
    const oc = state.ocorrencias.filter(o => o.data.slice(0, 7) === mk).sort((a, b) => b.data.localeCompare(a.data));
    html('ocorrencias', oc.length ? '<p class="t3">Registrados em ' + nomeMes(mk) + '</p><ul class="historico">' + oc.map(o => '<li><div><p class="t1">' + (o.tipo === 'falta' ? 'Falta sem atestado' : 'Atestado') + '</p><p class="t3x">' + dataCurta(o.data) + '</p></div>' + btnDel('ocorrencias', o.id) + '</li>').join('') + '</ul>' : '');
  }

  /* ============================================================
     Aviso rápido (com desfazer)
     ============================================================ */
  let toastTimer;
  function toast(msg, undo) {
    const t = $('.toast');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button type="button">desfazer</button>' : '');
    t.hidden = false;
    // dentro de um dialog aberto o aviso precisa estar na camada de cima
    const aberto = $('dialog[open]');
    (aberto || document.body).appendChild(t);
    if (undo) $('button', t).onclick = () => { undo(); salvar(); render(); t.hidden = true; };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 6000 : 3000);
  }

  /* ============================================================
     Navegação entre abas
     ============================================================ */
  function irPara(nome, rolar) {
    ui.view = nome;
    $$('.tab').forEach(t => {
      const on = t.dataset.view === nome;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on);
      if (on) t.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    render();
    const v = $('#view-' + nome);
    if (v) { v.classList.remove('is-entering'); void v.offsetWidth; v.classList.add('is-entering'); }
    if (rolar !== false && $('.nav').getBoundingClientRect().top <= 0) {
      window.scrollTo({ top: $('#app').offsetTop, behavior: 'smooth' });
    }
  }

  /* ============================================================
     Eventos
     ============================================================ */
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-view], [data-goto], [data-open], [data-del], [data-action], [data-mes-pag], .chip');
    if (!t) {
      // toque fora da folha fecha
      if (e.target.tagName === 'DIALOG') e.target.close();
      return;
    }
    if (t.dataset.view) irPara(t.dataset.view);
    else if (t.dataset.goto) irPara(t.dataset.goto);
    else if (t.dataset.open) { e.preventDefault(); abrir(t.dataset.open, t.dataset); }
    else if (t.dataset.del) { e.preventDefault(); apagarItem(t.dataset.del, t.dataset.id); }
    else if (t.dataset.mesPag) { ui.mesPag = t.dataset.mesPag; render(); }
    else if (t.classList.contains('chip')) {
      if (t.dataset.meses === 'outro') {
        const v = parseInt($('.outro__input').value, 10) || 3;
        state.reserva.meses = [2, 4, 6].includes(v) ? 3 : v;
        commit(); $('.outro__input').focus();
      } else { state.reserva.meses = +t.dataset.meses; commit(); }
    }
    else if (t.dataset.action) acao(t.dataset.action, t, e);
  });

  function acao(nome, el, e) {
    if (nome === 'salvar-setup') {
      const p = lerPerfil($('#view-setup [data-form-host="perfil"]'));
      if (!p) return;
      state.perfil = p;
      commit('Pronto, ' + (p.nome.split(' ')[0] || '') + '! Comece lançando suas despesas.');
      irPara('painel', false);
    }
    if (nome === 'ativar-avisos') {
      Notification.requestPermission().then(async r => {
        if (r !== 'granted') { renderAvisosCelular(); toast('Sem permissão para avisos. Dá para liberar depois nas configurações do navegador.'); return; }
        let ok = false;
        try { ok = await inscreverAvisos(true); } catch (e) { ok = false; }
        renderAvisosCelular();
        if (ok) toast('Avisos ativados. Deve chegar um aviso de teste agora.');
        else { toast('Avisos ativados enquanto o app está aberto.'); notificar('Avisos do Nova Safra ativados', 'Vamos avisar quando uma conta for lançada ou vencer.'); }
      }).catch(() => toast('Este navegador não deixou ativar os avisos.'));
    }
    if (nome === 'pular-conta') {
      const f = el.closest('[data-pendencia]');
      const l = state.lembretes.find(x => x.id === f.dataset.pendencia);
      if (!l) return;
      l.lancados = l.lancados || {}; l.lancados[f.dataset.mk] = 'pulado';
      commit('Ok, ' + l.titulo + ' de ' + nomeMes(f.dataset.mk) + ' não foi lançada', () => { delete l.lancados[f.dataset.mk]; });
    }
    if (nome === 'desfazer-auto') {
      const a = state.avisos.find(x => x.id === el.dataset.id);
      if (!a) return;
      state.despesas = state.despesas.filter(d => d.id !== a.despesa);
      state.avisos = state.avisos.filter(x => x !== a);
      commit('Lançamento desfeito. Ele não volta a ser lançado neste mês.');
    }
    if (nome === 'ok-avisos') { state.avisos = []; commit(); }
    if (nome === 'meta-usei') {
      const mt = state.metas.find(x => x.id === el.dataset.id);
      if (!mt) return;
      mt.usada = hojeISO();
      commit('Parabéns! “' + mt.nome + '” concluída', () => { delete mt.usada; });
    }
    if (nome === 'hist-tudo') { ui.histTudo = !ui.histTudo; renderDespesas(); }
    if (nome === 'extras') {
      const mk = ui.mesPag;
      const atual = (state.meses[mk] || {}).extras || 0;
      const novo = Math.min(Math.max(atual + (+el.dataset.delta), 0), C.tetoExtra(state.perfil));
      state.meses[mk] = Object.assign({}, state.meses[mk], { extras: novo });
      commit();
    }
    if (nome === 'exportar') {
      const texto = JSON.stringify(state, null, 2);
      const emMoldura = window.self !== window.top;
      if (!emMoldura) {
        const blob = new Blob([texto], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'nova-safra-copia-' + hojeISO() + '.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        toast('Cópia baixada. Guarde o arquivo num lugar seguro.');
      } else if (navigator.clipboard) {
        // aqui o download é bloqueado: copia o conteúdo para a pessoa colar num arquivo ou mensagem
        navigator.clipboard.writeText(texto)
          .then(() => toast('Cópia copiada. Cole numa nota ou mande para você mesmo no WhatsApp.'))
          .catch(() => toast('Não consegui copiar daqui. Abra o app pelo link no navegador para baixar a cópia.'));
      } else toast('Não consegui gerar a cópia neste navegador.');
    }
    if (nome === 'apagar') {
      // confirmação na própria tela: segundo toque em até 5 segundos
      if (!el.classList.contains('is-confirmando')) {
        el.classList.add('is-confirmando');
        el.dataset.texto = el.textContent;
        el.textContent = 'Toque de novo para apagar tudo';
        clearTimeout(el._t);
        el._t = setTimeout(() => { el.classList.remove('is-confirmando'); el.textContent = el.dataset.texto; }, 5000);
        return;
      }
      clearTimeout(el._t); el.classList.remove('is-confirmando'); el.textContent = el.dataset.texto;
      cancelarAvisos();
      state = vazio();
      $('dialog[open]') && $('dialog[open]').close();
      try { localStorage.removeItem(KEY); } catch (err) { /* nada */ }
      montarPerfil($('#view-setup [data-form-host="perfil"]'), perfilPadrao());
      render(); toast('Dados apagados.');
    }
  }

  function sincronizarModo(dlg) {
    const modo = ($('[name="modo"]:checked', dlg) || {}).value || 'auto';
    $$('[data-modo]', dlg).forEach(el => {
      const on = el.dataset.modo.split(' ').includes(modo);
      el.hidden = !on;
      $$('input, select', el).forEach(i => { i.disabled = !on; });
    });
    sincronizarLancarJa(dlg);
  }
  function sincronizarLancarJa(dlg) {
    const dia = parseInt(($('[name="dia"]', dlg) || {}).value, 10);
    const modo = ($('[name="modo"]:checked', dlg) || {}).value;
    const hj = hoje();
    const box = $('[data-bind="lancar-ja-box"]', dlg);
    const mostra = modo === 'auto' && dia >= 1 && dia <= hj.getDate();
    box.hidden = !mostra;
    $('input', box).disabled = !mostra;
    if (mostra) bind('lancar-ja-txt', 'Já paguei a de ' + nomeMes(C.mesKey(hj)) + ' (dia ' + dia + '): lançar também');
  }

  document.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('#sheet-despesa [name="pagoCom"]')) {
      const cred = t.value === 'credito';
      const box = $('#sheet-despesa .credito-campos');
      box.hidden = !cred;
      if (cred && !(state.cartoes || []).length) { box.hidden = true; t.checked = false; $('#sheet-despesa [name="pagoCom"][value="dinheiro"]').checked = true; $('#sheet-despesa').close(); abrir('cartao'); toast('Cadastre seu cartão primeiro. Depois é só lançar a compra.'); return; }
      atualizarDicaCredito();
    }
    if (t.matches('#sheet-despesa [name="cartao"], #sheet-despesa [name="parcelas"], #sheet-despesa [name="data"]')) atualizarDicaCredito();
    if (t.matches('#sheet-lembrete [name="modo"]')) sincronizarModo($('#sheet-lembrete'));
    if (t.matches('[data-bind-select="mes-pagamento"]')) { ui.mesPag = t.value; render(); }
    if (t.matches('[data-bind-select="mes-despesa"]')) { ui.mesDesp = t.value; render(); }
    if (t.matches('[data-bind-select="filtro"]')) { ui.filtro = t.value; render(); }
    if (t.matches('[data-bind-input="extras"]')) {
      const v = Math.min(Math.max(parseInt(t.value, 10) || 0, 0), C.tetoExtra(state.perfil));
      state.meses[ui.mesPag] = Object.assign({}, state.meses[ui.mesPag], { extras: v });
      t.value = v; commit();
    }
    if (t.matches('[data-bind-input="custo-mes"]')) {
      const v = num(t.value);
      state.reserva.custoMes = v > 0 ? Math.round(v) : null;
      commit();
    }
    if (t.matches('[data-action="importar"]') && t.files[0]) {
      const r = new FileReader();
      r.onload = () => {
        try {
          const s = JSON.parse(r.result);
          if (!s || !s.perfil || !Array.isArray(s.despesas)) throw new Error('formato');
          state = Object.assign(vazio(), s, { reserva: Object.assign(vazio().reserva, s.reserva || {}), metas: s.metas || [], cartoes: s.cartoes || [], avisos: s.avisos || [], notificados: s.notificados || {} });
          $('dialog[open]') && $('dialog[open]').close();
          commit('Cópia restaurada');
        } catch (err) { toast('Esse arquivo não parece ser uma cópia do Nova Safra.'); }
        t.value = '';
      };
      r.readAsText(t.files[0]);
    }
  });

  function atualizarDicaCredito() {
    const dlg = $('#sheet-despesa');
    const c = (state.cartoes || []).find(x => x.id === $('[name="cartao"]', dlg).value);
    const data = $('[name="data"]', dlg).value;
    const n = parseInt($('[name="parcelas"]', dlg).value, 10) || 1;
    const v = num($('[name="valor"]', dlg).value);
    if (!c || !data) { bind('credito-dica', ''); return; }
    const mk = C.mesFatura(data, c, 0);
    bind('credito-dica', (n > 1 && v > 0 ? n + 'x de ' + brl(v / n) + ', ' : '') + 'começa na fatura de ' + nomeMes(mk) + ' (vence dia ' + c.vencimento + ').');
  }

  document.addEventListener('input', e => {
    if (e.target.matches('#sheet-lembrete [name="dia"]')) sincronizarLancarJa($('#sheet-lembrete'));
    if (e.target.matches('#sheet-despesa [name="valor"]')) atualizarDicaCredito();
    if (e.target.matches('.outro__input')) {
      const v = Math.min(Math.max(parseInt(e.target.value, 10) || 0, 1), 24);
      if (e.target.value) { state.reserva.meses = v; salvar(); renderGuardar(); }
    }
  });

  document.addEventListener('submit', aoEnviar);

  /* ============================================================
     Abertura com animação no scroll
     ============================================================ */
  (function heroScroll() {
    const hero = $('.hero');
    if (!hero) return;
    const root = document.documentElement;
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    if (standalone) { root.classList.add('sem-hero'); return; }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let ticking = false;
    function update() {
      const distance = hero.offsetHeight - window.innerHeight;
      const p = distance > 0 ? Math.min(Math.max(window.scrollY / distance, 0), 1) : 0;
      root.style.setProperty('--p', p.toFixed(4));
      ticking = false;
    }
    window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener('resize', update);
    update();
  })();

  /* ============================================================
     Início
     ============================================================ */
  montarPerfil($('#view-setup [data-form-host="perfil"]'), perfilPadrao());
  if (state.perfil) processarContas();
  render();

  // virou o dia com o app aberto: lança o que venceu e recalcula
  let diaAberto = hojeISO();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && hojeISO() !== diaAberto) { diaAberto = hojeISO(); if (state.perfil) processarContas(); render(); }
  });

  // funciona sem internet depois da primeira visita
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
})();
