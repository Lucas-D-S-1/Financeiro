import { capturarTrecho, recortarFoto, sugestaoLocal } from './compra-captura.mjs';
import { saneiaTrecho } from './compra-trecho.mjs';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const simbolos = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => simbolos[c]);
const moeda = cents => brl.format(cents / 100);
const decimal = cents => cents ? (cents / 100).toFixed(2).replace('.', ',') : '';
const dataPt = data => data?.split('-').reverse().join('/') || '—';
const mesPt = data => data ? data.slice(5, 7) + '/' + data.slice(0, 4) : '—';
const produto = p => p === 'cartao' ? 'cartão' : 'conta';
const mensagens = {
  campos_invalidos: 'Confira a data, a conta ou cartão, o valor e os campos opcionais.',
  categoria_invalida: 'Escolha uma categoria disponível.',
  ciclo_invalido: 'Escolha o mês indicado pelo ciclo ou o mês adjacente de uma fatura aberta.',
  exige_manifesto: 'Esta compra pertence ao histórico ou a um ciclo fechado. A alteração exige manifesto.',
  parser_desligado: 'A interpretação está desligada. Confira os campos e continue.',
  parser_indisponivel: 'A interpretação está indisponível. Confira os campos e continue.',
  cota: 'As 30 tentativas de hoje foram usadas. Você pode preencher os campos e confirmar.',
  trecho_invalido: 'Use só data, valores com moeda, forma de pagamento e parcela na prévia.',
  previa_alterada: 'O ledger ou o ciclo mudou. Revise a compra antes de confirmar.',
  previa_expirada: 'A revisão expirou. Revise os campos novamente.',
  duplicata: 'Confira os lançamentos parecidos e marque a opção se for outra compra.',
  vinculo_posterior: 'A compra recebeu uma alteração ou vínculo. A reversão exige conferência.',
  recibo_inexistente: 'Recibo indisponível.',
  indisponivel: 'O Caderno não respondeu. Tente de novo.',
  sessao: 'Sua sessão expirou. Entre novamente no Caderno.',
};

const botao = (texto, acao, classe = '') =>
  `<button type="button" class="${classe}" data-acao="${acao}">${texto}</button>`;
const entrada = (nome, label, attrs, value) =>
  `<label>${label}<input name="${nome}" ${attrs} value="${esc(value)}"></label>`;
const opcao = (valor, titulo, ativa) =>
  `<option value="${esc(valor)}"${ativa ? ' selected' : ''}>${esc(titulo)}</option>`;
const campo = (nome, label, opcoes) => `<label>${label}<select name="${nome}">${opcoes}</select></label>`;

function api() {
  try { return window.parent !== window && typeof window.parent.cadernoCompras === 'function'
    && window.cadernoCaixaEscopoAtivo?.(); }
  catch { return false; }
}

export const origemCaderno = o => /^caderno(?:·|$)/.test(String(o || ''));

export function acaoCompra(abrir) {
  const b = document.createElement('button');
  b.type = 'button';
  b.style.cssText = 'width:fit-content;min-height:44px;padding:9px 13px;border:1px solid #9ebd37;border-radius:9px;background:#c8f04a;color:#16171a;font-weight:650;white-space:nowrap;cursor:pointer';
  b.setAttribute('aria-haspopup', 'dialog');
  b.dataset.compra = '';
  b.textContent = '+ Lançar compra';
  b.onclick = () => abrir(b);
  return b;
}

export function compraDisponivel() {
  return !!api();
}

function numero(texto) {
  if (!/^\d{1,6}(?:[,.]\d{1,2})?$/.test(texto)) return null;
  const [reais, centavos = ''] = texto.replace(',', '.').split('.');
  return +reais * 100 + +centavos.padEnd(2, '0');
}

