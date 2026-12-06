import { saneiaTrecho } from './compra-trecho.mjs';

const moeda = /(?<!\p{L})(R\$|BRL|US\$|USD|EUR|GBP|CAD|ARS|CLP|JPY)\s*(\d{1,3}(?:\.\d{3}){1,2}|\d{1,6})(?:,(\d{2}))?(?![\d.,])/giu;
const data = /(?<!\d)\d{1,2}[/-]\d{1,2}[/-]20\d{2}(?!\d)/gu;
const parcela = /(?<![\d/])\d{1,2}\s*\/\s*\d{1,2}(?![\d/])/gu;
const pagamento = /\b(?:cr[eé]dito|d[eé]bito|cart[aã]o|pix|dinheiro)\b/giu;
const dadoSensivel = /@|https?:|\b(?:chave|cpf|cnpj|cep|cliente|ag[eê]ncia|conta\s*[:#]|titular|recebedor|favorecido|logradouro|endere[cç]o|rua|avenida|alameda|documento|qr\s*code)\b|(?:\d[ .-]*){7,}/giu;
const rotulos = { credito: 'crédito', debito: 'débito', cartao: 'cartão', pix: 'pix', dinheiro: 'dinheiro' };
const semAcento = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const unicos = itens => [...new Set(itens)];

function nomeLocal(s) {
  return /^\p{L}[^<>@\p{C}]{1,79}$/u.test(s) && !s.match(dadoSensivel) ? s : '';
}
function limpeLoja(texto) {
  const restante = texto.replace(data, '').replace(moeda, '').replace(parcela, '').replace(pagamento, '');
  const segmentos = restante.split(/[·|;\n]/).map(x => x.trim()).filter(Boolean);
  const direto = segmentos.find(p => nomeLocal(p) && !/^(total|em|no|na|por)(\b|$)/i.test(p));
  if (direto && segmentos.length > 1 && !/^paguei|^comprei/i.test(direto)) return direto;
  const alvo = /\b(?:no|na|em)\s+(\p{L}[^·|;\n]*)$/iu.exec(restante.trim())?.[1]?.replace(/\s+(?:por|no|na|em)\s*$/i, '').trim();
  return nomeLocal(alvo || direto || '') || '';
}

export function capturarTrecho(entrada) {
  const texto = entrada.normalize('NFKC').trim();
  if (!texto || texto.length > 600 || texto.match(dadoSensivel)) return null;
  const valores = [...texto.matchAll(moeda)];
  const datas = unicos(texto.match(data) || []);
  const parcelas = unicos(texto.replace(data, ' ').match(parcela) || []);
  const pagamentos = unicos((texto.match(pagamento) || []).map(x => rotulos[semAcento(x)]));
  const precos = valores.map(v => v[1].toUpperCase() + ' ' + v[2].replaceAll('.', '') + (v[3] ? ',' + v[3] : ',00'));
  const trecho = saneiaTrecho([...datas, ...precos, ...pagamentos, ...parcelas].join(' · '));
  return trecho ? { trecho, loja: limpeLoja(texto) } : null;
}

export function recortarFoto(ocr) {
  const linhas = ocr.split(/\r?\n/u).map(l => l.trim()).filter(Boolean);
  const totais = linhas.filter(l => /^\s*(?:valor\s+)?total(?:\s+a\s+pagar)?\s*[: ]/iu.test(l) && l.match(moeda));
  const datas = unicos(linhas.flatMap(l => l.match(data) || []));
  const loja = linhas.slice(0, 3).find(l => nomeLocal(l) && !/^(?:recibo|comprovante|nota fiscal|cupom|extrato|documento)/i.test(l) &&
    !l.match(data) && !l.match(moeda) && !l.match(pagamento));
  if (totais.length !== 1 || datas.length > 1) return null;
  const formas = unicos(linhas.filter(l => !l.match(dadoSensivel)).flatMap(l => l.match(pagamento) || []).map(semAcento));
  const parcelas = unicos(linhas.filter(l => /parcela/i.test(l)).flatMap(l => l.replace(data, ' ').match(parcela) || []));
  if (parcelas.length > 1) return null;
  const trechos = [...datas, ...(totais[0].match(moeda) || []), ...(formas.length === 1 ? formas.map(x => rotulos[x]) : []), ...parcelas];
  const recorte = capturarTrecho(trechos.join(' · '));
  return recorte ? { ...recorte, loja: loja || '' } : null;
}

export function sugestaoLocal(trecho) {
  const precos = [...trecho.matchAll(moeda)];
  const centavos = v => v ? +v[2] * 100 + +(v[3] || '0') : null;
  const real = precos.find(v => ['BRL', 'R$'].includes(v[1]));
  const estrangeiro = precos.find(v => v !== real);
  const dia = (trecho.match(data) || [])[0]?.split('/');
  const pars = trecho.replace(data, ' ').match(parcela)?.[0]?.split('/').map(Number);
  const tipo = trecho.match(pagamento)?.[0];
  return {
    data: dia ? dia[2] + '-' + dia[1] + '-' + dia[0] : null,
    centavos: centavos(real),
    produto: tipo ? ['crédito', 'cartão'].includes(tipo) ? 'cartao' : 'conta' : null,
    moeda: estrangeiro ? (estrangeiro[1] === 'US$' ? 'USD' : estrangeiro[1]) : null,
    origem_centavos: centavos(estrangeiro),
    parcela_atual: pars?.[0] ?? null,
    parcela_total: pars?.[1] ?? null,
  };
}
