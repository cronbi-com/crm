/** Data URL biçimindeki fotoğrafı dosyaya çevirir. */
export function dosyaYap(veri: string, ad: string): File {
  const [bas = '', govde = ''] = veri.split(',');
  const tur = /^data:([^;]+)/.exec(bas)?.[1] ?? 'image/jpeg';
  return new File([Uint8Array.from(atob(govde), (h) => h.charCodeAt(0))], ad, { type: tur });
}
