import { escapeXml } from './qrCode';

/**
 * Printable A4 page for a QR invitation: business name, the code, and its validity.
 * Plain HTML (no app styles) so it prints the same in every browser.
 */
export function buildQrPrintHtml(input: {
  svg: string;
  heading: string;
  body: string;
  validity: string;
  lang: string;
}): string {
  return `<!doctype html>
<html lang="${escapeXml(input.lang)}"><head><meta charset="utf-8">
<title>${escapeXml(input.heading)}</title>
<style>
  @page { size: A4; margin: 20mm; }
  body { font-family: -apple-system, system-ui, 'Segoe UI', Roboto, sans-serif; color: #111;
         text-align: center; margin: 0; }
  h1 { font-size: 26pt; margin: 0 0 8mm; }
  p { font-size: 13pt; margin: 0 0 6mm; }
  .qr svg { width: 120mm; height: 120mm; }
  .validity { font-size: 11pt; color: #444; margin-top: 6mm; }
</style></head>
<body>
  <h1>${escapeXml(input.heading)}</h1>
  <p>${escapeXml(input.body)}</p>
  <div class="qr">${input.svg}</div>
  <p class="validity">${escapeXml(input.validity)}</p>
</body></html>`;
}

/** File name for downloads, e.g. `meroday-invite-gasthaus-linde-2026-12-02.png`. */
export function qrFileName(
  businessName: string,
  isoDate: string,
  extension: 'png' | 'svg',
): string {
  const slug =
    businessName
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'business';
  return `meroday-invite-${slug}-${isoDate.slice(0, 10)}.${extension}`;
}
