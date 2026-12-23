/**
 * CRM yönetim uçları: projenin kullanıcıları ve denetim kaydı. İkisini de yalnız işletme sahibi görür.
 *
 * Örnek API sunucu gibi davranır:
 * - Yönetim ekibindeki kişi sahip, muhasebe ya da operasyon olur. Ortak yalnız ortak ya da ağ lideri olur.
 * - Projede en az bir etkin sahip kalır. Son sahibin rolü değişmez ve hesabı kapanmaz.
 * - Denetim kaydını sunucu süzer ve sayfalar. Yeni satır önce gelir.
 * - Rol ve hesap değişikliği de denetim kaydına yazılır.
 * - Kullanıcılar, kullanıcı sınırı ve denetim kaydı projeye özeldir. Proje oturumdan gelir.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  butunKullaniciEpostalari,
  crmDeposu,
  denetimYaz,
  sahipBaglami,
  sonrakiKod,
  sonrakiSurum,
  SURUM_ESKI,
} from './crm';
import { formSemasi, semaylaDogrula } from './crmSema';
import {
  DENETIM_EYLEM_ADLARI,
  ROL_ADLARI,
  type DenetimEylemi,
  type DenetimKaydi,
  type KullaniciKaydi,
} from './crmYonetimVeri';
import type { Rol, Sema } from './tipler';
import { API, hata, HATALAR, yanit, type Baglam } from './yardimci';

const PERSONEL_ROLLERI: readonly Rol[] = ['sahip', 'muhasebe', 'operasyon'];
const ORTAK_ROLLERI: readonly Rol[] = ['ortak', 'ag-lideri'];
const DURUM_ADLARI: Record<KullaniciKaydi['durum'], string> = {
  etkin: 'Etkin',
  kapali: 'Kapalı',
  bekliyor: 'Davet bekliyor',
};
const SAYFA_BOYUTU = 10;

/** Kullanıcıya verilebilen roller. Ortak yönetim rolü alamaz. */
function verilebilenRoller(k: KullaniciKaydi): readonly Rol[] {
  return k.ortak_kodu ? ORTAK_ROLLERI : PERSONEL_ROLLERI;
}

/**
 * Projenin kullanıcıları: yönetim ekibi ve projenin ortakları. Liste projeye özeldir.
 * Başka projenin kullanıcısı bu listede yoktur ve kodu bilinmeyen kod gibi 404 alır.
 */
function projeKullanicilari(): KullaniciKaydi[] {
  return [...crmDeposu().kullanicilar];
}

function kullaniciSatiri(b: Baglam, k: KullaniciKaydi): Sema<'CrmKullanici'> {
  return {
    kod: k.kod,
    ad: k.ad,
    eposta: k.eposta,
    rol: k.rol,
    rol_adi: ROL_ADLARI[k.rol],
    rol_secenekleri: verilebilenRoller(k).map((rol) => ({ kod: rol, ad: ROL_ADLARI[rol] })),
    durum: k.durum,
    durum_adi: DURUM_ADLARI[k.durum],
    siz: k.ortak_kodu === null && k.eposta === b.oturum.kullanici.eposta,
    surum: k.surum,
  };
}

/**
 * Planın kullanıcı sınırı. Etkin ve davet bekleyen kullanıcı sayılır. Kapalı hesap sayılmaz.
 * Sınırı abonelik verir. Gerçek sunucu da daveti bu sayıyla denetler.
 */
function kullaniciSiniri(kullanicilar: readonly KullaniciKaydi[]) {
  const sinir = crmDeposu().abonelik.kullanici_siniri;
  const sayilan = kullanicilar.filter((k) => k.durum !== 'kapali').length;
  const kalan = Math.max(0, sinir - sayilan);
  return {
    sinir,
    kalan,
    cumle:
      kalan === 0
        ? `Planınız ${sinir} kullanıcıya izin verir. Sınır doldu. Yeni kullanıcı davet edemezsiniz.`
        : `Planınız ${sinir} kullanıcıya izin verir. ${kalan} kullanıcı daha davet edebilirsiniz.`,
  };
}

