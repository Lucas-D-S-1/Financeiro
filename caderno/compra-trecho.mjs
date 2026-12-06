// Só estes quatro tipos de fragmento podem atravessar a porta do parser.
const DATA = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/u;
const DINHEIRO = /^(R\$|BRL|US\$|USD|EUR|GBP|CAD|ARS|CLP|JPY)\s*(\d{1,6}(?:,\d{2})?)$/u;
const PARCELA = /^(\d{1,2})\s*\/\s*(\d{1,2})$/u;
const PAGAMENTO = /^(crédito|débito|cartão|pix|dinheiro)$/u;

export function saneiaTrecho(texto) {
  if (typeof texto !== 'string' || texto.length > 160) return null;
  const partes = texto.normalize('NFKC').trim().split(/\s*·\s*/);
  if (!partes.length || partes.length > 5) return null;
  const grupos = { data: 0, brl: 0, estrangeira: 0, pagamento: 0, parcela: 0 };
  const limpas = [];
  for (const parte of partes) {
    const data = DATA.exec(parte), valor = DINHEIRO.exec(parte), parcela = PARCELA.exec(parte);
    if (data) {
      const [, d, m, ano] = data;
      const iso = ano + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0');
      if (+ano < 2020 || +ano > 2099 || !dataIso(iso)) return null;
      grupos.data++;
      limpas.push(d.padStart(2, '0') + '/' + m.padStart(2, '0') + '/' + ano);
    } else if (valor && Number(valor[2].replace(',', '.')) > 0) {
      const real = ['R$', 'BRL'].includes(valor[1]);
      grupos[real ? 'brl' : 'estrangeira']++;
      limpas.push((real ? 'R$' : valor[1]) + ' ' + valor[2]);
    } else if (parcela && +parcela[1] >= 1 && +parcela[1] <= +parcela[2]) {
      grupos.parcela++;
      limpas.push(Number(parcela[1]) + '/' + Number(parcela[2]));
    } else if (PAGAMENTO.test(parte)) {
      grupos.pagamento++;
      limpas.push(parte);
    } else {
      return null;
    }
  }
  return (grupos.brl || grupos.estrangeira) && Object.values(grupos).every(n => n <= 1)
    ? limpas.join(' · ') : null;
}

export function dataIso(iso) {
  if (typeof iso !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(iso)) return false;
  const d = new Date(iso + 'T00:00:00Z');
  return !isNaN(+d) && d.toISOString().slice(0, 10) === iso;
}
