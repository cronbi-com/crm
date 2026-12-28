/**
 * Gönderimin sonucunu okuma ve gitmeyen e-postayı yeniden gönderme.
 *
 * Örnek sunucu e-postayı gerçekten göndermez. Sıradaki e-posta kısa bir süre sonra gönderilmiş sayılır.
 * Adresi `ulasmayan` ile başlayan müşterinin e-postası geri döner. Böylece hata ekranı da denenir.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  adayGruplari,
  crmDeposu,
  denetimYaz,
  FIRSATI_OKUR,
  izinler,
  gorunenTalep,
  kayitBul,
  sonrakiSurum,
  yazanBaglami,
} from './crm';
import { belgeyiEsitle } from './crmBaglantiKaydi';
import { ADRES_YOK, aliciBul, HAZIR_DEGIL, hazirMi } from './crmEposta';
import { gittiMi, gonderimYaniti, TALEP_KAPALI } from './crmEpostaSonucu';
import type { EpostaGonderimKaydi } from './crmEpostaVeri';
import { fiyatlariDogrula } from './crmTeklif';
import { API, baglamAl, hata, HATALAR, yanit, type Baglam } from './yardimci';

/** Sıradaki e-postanın gönderilmiş sayılması için geçen süre. */
export const ORNEK_GONDERIM_SURESI = 2_500;
const ULASMAYAN = /^ulasmayan/i;

/** Gönderimin sonucunu adaya ve teklife yazar. Kural `eposta_sonucu.yan_etkiler` ile aynıdır. */
function yanEtkiler(g: EpostaGonderimKaydi): void {
  const depo = crmDeposu();
  const aday = depo.adaylar.find((a) => g.kayit_turu === 'aday' && a.kod === g.kayit_kodu);
  const sonTanitim = depo.eposta.gonderimler.findLast(
    (x) => x.tur === 'tanitim' && x.kayit_kodu === g.kayit_kodu,
  );
  if (aday && g.tur === 'tanitim' && sonTanitim === g) {
    const gruplar = adayGruplari(aday);
    if (gittiMi(g)) aday.gruplar = { ...gruplar, eposta_durumu: 'gonderildi' };
    else if (g.durum === 'hata' && gruplar.eposta_durumu !== 'yanit-geldi') {
      aday.gruplar = { ...gruplar, eposta_durumu: 'ulasmadi' };
    }
  }
  const teklif = depo.teklifler.find((t) => t.kod === g.teklif);
  if (teklif?.durum === 'taslak' && gittiMi(g)) {
    teklif.durum = 'gonderildi';
    teklif.surum = sonrakiSurum(teklif.surum);
  }
}

/** Süresi dolan gönderimlerin sonucunu yazar. */
export function sonuclariIsle(simdi = Date.now()): void {
  const { eposta } = crmDeposu();
  for (const g of eposta.gonderimler) {
    if (g.an === undefined || simdi - g.an < ORNEK_GONDERIM_SURESI) continue;
    if (g.durum === 'kuyrukta') {
      if (ULASMAYAN.test(g.alici_adresi ?? '')) {
        g.durum = 'hata';
        g.neden = 'adres';
      } else g.durum = 'gonderildi';
      yanEtkiler(g);
    }
    if (g.durum === 'gonderildi' && eposta.webhookAnahtariVar) {
      if (simdi - g.an >= ORNEK_GONDERIM_SURESI * 2) g.durum = 'teslim';
    }
  }
}

function gorunenGonderim(b: Baglam, kod: string): EpostaGonderimKaydi | null {
  const g = crmDeposu().eposta.gonderimler.find((x) => x.kod === kod);
  if (!g?.kayit_turu) return null;
  // Destek yanıtında talebin görme kuralı geçerlidir.
  if (g.kayit_turu === 'talep') return gorunenTalep(b, g.kayit_kodu ?? '') ? g : null;
  const alici = aliciBul(b, g.kayit_turu, g.kayit_kodu);
  // Adresi sonradan silinen müşterinin gönderimi yine okunur.
  return alici.tamam || alici.yanit.status === 409 ? g : null;
}

const talebi = (g: EpostaGonderimKaydi) =>
  g.kayit_turu === 'talep' ? crmDeposu().talepler.find((t) => t.kod === g.kayit_kodu) : undefined;

/** Gönderimin yanıtı. Kapalı talebin yanıtı yeniden gönderilmez. */
export const gonderimSonucu = (g: EpostaGonderimKaydi) =>
  gonderimYaniti(g, crmDeposu().eposta, talebi(g)?.durum === 'kapali');

