/**
 * SSE çerçeve çözücüsü. Saf işlevdir. Ek paket kullanmaz.
 *
 * SSE, sunucunun tarayıcıya sırayla veri gönderdiği bir biçimdir. Her çerçeve boş satırla biter.
 * Çözücü `fetch` gövdesini okur. Türkçe harfler iki parçaya bölünse de bozulmaz.
 * Çünkü `TextDecoder` akış kipinde çalışır.
 */

export interface SseCercevesi {
  /** Çerçevenin kimliği. Asistan akışında olayın sıra numarasıdır. */
  id?: string;
  /** Çerçevenin adı. Yoksa `message` sayılır. */
  olay: string;
  /** Bir ya da daha çok `data` satırı. Satırlar `\n` ile birleşir. */
  veri: string;
  /** Sunucunun önerdiği yeniden bağlanma süresi. Milisaniyedir. */
  yenidenDene?: number;
}

/** Biriken metni tam satırlara böler. Son yarım satır geri döner. */
function satirlaraBol(birikim: string): { satirlar: string[]; kalan: string } {
  const satirlar: string[] = [];
  let bas = 0;
  for (let i = 0; i < birikim.length; i += 1) {
    const harf = birikim[i];
    if (harf === '\n' || harf === '\r') {
      // "\r" en sonda ise "\n" sonraki parçada gelebilir. Bu satırı sonra işleriz.
      if (harf === '\r' && i === birikim.length - 1) break;
      satirlar.push(birikim.slice(bas, i));
      if (harf === '\r' && birikim[i + 1] === '\n') i += 1;
      bas = i + 1;
    }
  }
  return { satirlar, kalan: birikim.slice(bas) };
}

/** Satırları çerçevelere toplar. Durum dışarıda tutulur. */
export function sseCozucuKur(): {
  besle: (metin: string) => SseCercevesi[];
  bitir: () => SseCercevesi[];
} {
  let birikim = '';
  let veri: string[] = [];
  let olay = '';
  let id: string | undefined;
  let yenidenDene: number | undefined;

  function gonder(cikti: SseCercevesi[]): void {
    if (veri.length > 0) {
      const cerceve: SseCercevesi = { olay: olay || 'message', veri: veri.join('\n') };
      if (id !== undefined) cerceve.id = id;
      if (yenidenDene !== undefined) cerceve.yenidenDene = yenidenDene;
      cikti.push(cerceve);
    }
    veri = [];
    olay = '';
    yenidenDene = undefined;
  }

  function satirIsle(satir: string, cikti: SseCercevesi[]): void {
    if (satir === '') {
      gonder(cikti);
      return;
    }
    if (satir.startsWith(':')) return;
    const ayrac = satir.indexOf(':');
    const alan = ayrac < 0 ? satir : satir.slice(0, ayrac);
    let deger = ayrac < 0 ? '' : satir.slice(ayrac + 1);
    if (deger.startsWith(' ')) deger = deger.slice(1);
    if (alan === 'data') veri.push(deger);
    else if (alan === 'event') olay = deger;
    else if (alan === 'id' && !deger.includes('\0')) id = deger;
    else if (alan === 'retry' && /^\d+$/.test(deger)) yenidenDene = Number(deger);
  }

  return {
    besle(metin) {
      const cikti: SseCercevesi[] = [];
      const { satirlar, kalan } = satirlaraBol(birikim + metin);
      birikim = kalan;
      for (const satir of satirlar) satirIsle(satir, cikti);
      return cikti;
    },
    bitir() {
      // Akış boş satır olmadan biterse son yarım çerçeve atılır. SSE kuralı budur.
      birikim = '';
      veri = [];
      return [];
    },
  };
}

/** `fetch` gövdesini SSE çerçevelerine çevirir. */
export async function* sseCerceveleri(
  govde: ReadableStream<Uint8Array>,
): AsyncGenerator<SseCercevesi> {
  const okuyucu = govde.getReader();
  const cozucu = new TextDecoder('utf-8');
  const ayristirici = sseCozucuKur();
  let tukendi = false;
  try {
    for (;;) {
      const { done, value } = await okuyucu.read();
      if (done) {
        tukendi = true;
        const son = cozucu.decode();
        if (son) yield* ayristirici.besle(son);
        yield* ayristirici.bitir();
        return;
      }
      yield* ayristirici.besle(cozucu.decode(value, { stream: true }));
    }
  } finally {
    // Okuyan erken çıkarsa bağlantı kapatılır. Böylece sunucu boşuna göndermez.
    if (!tukendi) void okuyucu.cancel().catch(() => undefined);
    okuyucu.releaseLock();
  }
}
