/**
 * Kayıtlı görünümlerin örnek API'si. Kurallar backend'deki `crm/kayitli_gorunum.py` ile aynıdır.
 * Frappe CRM kipinde görünümler kullanıcının tarayıcısında durur ve ekibe açılamaz.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { crmDeposu, govdeOku, nesne, sonrakiSurum, SURUM_ESKI } from './crm';
import type { ListeAdi } from '../crmListeIslemleri';
import { listeAdiMi, listeyiSuz } from './crmListeAlanlari';
import type { Sema } from './tipler';
import { API, baglamAl, hata, HATALAR, yanit, type Baglam, type OrnekYanit } from './yardimci';

type Ayar = Sema<'CrmGorunumAyari'>;
export interface SaklananGorunum {
  kod: string;
  sahip: string;
  proje: string;
  liste: ListeAdi;
  ad: string;
  ekip: boolean;
  ayar: Ayar;
  surum: string;
}
export interface GorunumDeposu {
  oku: () => readonly SaklananGorunum[];
  yaz: (liste: readonly SaklananGorunum[]) => void;
  /** Ekibe açma var mı? Tarayıcıda duran görünümü başkası göremez. */
  paylasilir: boolean;
}

const kucuk = (metin: string) => metin.toLocaleLowerCase('tr');
const AD_SINIRI = 40;
const GORUNUM_SINIRI = 20;
const KOD_BICIMI = /^[a-z0-9_.-]{1,60}$/;

const bellek = new WeakMap<object, readonly SaklananGorunum[]>();
let depo: GorunumDeposu = {
  oku: () => bellek.get(crmDeposu()) ?? [],
  yaz: (liste) => void bellek.set(crmDeposu(), liste),
  paylasilir: true,
};
export function gorunumDeposuKur(yeni: GorunumDeposu): void {
  depo = yeni;
}

const kisi = (b: Baglam) => b.oturum.kullanici.eposta;
const paylasabilir = (b: Baglam) => depo.paylasilir && (b.rol === 'sahip' || b.rol === 'operasyon');
const degistirebilir = (b: Baglam, g: SaklananGorunum) =>
  g.ekip ? paylasabilir(b) : g.sahip === kisi(b);
const gorunenler = (b: Baglam) =>
  depo.oku().filter((g) => g.proje === b.proje && (g.ekip || g.sahip === kisi(b)));

function listele(b: Baglam, liste: ListeAdi, kod?: string): Sema<'CrmKayitliGorunumler'> {
  return {
    liste,
    paylasabilir: paylasabilir(b),
    gorunumler: gorunenler(b)
      .filter((g) => g.liste === liste)
      .sort((x, y) => Number(y.ekip) - Number(x.ekip) || x.ad.localeCompare(y.ad, 'tr'))
      .map((g) => ({
        kod: g.kod,
        ad: g.ad,
        ekip: g.ekip,
        degistirebilir: degistirebilir(b, g),
        ayar: g.ayar,
        surum: g.surum,
      })),
    ...(kod ? { kod } : {}),
  };
}

const ayarGecersiz = (mesaj: string) => hata(400, 'ayar-gecersiz', mesaj);

function ayarOku(liste: ListeAdi, hamAyar: unknown): Ayar | OrnekYanit {
  const ham = nesne(hamAyar);
  const ayar: Ayar = {};
  for (const ad of ['ara', 'adim', 'durum', 'kosul', 'sirala'] as const) {
    const deger = ham[ad];
    if (deger === undefined || deger === null || deger === '') continue;
    if (typeof deger !== 'string' || (deger.length > 140 && ad !== 'kosul')) {
      return ayarGecersiz('Görünümün süzgecini düzeltin.');
    }
    ayar[ad] = deger;
  }
  const sorgu = new URLSearchParams();
  if (ayar.kosul) sorgu.set('kosul', ayar.kosul);
  if (ayar.sirala) sorgu.set('sirala', ayar.sirala);
  const denetim = listeyiSuz(
    liste,
    sorgu,
    [],
    crmDeposu().ozelAlanlar.filter((a) => a.etkin && a.hedef === liste),
    () => undefined,
  );
  if (!Array.isArray(denetim)) return denetim;
  if (ham.gorunum) {
    if (typeof ham.gorunum !== 'string' || !KOD_BICIMI.test(ham.gorunum)) {
      return ayarGecersiz('Görünümün türünü düzeltin.');
    }
    ayar.gorunum = ham.gorunum;
  }
  if (ham.sutunlar !== undefined && ham.sutunlar !== null) {
    const { sutunlar } = ham;
    const uygun =
      Array.isArray(sutunlar) &&
      sutunlar.length > 0 &&
      sutunlar.length <= 60 &&
      sutunlar.every((s): s is string => typeof s === 'string' && KOD_BICIMI.test(s));
    if (!uygun) return ayarGecersiz('Görünümün sütunlarını düzeltin.');
    ayar.sutunlar = sutunlar;
  }
  return ayar;
}

