import { instanteBrt, lerSaldosDaColeta } from './saldos.mjs';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const razoes = {
  sem_coleta: 'Nenhuma coleta registrada para esta conta.',
  conta_ambigua: 'O lote trouxe mais de uma conta. Falta identificar qual pertence à base.',
  saldo_ausente: 'A fonte não informou saldo para esta conta no lote.',
  extrato_pendente: 'Falta comprovar a continuidade do extrato da conta desde a abertura certificada.',
  comprovada: 'Abertura conferida para este manifesto.',
};
function el(tag, texto, estilo) {
  const n = document.createElement(tag);
  if (texto != null) n.textContent = texto;
  if (estilo) n.style.cssText = estilo;
  return n;
}
function link(texto, href) {
  const a = el('a', texto, 'color:#432274;font-size:13px;text-underline-offset:2px');
  a.href = href;
  return a;
}

export function saldosColetaView(of, agora, detalhar) {
  const modelo = lerSaldosDaColeta(of?.saldos, agora);
  if (!modelo) return null;
  const sec = el('section', null, 'background:white;border:1px solid #dad6ce;border-radius:15px;padding:16px;display:grid;gap:10px;min-width:0');
  sec.setAttribute('aria-label', 'Saldos informados pelo Open Finance');
  const cab = el('div', null, 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap');
  cab.append(el('h2', detalhar ? 'Saldos e projeção' : 'Saldos informados', 'margin:0;font-size:19px'),
    detalhar ? link('Voltar ao Hoje', './hoje.html') : link('Ver detalhes da abertura', './hoje.html?saldos=1'));
  sec.append(cab);
  const lista = el('div', null, 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr));gap:8px');
  for (const c of modelo.contas) {
    const card = el('article', null, 'min-width:0;border:1px solid #dad6ce;border-radius:10px;overflow:hidden');
    card.append(el('h3', c.banco + ' · Conta corrente', 'margin:0;padding:8px 10px;background:#f3f2ee;font-size:13px'));
    const duplo = el('dl', null, 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin:0');
    const metaCertificada = [c.diaCertificado, c.idadeCertificado, c.manifesto && 'base ' + c.manifesto].filter(Boolean).join(' · ');
    const colunas = [
      ['Saldo observado', c.observado, c.observado === null ? 'Saldo ausente na fonte' : [c.fonte, c.idade, c.cache && 'cache'].filter(Boolean).join(' · ')],
      ['Saldo certificado', c.certificado, c.certificado === null ? 'Sem base certificada' : metaCertificada],
    ];
    for (const [rotulo, valor, meta] of colunas) {
      const coluna = el('div', null, 'padding:9px 10px;overflow-wrap:anywhere');
      if (duplo.children.length) coluna.style.borderLeft = '1px solid #dad6ce';
      coluna.append(el('dt', rotulo, 'font-size:11px;color:#454952;font-weight:600'),
        el('dd', valor === null ? '—' : brl.format(valor), 'margin:3px 0 2px;font-size:18px;font-weight:700'),
        el('dd', meta, 'margin:0;font-size:11px;color:#555b67'));
      duplo.append(coluna);
    }
    card.append(duplo);
    if (detalhar) {
      const estilo = 'margin:0;padding:1px 10px 10px;font-size:12px;color:#454952';
      card.append(el('p', razoes[c.cobertura], estilo));
      if (c.saldoBase !== null && (c.saldoBase !== c.certificado || c.diaSaldoBase !== c.diaCertificado)) {
        card.append(el('p', 'Saldo na base do Caderno: ' + brl.format(c.saldoBase) +
          (c.diaSaldoBase ? ' em ' + c.diaSaldoBase : '') + '.', estilo));
      }
    }
    lista.append(card);
  }
  sec.append(lista);

  const abertas = modelo.contas.filter(c => c.cobertura !== 'comprovada');
  const base = modelo.base ? ' A projeção continua com a análise de ' + modelo.base + '.' : '';
  if (modelo.coleta && abertas.length) {
    const aviso = el('div', null, 'padding:10px 12px;border:1px solid #e8c98a;border-radius:9px;background:#fff1d6;color:#51330d;font-size:13px');
    aviso.append(el('strong', 'Abertura bloqueada'), el('p',
      abertas.map(c => c.banco + ' — ' + razoes[c.cobertura]).join(' ') + base, 'margin:4px 0 0'));
    sec.append(aviso);
  }
  if (detalhar) {
    const rodada = el('div', null, 'border-top:1px solid #dad6ce;padding-top:12px;font-size:13px');
    const coleta = instanteBrt(modelo.coleta?.capturado_em)?.texto;
    const r = of.resposta ?? of.ultima?.resultado;
    const conciliacao = r?.aplicado ? 'Aplicação registrada.'
      : r?.projecao?.estado === 'erro' ? 'A atualização não foi aplicada. A projeção permaneceu na última base.'
        : 'Aguardando aplicação.';
    rodada.append(el('h3', 'Etapas da rodada', 'margin:0 0 8px'),
      el('p', coleta ? 'Coleta: ' + coleta + ' · manifesto ' + modelo.coleta.manifesto : 'Sem coleta registrada.', 'margin:6px 0'),
      el('p', 'Conciliação: ' + conciliacao, 'margin:6px 0'),
      el('p', modelo.base ? 'Base da projeção: ' + modelo.base + ' · análise ' + (modelo.projecao?.versao ?? 'sem versão') : 'Base da projeção indisponível.', 'margin:6px 0'),
      link('Ver base da projeção', './projecao.html'));
    sec.append(rodada);
  }
  return sec;
}
