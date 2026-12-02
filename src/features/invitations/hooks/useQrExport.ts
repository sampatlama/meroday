import { useCallback } from 'react';
import { Platform, Share } from 'react-native';

/**
 * Download, print and copy for QR invitations. Download and print use the browser and are
 * available on web only (the app is web-first); on native, sharing the link covers it.
 */
export function useQrExport() {
  const isWeb = Platform.OS === 'web' && typeof document !== 'undefined';

  const downloadSvg = useCallback(
    (svg: string, fileName: string) => {
      if (!isWeb) return;
      triggerDownload(
        URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })),
        fileName,
        true,
      );
    },
    [isWeb],
  );

  const downloadPng = useCallback(
    async (svg: string, fileName: string, pixels = 1024) => {
      if (!isWeb) return;
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      try {
        const image = await loadImage(url);
        const canvas = document.createElement('canvas');
        canvas.width = pixels;
        canvas.height = pixels;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas is not available');
        context.imageSmoothingEnabled = false;
        context.drawImage(image, 0, 0, pixels, pixels);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/png'),
        );
        if (!blob) throw new Error('PNG export failed');
        triggerDownload(URL.createObjectURL(blob), fileName, true);
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    [isWeb],
  );

  /** Prints through a hidden iframe so popup blockers don't interfere. */
  const print = useCallback(
    (html: string) => {
      if (!isWeb) return;
      const frame = document.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
      document.body.appendChild(frame);
      const doc = frame.contentDocument;
      const win = frame.contentWindow;
      if (!doc || !win) {
        frame.remove();
        return;
      }
      doc.open();
      doc.write(html);
      doc.close();
      const cleanup = () => setTimeout(() => frame.remove(), 1000);
      win.addEventListener('afterprint', cleanup, { once: true });
      setTimeout(() => {
        win.focus();
        win.print();
      }, 50);
    },
    [isWeb],
  );

  /**
   * Copies on web (Clipboard API, then the legacy copy command for browsers or embedded
   * views that refuse it); on native opens the share sheet, which offers "Copy".
   */
  const copyLink = useCallback(
    async (link: string): Promise<'copied' | 'shared' | 'failed'> => {
      if (!isWeb) {
        await Share.share({ message: link });
        return 'shared';
      }
      try {
        await navigator.clipboard.writeText(link);
        return 'copied';
      } catch {
        return legacyCopy(link) ? 'copied' : 'failed';
      }
    },
    [isWeb],
  );

  return { isWeb, downloadSvg, downloadPng, print, copyLink };
}

function triggerDownload(href: string, fileName: string, revoke: boolean) {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  if (revoke) setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not render the QR code'));
    image.src = src;
  });
}

function legacyCopy(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}
