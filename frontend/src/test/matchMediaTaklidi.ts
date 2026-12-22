/**
 * Testler için denetlenebilir matchMedia taklidi.
 * `genislikAyarla()` çağrısı kayıtlı dinleyicileri tetikler.
 */
type Dinleyici = (olay: MediaQueryListEvent) => void;

interface Kayit {
  sorgu: string;
  dinleyiciler: Set<Dinleyici>;
}

let genislik = 320;
const kayitlar: Kayit[] = [];

function eslesirMi(sorgu: string): boolean {
  const enAz = /min-width:\s*(\d+)px/.exec(sorgu);
  if (enAz) {
    return genislik >= Number(enAz[1]);
  }
  return false;
}

export function matchMediaKur(baslangic: number): void {
  genislik = baslangic;
  kayitlar.length = 0;
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (sorgu: string): MediaQueryList => {
      const kayit: Kayit = { sorgu, dinleyiciler: new Set() };
      kayitlar.push(kayit);
      return {
        get matches() {
          return eslesirMi(sorgu);
        },
        media: sorgu,
        onchange: null,
        addListener: (d: Dinleyici) => kayit.dinleyiciler.add(d),
        removeListener: (d: Dinleyici) => kayit.dinleyiciler.delete(d),
        addEventListener: (_tur: string, d: Dinleyici) => kayit.dinleyiciler.add(d),
        removeEventListener: (_tur: string, d: Dinleyici) => kayit.dinleyiciler.delete(d),
        dispatchEvent: () => false,
      } as unknown as MediaQueryList;
    },
  });
}

export function genislikAyarla(yeni: number): void {
  genislik = yeni;
  for (const kayit of kayitlar) {
    for (const d of kayit.dinleyiciler) {
      d({ matches: eslesirMi(kayit.sorgu), media: kayit.sorgu } as MediaQueryListEvent);
    }
  }
}
