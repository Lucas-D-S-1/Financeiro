export const PILOTO_PERFIS = 'https://piloto-open-finance-gastos.portal-remoto-lucas.workers.dev/';
const ESTADOS = {
  preparar: ['Sessão do piloto necessária', 'Entre com Google e confirme o autenticador para consultar a visão da Julia.'],
  verificando: ['Verificando o acesso', 'Aguarde a confirmação do piloto.'],
  sem_vinculo: ['Ainda não há vínculo com Julia', 'A Julia precisa autorizar a leitura delegada para que a visão dela apareça no Caderno.'],
  sessao_expirada: ['Sessão expirada', 'Renove sua sessão do piloto para abrir os lançamentos compartilhados.'],
  revogado: ['Vínculo revogado', 'A visão da Julia foi limpa. Ela precisa conceder um novo acesso para você voltar a consultar os dados dela.'],
  indisponivel: ['Leitura indisponível', 'O piloto está indisponível. Você pode voltar às Minhas ou tentar de novo.'],
};
const HEX = /^[a-f0-9]{64}$/;
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const toHex = bytes => Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');

function no(tag, texto, classe) {
  const n = document.createElement(tag);
  if (texto != null) n.textContent = texto;
  if (classe) n.className = classe;
  return n;
}

export function linkPiloto(texto = 'Perfis no piloto', href = PILOTO_PERFIS) {
  const link = no('a', texto);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

export function seloPerfil(texto, julia = false) {
  const selo = no('span', texto, julia ? 'perfil-selo julia' : 'perfil-selo');
  selo.style.cssText = 'display:inline-flex;vertical-align:middle;margin-inline-start:8px;border:1px solid ' +
    (julia ? '#a8dcd2;background:#e2f4ef;color:#07574b' : '#c7dc88;background:#eff9d6;color:#344311') +
    ';border-radius:6px;padding:3px 6px;font:600 11px/1.2 Geist,system-ui,sans-serif;white-space:nowrap';
  return selo;
}

const estilos = `
  :host{position:fixed;inset:0;z-index:40;overflow:auto;background:#f4f3ef;color:#16171a;font:14px/1.5 Geist,system-ui,sans-serif}
  *{box-sizing:border-box} .tela{min-height:100%;display:grid;grid-template-columns:210px minmax(0,1fr)}
  aside{padding:16px;background:#eeebe4;border-right:1px solid #dad6ce;position:relative}
  aside>strong{display:block;font-size:16px;margin-bottom:14px}
  nav{display:grid;gap:4px;margin-top:16px} nav button{text-align:left;border:0}
  nav [aria-current=page]{background:#c8f04a;font-weight:700}
  main{padding:24px 28px;min-width:0}h1{font-size:30px;margin:0 0 12px;line-height:1.25}h2{margin:0;font-size:18px}
  h1:focus{outline:0} p{margin:5px 0 0} a{color:#432274;text-underline-offset:2px}
  button,.botao{font:inherit;color:inherit;background:white;border:1px solid #aaa597;border-radius:8px;padding:8px 12px;cursor:pointer}
  .botao{display:inline-block;text-decoration:none;color:#16171a}
  :is(button,a):focus-visible{outline:3px solid #2451b8;outline-offset:2px}
  .conta{display:block;width:100%;text-align:left;border-color:#2ba992;font-weight:700}.conta small{display:block;font-weight:400}
  .menu{position:absolute;z-index:1;left:16px;right:16px;top:105px;padding:10px;border-radius:10px;background:white;border:1px solid #dad6ce;display:grid;gap:6px}
  .aviso,.cartao{padding:14px 16px;border-radius:12px;border:1px solid #dad6ce;background:white;margin-bottom:12px}
  .aviso{background:#e2f4ef;border-color:#a8dcd2;color:#07574b}
  .acoes{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.primario{background:#c8f04a;border-color:#95ae30}
  .linha{display:grid;grid-template-columns:48px minmax(0,1fr) auto;align-items:center;gap:12px;padding:9px 0;border-top:1px solid #eeebe4}
  .linha .valor{font-variant-numeric:tabular-nums}.linha:first-of-type{margin-top:10px}
  @media(max-width:640px){.tela{display:block}aside{border-right:0;border-bottom:1px solid #dad6ce;padding:12px 16px}
    aside>strong{margin-bottom:8px}.menu{top:85px}nav{display:flex;margin-top:8px}main{padding:16px}h1{font-size:24px}
    button,.botao{min-height:44px}}
`;

export function controladorDelegado({ mostrar, fechar, ler, sessaoAtiva, sair }) {
  let vista = null, host = null, sombra = null, estado = 'preparar', linhas = [], pagina = 'hoje', menu = false;
  let geracao = 0, consulta = null, canal = null, renovacao = null, poll = null;
  let verificador = null, entrada = null, passe = null, limite = 0;

  function limparConsulta() {
    consulta?.abort();
    consulta = null;
    clearTimeout(poll);
    clearTimeout(renovacao);
    linhas = [];
    vista = null;
  }
  function limparTudo() {
    geracao++;
    limparConsulta();
    canal?.close();
    canal = null;
    verificador = entrada = passe = null;
    limite = 0;
  }
  function voltar() {
    limparTudo();
    host?.remove();
    host = sombra = vista = null;
    menu = false;
    fechar();
  }
  function atualizarVista(focar = false) {
    if (!host) return;
    const style = no('style', estilos);
    const tela = no('div', null, 'tela');
    const lado = no('aside');
    lado.append(no('strong', 'Caderno de caixa'));
    const conta = no('button', 'Julia ▾', 'conta');
    conta.type = 'button';
    conta.setAttribute('aria-expanded', String(menu));
    conta.append(no('small', 'Leitura delegada'));
    conta.onclick = () => { menu = !menu; atualizarVista(); (menu ? sombra.querySelector('.menu button') : sombra.querySelector('.conta')).focus(); };
    lado.append(conta);
    if (menu) {
      const opcoes = no('div', null, 'menu');
      const minhas = no('button', 'Minhas');
      minhas.onclick = voltar;
      const julia = no('button', 'Julia');
      julia.append(seloPerfil('Visão ativa', true));
      julia.onclick = () => { menu = false; atualizarVista(); sombra.querySelector('.conta').focus(); };
      const logout = no('button', 'Sair');
      logout.onclick = sair;
      opcoes.append(minhas, julia, linkPiloto(), logout);
      opcoes.onkeydown = e => {
        if (e.key === 'Escape') { menu = false; atualizarVista(); sombra.querySelector('.conta').focus(); }
      };
      lado.append(opcoes);
    }
    const nav = no('nav');
    nav.setAttribute('aria-label', 'Navegação da Julia');
    for (const [rota, rotulo] of [['hoje', 'Hoje'], ['extrato', 'Extrato']]) {
      const item = no('button', rotulo);
      item.type = 'button';
      if (rota === pagina) item.setAttribute('aria-current', 'page');
      item.onclick = () => { pagina = rota; atualizarVista(true); };
      nav.append(item);
    }
    lado.append(nav);
    const main = no('main');
    const titulo = no('h1', pagina === 'extrato' ? 'Extrato' : 'Hoje');
    titulo.append(seloPerfil('Julia · somente leitura', true));
    titulo.tabIndex = -1;
    main.append(titulo);
    if (estado === 'ativo') {
      const aviso = no('section', null, 'aviso');
      aviso.append(no('strong', 'Você está na visão da Julia'),
        no('p', 'Leitura delegada das despesas que ela marcou para casa ou acerto.'));
      main.append(aviso);
      const cartao = no('section', null, 'cartao');
      cartao.append(no('h2', pagina === 'extrato' ? 'Lançamentos compartilhados' : 'Últimos lançamentos compartilhados'));
      if (!linhas.length) cartao.append(no('p', 'Nenhuma despesa foi compartilhada neste período.'));
      for (const l of linhas.slice(0, pagina === 'extrato' ? 200 : 6)) {
        const item = no('div', null, 'linha');
        const dia = no('time', l.dia.slice(8) + '/' + l.dia.slice(5, 7));
        dia.dateTime = l.dia;
        item.append(dia, no('span', l.finalidade === 'casa' ? 'Despesa da casa' : 'Despesa de acerto'),
          no('span', '−' + brl.format(l.valor), 'valor'));
        cartao.append(item);
      }
      main.append(cartao);
    } else {
      const [rotulo, descricao] = ESTADOS[estado];
      const box = no('section', null, 'cartao');
      box.setAttribute('role', 'status');
      box.append(no('h2', rotulo), no('p', descricao));
      const acoes = no('div', null, 'acoes');
      if (entrada) {
        const autorizar = linkPiloto('Confirmar sessão no piloto', entrada);
        autorizar.className = 'botao primario';
        acoes.append(autorizar);
      } else if (['sessao_expirada', 'indisponivel'].includes(estado)) {
        const renovar = no('button', 'Renovar sessão', 'primario');
        renovar.onclick = () => void preparar();
        acoes.append(renovar);
      }
      const voltarMinhas = no('button', 'Voltar às Minhas');
      voltarMinhas.onclick = voltar;
      acoes.append(voltarMinhas);
      box.append(acoes);
      main.append(box);
    }
    tela.append(lado, main);
    const focado = sombra.activeElement;
    const foco = focado?.classList.contains('conta') ? '.conta'
      : focado?.parentElement?.classList.contains('menu') ? '.menu :is(button,a)' : null;
    sombra.replaceChildren(style, tela);
    if (focar) titulo.focus();
    else if (foco) sombra.querySelector(foco)?.focus({ preventScroll: true });
  }

  function falhar(novoEstado) {
    limparTudo();
    estado = novoEstado;
    atualizarVista();
  }

  async function conferir({ ocultar = false } = {}) {
    if (!passe || !sessaoAtiva() || document.hidden) return;
    consulta?.abort();
    clearTimeout(poll);
    const atual = new AbortController();
    consulta = atual;
    const revisao = geracao;
    if (ocultar) {
      linhas = [];
      estado = 'verificando';
      atualizarVista();
    }
    try {
      const result = await ler({ passe, verificador }, atual.signal);
      if (geracao !== revisao || consulta !== atual || atual.signal.aborted) return;
      if (!sessaoAtiva()) return falhar('sessao_expirada');
      if (result?.estado !== 'ativo') return falhar(Object.hasOwn(ESTADOS, result?.estado) ? result.estado : 'indisponivel');
      limite = Date.parse(result.expira);
      if (!(limite > Date.now()) || !Array.isArray(result.linhas)) return falhar('sessao_expirada');
      linhas = result.linhas;
      const mudou = estado !== 'ativo' || vista !== JSON.stringify(linhas);
      vista = JSON.stringify(linhas);
      estado = 'ativo';
      if (mudou) atualizarVista();
      clearTimeout(renovacao);
      renovacao = setTimeout(() => falhar('sessao_expirada'), Math.max(0, limite - Date.now()));
      poll = setTimeout(conferir, 5000);
    } catch {
      if (geracao === revisao && consulta === atual && !atual.signal.aborted) falhar('indisponivel');
    }
  }

  async function preparar() {
    limparTudo();
    const revisao = geracao;
    estado = 'preparar';
    atualizarVista();
    try {
      const chave = toHex(crypto.getRandomValues(new Uint8Array(32)));
      const desafio = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(chave))));
      if (revisao !== geracao || !sessaoAtiva()) return;
      verificador = chave;
      canal = new BroadcastChannel('caderno-piloto:' + desafio);
      canal.onmessage = evento => {
        const retorno = evento.data;
        if (revisao !== geracao || !sessaoAtiva() || retorno?.tipo !== 'retorno') return;
        canal.postMessage('confirmado');
        canal.close();
        canal = null;
        entrada = null;
        if (!['ativo','sem_vinculo','sessao_expirada','revogado','indisponivel'].includes(retorno.estado)) return falhar('indisponivel');
        if (retorno.estado !== 'ativo' || !HEX.test(retorno.passe)) {
          falhar(Object.hasOwn(ESTADOS, retorno.estado) ? retorno.estado : 'indisponivel');
          return;
        }
        passe = retorno.passe;
        void conferir({ ocultar: true });
      };
      const url = new URL(PILOTO_PERFIS);
      url.searchParams.set('caderno', desafio);
      entrada = url.href;
      atualizarVista();
    } catch {
      if (revisao === geracao) falhar('indisponivel');
    }
  }

  return {
    abrir(rota) {
      if (!sessaoAtiva() || host) return;
      pagina = rota === 'extrato.html' ? 'extrato' : 'hoje';
      mostrar();
      host = no('div');
      sombra = host.attachShadow({ mode: 'open' });
      document.body.append(host);
      void preparar();
      sombra.querySelector('h1')?.focus();
    },
    encerrar() {
      limparTudo();
      host?.remove();
      host = sombra = vista = null;
      menu = false;
    },
    visibilidade() {
      if (!host || !passe) return;
      if (document.hidden) {
        limparConsulta();
        estado = 'verificando';
        atualizarVista();
      } else if (limite && limite <= Date.now()) falhar('sessao_expirada');
      else void conferir({ ocultar: true });
    },
  };
}