function adOku(b: Baglam, liste: ListeAdi, ham: unknown, kod?: string): string | OrnekYanit {
  const ad = typeof ham === 'string' ? ham.split(/\s+/).filter(Boolean).join(' ') : '';
  if (ad === '' || ad.length > AD_SINIRI) {
    return hata(400, 'ad-gecersiz', `Görünüme en çok ${AD_SINIRI} harflik bir ad yazın.`);
  }
  if (gorunenler(b).some((g) => g.liste === liste && g.kod !== kod && kucuk(g.ad) === kucuk(ad))) {
    return hata(409, 'ad-dolu', 'Bu adla bir görünüm var. Başka bir ad yazın.');
  }
  return ad;
}

function ekipOku(b: Baglam, ham: unknown): boolean | OrnekYanit {
  if (typeof ham !== 'boolean') {
    return hata(400, 'alan-gecersiz', 'Görünümü kimin kullanacağını seçin.');
  }
  return ham && !paylasabilir(b) ? HATALAR.yetkiYok() : ham;
}

/** Görünmeyen görünüm 404 verir. Görünen ama değiştirilemeyen görünüm 403 verir. */
function bul(b: Baglam, kod: unknown): SaklananGorunum | OrnekYanit {
  const g = gorunenler(b).find((x) => x.kod === kod);
  if (!g) return HATALAR.kayitYok();
  return degistirebilir(b, g) ? g : HATALAR.yetkiYok();
}

export const crmKayitliGorunumIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/kayitli-gorunumler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const liste = new URL(request.url).searchParams.get('liste') ?? '';
    if (!listeAdiMi(liste)) return hata(400, 'liste-gecersiz', 'Liste bulunamadı.');
    return yanit(listele(b, liste));
  }),

  http.post(`${API}/crm/kayitli-gorunumler`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = (await govdeOku(request)) ?? {};
    const liste = String(govde.liste);
    if (!listeAdiMi(liste)) return hata(400, 'liste-gecersiz', 'Liste bulunamadı.');
    const ad = adOku(b, liste, govde.ad);
    if (ad instanceof HttpResponse) return ad;
    const ekip = ekipOku(b, govde.ekip ?? false);
    if (ekip instanceof HttpResponse) return ekip;
    const ayar = ayarOku(liste, govde.ayar);
    if (ayar instanceof HttpResponse) return ayar;
    const benim = gorunenler(b).filter((g) => g.liste === liste && g.sahip === kisi(b));
    if (benim.length >= GORUNUM_SINIRI) {
      const mesaj = `Bir listede en çok ${GORUNUM_SINIRI} görünüm saklanır. Önce birini silin.`;
      return hata(409, 'gorunum-cok', mesaj);
    }
    const kod = crypto.randomUUID().replaceAll('-', '').slice(0, 16);
    const yeni = { kod, sahip: kisi(b), proje: b.proje, liste, ad, ekip, ayar, surum: '1' };
    depo.yaz([...depo.oku(), yeni]);
    return yanit(listele(b, liste, kod), 201);
  }),

  http.patch(`${API}/crm/kayitli-gorunumler/:kod`, async ({ params, request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const g = bul(b, params.kod);
    if (g instanceof HttpResponse) return g;
    const govde = (await govdeOku(request)) ?? {};
    if (govde.surum !== g.surum) return SURUM_ESKI();
    if (!('ad' in govde) && !('ekip' in govde) && !('ayar' in govde)) {
      return hata(400, 'alan-eksik', 'Değişecek bilgiyi gönderin.');
    }
    const ad = 'ad' in govde ? adOku(b, g.liste, govde.ad, g.kod) : g.ad;
    if (ad instanceof HttpResponse) return ad;
    const ekip = 'ekip' in govde ? ekipOku(b, govde.ekip) : g.ekip;
    if (ekip instanceof HttpResponse) return ekip;
    const ayar = 'ayar' in govde ? ayarOku(g.liste, govde.ayar) : g.ayar;
    if (ayar instanceof HttpResponse) return ayar;
    // Ekipten alınan görünüm, onu alan kişinin görünümü olur.
    const sahip = 'ekip' in govde && !ekip ? kisi(b) : g.sahip;
    const yeni = { ...g, ad, ekip, ayar, sahip, surum: sonrakiSurum(g.surum) };
    depo.yaz(depo.oku().map((x) => (x.kod === g.kod ? yeni : x)));
    return yanit(listele(b, g.liste, g.kod));
  }),

  http.delete(`${API}/crm/kayitli-gorunumler/:kod`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const g = bul(b, params.kod);
    if (g instanceof HttpResponse) return g;
    depo.yaz(depo.oku().filter((x) => x.kod !== g.kod));
    return yanit(listele(b, g.liste));
  }),
];
