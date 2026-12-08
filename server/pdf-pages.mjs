// Pages d'un PDF en images (une image par page), pour les « papiers » imprimables en jeu : l'URL d'une page se colle
// directement sur le papier. Rendu avec pdf.js et @napi-rs/canvas, sans rien ajouter au PDF lui-même.

let pdfjs = null;
const lib = async () => (pdfjs ||= await import('pdfjs-dist/legacy/build/pdf.mjs'));

// width : largeur de l'image en pixels (A4 : 1240 ≈ 150 ppp). Renvoie le nombre de pages et l'image demandée.
export async function pdfPage(buffer, n = 1, { width = 1240, format = 'png' } = {}) {
  const { getDocument } = await lib();
  const doc = await getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
  try {
    const pages = doc.numPages;
    if (n < 1 || n > pages) return { pages, image: null };
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: width / base.width });
    // Fabrique de canevas de pdf.js (elle-même sur @napi-rs/canvas) : mêmes objets Path2D que le moteur de rendu
    const { canvas, context: ctx } = doc.canvasFactory.create(Math.round(viewport.width), Math.round(viewport.height));
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const image = format === 'jpeg' ? await canvas.encode('jpeg', 88) : await canvas.encode('png');
    return { pages, image, width: canvas.width, height: canvas.height };
  } finally { await doc.destroy(); }
}
export async function pdfPageCount(buffer) {
  const { getDocument } = await lib();
  const doc = await getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  try { return doc.numPages; } finally { await doc.destroy(); }
}
