import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Sema } from './tipler';
import { ortakHaritasi, turler, vergiProfilleri } from './veri';
import { API, baglamAl, hata, HATALAR, yanit, type Baglam } from './yardimci';

/** Ortağın değiştirdiği alanlar bellekte tutulur. Sayfa yenilenince silinir. */
const degisenAlanlar = new Map<string, Record<string, unknown>>();

type AlanSemasi = {
  required?: string[];
  properties?: Record<string, { title?: string }>;
};

function ortakProfili(kod: string): Sema<'OrtakProfili'> | null {
  const ortak = ortakHaritasi.get(kod);
  if (!ortak) return null;
  const tur = turler.find((t) => t.kod === ortak.tur);
  const vergi = vergiProfilleri.find((v) => v.kod === ortak.vergi_profili_kodu);
  if (!tur || !vergi) return null;
  return {
    ortak_kodu: kod,
    tur: ortak.tur,
    tur_adi: ortak.tur_adi,
    alanlar: { ...ortak.alanlar, ...degisenAlanlar.get(kod) },
    alan_semasi: tur.alan_semasi,
    vergi_profili: vergi,
  };
}

function profil(b: Baglam): Sema<'Profil'> {
  return {
    kullanici: b.oturum.kullanici,
    roller: b.oturum.roller,
    ortak: b.ortakKodu ? ortakProfili(b.ortakKodu) : null,
  };
}

export const profilIsleyicileri: HttpHandler[] = [
  http.get(`${API}/profil`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(profil(b));
  }),

  http.put(`${API}/profil`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    if (!b.ortakKodu) return HATALAR.yetkiYok();
    const mevcut = ortakProfili(b.ortakKodu);
    if (!mevcut) return HATALAR.kayitYok();
    const govde = (await request.json().catch(() => null)) as Partial<
      Sema<'ProfilGuncelleme'>
    > | null;
    if (!govde || typeof govde.alanlar !== 'object' || govde.alanlar === null) {
      return hata(400, 'alanlar-eksik', 'Değiştirilecek alanları gönderin.');
    }
    const yeni = { ...mevcut.alanlar, ...govde.alanlar };
    const sema = mevcut.alan_semasi as AlanSemasi;
    for (const ad of sema.required ?? []) {
      const deger = yeni[ad];
      if (deger === undefined || deger === null || deger === '') {
        const baslik = sema.properties?.[ad]?.title ?? ad;
        return hata(400, 'alan-zorunlu', `${baslik} alanını doldurun.`);
      }
    }
    degisenAlanlar.set(b.ortakKodu, { ...degisenAlanlar.get(b.ortakKodu), ...govde.alanlar });
    return yanit(profil(b));
  }),
];