let aberto;
export function abrirCompra(gatilho, reciboId, rascunho) {
  if (!api() || aberto) return;
  const dialogo = document.createElement('dialog');
  dialogo.className = 'compra-painel';
  dialogo.setAttribute('aria-labelledby', 'compra-titulo');
  const cancelar = new AbortController();
  let fase = 'carregando', modo = 'texto', bruto = '', recorte, foto, opcoes, previa, recibo;
  let dados = {}, mensagem = '', ocupado = false, origemTexto = '';
  let emConfirmacao = false, aceitarDistinta = false;
  let releitura = Promise.resolve();
  let precisaReler = false;
  let rolarTopo = true;

  const rpc = (rota = '', corpo) => window.parent.cadernoCompras(rota, corpo, cancelar.signal);
  const erro = e => mensagens[e?.estado] || mensagens.indisponivel;
  const interrompido = () => cancelar.signal.aborted;
  const atualizar = () => Promise.resolve(window.cadernoReler?.()).catch(() => {});
  const campoMeio = m => m.banco + ' · ' + produto(m.produto);
  const categorias = () => (opcoes?.categorias || []).map(c => opcao(c.id, c.nome, dados.categoria === c.id)).join('');
  const notaTrecho = () => opcoes?.parser
    ? 'Somente este trecho vai à OpenAI. A foto e o nome do estabelecimento ficam no dispositivo durante a interpretação.'
    : 'Interpretação desligada. Você pode preencher os campos a partir deste trecho no dispositivo.';

  function seco(campos) {
    const [banco, produto] = JSON.parse(campos.meio || '[]');
    return {
      data: campos.data, descricao: campos.descricao, banco, produto,
      categoria: campos.categoria || null, centavos: numero(campos.valor),
      parcela_atual: campos.parcela_atual ? +campos.parcela_atual : null,
      parcela_total: campos.parcela_total ? +campos.parcela_total : null,
      moeda: campos.moeda?.trim().toUpperCase() || null,
      origem_centavos: campos.valor_origem ? numero(campos.valor_origem) : null,
      caixa: campos.caixa || null,
    };
  }

  function preencher(sugestao, loja) {
    const meios = (opcoes?.meios || []).filter(m => m.produto === sugestao.produto);
    dados = {
      ...dados, descricao: loja || dados.descricao,
      data: sugestao.data || dados.data || opcoes?.hoje,
      valor: decimal(sugestao.centavos) || dados.valor,
      meio: meios.length === 1 ? JSON.stringify([meios[0].banco, meios[0].produto]) : dados.meio,
      parcela_atual: sugestao.parcela_atual ?? dados.parcela_atual ?? 1,
      parcela_total: sugestao.parcela_total ?? dados.parcela_total ?? 1,
      moeda: sugestao.moeda || dados.moeda,
      valor_origem: decimal(sugestao.origem_centavos) || dados.valor_origem,
    };
  }

  function gravarCampos() {
    const form = dialogo.querySelector('form');
    if (!form) return;
    const campos = Object.fromEntries(new FormData(form));
    if (fase === 'campos') dados = { ...dados, ...campos };
    if (fase === 'captura' && modo === 'texto') bruto = campos.bruto ?? bruto;
    if (fase === 'trecho' && recorte) recorte.trecho = campos.trecho ?? recorte.trecho;
  }

  function caixaDosCampos() {
    const meios = opcoes?.meios || [];
    const contas = meios.map(m => {
      const chave = JSON.stringify([m.banco, m.produto]);
      return opcao(chave, campoMeio(m), dados.meio === chave);
    }).join('');
    return `<section class="compra-cartao"><h3>Confira os dados da compra</h3>
      <fieldset><div class="compra-campos">
        ${entrada('descricao', 'Estabelecimento', 'required maxlength="80" autocomplete="off"', dados.descricao)}
        ${entrada('data', 'Data da compra', 'type="date" required', dados.data || opcoes?.hoje)}
        ${entrada('valor', 'Valor em reais', 'inputmode="decimal" required autocomplete="off" maxlength="9"', dados.valor)}
        ${campo('meio', 'Conta ou cartão', opcao('', 'Selecione', !dados.meio) + contas)}
        ${campo('categoria', 'Categoria', opcao('', 'Sugerir pela base', !dados.categoria) + categorias())}
        ${entrada('caixa', 'Mês de caixa', 'type="month"', dados.caixa)}
        ${entrada('parcela_atual', 'Parcela atual', 'type="number" min="1" max="99" step="1"', dados.parcela_atual ?? 1)}
        ${entrada('parcela_total', 'Total de parcelas', 'type="number" min="1" max="99" step="1"', dados.parcela_total ?? 1)}
      </div><p class="compra-nota">Use 1 de 1 para compra à vista. Deixe o mês de caixa vazio para usar a regra da conta.</p>
      <details${dados.moeda || dados.valor_origem ? ' open' : ''}><summary>Compra em moeda estrangeira</summary><div class="compra-campos">
        ${entrada('moeda', 'Código da moeda', 'placeholder="USD" maxlength="3" autocomplete="off"', dados.moeda)}
        ${entrada('valor_origem', 'Valor na moeda original', 'inputmode="decimal" maxlength="9" autocomplete="off"', dados.valor_origem)}
      </div></details></fieldset></section>`;
  }

  function cardTrecho(editavel) {
    if (!recorte?.trecho) return '';
    return `<section class="compra-cartao"><div class="compra-cabecalho"><h3>Trecho saneado</h3>
      ${editavel ? '' : botao('Editar trecho', 'editar-trecho', 'compra-link')}</div>
      <label>${editavel ? 'Confira os dados que serão interpretados' : 'Trecho conferido'}
      <textarea name="trecho" class="compra-trecho" spellcheck="false" maxlength="160" ${editavel ? '' : 'readonly'}>${esc(recorte.trecho)}</textarea></label>
      <p class="compra-nota">${esc(editavel ? notaTrecho() : origemTexto)}</p></section>`;
  }

  function captura() {
    const fotoAtiva = modo === 'foto';
    const texto = `<label>Digite a compra<textarea name="bruto" maxlength="600" spellcheck="false"
      placeholder="05/12/2026 · Livraria · R$ 64,90 · crédito">${esc(bruto)}</textarea></label>`;
    const arquivo = `<div class="compra-cabecalho"><label>Escolher imagem<input type="file" name="imagem"
      accept="image/jpeg,image/png,image/webp"></label><div class="compra-miniatura"></div></div>
      <p class="compra-nota">A foto é lida neste dispositivo.</p>`;
    return `<section class="compra-cartao"><div class="compra-cabecalho"><h3>Como você quer informar a compra?</h3>
      <div class="compra-modos" role="group" aria-label="Modo de captura">
        <button type="button" data-acao="texto" aria-pressed="${!fotoAtiva}">Texto livre</button>
        <button type="button" data-acao="foto" aria-pressed="${fotoAtiva}">Foto</button>
      </div></div>${fotoAtiva ? arquivo : texto}${botao('Preencher manualmente','manual','compra-link')}</section>`;
  }

  function informacoes(r, completo) {
    const x = r.campos;
    const cat = opcoes?.categorias?.find(c => c.id === x.categoria)?.nome || x.categoria;
    const parcelas = x.parcela_total ? ` · parcela ${x.parcela_atual}/${x.parcela_total}` : '';
    const estrangeiro = x.moeda ? ` · ${esc(x.moeda)} ${esc(decimal(Math.round(x.valor_origem * 100)))}` : '';
    return `<p><strong>${esc(x.descricao)} · ${moeda(x.centavos)}${estrangeiro}</strong></p>
      <p class="compra-nota">${dataPt(x.data)} · ${esc(x.banco)} · ${produto(x.produto)} · ${esc(cat)}${parcelas}</p>
      <dl class="compra-dados"><div><dt>Mês de caixa</dt><dd>${mesPt(r.caixa)}</dd></div>
        ${x.produto === 'cartao' ? `<div><dt>Vencimento</dt><dd>${dataPt(r.fatura)}</dd></div>` : ''}
        ${completo ? `<div><dt>Origem</dt><dd>Caderno</dd></div><div><dt>Recibo</dt><dd>${esc(r.id)}</dd></div>` : ''}
      </dl>`;
  }

  function conferencia() {
    const itens = previa.candidatos;
    const aviso = itens.length ? `<section class="compra-cartao compra-alerta"><h3>Possível duplicata</h3>
      <ul>${itens.map(x => `<li>${esc(x.origem)} · ${dataPt(x.data)} · ${moeda(x.centavos)} · ${esc(x.motivo)}
        ${x.parcela_total ? ' · parcela ' + esc(x.parcela_atual) + '/' + esc(x.parcela_total) : ''}</li>`).join('')}</ul>
      <label class="compra-check"><input type="checkbox" name="distinta"${aceitarDistinta ? ' checked' : ''}>
      É outra compra. Quero manter os lançamentos.</label></section>` : '';
    const ciclo = previa.ciclo ? '<p class="compra-nota">Foi selecionado um ciclo diferente do sugerido pela conta.</p>' : '';
    const fatura = previa.aviso_fatura === 'fatura_estimada_sem_dia_de_fechamento'
      ? '<p class="compra-nota">Vencimento estimado pelo cadastro do cartão.</p>' : '';
    return `${cardTrecho(false)}<section class="compra-cartao"><div class="compra-cabecalho"><h3>Revisar compra</h3>
      ${emConfirmacao ? '' : botao('Editar dados', 'campos', 'compra-link')}</div>
      ${informacoes(previa, false)}${ciclo}${fatura}</section>${aviso}`;
  }

  function render() {
    if (interrompido()) return;
    const anterior = dialogo.querySelector('.compra-conteudo')?.scrollTop || 0;
    const status = mensagem || (ocupado ? 'Aguarde…' : '');
    let corpo = '', rodape = '';
    if (fase === 'carregando') rodape = botao('Tentar de novo', 'iniciar', 'compra-primario');
    if (fase === 'captura') {
      corpo = captura();
      rodape = modo === 'foto' && !recorte ? '' : botao('Pré-visualizar trecho', 'previsualizar', 'compra-primario');
    }
    if (fase === 'trecho') {
      corpo = cardTrecho(true);
      rodape = botao('Voltar', 'captura', 'compra-link') +
        botao(opcoes?.parser ? 'Interpretar trecho' : 'Revisar manualmente', 'interpretar', 'compra-primario');
    }
    if (fase === 'campos') {
      corpo = cardTrecho(false) + caixaDosCampos();
      rodape = botao('Voltar', 'captura', 'compra-link') + botao('Revisar compra', 'revisar', 'compra-primario');
    }
    if (fase === 'conferencia') {
      corpo = conferencia();
      const bloqueado = (previa.candidatos.length && !aceitarDistinta) || ocupado;
      rodape = (emConfirmacao ? '' : botao('Cancelar', 'fechar', 'compra-link')) +
        botao(emConfirmacao ? 'Verificar confirmação' : 'Confirmar compra', 'confirmar', 'compra-primario');
      if (bloqueado) rodape = rodape.replace('data-acao="confirmar"', 'data-acao="confirmar" disabled');
    }
    if (fase === 'recibo') {
      const desfeita = recibo.estado === 'desfeita';
      corpo = `<section class="compra-cartao"><h3>${desfeita ? 'Compra desfeita' : 'Compra confirmada'}</h3>
        ${informacoes(recibo, true)}
        ${desfeita ? '<p class="compra-nota">A reversão consta no recibo.</p>' : ''}</section>`;
      rodape = (desfeita ? '' : botao('Desfazer', 'pedir-desfazer')) + botao('Ver no Extrato','extrato','compra-primario');
    }
    if (fase === 'desfazer') {
      corpo = `<section class="compra-cartao compra-alerta"><h3>Desfazer esta compra?</h3>
        ${informacoes(recibo, false)}<p>A compra sai do Extrato e a reversão fica registrada no recibo.</p></section>`;
      rodape = botao('Voltar', 'recibo') + botao('Desfazer compra', 'desfazer', 'compra-primario');
    }
    const rotulo = ['recibo','desfazer'].includes(fase) ? 'Recibo' : ['campos','conferencia'].includes(fase) ? 'Revisão' : 'Compra no Caderno';
    dialogo.innerHTML = `<form class="compra-fluxo" autocomplete="off">
      <header class="compra-topo"><div><small>${rotulo}</small><h2 tabindex="-1" id="compra-titulo">Lançar compra</h2></div>
      <button type="button" aria-label="Fechar painel" data-acao="fechar">×</button></header>
      <div class="compra-conteudo"><div class="compra-status" role="status">${esc(status)}</div>${corpo}</div>
      <footer class="compra-rodape">${rodape}</footer></form>`;
    const scroll = dialogo.querySelector('.compra-conteudo');
    if (!rolarTopo) scroll.scrollTop = anterior;
    rolarTopo = false;
    if (foto) {
      foto.className = 'compra-foto';
      foto.setAttribute('role', 'img');
      foto.setAttribute('aria-label', 'Prévia da imagem escolhida');
      dialogo.querySelector('.compra-miniatura')?.append(foto);
    }
    if (ocupado) for (const e of dialogo.querySelectorAll('button, input, select, textarea')) e.disabled = true;
  }

  function mudar(proxima) {
    fase = proxima;
    rolarTopo = true;
    render();
    dialogo.querySelector('#compra-titulo')?.focus();
  }

  async function trabalhar(operacao, nota) {
    if (ocupado || interrompido()) return;
    ocupado = true;
    mensagem = nota || '';
    render();
    try { await operacao(); }
    catch (e) { if (!interrompido()) mensagem = erro(e); }
    finally {
      ocupado = false;
      if (!interrompido()) {
        const alvo = dialogo.querySelector('#compra-titulo');
        render();
        if (alvo && !alvo.isConnected) dialogo.querySelector('#compra-titulo')?.focus();
        if (precisaReler) {
          precisaReler = false;
          releitura = atualizar();
        }
      }
    }
  }

  function iniciar() {
    return trabalhar(async () => {
      if (reciboId) {
        recibo = await rpc('/recibo/' + reciboId);
        if (!interrompido()) mudar('recibo');
      } else {
        opcoes = await rpc();
        if (interrompido()) return;
        if (rascunho) {
          preencher({
            data: rascunho.dia, produto: rascunho.produto, centavos: Math.round(Math.abs(rascunho.valor) * 100),
            parcela_atual: rascunho.parcela, parcela_total: rascunho.parcelas,
          }, (rascunho.descricao || '').slice(0, 80));
          const ir = (opcoes.meios || []).find(m => m.produto === rascunho.produto &&
            m.banco.normalize('NFD').replace(/\p{Diacritic}/gu,'') === rascunho.banco);
          if (ir) dados.meio = JSON.stringify([ir.banco, ir.produto]);
          if (/^\d{2}\/\d{4}$/.test(rascunho.mes_caixa || '')) {
            const [mes, ano] = rascunho.mes_caixa.split('/');
            dados.caixa = ano + '-' + mes;
          }
          mudar('campos');
        } else mudar('captura');
      }
    }, reciboId ? 'Buscando recibo…' : 'Carregando o formulário…');
  }

  function manual() {
    preencher({}, '');
    mudar('campos');
  }

  function previsualizar() {
    if (modo === 'texto') recorte = capturarTrecho(bruto);
    if (!recorte) {
      mensagem = 'Separe uma compra com o valor e a moeda, ou preencha os campos manualmente.';
      manual();
      return;
    }
    mudar('trecho');
  }

  function interpretar() {
    const seguro = saneiaTrecho(recorte?.trecho);
    if (!seguro) {
      mensagem = mensagens.trecho_invalido;
      render();
      dialogo.querySelector('textarea')?.focus();
      return;
    }
    const local = sugestaoLocal(seguro);
    recorte.trecho = seguro;
    return trabalhar(async () => {
      mensagem = '';
      let sugestao = local;
      origemTexto = 'Trecho conferido no dispositivo.';
      if (opcoes.parser) {
        try {
          const r = await rpc('/preparar', { modo: 'texto', trecho: seguro });
          if (interrompido()) return;
          sugestao = { ...local, ...Object.fromEntries(Object.entries(r.sugestao).filter(([, v]) => v !== null)) };
          origemTexto = 'Interpretação concluída. Confira os valores antes de confirmar.';
        } catch (e) { mensagem = erro(e); }
      }
      if (interrompido()) return;
      preencher(sugestao, recorte.loja);
      manual();
    }, opcoes.parser ? 'Interpretando trecho…' : '');
  }

  function revisar() {
    const form = dialogo.querySelector('form');
    if (!form.reportValidity()) return;
    const campos = seco(dados);
    if (!campos.banco) {
      mensagem = 'Escolha uma conta ou cartão.';
      render();
      dialogo.querySelector('[name=meio]').focus();
      return;
    }
    return trabalhar(async () => {
      previa = await rpc('/preparar', { modo: 'manual', campos });
      if (interrompido()) return;
      aceitarDistinta = false;
      mensagem = '';
      mudar('conferencia');
    }, 'Conferindo categoria, ciclo e lançamentos parecidos…');
  }

  async function confirmar() {
    return trabalhar(async () => {
      if (emConfirmacao) {
        try {
          recibo = await rpc('/recibo/' + previa.id);
          if (interrompido()) return;
          mensagem = '';
          mudar('recibo');
          precisaReler = true;
          return;
        } catch (e) {
          if (interrompido()) return;
          if (e.estado !== 'recibo_inexistente') throw e;
        }
      }
      emConfirmacao = true;
      try {
        recibo = await rpc('/confirmar', { token: previa.token, distinta: aceitarDistinta });
      } catch (e) {
        if (interrompido()) return;
        if (e.estado && e.estado !== 'indisponivel') {
          emConfirmacao = false;
          mensagem = erro(e);
          mudar('campos');
          return;
        }
        // A gravação pode ter concluído enquanto a resposta se perdeu.
        try { recibo = await rpc('/recibo/' + previa.id); }
        catch {
          mensagem = 'A confirmação ainda não pôde ser verificada. Confira o recibo antes de tentar de novo.';
          return;
        }
      }
      if (interrompido()) return;
      emConfirmacao = false;
      mensagem = '';
      mudar('recibo');
      precisaReler = true;
    }, 'Confirmando compra…');
  }

  function desfazer() {
    return trabalhar(async () => {
      await releitura;
      if (interrompido()) return;
      recibo = await rpc('/desfazer', { id: recibo.id });
      if (interrompido()) return;
      mensagem = '';
      mudar('recibo');
      precisaReler = true;
    }, 'Desfazendo compra…');
  }

  function fechar(forcar = false) {
    if (ocupado && !forcar) return;
    cancelar.abort();
    dialogo.close();
    dialogo.remove();
    aberto = null;
    if (!forcar) {
      const volta = gatilho?.isConnected ? gatilho : document.querySelector('#complemento')?.shadowRoot?.querySelector('[data-compra]');
      volta?.focus({ preventScroll: true });
    }
    window.removeEventListener('pagehide', limpar);
    window.removeEventListener('caderno-invalidar-sessao', limpar);
  }

  function limpar() { fechar(true); }

  const acoes = {
    iniciar, fechar: () => fechar(), manual, previsualizar, interpretar, revisar, confirmar, desfazer,
    foto() { modo = 'foto'; recorte = null; foto = null; mudar('captura'); },
    texto() { modo = 'texto'; recorte = null; foto = null; mudar('captura'); },
    captura: () => mudar('captura'), 'editar-trecho': () => mudar('trecho'), campos: () => mudar('campos'),
    'pedir-desfazer': () => mudar('desfazer'), recibo: () => mudar('recibo'),
    extrato() {
      if (location.pathname.endsWith('/extrato.html')) { fechar(); return; }
      trabalhar(async () => {
        await releitura;
        if (interrompido()) return;
        window.parent.cadernoAbrirMes?.(recibo.campos.data.slice(0, 7));
        location.href = './extrato.html';
      }, 'Carregando o Extrato…');
    },
  };

  dialogo.addEventListener('click', e => {
    const acao = e.target.closest('button[data-acao]')?.dataset.acao;
    if (!acao || ocupado) return;
    gravarCampos();
    mensagem = '';
    acoes[acao]?.();
  });
  dialogo.addEventListener('submit', e => {
    e.preventDefault();
    if (fase === 'campos' && !ocupado) { gravarCampos(); revisar(); }
  });
  dialogo.addEventListener('change', e => {
    if (e.target.name === 'distinta') {
      aceitarDistinta = e.target.checked;
      const confirmar = dialogo.querySelector('[data-acao=confirmar]');
      if (confirmar) confirmar.disabled = !aceitarDistinta;
    }
    if (e.target.name === 'imagem' && e.target.files[0]) {
      const arquivo = e.target.files[0];
      trabalhar(async () => {
        try {
          const { lerFoto } = await import('./compra-ocr.mjs');
          const resultado = await lerFoto(arquivo, AbortSignal.any([cancelar.signal, AbortSignal.timeout(45_000)]));
          if (interrompido()) return;
          foto = resultado.tela;
          recorte = resultado.confidence >= 56 ? recortarFoto(resultado.text) : null;
          mensagem = recorte ? 'Foto lida. Confira o trecho antes de prosseguir.'
            : 'Não consegui isolar uma compra nesta foto. Escolha um recorte com uma só compra ou preencha os campos.';
        } catch {
          mensagem = 'Não consegui ler esta foto. Use JPEG, PNG ou WebP, ou preencha os campos.';
        }
      }, 'Lendo foto no dispositivo…');
    }
  });
  dialogo.addEventListener('cancel', e => { e.preventDefault(); fechar(); });
  window.addEventListener('pagehide', limpar);
  window.addEventListener('caderno-invalidar-sessao', limpar);

  aberto = dialogo;
  document.body.append(dialogo);
  render();
  dialogo.showModal();
  iniciar();
}