/** Teklifin müşteriye yazılan değerleri. Teklif değişirse eski belge yeniden gönderilmez. */
export function teklifIzi(kod: string | null): string | undefined {
  const t = crmDeposu().teklifler.find((x) => x.kod === kod);
  return t
    ? JSON.stringify([
        t.para_birimi,
        t.gecerlilik_tarihi,
        t.kalemler,
        t.sunum,
        t.kapak_yazisi,
        t.kosullar,
      ])
    : undefined;
}

export const crmEpostaGonderimIsleyicileri: HttpHandler[] = [
  // Her CRM isteğinden önce bekleyen sonuçlar işlenir. Yanıt dönmez, istek sıradaki işleyiciye geçer.
  http.all(`${API}/crm/*`, () => {
    if (!(baglamAl() instanceof HttpResponse)) sonuclariIsle();
  }),

  http.get(`${API}/crm/eposta/gonderimler/:kod`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const g = gorunenGonderim(b, String(params.kod));
    return g ? yanit(gonderimSonucu(g)) : HATALAR.kayitYok();
  }),

  http.post(`${API}/crm/eposta/gonderimler/:kod/yeniden-gonder`, ({ params }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const g = gorunenGonderim(b, String(params.kod));
    if (!g?.kayit_turu || !g.kayit_kodu) return HATALAR.kayitYok();
    if (g.tur === 'teklif' && !izinler(b).firsat_yazabilir) return FIRSATI_OKUR();
    const depo = crmDeposu();
    // Sıradaki ya da giden e-posta için ikinci e-posta üretilmez.
    if (g.durum !== 'hata') return yanit(gonderimSonucu(g));
    const talep = talebi(g);
    if (talep?.durum === 'kapali') {
      return hata(409, 'talep-kapali', `Bu talep kapalı. ${TALEP_KAPALI}`);
    }
    const onceki = gonderimSonucu(g);
    if (!onceki.yeniden_gonderilebilir) {
      return hata(
        409,
        'yeniden-gonderilemez',
        `Bu e-posta yeniden gönderilmez. ${onceki.sonraki_adim ?? ''}`,
      );
    }
    const aday = depo.adaylar.find((a) => g.kayit_turu === 'aday' && a.kod === g.kayit_kodu);
    if (aday && adayGruplari(aday).arama === 'aramayin') {
      return hata(409, 'aramayin', 'Bu müşteri aranmak istemiyor. E-posta gönderilmez.');
    }
    // İzi olmayan eski gönderim de bu kurala takılır. Eski belge canlı bağlantıya yazılmaz.
    if (g.teklif && g.teklif_izi !== teklifIzi(g.teklif)) {
      return hata(409, 'teklif-degisti', 'Teklif değişti. Yeni bir e-posta hazırlayın.');
    }
    const teklif = depo.teklifler.find((t) => t.kod === g.teklif);
    const fiyatHatasi = teklif ? fiyatlariDogrula(teklif) : null;
    if (fiyatHatasi) return fiyatHatasi;
    if (!hazirMi(depo.eposta)) return HAZIR_DEGIL();
    const siraya = (adres: string) =>
      Object.assign(g, {
        durum: 'kuyrukta',
        neden: undefined,
        an: Date.now(),
        alici_adresi: adres,
      });
    if (talep) {
      if (!talep.musteri_eposta) return ADRES_YOK();
      siraya(talep.musteri_eposta);
      const ne = `“${talep.konu}” adlı destek talebine yazdığı yanıtı yeniden gönderim sırasına aldı.`;
      denetimYaz(b, 'eposta', ne, { kod: talep.kod, ad: talep.konu });
      return yanit(gonderimSonucu(g));
    }
    const alici = aliciBul(b, g.kayit_turu, g.kayit_kodu);
    if (!alici.tamam) return alici.yanit;
    siraya(alici.deger.adres);
    // Yeniden giden e-posta aynı eki taşır. Web sayfası da o ekle aynı kalır.
    if (teklif && g.belge_html) belgeyiEsitle(teklif, g.belge_html);
    const ad = kayitBul(g.kayit_turu, g.kayit_kodu)?.ad ?? g.kayit_kodu;
    const cumle = `“${ad}” kaydına giden e-postayı yeniden gönderim sırasına aldı.`;
    denetimYaz(b, 'eposta', cumle, { kod: g.kayit_kodu, ad });
    return yanit(gonderimSonucu(g));
  }),
];

/** Teklifin e-postası sırada bekliyorsa teklif değişmez. */
export function gonderimSuruyor(teklif: string) {
  sonuclariIsle();
  return crmDeposu().eposta.gonderimler.some((g) => g.teklif === teklif && g.durum === 'kuyrukta')
    ? hata(
        409,
        'gonderim-suruyor',
        'Bu teklifin e-postası gönderim sırasında bekliyor. Sonucu bekleyin.',
      )
    : null;
}
