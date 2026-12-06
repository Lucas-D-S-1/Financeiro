const retorno = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, '', location.pathname);
const desafio = retorno.get('desafio');
const estado = retorno.get('estado');
const passe = retorno.get('passe');
const hex = /^[a-f0-9]{64}$/;
const mensagem = document.getElementById('estado');
if (hex.test(desafio) && ['ativo', 'sem_vinculo', 'sessao_expirada', 'revogado', 'indisponivel'].includes(estado) &&
    (estado !== 'ativo' || hex.test(passe)) && typeof BroadcastChannel === 'function') {
  const canal = new BroadcastChannel('caderno-piloto:' + desafio);
  canal.onmessage = evento => {
    if (evento.data !== 'confirmado') return;
    mensagem.textContent = 'Confirmação recebida. Volte à aba do Caderno.';
    canal.close();
    window.close();
  };
  canal.postMessage({ tipo: 'retorno', estado, passe });
  setTimeout(() => {
    canal.close();
    if (!mensagem.textContent.startsWith('Confirmação recebida')) {
      mensagem.textContent = 'Abra a aba original do Caderno para conferir o acesso. Se precisar, inicie a leitura novamente.';
    }
  }, 1500);
} else {
  mensagem.textContent = 'Abra a aba original do Caderno para iniciar a leitura novamente.';
}
