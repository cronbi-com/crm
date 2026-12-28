import { donusAdresiniKaydet, oturumGorulduIsaretle } from '../donusAdresi';
import { OTURUM_HATA_KODLARI, OturumHatasi, projeKoduMu, rolMu, type Oturum } from '../port';

/**
 * Frappe ve Keycloak uyarlayıcılarının ortak parçaları.
 *
 * İki uyarlayıcı da oturumu aynı yerden okur: `GET /api/v1/oturum`.
 * Bu uç Frappe oturum çerezine bakar. Kullanıcıyı, rolleri, projeyi ve CSRF belirtecini döndürür.
 */

export const CSRF_BASLIGI = 'X-Frappe-CSRF-Token';

/** Tarayıcı adresine erişim. Testler sahte bir konum verir. */
export interface KonumPortu {
  /** Şu anki tam adres. */
  adres(): string;
  /** Tarayıcıyı başka bir adrese gönderir. Sayfa değişir. */
  git(adres: string): void;
  /** Geçmişe yeni kayıt eklemeden adres çubuğundaki yolu değiştirir. */
  adresiDegistir(yol: string): void;
}

export const tarayiciKonumu: KonumPortu = {
  adres: () => (typeof window !== 'undefined' ? window.location.href : 'http://localhost/'),
  git: (adres) => {
    window.location.assign(adres);
  },
  adresiDegistir: (yol) => {
    window.history.replaceState(window.history.state, '', yol);
  },
};

function nesneMi(deger: unknown): deger is Record<string, unknown> {
  return typeof deger === 'object' && deger !== null && !Array.isArray(deger);
}

export function gecersizYanit(): OturumHatasi {
  return new OturumHatasi(
    OTURUM_HATA_KODLARI.gecersizYanit,
    'Sunucudan gelen oturum bilgisi okunamadı.',
  );
}

export function sunucuHatasi(durum: number | null): OturumHatasi {
  return new OturumHatasi(
    OTURUM_HATA_KODLARI.sunucuHatasi,
    'Sunucu isteği tamamlayamadı. Biraz sonra yeniden deneyin.',
    durum,
  );
}

export type OkunanOturum = { oturum: Oturum; csrf: string | null };

/** Sunucunun snake_case biçimini denetler ve bağlantı noktası modeline çevirir. */
export function oturumaCevir(govde: unknown): OkunanOturum {
  if (!nesneMi(govde) || !nesneMi(govde.kullanici)) throw gecersizYanit();
  const { ad, eposta, resim } = govde.kullanici;
  const roller: unknown = govde.roller;
  const aktifRol: unknown = govde.aktif_rol;
  const ortakKodu: unknown = govde.ortak_kodu;
  const ortakAdi: unknown = govde.ortak_adi;
  const proje: unknown = govde.proje;
  const projeAdi: unknown = govde.proje_adi;
  const sistemYoneticisi: unknown = govde.sistem_yoneticisi;
  const csrf: unknown = govde.csrf_belirteci;
  if (typeof ad !== 'string' || typeof eposta !== 'string') throw gecersizYanit();
  if (!Array.isArray(roller) || roller.length === 0 || !roller.every(rolMu)) throw gecersizYanit();
  if (!rolMu(aktifRol) || !roller.includes(aktifRol)) throw gecersizYanit();
  if (ortakKodu !== null && typeof ortakKodu !== 'string') throw gecersizYanit();
  // Proje kodunu backend verir. Biçimi doğru her kod kabul edilir. Eksik ya da bozuk kod reddedilir.
  if (!projeKoduMu(proje)) throw gecersizYanit();
  // Projenin adı seçmelidir. Gelmezse ekran projenin kodunu yazar.
  const okunanAd = typeof projeAdi === 'string' && projeAdi.trim() !== '' ? projeAdi.trim() : null;
  return {
    oturum: {
      // Resim seçmelidir. Gelmezse ekran adın baş harflerini çizer.
      kullanici: { ad, eposta, ...(typeof resim === 'string' && resim ? { resim } : {}) },
      roller: [...roller],
      aktifRol,
      ortakKodu,
      // Ortağın adı seçmelidir. Gelmezse ekran kodu yazmaz, genel bir ad yazar.
      ...(typeof ortakAdi === 'string' && ortakAdi.trim() ? { ortakAdi: ortakAdi.trim() } : {}),
      proje,
      ...(okunanAd === null ? {} : { projeAdi: okunanAd }),
      ...(typeof sistemYoneticisi === 'boolean' ? { sistemYoneticisi } : {}),
    },
    csrf: typeof csrf === 'string' && csrf !== '' ? csrf : null,
  };
}

/** API hata gövdesi `{ kod, mesaj }` ise onu, değilse yalın bir sunucu hatasını döndürür. */
export async function hataOlustur(yanit: Response): Promise<OturumHatasi> {
  const govde: unknown = await yanit.json().catch(() => null);
  if (nesneMi(govde) && typeof govde.kod === 'string' && typeof govde.mesaj === 'string') {
    return new OturumHatasi(govde.kod, govde.mesaj, yanit.status);
  }
  return sunucuHatasi(yanit.status);
}

/** Frappe'nin sayfaya yazdığı belirteci okur. Sayfayı Frappe sunduysa vardır. */
export function sayfadakiCsrf(): string | null {
  const pencere = globalThis as { csrf_token?: unknown; document?: Document };
  if (typeof pencere.csrf_token === 'string' && pencere.csrf_token !== '') {
    return pencere.csrf_token;
  }
  const meta = pencere.document?.querySelector<HTMLMetaElement>('meta[name="csrf-token"]');
  return meta?.content ? meta.content : null;
}

export type Yontem = 'GET' | 'POST';

export type IstekSecenegi = { govde?: unknown; csrf?: string | null };

/** Çerezli istek gönderir. Ağ hatasını yalın Türkçe `OturumHatasi` yapar. */
export function istekci(getir: typeof fetch) {
  return async function istek(
    adres: string,
    yontem: Yontem,
    secenek: IstekSecenegi = {},
  ): Promise<Response> {
    const basliklar = new Headers({ Accept: 'application/json' });
    if (secenek.govde !== undefined) basliklar.set('Content-Type', 'application/json');
    if (yontem !== 'GET' && secenek.csrf) basliklar.set(CSRF_BASLIGI, secenek.csrf);
    try {
      return await getir(adres, {
        method: yontem,
        credentials: 'include',
        headers: basliklar,
        body: secenek.govde === undefined ? undefined : JSON.stringify(secenek.govde),
      });
    } catch {
      throw new OturumHatasi(
        OTURUM_HATA_KODLARI.baglantiYok,
        'Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edin.',
      );
    }
  };
}

export type Istek = ReturnType<typeof istekci>;

/**
 * Oturumu `GET <taban>/oturum` ucundan okur.
 * 401 gelirse `null` döner ve kullanıcının açık olduğu sayfayı dönüş adresi olarak saklar.
 */
export async function oturumuOku(
  istek: Istek,
  tabanAdres: string,
  konum: KonumPortu,
): Promise<OkunanOturum | null> {
  const yanit = await istek(`${tabanAdres}/oturum`, 'GET');
  if (yanit.status === 401) {
    const simdi = new URL(konum.adres());
    donusAdresiniKaydet(`${simdi.pathname}${simdi.search}${simdi.hash}`);
    return null;
  }
  if (!yanit.ok) throw await hataOlustur(yanit);
  const govde: unknown = await yanit.json().catch(() => null);
  const okunan = oturumaCevir(govde);
  oturumGorulduIsaretle();
  return okunan;
}
