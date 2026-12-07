const moeda = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const valor = centavos => moeda.format(centavos/100);
const dia = iso => typeof iso === 'string' ? iso.slice(0,10).split('-').reverse().join('/') : '—';
const rotuloMes = iso => typeof iso === 'string' ? iso.slice(5,7) + '/' + iso.slice(0,4) : '—';
const rotulo = {casa:'Despesa da casa',acerto:'Despesa de acerto'};
const mensagens = {
  indisponivel:'A área compartilhada está indisponível agora.',
  sessao:'Abra esta área pela sua sessão no Caderno.',
  sem_vinculo:'Ainda não há um vínculo disponível para esta área.',
  item_indisponivel:'Este lançamento não pode ser compartilhado pelo Caderno.',
  item_mudou:'O lançamento mudou. Feche a janela e confira a prévia de novo.',
  consentimento_mudou:'O estado do consentimento mudou. Confira a área antes de decidir.',
  consentimento_pendente:'A área só abre depois que os dois aceitarem nas próprias sessões.',
  ja_compartilhado:'Esta despesa já tem uma marcação nesta geração de consentimento.',
  invalido:'Confira o percentual ou os dados da operação.',
};

function no(tag,texto,classe) {
  const el=document.createElement(tag);
  if(texto!=null) el.textContent=texto;
  if(classe) el.className=classe;
  return el;
}
function botao(texto,funcao,principal=false) {
  const el=no('button',texto,principal?'primario':null);
  el.type='button';el.onclick=funcao;
  return el;
}
function link(texto,rota) {
  const el=no('a',texto,'acao');
  el.href=rota;
  return el;
}
function acoes(...itens){
  const div=no('div',null,'conciliacao-acoes');
  div.append(...itens);return div;
}
function rpc(rota,corpo,signal) {
  if(window.parent===window || typeof window.parent.cadernoCasal!=='function') {
    return Promise.reject(Object.assign(new Error('Sessão do Caderno'),{estado:'sessao'}));
  }
  return window.parent.cadernoCasal(rota,corpo,signal);
}
export function casalDisponivel() {
  return window.parent!==window && typeof window.parent.cadernoCasal==='function' &&
    ['Lucas','Julia'].includes(window.parent.cadernoPerfil?.());
}

function criarDialogo(titulo) {
  const dialogo=no('dialog',null,'conciliacao casal-painel');
  const h=no('h2',titulo);
  h.id='casal-dialogo-titulo';
  dialogo.setAttribute('aria-labelledby',h.id);
  dialogo.append(h);
  document.body.append(dialogo);
  dialogo.addEventListener('close',()=>dialogo.remove(),{once:true});
  return dialogo;
}

export async function marcarParaCasal(gatilho,id) {
  if (!casalDisponivel() || document.querySelector('.casal-painel[open]')) return;
  const dialogo=criarDialogo('Compartilhar esta despesa');
  const conteudo=no('div');
  const estado=no('p','Conferindo o lançamento…','conciliacao-meta');
  estado.setAttribute('role','status');
  const cancelar=botao('Cancelar',()=>dialogo.close());
  cancelar.autofocus=true;
  const controle=new AbortController();
  dialogo.addEventListener('close',()=>{controle.abort();gatilho?.focus();},{once:true});
  dialogo.append(estado,conteudo,acoes(cancelar));
  dialogo.showModal();

  try {
    const p=await rpc('/previa',{id},controle.signal);
    if(!dialogo.open) return;
    estado.textContent=`${valor(p.valor_centavos)} · ${dia(p.dia)} · caixa ${rotuloMes(p.caixa)}`;
    const finalidade=no('select');
    const casal=no('option','Da casa');
    casal.value='casa';
    const acerto=no('option','Do acerto');
    acerto.value='acerto';
    finalidade.append(casal,acerto);
    const label=no('label','Compartilhar como');
    label.append(finalidade);
    const taxa=no('input');
    Object.assign(taxa,{type:'number',inputMode:'decimal',min:'0.01',max:'100',step:'0.01',required:true,
      value:p.pct_padrao ? String(p.pct_padrao/100) : ''});
    const parte=no('label','Percentual que cabe à outra pessoa');
    parte.append(taxa);
    const ajuda=no('p','A outra pessoa verá data, valor, finalidade e rateio.','conciliacao-meta');
    const sugestao=no('p',p.rateio_tipo==='integral'?'Rateio integral já registrado neste lançamento.'
      : p.rateio_tipo==='casal'?'O lançamento tem rateio do casal. Confira a porcentagem vigente.'
      : 'Confira a sugestão do rateio atual antes de compartilhar.','conciliacao-meta');
    finalidade.onchange=()=>{
      taxa.value=finalidade.value==='acerto'&&p.rateio_tipo==='sugestao_atual'?'100':p.pct_padrao?String(p.pct_padrao/100):'';
    };
    const confirmar=botao('Compartilhar despesa',async()=>{
      if(!taxa.reportValidity()) return;
      confirmar.disabled=true;
      cancelar.disabled=true;
      try {
        await rpc('/compartilhar',{id,versao:p.versao,geracao:p.geracao,revisao:p.revisao,
          finalidade:finalidade.value,pct_outro:Math.round(Number(taxa.value)*100)},controle.signal);
        if(!dialogo.open) return;
        estado.textContent='Despesa compartilhada.';
        conteudo.replaceChildren(link('Abrir Casal e acerto','./casal.html'));
        cancelar.textContent='Fechar';
      } catch(e) {
        if(dialogo.open) { estado.textContent=mensagens[e.estado]||mensagens.indisponivel;confirmar.disabled=false; }
      } finally {
        cancelar.disabled=false;
      }
    },true);
    conteudo.append(ajuda,label,parte,sugestao,confirmar);
  } catch(e) {
    if(!dialogo.open) return;
    estado.textContent=mensagens[e.estado]||mensagens.indisponivel;
    conteudo.append(link('Abrir Casal e acerto','./casal.html'));
  }
}

