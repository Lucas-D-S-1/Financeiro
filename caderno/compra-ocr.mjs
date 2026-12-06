const base = new URL('./ocr/', import.meta.url);
let motor;

function carregarMotor() {
  motor ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('tesseract.min.js', base);
    script.onload = () => resolve(globalThis.Tesseract);
    script.onerror = () => {
      script.remove();
      motor = null;
      reject(new Error('Motor de leitura indisponível.'));
    };
    document.head.append(script);
  });
  return motor;
}

async function reconhecer(arquivo, signal) {
  if (!arquivo || !['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type) || arquivo.size > 12 * 1024 * 1024) {
    throw new Error('Escolha uma foto JPEG, PNG ou WebP de até 12 MB.');
  }
  const bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  const tela = document.createElement('canvas');
  const escala = Math.min(1, 2300 / Math.max(bitmap.width, bitmap.height));
  tela.width = Math.max(1, Math.round(bitmap.width * escala));
  tela.height = Math.max(1, Math.round(bitmap.height * escala));
  const ctx = tela.getContext('2d', { alpha: false });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, tela.width, tela.height);
  ctx.drawImage(bitmap, 0, 0, tela.width, tela.height);
  bitmap.close();

  const Tesseract = await carregarMotor();
  signal.throwIfAborted();
  const worker = await Tesseract.createWorker('por', 1, {
    workerPath: new URL('worker.min.js', base).href,
    corePath: new URL('tesseract-core-lstm.wasm.js', base).href,
    langPath: base.href.replace(/\/$/, ''),
    workerBlobURL: false, cacheMethod: 'none', errorHandler: () => {},
  });
  let interrompido = false;
  try {
    signal.throwIfAborted();
    const abortar = () => { interrompido = true; worker.terminate().catch(() => {}); };
    signal.addEventListener('abort', abortar, { once: true });
    try {
      const resultado = await worker.recognize(tela);
      return { ...resultado.data, tela };
    } finally {
      signal.removeEventListener('abort', abortar);
    }
  } finally {
    if (!interrompido) await worker.terminate();
    if (signal.aborted) tela.width = 0;
  }
}

export async function lerFoto(arquivo, signal) {
  signal.throwIfAborted();
  let abortar;
  try {
    return await Promise.race([
      reconhecer(arquivo, signal),
      new Promise((_, reject) => {
        abortar = () => reject(signal.reason);
        signal.addEventListener('abort', abortar, { once: true });
      }),
    ]);
  } finally {
    signal.removeEventListener('abort', abortar);
  }
}
