import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas-pro';

export interface PdfExportOptions {
  pageSelector?: string;
  scale?: number;
}

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const A4_WIDTH_PX = 794; // 210mm at 96dpi

async function waitForImagesAndFonts(root: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed even if font readiness rejects
    }
  }

  const images = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          window.setTimeout(done, 2000);
        })
    )
  );
}

export interface GeneratedA4PdfResult {
  file: File;
  blob: Blob;
  filename: string;
}

export interface GeneratedPngResult {
  file: File;
  blob: Blob;
  dataUrl: string;
  filename: string;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function generateA4PagesPdfFile(
  containerElement: HTMLElement | null,
  filename: string,
  options: PdfExportOptions = {}
): Promise<GeneratedA4PdfResult> {
  if (!containerElement) {
    throw new Error('لم يتم العثور على صفحات التصدير.');
  }

  const selector = options.pageSelector || '.contract-a4-page, .official-a4-page';
  const sourcePages = Array.from(containerElement.querySelectorAll<HTMLElement>(selector));
  if (sourcePages.length === 0) {
    throw new Error('لا توجد صفحات A4 جاهزة للتصدير.');
  }

  const safeFilename = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  const renderScale = options.scale ?? 2;
  const detectedDir =
    (
      sourcePages[0]?.getAttribute('dir') ||
      containerElement.getAttribute('dir') ||
      'rtl'
    ).toLowerCase() === 'ltr'
      ? 'ltr'
      : 'rtl';

  const sandbox = document.createElement('div');
  sandbox.setAttribute('aria-hidden', 'true');
  sandbox.dir = detectedDir;
  sandbox.style.position = 'fixed';
  sandbox.style.left = '-20000px';
  sandbox.style.top = '0';
  sandbox.style.width = `${A4_WIDTH_PX}px`;
  sandbox.style.background = '#ffffff';
  sandbox.style.zIndex = '-1';
  sandbox.style.pointerEvents = 'none';
  sandbox.style.opacity = '1';
  sandbox.style.zoom = '1';
  document.body.appendChild(sandbox);

  try {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    for (let i = 0; i < sourcePages.length; i++) {
      const pageClone = sourcePages[i].cloneNode(true) as HTMLElement;
      pageClone.style.zoom = '1';
      pageClone.style.transform = 'none';
      pageClone.style.margin = '0';
      pageClone.style.boxShadow = 'none';
      pageClone.style.width = '210mm';
      pageClone.style.minHeight = '297mm';
      pageClone.style.background = '#ffffff';

      sandbox.innerHTML = '';
      sandbox.appendChild(pageClone);

      await waitForImagesAndFonts(pageClone);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

      const canvas = await html2canvas(pageClone, {
        scale: renderScale,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        width: pageClone.scrollWidth || A4_WIDTH_PX,
        height: pageClone.scrollHeight || undefined,
        windowWidth: A4_WIDTH_PX,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.94);
      const renderedHeightMm = (canvas.height * A4_WIDTH_MM) / canvas.width;

      if (i > 0) {
        pdf.addPage('a4', 'portrait');
      }

      if (renderedHeightMm <= A4_HEIGHT_MM + 4) {
        const fitHeight = Math.min(A4_HEIGHT_MM, renderedHeightMm);
        pdf.addImage(imgData, 'JPEG', 0, 0, A4_WIDTH_MM, fitHeight, undefined, 'FAST');
      } else {
        const ratio = A4_HEIGHT_MM / renderedHeightMm;
        const fitWidth = A4_WIDTH_MM * ratio;
        const offsetX = (A4_WIDTH_MM - fitWidth) / 2;
        pdf.addImage(imgData, 'JPEG', offsetX, 0, fitWidth, A4_HEIGHT_MM, undefined, 'FAST');
      }
    }

    const blob = pdf.output('blob');
    const file = new File([blob], safeFilename, { type: 'application/pdf' });
    return { file, blob, filename: safeFilename };
  } finally {
    if (sandbox.parentNode) {
      sandbox.parentNode.removeChild(sandbox);
    }
  }
}

export async function exportA4PagesToPdf(
  containerElement: HTMLElement | null,
  filename: string,
  options: PdfExportOptions = {}
): Promise<string> {
  const result = await generateA4PagesPdfFile(containerElement, filename, options);
  triggerBlobDownload(result.blob, result.filename);
  return result.filename;
}

export async function exportElementToPngFile(
  element: HTMLElement | null,
  filename: string,
  scale = 2
): Promise<GeneratedPngResult> {
  if (!element) {
    throw new Error('لم يتم العثور على بطاقة الملخص لتحويلها إلى صورة.');
  }

  const safeFilename = filename.toLowerCase().endsWith('.png') ? filename : `${filename}.png`;
  const targetWidth = Math.max(680, element.scrollWidth || element.offsetWidth || 720);
  const detectedDir =
    (element.getAttribute('dir') || 'rtl').toLowerCase() === 'ltr' ? 'ltr' : 'rtl';

  const sandbox = document.createElement('div');
  sandbox.setAttribute('aria-hidden', 'true');
  sandbox.dir = detectedDir;
  sandbox.style.position = 'fixed';
  sandbox.style.left = '-20000px';
  sandbox.style.top = '0';
  sandbox.style.width = `${targetWidth}px`;
  sandbox.style.background = '#ffffff';
  sandbox.style.zIndex = '-1';
  sandbox.style.pointerEvents = 'none';
  sandbox.style.opacity = '1';
  document.body.appendChild(sandbox);

  try {
    const clone = element.cloneNode(true) as HTMLElement;
    clone.style.width = `${targetWidth}px`;
    clone.style.maxWidth = 'none';
    clone.style.margin = '0';
    clone.style.transform = 'none';
    clone.style.boxShadow = 'none';
    sandbox.appendChild(clone);

    await waitForImagesAndFonts(clone);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const canvas = await html2canvas(clone, {
      scale,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      width: clone.scrollWidth || targetWidth,
      height: clone.scrollHeight || undefined,
      windowWidth: targetWidth,
    });

    const dataUrl = canvas.toDataURL('image/png');
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error('تعذر تحويل بطاقة الجدول إلى صورة PNG.'));
      }, 'image/png');
    });
    const file = new File([blob], safeFilename, { type: 'image/png' });
    return { file, blob, dataUrl, filename: safeFilename };
  } finally {
    if (sandbox.parentNode) {
      sandbox.parentNode.removeChild(sandbox);
    }
  }
}