function denetimSatiri(d: DenetimKaydi): Sema<'CrmDenetimKaydi'> {
  return {
    kod: d.kod,
    zaman: d.zaman,
    yapan_adi: d.yapan_adi,
    eylem: d.eylem,
    eylem_adi: DENETIM_EYLEM_ADLARI[d.eylem],
    cumle: d.cumle,
    kayit_kodu: d.kayit_kodu,
    kayit_adi: d.kayit_adi,
  };
}

export const crmYonetimIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/kullanicilar`, () => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const kullanicilar = projeKullanicilari().sort((x, y) => x.ad.localeCompare(y.ad, 'tr'));
    const kapali = kullanicilar.filter((k) => k.durum === 'kapali').length;
    const bekleyen = kullanicilar.filter((k) => k.durum === 'bekliyor').length;
    const sinir = kullaniciSiniri(kullanicilar);
    let hesaplar = 'Bütün hesaplar etkin.';
    if (kapali > 0) hesaplar = `${kapali} kullanıcının hesabı kapalı.`;
    else if (bekleyen > 0) hesaplar = '';
    return yanit({
      kullanicilar: kullanicilar.map((k) => kullaniciSatiri(b, k)),
      cumle: [
        `Projede ${kullanicilar.length} kullanıcı var.`,
        hesaplar,
        bekleyen > 0 ? `${bekleyen} kullanıcı daveti bekliyor.` : '',
      ]
        .filter(Boolean)
        .join(' '),
      davet_edilebilir: sinir.kalan > 0,
      sinir_cumlesi: sinir.cumle,
    } satisfies Sema<'CrmKullaniciListesi'>);
  }),

  http.post(`${API}/crm/kullanicilar`, async ({ request }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const ham: unknown = await request.json().catch(() => null);
    const govde = typeof ham === 'object' && ham !== null ? (ham as Record<string, unknown>) : {};
    const gelen =
      typeof govde.alanlar === 'object' && govde.alanlar !== null && !Array.isArray(govde.alanlar)
        ? (govde.alanlar as Record<string, unknown>)
        : {};
    const sonuc = semaylaDogrula(
      formSemasi('kullanici-davet', { kurumlar: [], kisiler: [] }),
      gelen,
    );
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const eposta = String(sonuc.alanlar.eposta).toLocaleLowerCase('en');
    const depo = crmDeposu();
    // E-posta sitede tekildir. Giriş hesabı tektir. Bu yüzden bütün projelerde aranır.
    if (butunKullaniciEpostalari().some((e) => e.toLocaleLowerCase('en') === eposta)) {
      return hata(409, 'eposta-var', 'Bu e-posta adresiyle bir kullanıcı zaten var.');
    }
    const sinir = kullaniciSiniri(projeKullanicilari());
    if (sinir.kalan === 0) {
      return hata(
        409,
        'plan-siniri',
        `Planınız ${sinir.sinir} kullanıcıya izin verir. Sınır doldu. Önce bir hesabı kapatın ya da planınızı büyütün.`,
      );
    }
    const yeni: KullaniciKaydi = {
      kod: sonrakiKod(
        'KLN',
        depo.kullanicilar.map((k) => k.kod),
      ),
      ad: String(sonuc.alanlar.ad),
      eposta,
      rol: sonuc.alanlar.rol as Rol,
      durum: 'bekliyor',
      ortak_kodu: null,
      surum: '1',
    };
    depo.kullanicilar.push(yeni);
    denetimYaz(
      b,
      'kullanici',
      `${yeni.ad} adlı kullanıcıyı “${ROL_ADLARI[yeni.rol]}” rolüyle davet etti.`,
    );
    return yanit(kullaniciSatiri(b, yeni), 201);
  }),

  http.patch(`${API}/crm/kullanicilar/:kod`, async ({ params, request }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const kullanicilar = projeKullanicilari();
    const k = kullanicilar.find((x) => x.kod === String(params.kod));
    if (!k) return HATALAR.kayitYok();
    const ham: unknown = await request.json().catch(() => null);
    const govde = typeof ham === 'object' && ham !== null ? (ham as Record<string, unknown>) : {};
    const { rol, durum } = govde;
    if (rol === undefined && durum === undefined) {
      return hata(400, 'alan-eksik', 'Değişecek bilgiyi gönderin.');
    }
    if (rol !== undefined && !verilebilenRoller(k).includes(rol as Rol)) {
      return hata(400, 'rol-gecersiz', 'Bu kullanıcıya bu rol verilemez.');
    }
    if (durum !== undefined && durum !== 'etkin' && durum !== 'kapali') {
      return hata(400, 'durum-gecersiz', 'Durum etkin ya da kapali olmalı.');
    }
    if (govde.surum !== k.surum) return SURUM_ESKI();
    const yeniRol = (rol as Rol | undefined) ?? k.rol;
    const yeniDurum = (durum as KullaniciKaydi['durum'] | undefined) ?? k.durum;
    const sahipKalir = yeniRol === 'sahip' && yeniDurum === 'etkin';
    const baskaSahip = kullanicilar.some(
      (x) => x !== k && x.rol === 'sahip' && x.durum === 'etkin',
    );
    if (k.rol === 'sahip' && k.durum === 'etkin' && !sahipKalir && !baskaSahip) {
      return hata(
        409,
        'son-sahip',
        'Projede en az bir etkin sahip kalmalı. Önce başka bir kullanıcıyı sahip yapın.',
      );
    }
    // Kapalı hesap sınırdan sayılmaz. Hesap açılırken sınır yeniden denetlenir.
    const sinir = kullaniciSiniri(kullanicilar);
    if (k.durum === 'kapali' && yeniDurum !== 'kapali' && sinir.kalan === 0) {
      return hata(
        409,
        'plan-siniri',
        `Planınız ${sinir.sinir} kullanıcıya izin verir. Sınır doldu. Önce bir hesabı kapatın ya da planınızı büyütün.`,
      );
    }
    if (yeniRol !== k.rol) {
      k.rol = yeniRol;
      denetimYaz(b, 'kullanici', `${k.ad} adlı kullanıcının rolünü “${ROL_ADLARI[k.rol]}” yaptı.`);
    }
    if (yeniDurum !== k.durum) {
      k.durum = yeniDurum;
      denetimYaz(
        b,
        'kullanici',
        `${k.ad} adlı kullanıcının hesabını ${k.durum === 'kapali' ? 'kapattı' : 'açtı'}.`,
      );
    }
    k.surum = sonrakiSurum(k.surum);
    return yanit(kullaniciSatiri(b, k));
  }),

  http.get(`${API}/crm/denetim-kaydi`, ({ request }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const eylem = sorgu.get('eylem');
    if (eylem !== null && !Object.hasOwn(DENETIM_EYLEM_ADLARI, eylem)) {
      return hata(400, 'eylem-gecersiz', 'İşlem türü listedeki türlerden biri olmalı.');
    }
    const kullanici = sorgu.get('kullanici');
    const hepsi = crmDeposu().denetim;
    const uyan = hepsi
      .filter((d) => (eylem === null || d.eylem === eylem) && (!kullanici || d.yapan === kullanici))
      .sort((x, y) => y.zaman.localeCompare(x.zaman) || y.kod.localeCompare(x.kod));
    const sayfaSayisi = Math.max(1, Math.ceil(uyan.length / SAYFA_BOYUTU));
    const istenen = Number(sorgu.get('sayfa') ?? '1');
    const sayfa = Math.min(sayfaSayisi, Number.isInteger(istenen) && istenen > 0 ? istenen : 1);
    const kisiler = new Map(hepsi.map((d) => [d.yapan, d.yapan_adi]));
    return yanit({
      kayitlar: uyan.slice((sayfa - 1) * SAYFA_BOYUTU, sayfa * SAYFA_BOYUTU).map(denetimSatiri),
      toplam: uyan.length,
      sayfa,
      sayfa_sayisi: sayfaSayisi,
      cumle:
        uyan.length === 0
          ? 'Bu süzgece uyan kayıt yok.'
          : `${uyan.length} kayıt bulundu. ${sayfaSayisi} sayfanın ${sayfa}. sayfasındasınız.`,
      eylemler: (Object.keys(DENETIM_EYLEM_ADLARI) as DenetimEylemi[]).map((kod) => ({
        kod,
        ad: DENETIM_EYLEM_ADLARI[kod],
      })),
      kullanicilar: [...kisiler]
        .map(([kod, ad]) => ({ kod, ad }))
        .sort((x, y) => x.ad.localeCompare(y.ad, 'tr')),
    } satisfies Sema<'CrmDenetimListesi'>);
  }),
];