const raiz=document.getElementById('casal-app');
if(raiz) {
  if(window.parent===window) location.replace('./#casal');
  else montar();
}

function montar() {
  const titulo=no('h1','Casal e acerto');
  const topo=no('header',null,'conciliacao-topo');
  topo.append(titulo,link('Voltar ao Hoje','./hoje.html'));
  const status=no('p','Consultando a área compartilhada…','conciliacao-meta');
  status.setAttribute('role','status');
  const conteudo=no('div',null,'casal-conteudo');
  raiz.append(topo,status,conteudo);

  let consulta, geracao=0, carregado, mes, ocupado=false;
  let poll;
  async function carregar({ocultar=false}={}) {
    if(document.hidden || ocupado) return;
    consulta?.abort();
    clearTimeout(poll);
    const sinal=new AbortController();
    consulta=sinal;
    const ciclo=++geracao;
    if(ocultar) {
      carregado=undefined;
      status.textContent='Consultando a área compartilhada…';
      conteudo.replaceChildren();
    }
    try {
      const resp=await rpc(mes?'?mes='+mes:'',null,sinal.signal);
      if(geracao!==ciclo || sinal.signal.aborted) return;
      const novo=JSON.stringify(resp);
      if(carregado!==novo) {
        carregado=novo;
        status.textContent='';
        desenhar(resp);
      }
    } catch(e) {
      if(geracao!==ciclo || sinal.signal.aborted) return;
      carregado=undefined;
      conteudo.replaceChildren();
      status.textContent=mensagens[e.estado]||mensagens.indisponivel;
    }
    if(geracao===ciclo) poll=setTimeout(carregar,5000);
  }

  async function enviar(acao,dados) {
    if(ocupado) return;
    ocupado=true;
    geracao++;
    consulta?.abort();
    clearTimeout(poll);
    // Uma revogação oculta o recorte imediatamente, inclusive se a resposta atrasar.
    if(acao==='revogar') conteudo.replaceChildren();
    const botoes=[...conteudo.querySelectorAll('button:not(:disabled)')];
    botoes.forEach(b=>b.disabled=true);
    let erro;
    try {
      const resultado=await rpc('/'+acao,dados);
      if(['consentimento_mudou','invalido'].includes(resultado.estado)) erro=mensagens[resultado.estado];
    } catch(e) {
      erro=mensagens[e.estado]||mensagens.indisponivel;
    } finally {
      ocupado=false;
      carregado=undefined;
      await carregar();
      if(erro) status.textContent=erro;
    }
  }

  function confirmar(titulo,explicacao,acao) {
    const dialogo=criarDialogo(titulo);
    const cancelar=botao('Cancelar',()=>dialogo.close());
    cancelar.autofocus=true;
    dialogo.append(no('p',explicacao),acoes(cancelar,botao('Confirmar',()=>{dialogo.close();acao();},true)));
    dialogo.showModal();
  }

  function revogar(dados) {
    return botao('Revogar meu consentimento',()=>confirmar('Revogar compartilhamento',
      'As despesas compartilhadas saem da área. Para voltar a compartilhar, os dois precisarão aceitar de novo.',
      ()=>enviar('revogar',{geracao:dados.geracao,revisao:dados.revisao})));
  }

  function desenhar(d) {
    if(d.estado!=='ativo') {
      const card=no('section',null,'conciliacao-card');
      const titulo=d.estado==='revogado'?'Compartilhamento revogado':'Despesas e acertos compartilhados';
      card.append(no('h2',titulo),no('p',mensagens[d.estado]||mensagens.indisponivel));
      if(d.geracao) {
        const propria=d.aceitei?'Você já aceitou.':'Seu consentimento está pendente.';
        card.append(no('p',propria+(d.outro_aceitou?' A outra pessoa já aceitou.':' Falta o aceite da outra pessoa.'),'casal-estado'),
          no('p','A área inclui só despesas marcadas como da casa ou do acerto. Extratos, saldos e compras privadas ficam fora.','conciliacao-meta'));
        if(d.aceitei) card.append(acoes(revogar(d)));
        else card.append(acoes(botao('Aceitar compartilhamento',()=>confirmar(
          'Aceitar compartilhamento','Somente as despesas que você marcar para casa ou acerto serão compartilhadas. Você pode revogar este consentimento.',
          ()=>enviar('aceitar',{geracao:d.geracao,revisao:d.revisao})),true)));
      }
      conteudo.replaceChildren(card);
      return;
    }
    mes=d.mes;
    const cartao=no('section',null,'conciliacao-card');
    const seletor=no('input');
    seletor.type='month';
    seletor.value=mes;
    seletor.onchange=()=>{if(seletor.value){mes=seletor.value;void carregar({ocultar:true});}};
    const escolha=no('label','Mês de caixa');
    escolha.append(seletor);
    const header=no('div',null,'conciliacao-topo');
    header.append(no('h2','Acerto do mês'),escolha);
    const totais=no('dl',null,'casal-resumo');
    const liquido=d.liquido_lucas_centavos;
    for(const [label,v] of [
      ['Julia deve a Lucas',d.julia_deve_centavos],['Lucas deve à Julia',d.lucas_deve_centavos],
      [liquido>0?'Líquido a receber por Lucas':liquido<0?'Líquido a receber por Julia':'Líquido do mês',Math.abs(liquido)]
    ]) {
      const bloco=no('div');
      bloco.append(no('dt',label),no('dd',valor(v)));
      totais.append(bloco);
    }
    cartao.append(header,totais,acoes(link('Abrir meu Extrato para marcar uma despesa','./extrato.html'),revogar(d)));

    const lista=no('ul',null,'casal-itens');
    for(const item of d.itens) {
      const linha=no('li',null,'conciliacao-card');
      if(item.situacao==='estornado') {
        linha.append(no('h3','Compartilhamento estornado'));
        lista.append(linha);
        continue;
      }
      const situacao=item.situacao==='liquidado'?'Liquidado':'Em aberto';
      linha.append(no('h3',rotulo[item.finalidade]),no('p',`${dia(item.dia)} · ${valor(item.valor_centavos)} · ${situacao}`),
        no('p',`${item.pagou} pagou · ${item.deve} deve ${valor(item.parte_centavos)} (${(item.pct_outro/100).toLocaleString('pt-BR')}%)`,'conciliacao-meta'));
      if(item.meu) {
        const fazer=(acao,titulo,texto)=>confirmar(titulo,texto,()=>enviar(acao,{id:item.id,geracao:d.geracao,revisao:d.revisao}));
        const pares=acoes();
        if(item.situacao==='aberto') pares.append(botao('Marcar como liquidado',()=>fazer(
          'liquidar','Registrar liquidação','O valor deste item sai do líquido a receber.')));
        pares.append(botao('Estornar compartilhamento',()=>fazer(
          'estornar','Estornar compartilhamento','A despesa sai do acerto. O recibo do estorno fica registrado.')));
        linha.append(pares);
      }
      lista.append(linha);
    }
    conteudo.replaceChildren(cartao, d.itens.length ? lista : no('p','Nenhuma despesa marcada neste mês.'));
    if(d.quantidade>d.itens.length) conteudo.append(no('p',`Mostrando ${d.itens.length} de ${d.quantidade} itens do mês.`,'conciliacao-meta'));
  }

  function ocultar() {
    geracao++;
    consulta?.abort();
    clearTimeout(poll);
    carregado=undefined;
    conteudo.replaceChildren();
    document.querySelector('.casal-painel[open]')?.close();
  }
  document.addEventListener('visibilitychange',()=>document.hidden?ocultar():void carregar({ocultar:true}));
  window.addEventListener('pagehide',ocultar);
  window.addEventListener('pageshow',ev=>{if(ev.persisted) void carregar({ocultar:true});});
  void carregar();
}
