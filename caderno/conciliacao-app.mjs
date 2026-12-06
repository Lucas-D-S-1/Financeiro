const motivos = {
  par_exato: 'Par exato', data_proxima: 'Data com um dia de diferença', data_divergente: 'Datas divergentes',
  conta_sem_prova: 'Identidade da conta sem prova', ciclo_sem_prova: 'Ciclo sem prova',
  ciclo_divergente: 'Ciclos diferentes', parcela_sem_prova: 'Parcela a comprovar',
  data_sem_prova: 'Data sem prova', banco_pendente: 'Ainda pendente no banco',
  movimento_especial: 'Pagamento, crédito, câmbio ou transferência', mes_fechado: 'Mês fechado ou fora do mês aberto',
  restricao_registrada: 'Restrição registrada no lançamento', sem_par: 'Sem par proposto',
  multiplos_pares: 'Mais de um par possível', valor_divergente: 'Valores diferentes',
  divergencia_vinculo: 'O banco alterou um vínculo anterior',
};
const porManifesto = new Set(['mes_fechado','movimento_especial','valor_divergente','ciclo_divergente','divergencia_vinculo']);
const brl = new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'});
const ddmm = v => typeof v === 'string' ? v.slice(0,10).split('-').reverse().join('/') : '—';
const valor = v => typeof v === 'number' ? brl.format(Math.abs(v)) : '—';
const relogio = new Intl.DateTimeFormat('pt-BR', {timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'});
const banco = b => b === 'Itau' ? 'Itaú' : b;
const destino = (aba = '') => './conciliacao.html' + (aba ? '?aba=' + aba : '');

function no(tag, texto, classe) {
  const el = document.createElement(tag);
  if (texto != null) el.textContent = texto;
  if (classe) el.className = classe;
  return el;
}
function link(rota,texto,destaque = false) {
  const el = no('a',texto,'acao' + (destaque ? ' primario' : ''));
  el.href = rota;
  return el;
}
function botao(texto, acao, destaque = false) {
  const el = no('button',texto,destaque ? 'primario' : '');
  el.type = 'button';
  el.onclick = acao;
  return el;
}
function nota(texto) { return no('p',texto,'conciliacao-meta'); }
function acoes(...filhos) {
  const linha = no('div',null,'conciliacao-acoes');
  linha.append(...filhos);
  return linha;
}

function servidor(rota, corpo) {
  if (window.parent === window || window.parent.location.origin !== location.origin ||
      window.parent.cadernoPerfil?.() !== 'Lucas' || typeof window.parent.cadernoConciliacao !== 'function') {
    return Promise.reject(Object.assign(new Error('Sessão do Caderno necessária'),{estado:'sessao'}));
  }
  return window.parent.cadernoConciliacao(rota, corpo);
}

function resumo(cartao, dados) {
  const rodada = dados.rodada;
  const texto = rodada?.estado === 'falhou' ? 'A coleta diária falhou.'
    : rodada?.estado === 'sem_recibo' ? 'A rodada terminou sem aplicação financeira.'
    : rodada ? `${rodada.pares} aplicado(s) pelo robô · ${dados.pendentes_total} a conferir`
    : dados.cron_ativo ? 'Aguardando a rodada das 12h30 BRT.' : 'A rodada diária está desativada.';
  const detalhe = rodada?.projecao === 'abertura_pendente' ? 'A projeção anterior segue em uso. Falta comprovar a abertura.'
    : rodada?.recibo ? `Consulta às ${relogio.format(new Date(rodada.em))} BRT · recibo ${rodada.recibo}`
    : `${dados.pendentes_total} item(ns) no manifesto mais recente.`;
  cartao.replaceChildren(no('h2','Rodada de hoje · 12h30 BRT'), no('p',texto), nota(detalhe),
    acoes(link(destino(),'A conferir',true), link(destino('aplicados'),'Aplicados pelo robô')));
}

export function cardRodada() {
  const cartao = no('section',null,'conciliacao conciliacao-card conciliacao-rodada');
  cartao.setAttribute('aria-label','Rodada de hoje');
  cartao.append(no('h2','Rodada de hoje · 12h30 BRT'), nota('Consultando a rodada…'));
  servidor('/rodada').then(d => resumo(cartao,d)).catch(() => {
    cartao.replaceChildren(no('h2','Rodada de hoje · 12h30 BRT'), nota('A rodada está indisponível no momento.'),
      acoes(link(destino(),'A conferir'),link(destino('aplicados'),'Aplicados pelo robô')));
  });
  return cartao;
}

function lado(titulo,l,referencia) {
  const el = no('div',null,'conciliacao-lado');
  el.append(nota(titulo));
  if (!l) return el.append(no('strong','Sem par proposto')), el;
  el.append(no('strong',l.descricao || 'Lançamento'),no('b',valor(l.valor)),
    nota([ddmm(l.dia),referencia,l.parcelas > 1 ? `${l.parcela}/${l.parcelas}` : null].filter(Boolean).join(' · ')));
  return el;
}
function parView(par) {
  const row = no('article',null,'conciliacao-card');
  const topo = no('div',null,'conciliacao-par-topo');
  const titulo = no('div');
  const rotulo = par.acao === 'separar' ? 'Par descartado'
    : par.acao === 'adiar' ? 'Adiado' : par.acao === 'desfazer' ? 'Desfeito'
    : motivos[par.motivo] || 'Revisão necessária';
  titulo.append(no('h3',par.banco.descricao || 'Lançamento'),
    no('span',rotulo,'conciliacao-motivo'));
  topo.append(titulo,no('span',`${par.pontos}/100`,'conciliacao-nota'));
  const lados = no('div',null,'conciliacao-pares');
  const cartao = `${banco(par.banco.banco)} · ${par.banco.produto === 'cartao' ? 'cartão' : 'conta'}`;
  lados.append(lado('Open Finance',par.banco,cartao),
    lado('Lançamento no Caderno',par.acao === 'separar' ? null : par.painel,cartao));
  row.append(topo,lados,nota(`Caixa ${par.mes_caixa || 'a conferir'}${par.vencimento ? ` · Vencimento ${ddmm(par.vencimento)}` : ''}`));
  return row;
}

function faturasView(faturas) {
  const dl = no('details',null,'conciliacao-card');
  dl.append(no('summary','Cobertura das faturas'));
  const lista = no('ul');
  for (const f of faturas) {
    const cobertura = { integral:'Cobertura integral', parcial:'Cobertura parcial', sem_documento:'Sem fatura nativa' }[f.cobertura];
    lista.append(no('li',`${banco(f.banco)} · vence ${ddmm(f.vencimento)} · caixa ${f.mes_caixa || 'a conferir'} · ${cobertura}${f.total_nativo === null ? '' : ` · ${valor(f.total_nativo)}`}${f.fechada_no_banco ? ' · Fechada no banco em ' + ddmm(f.fechamento_nativo) : f.fechamento_registrado ? ' · Fechamento registrado' : ''}`));
  }
  dl.append(lista);
  if (!faturas.length) dl.append(nota('Sem ciclos para conferir no manifesto atual.'));
  return dl;
}

const raiz = document.getElementById('conciliacao-app');

if (raiz) {
  if (window.parent === window) {
    location.replace('./#conciliacao.html' + location.search);
  } else {
    montar();
  }
}

function montar() {
  const aba = new URLSearchParams(location.search).get('aba') || '';
  const selecionados = new Map();
  const estado = no('p',null,'conciliacao-erro');
  estado.setAttribute('role','status');
  let dados, ocupado = false, pendenteRetry;
  const nav = no('nav');
  nav.setAttribute('aria-label','Conciliação');
  for (const [rota,rotulo] of [['','A conferir'],['aplicados','Aplicados pelo robô'],['manifestos','Exigem manifesto']]) {
    const a = link(destino(rota),rotulo);
    if (rota === aba) a.setAttribute('aria-current','page');
    nav.append(a);
  }
  const topo = no('header',null,'conciliacao-topo');
  const nome = aba === 'aplicados' ? 'Aplicados pelo robô' : aba === 'manifestos' ? 'Exigem manifesto' : 'A conferir';
  topo.append(no('h1',nome),link('./hoje.html','Voltar ao Hoje'));
  const conteudo = no('div');
  raiz.append(topo,nav,estado,conteudo);

  const erros = {
    sessao:'Abra esta opção pelas Minhas no Caderno.', proposta_mudou:'A proposta mudou. Confira os novos dados antes de decidir.',
    revisao:'Uma referência ou o mês mudou. Este recibo exige revisão pontual.',
    conflito:'Esta solicitação já tem uma decisão registrada.',
  };

  async function carregar() {
    conteudo.setAttribute('aria-busy','true');
    try {
      dados = await servidor('/pendencias');
      desenhar();
    } catch (e) {
      estado.textContent = erros[e.estado] || 'Não foi possível consultar a conciliação.';
      conteudo.replaceChildren(botao('Tentar de novo',carregar));
    } finally {
      conteudo.removeAttribute('aria-busy');
    }
  }

  async function agir(rota,corpo) {
    if (ocupado) return;
    ocupado = true;
    const chave = JSON.stringify([rota,corpo]);
    if (pendenteRetry?.chave !== chave) pendenteRetry = {chave, id:crypto.randomUUID()};
    estado.textContent = 'Registrando decisão…';
    const botoes = [...conteudo.querySelectorAll('button:not(:disabled),input:not(:disabled)')];
    for (const b of botoes) b.disabled = true;
    try {
      const r = await servidor(rota,{...corpo,solicitacao:pendenteRetry.id});
      pendenteRetry = null;
      estado.textContent = {
        aprovado:`Vínculo confirmado · recibo ${r.recibo_id}.`, separar:'Par descartado. A linha bancária permanece na fila.',
        adiar:'Item adiado.', desfeito:'Conciliação desfeita. Os itens voltaram à fila.',
      }[r.estado] || 'Decisão registrada.';
      selecionados.clear();
      await carregar();
    } catch (e) {
      estado.textContent = erros[e.estado] || 'Não foi possível confirmar. Tente a mesma ação de novo.';
      if (e.estado === 'proposta_mudou') { selecionados.clear(); pendenteRetry = null; await carregar(); }
    } finally {
      ocupado = false;
      for (const b of botoes) b.disabled = false;
    }
  }

  function confirmar(titulo,descricao,acao) {
    const modal = no('dialog',null,'conciliacao conciliacao-dialog');
    modal.setAttribute('aria-labelledby','conciliacao-confirmar');
    const h = no('h2',titulo);
    h.id = 'conciliacao-confirmar';
    const fechar = botao('Cancelar',() => modal.close());
    fechar.autofocus = true;
    modal.append(h,descricao,acoes(fechar,botao('Confirmar',() => { modal.close(); acao(); },true)));
    modal.addEventListener('close',() => modal.remove(),{once:true});
    document.body.append(modal);
    modal.showModal();
  }

  function desenhar() {
    const grade = no('div',null,'conciliacao-grade'), lista = no('div',null,'conciliacao-lista');
    const resumoFila = no('section',null,'conciliacao-card');
    resumo(resumoFila,dados);
    conteudo.replaceChildren(resumoFila,grade);
    const lateral = no('aside',null,'conciliacao-lista');
    const aviso = no('section',null,'conciliacao-card');
    aviso.append(no('h2','Exigem manifesto'),nota(`${dados.manifesto_total} item(ns) fora das decisões rápidas.`),
      link(destino('manifestos'),'Ver os itens'));
    lateral.append(aviso,faturasView(dados.faturas));
    grade.append(lista,lateral);

    if (aba === 'aplicados') {
      const grupos = new Map();
      for (const a of dados.aplicados.filter(x => x.modo === 'robo')) {
        if (!grupos.has(a.execucao)) grupos.set(a.execucao,[]);
        grupos.get(a.execucao).push(a);
      }
      if (!grupos.size) lista.append(nota('Nenhuma aplicação diária com recibo no período.'));
      for (const [id,itens] of grupos) {
        const cab = no('section',null,'conciliacao-card');
        const primeiro = itens[0];
        cab.append(no('h2',primeiro.revertido_em ? 'Rodada desfeita' : `Rodada de ${ddmm(primeiro.criado_em)}`),
          no('p',`Recibo ${id} · manifesto ${primeiro.manifesto}`,'conciliacao-recibo'),
          nota(`${primeiro.pares_total} vínculo(s) · política ${primeiro.politica} · limiar ≥ ${primeiro.limiar}`));
        if (!primeiro.revertido_em && itens.every(x => x.par.mes_caixa === dados.mes_aberto)) {
          cab.append(acoes(botao('Desfazer rodada',() => confirmar('Desfazer conciliação',
            no('p',`Os ${primeiro.pares_total} vínculos serão desfeitos. As compras originais ficam no Extrato.`),
            () => agir(`/recibos/${id}/desfazer`,{})))));
        }
        if (itens.length < primeiro.pares_total) cab.append(nota(`Mostrando ${itens.length} de ${primeiro.pares_total} vínculos deste recibo.`));
        lista.append(cab,...itens.map(a => parView(a.par)));
      }
      return;
    }

    const pendentes = dados.pendentes.filter(p => porManifesto.has(p.motivo) === (aba === 'manifestos'));
    const barra = no('section',null,'conciliacao-card');
    barra.append(no('strong',`${pendentes.length} item(ns) nesta lista`));
    lista.append(barra);
    let revisar;
    if (aba === 'manifestos') {
      barra.append(nota('Histórico, mês fechado e divergências dependem de aprovação da lista exata.'),
        nota(dados.coleta ? `Manifesto ${dados.coleta.id} · coletado em ${ddmm(dados.coleta.em)}` : 'Sem coleta vigente.'));
    } else {
      revisar = botao('Revisar lote (0)',() => {
        const itens = [...selecionados.values()];
        const descricao = no('ul');
        for (const item of itens) descricao.append(no('li',`${item.banco.descricao} · ${valor(item.banco.valor)} · ${item.pontos}/100`));
        confirmar('Aprovar pares selecionados',descricao,
          () => agir('/lote',{itens:itens.map(({item,versao})=>({item,versao}))}));
      });
      revisar.disabled = selecionados.size === 0;
      barra.append(nota(`Lote disponível para pares elegíveis com ${dados.limiar} pontos ou mais.`),revisar);
    }

    for (const par of pendentes) {
      const row = parView(par);
      if (aba !== 'manifestos') {
        const botoes = acoes();
        const decidir = acao => agir(`/pendencias/${par.item}/decisao`,{acao,versao:par.versao});
        if (par.clicavel) botoes.append(botao('Aprovar',() => decidir('aprovar'),true));
        if (par.painel && par.acao !== 'separar') botoes.append(botao('Não é este',() => decidir('separar')));
        if (par.acao !== 'adiar' && par.acao !== 'separar') botoes.append(botao('Adiar',() => decidir('adiar')));
        if (par.motivo === 'sem_par' && par.mes_caixa === dados.mes_aberto && window.parent.cadernoRascunhoCompra) {
          botoes.append(botao('Lançar como novo',() => window.parent.cadernoRascunhoCompra(par)));
        }
        if (par.lote) {
          const seletor = no('input');
          seletor.type = 'checkbox';
          seletor.checked = selecionados.has(par.item);
          seletor.onchange = () => {
            if (seletor.checked && selecionados.size < 50) selecionados.set(par.item,par);
            else if (!seletor.checked) selecionados.delete(par.item);
            else seletor.checked = false;
            revisar.disabled = !selecionados.size;
            revisar.textContent = `Revisar lote (${selecionados.size})`;
          };
          const rotulo = no('label');
          rotulo.append(seletor, ' Selecionar para lote');
          botoes.append(rotulo);
        }
        row.append(botoes);
      }
      lista.append(row);
    }
  }
  void carregar();
}
