export interface PreparedImagePayload {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataBase64: string;
}

const ALLOWED_INPUT_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024;

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Não foi possível ler esta imagem. Tente JPG, PNG ou WebP.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      if (commaIndex === -1) {
        reject(new Error('Falha ao processar a imagem.'));
        return;
      }
      resolve(result.slice(commaIndex + 1));
    };
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem.'));
    reader.readAsDataURL(blob);
  });
}

export async function prepareImageForUpload(
  file: File,
  options: { maxDimension?: number; preserveTransparency?: boolean } = {}
): Promise<PreparedImagePayload> {
  const maxDimension = options.maxDimension ?? 960;
  const preserveTransparency = options.preserveTransparency ?? false;

  if (!ALLOWED_INPUT_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Formato não suportado. Envie uma foto JPG, PNG ou WebP.');
  }

  if (file.size <= 0 || file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('A imagem deve ter no máximo 15 MB.');
  }

  const img = await loadImageFromFile(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (!srcWidth || !srcHeight) {
    throw new Error('Imagem inválida ou vazia.');
  }

  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Seu navegador não suporta processamento de imagem.');
  }

  if (!preserveTransparency) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const preferredMime: PreparedImagePayload['mimeType'] = preserveTransparency
    ? 'image/png'
    : 'image/webp';

  let blob = await canvasToBlob(canvas, preferredMime, 0.84);
  let finalMime: PreparedImagePayload['mimeType'] = preferredMime;

  // Fallback to JPEG when WebP encoding isn't supported by the browser
  if (!blob || (preferredMime === 'image/webp' && blob.type !== 'image/webp')) {
    finalMime = preserveTransparency ? 'image/png' : 'image/jpeg';
    blob = await canvasToBlob(canvas, finalMime, 0.84);
  }

  if (!blob) {
    throw new Error('Não foi possível preparar a foto para envio.');
  }

  // Re-compress slightly if still above 550 KB
  if (blob.size > 550 * 1024 && finalMime !== 'image/png') {
    const smaller = await canvasToBlob(canvas, finalMime, 0.68);
    if (smaller) blob = smaller;
  }

  if (blob.size > 600 * 1024) {
    throw new Error('A imagem ficou grande demais mesmo comprimida. Tente uma foto menor.');
  }

  const dataBase64 = await blobToBase64(blob);
  return { mimeType: finalMime, dataBase64 };
}
