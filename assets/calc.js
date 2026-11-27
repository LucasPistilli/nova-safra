/* Nova Safra — cálculos (funções puras, sem tela)
   Tabelas de 2026:
   - INSS: Portaria Interministerial MPS/MF nº 13, de 09/01/2026
   - IRRF: tabela mensal vigente + redução da Lei 15.270/2025 (isenção até R$ 5.000)
   Tudo aqui é ESTIMATIVA: o contracheque da empresa é a referência final. */
(function (root) {
  'use strict';

  const r2 = n => Math.round(n * 100) / 100;

  /* ---------- INSS 2026 (progressivo por faixa) ---------- */
  const INSS_FAIXAS = [
    { ate: 1621.00, aliq: 0.075 },
    { ate: 2902.84, aliq: 0.09 },
    { ate: 4354.27, aliq: 0.12 },
    { ate: 8475.55, aliq: 0.14 },
  ];

  function inss(base) {
    let total = 0, piso = 0;
    for (const f of INSS_FAIXAS) {
      if (base <= piso) break;
      total += (Math.min(base, f.ate) - piso) * f.aliq;
      piso = f.ate;
    }
    return r2(total);
  }

  /* ---------- IRRF 2026 ---------- */
  const IR_FAIXAS = [
    { ate: 2428.80, aliq: 0,     ded: 0 },
    { ate: 2826.65, aliq: 0.075, ded: 182.16 },
    { ate: 3751.05, aliq: 0.15,  ded: 394.16 },
    { ate: 4664.68, aliq: 0.225, ded: 675.49 },
    { ate: Infinity, aliq: 0.275, ded: 908.73 },
  ];
  const IR_DEPENDENTE = 189.59;
  const IR_SIMPLIFICADO = 607.20;

  function irrf(bruto, inssValor, dependentes) {
    const deducaoLegal = inssValor + (dependentes || 0) * IR_DEPENDENTE;
    const base = Math.max(bruto - Math.max(deducaoLegal, IR_SIMPLIFICADO), 0);
    const f = IR_FAIXAS.find(x => base <= x.ate);
    let imposto = Math.max(base * f.aliq - f.ded, 0);
    // redução da Lei 15.270/2025, calculada sobre o rendimento tributável do mês
    let reducao = 0;
    if (bruto <= 5000) reducao = 312.89;
    else if (bruto <= 7350) reducao = 978.62 - 0.133145 * bruto;
    imposto = Math.max(imposto - Math.min(reducao, imposto), 0);
    return r2(imposto);
  }

  /* ---------- Datas ---------- */
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const mesKey = d => iso(d).slice(0, 7);
  const diasEntre = (a, b) => Math.round((parse(iso(b)) - parse(iso(a))) / 86400000);
  const diasNoMes = (y, m) => new Date(y, m + 1, 0).getDate();

  /* meses (YYYY-MM) cobertos pela safra, do início ao fim */
  function mesesDaSafra(perfil) {
    const out = [];
    const ini = parse(perfil.inicio), fim = parse(perfil.fim);
    const d = new Date(ini.getFullYear(), ini.getMonth(), 1);
    while (d <= fim && out.length < 24) { out.push(mesKey(d)); d.setMonth(d.getMonth() + 1); }
    return out;
  }

  /* duração da safra em meses (com fração), usada no planejamento anual */
  function duracaoMeses(perfil) {
    return Math.max(diasEntre(parse(perfil.inicio), parse(perfil.fim)) + 1, 1) / 30.44;
  }

  /* fração do mês em que a pessoa está contratada (mês de entrada/saída quebrado) */
  function fracaoMes(perfil, mk) {
    const [y, m] = mk.split('-').map(Number);
    const total = diasNoMes(y, m - 1);
    const ini = parse(perfil.inicio), fim = parse(perfil.fim);
    const a = new Date(Math.max(new Date(y, m - 1, 1), ini));
    const b = new Date(Math.min(new Date(y, m - 1, total), fim));
    const dias = diasEntre(a, b) + 1;
    return Math.min(Math.max(dias / total, 0), 1);
  }

  /* ---------- Escala de trabalho ----------
     6x1   → trabalha de segunda a sábado
     5x2   → trabalha de segunda a sexta
     12x36 → trabalha um dia sim, outro não, contando a partir do primeiro dia de trabalho
     outra → a pessoa informa quantos dias trabalha por mês */
  const ESCALAS = {
    '6x1': 'Segunda a sábado (6x1)',
    '5x2': 'Segunda a sexta (5x2)',
    '12x36': '12x36',
    'outra': 'Outra escala',
  };

  const tetoExtra = perfil => (perfil.tetoExtra > 0 ? perfil.tetoExtra : Infinity);

  /* dias de trabalho previstos pela escala dentro do contrato, num mês */
  function diasDeTrabalho(perfil, mk) {
    const [y, m] = mk.split('-').map(Number);
    const total = diasNoMes(y, m - 1);
    const ini = parse(perfil.inicio), fim = parse(perfil.fim);
    const a = new Date(Math.max(new Date(y, m - 1, 1), ini));
    const b = new Date(Math.min(new Date(y, m - 1, total), fim));
    const escala = perfil.escala || 'outra';
    if (b < a) return 0;
    if (escala === 'outra') return Math.round((perfil.diasTrabalho || 0) * fracaoMes(perfil, mk));
    const ref = parse(perfil.primeiroPlantao || perfil.inicio);
    let n = 0;
    for (const d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) {
      const dow = d.getDay();
      if (escala === '6x1' && dow !== 0) n++;
      else if (escala === '5x2' && dow !== 0 && dow !== 6) n++;
      else if (escala === '12x36' && ((diasEntre(ref, d) % 2) + 2) % 2 === 0) n++;
    }
    return n;
  }

  /* ---------- Salário de um mês ---------- */
  function salarioMes(perfil, mk, mesInfo, ocorrencias) {
    const frac = fracaoMes(perfil, mk);
    const plantao = perfil.escala === '12x36';
    const diasEscala = diasDeTrabalho(perfil, mk);
    // salário: horas mensais do contrato (ex.: 220h) em todas as escalas.
    // a escala define os dias trabalhados (cartão alimentação, refeitório, faltas).
    // no 12x36, uma falta é um dia de 12h; nas demais, 1/30 das horas do mês.
    const horasMes = perfil.horasMes || 220;
    const horasPlantao = 12;
    const horasNormais = horasMes * frac;
    const horasDia = plantao ? horasPlantao : horasMes / 30;
    const extras = Math.min(Math.max(+mesInfo.extras || 0, 0), tetoExtra(perfil));
    const doMes = ocorrencias.filter(o => o.data.slice(0, 7) === mk);
    const faltas = doMes.filter(o => o.tipo === 'falta').length;
    const atestados = doMes.filter(o => o.tipo === 'atestado').length;

    const vNormal = r2(horasNormais * perfil.valorHora);
    const vExtra = r2(extras * perfil.valorHora * 1.5);
    const descFaltas = r2(faltas * horasDia * perfil.valorHora);
    const bruto = r2(Math.max(vNormal + vExtra - descFaltas, 0));
    const vInss = inss(bruto);
    const vIr = irrf(bruto, vInss, perfil.dependentes);

    const diasTrab = Math.max(diasEscala - faltas - atestados, 0);
    // refeitório: descontado em folha, por dia trabalhado (não mexe na base do INSS/IR)
    const refeitorio = r2(diasTrab * (perfil.refeitorioDia || 0));
    const liquido = r2(bruto - vInss - vIr - refeitorio);
    const cartaoCredito = r2(diasTrab * (perfil.cartaoDia || 0));
    const cartaoSaldo = cartaoCredito;

    return {
      mes: mk, frac, plantao, diasEscala, horasPlantao, horasNormais, extras, faltas, atestados,
      vNormal, vExtra, descFaltas, bruto, inss: vInss, ir: vIr, refeitorio, liquido,
      diasTrab, cartaoCredito, cartaoSaldo,
    };
  }

  /* ---------- Fim da safra (verbas de contrato por prazo determinado) ---------- */
  function fimDeSafra(perfil, brutoMedio) {
    const meses = Math.round(duracaoMeses(perfil));
    const decimo = r2(brutoMedio * meses / 12);
    const ferias = r2(brutoMedio * meses / 12);
    const terco = r2(ferias / 3);
    const fgts = r2(brutoMedio * 0.08 * duracaoMeses(perfil));
    return { meses, decimo, ferias, terco, fgts, total: r2(decimo + ferias + terco + fgts) };
  }

  /* ---------- Cartão de crédito ----------
     Compra feita ANTES do dia de fechamento entra na fatura que fecha naquele mês;
     no dia do fechamento ou depois, vai para a seguinte. Se o vencimento é num dia
     menor ou igual ao fechamento, a fatura vence no mês seguinte ao fechamento. */
  function mesFatura(dataCompra, cartao, parcela) {
    const d = parse(dataCompra);
    let m = d.getMonth() + (d.getDate() >= cartao.fechamento ? 1 : 0);
    if (cartao.vencimento <= cartao.fechamento) m += 1;
    return mesKey(new Date(d.getFullYear(), m + (parcela || 0), 1));
  }

  /* valor de cada parcela; a primeira leva o arredondamento */
  function parcelas(valor, n) {
    n = Math.max(1, n || 1);
    const base = Math.floor(valor / n * 100) / 100;
    const out = Array(n).fill(base);
    out[0] = r2(valor - base * (n - 1));
    return out;
  }

  /* { 'YYYY-MM': total } da fatura de um cartão (ou de todos, sem cartaoId) */
  function faturas(state, cartaoId) {
    const tot = {};
    (state.despesas || []).forEach(d => {
      if (d.pagoCom !== 'credito') return;
      if (cartaoId && d.cartao !== cartaoId) return;
      const c = (state.cartoes || []).find(x => x.id === d.cartao);
      if (!c) return;
      parcelas(d.valor, d.parcelas).forEach((v, i) => {
        const mk = mesFatura(d.data, c, i);
        tot[mk] = r2((tot[mk] || 0) + v);
      });
    });
    return tot;
  }

  /* ---------- Dinheiro do mês ---------- */
  function resumoMes(state, mk) {
    const p = state.perfil;
    const sal = salarioMes(p, mk, state.meses[mk] || {}, state.ocorrencias);
    const despesas = state.despesas.filter(d => d.data.slice(0, 7) === mk);
    const gastoTotal = r2(despesas.reduce((s, d) => s + d.valor, 0));
    const gastoCartao = r2(despesas.filter(d => d.pagoCom === 'cartao').reduce((s, d) => s + d.valor, 0));
    const gastoCredito = r2(despesas.filter(d => d.pagoCom === 'credito').reduce((s, d) => s + d.valor, 0));
    const gastoDinheiro = r2(gastoTotal - gastoCartao - gastoCredito);
    // a fatura que vence neste mês sai do dinheiro da conta
    const fatura = faturas(state)[mk] || 0;
    const recebidos = state.recebimentos.filter(r => r.data.slice(0, 7) === mk);
    const recebido = r2(recebidos.reduce((s, r) => s + r.valor, 0));
    const entrada = recebido > 0 ? recebido : sal.liquido;
    const guardadoMes = r2(state.reserva.movimentos.filter(m => m.data.slice(0, 7) === mk).reduce((s, m) => s + m.valor, 0));
    const saldoConta = r2(entrada - gastoDinheiro - guardadoMes - fatura);
    const saldoCartao = r2(sal.cartaoSaldo - gastoCartao);
    return { sal, despesas, gastoTotal, gastoCartao, gastoCredito, gastoDinheiro, fatura, recebido, entrada, usandoEstimativa: recebido === 0, guardadoMes, saldoConta, saldoCartao, saldo: r2(saldoConta + Math.max(saldoCartao, 0)) };
  }

  function porCategoria(despesas) {
    const m = {};
    despesas.forEach(d => { m[d.categoria] = (m[d.categoria] || 0) + d.valor; });
    return Object.entries(m).map(([cat, v]) => ({ cat, valor: r2(v) })).sort((a, b) => b.valor - a.valor);
  }

  /* próximo dia de pagamento a partir de hoje */
  function proximoPagamento(perfil, hoje) {
    const dias = (perfil.diasPagamento || []).filter(n => n >= 1 && n <= 31).sort((a, b) => a - b);
    if (!dias.length) return null;
    for (let k = 0; k < 3; k++) {
      const y = hoje.getFullYear(), m = hoje.getMonth() + k;
      for (const d of dias) {
        const dt = new Date(y, m, Math.min(d, diasNoMes(new Date(y, m, 1).getFullYear(), new Date(y, m, 1).getMonth())));
        if (diasEntre(hoje, dt) >= 0) return { data: dt, dias: diasEntre(hoje, dt) };
      }
    }
    return null;
  }

  const api = { mesFatura, parcelas, faturas, ESCALAS, tetoExtra, diasDeTrabalho, inss, irrf, salarioMes, resumoMes, porCategoria, mesesDaSafra, duracaoMeses, fracaoMes, fimDeSafra, proximoPagamento, parse, iso, mesKey, diasEntre, diasNoMes, r2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(this);
