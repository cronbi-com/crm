/**
 * Teklifin web bağlantısı: oluşturma, iptal ve oturumsuz okuma.
 *
 * Örnek API sunucu gibi davranır:
 * - Bağlantıyı kayda yazabilen ve teklifi görebilen kullanıcı oluşturur ve iptal eder.
 * - Belirteç rastgeledir ve tahmin edilemez. Adreste kişi, kurum ya da teklif bilgisi yoktur.
 * - Açık uç oturum istemez. Yalnız belgeyi ve geçerlilik cümlesini döner.
 * - Bilinmeyen, süresi dolan ve iptal edilen bağlantı aynı 404 yanıtını alır.
 *
 * Belge, bağlantı oluşturulurken hazırlanır. Belgeyi hazırlayan kişi bağlantıyı oluşturan kullanıcıdır.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { crmDeposu, denetimYaz, kurumBul, yazanBaglami } from './crm';
import { teklifBelgesiniKur } from './crmEposta';
import { baglantiCumlesi, baglantiSatiri, gecerliBaglanti, gorunenFirsat } from './crmTeklif';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, bosYanit, hata, HATALAR, yanit } from './yardimci';

/** Geçerlilik günü olmayan teklifin bağlantısı bu kadar gün çalışır. */
export const VARSAYILAN_GUN = 30;

const GECERSIZ = () =>
  hata(
    404,
    'baglanti-gecersiz',
    'Bu bağlantı çalışmıyor. Teklifi gönderen kişiden yeni bağlantı isteyin.',
  );

export function gunEkle(iso: string, gun: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + gun * 86_400_000).toISOString().slice(0, 10);
}

/** 24 rastgele bayttan 32 karakterlik adres güvenli belirteç üretir. */
export function belirtecUret(): string {
  const baytlar = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...baytlar))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export const crmTeklifBaglantisiIsleyicileri: HttpHandler[] = [
  http.post(`${API}/crm/teklifler/:kod/baglanti`, ({ params }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const teklif = depo.teklifler.find((t) => t.kod === String(params.kod));
    const firsat = teklif ? gorunenFirsat(b, teklif.firsat_kodu) : null;
    if (!teklif || !firsat) return HATALAR.kayitYok();
    const onceki = gecerliBaglanti(teklif.kod);
    if (onceki) return yanit(baglantiSatiri(onceki));
    if (teklif.gecerlilik_tarihi !== null && teklif.gecerlilik_tarihi < meta.bugun) {
      return hata(
        409,
        'teklif-suresi-doldu',
        'Teklifin geçerlilik günü geçti. Bu teklif için bağlantı oluşturulamaz.',
      );
    }
    const kisi = depo.kisiler.find((k) => k.kod === firsat.kisi_kodu);
    const yeni = {
      belirtec: belirtecUret(),
      teklif_kodu: teklif.kod,
      olusturma_tarihi: meta.bugun,
      bitis_tarihi: teklif.gecerlilik_tarihi ?? gunEkle(meta.bugun, VARSAYILAN_GUN),
      iptal: false,
      belge_html: teklifBelgesiniKur(b, teklif, {
        ad: kisi?.ad ?? '',
        firma: kurumBul(firsat.kurum_kodu)?.ad ?? '',
      }),
    };
    depo.teklifBaglantilari.push(yeni);
    denetimYaz(
      b,
      'kayit-degisikligi',
      `${teklif.kod} numaralı teklif için web bağlantısı oluşturdu.`,
      {
        kod: teklif.kod,
        ad: `${teklif.kod} numaralı teklif`,
      },
    );
    return yanit(baglantiSatiri(yeni));
  }),

  http.delete(`${API}/crm/teklifler/:kod/baglanti`, ({ params }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const teklif = crmDeposu().teklifler.find((t) => t.kod === String(params.kod));
    const firsat = teklif ? gorunenFirsat(b, teklif.firsat_kodu) : null;
    const baglanti = teklif && firsat ? gecerliBaglanti(teklif.kod) : undefined;
    if (!teklif || !baglanti) return HATALAR.kayitYok();
    baglanti.iptal = true;
    denetimYaz(
      b,
      'kayit-degisikligi',
      `${teklif.kod} numaralı teklifin web bağlantısını iptal etti.`,
      {
        kod: teklif.kod,
        ad: `${teklif.kod} numaralı teklif`,
      },
    );
    return bosYanit();
  }),

  // Açık uç: oturum denetlenmez. Yanıt yalnız belgeyi ve geçerlilik cümlesini taşır.
  http.get(`${API}/teklif-baglantisi/:belirtec`, ({ params }) => {
    const belirtec = String(params.belirtec);
    const kayit = crmDeposu().teklifBaglantilari.find((k) => k.belirtec === belirtec);
    if (!kayit || kayit.iptal || kayit.bitis_tarihi < meta.bugun) return GECERSIZ();
    return yanit({
      belge_html: kayit.belge_html,
      cumle: baglantiCumlesi(kayit.bitis_tarihi),
    } satisfies Sema<'CrmAcikTeklif'>);
  }),
];
