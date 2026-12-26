/**
 * Örnek API'nin hızlı kayıt uçları: hazır notlar, randevu ve notu geri alma.
 * Aynı kurallar backend'de `crm/hizli_kayit.py` dosyasındadır.
 * `veri/hazirNotlar.json` backend'deki dosyanın kopyasıdır.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { haftaGunluTarih } from './bicim';
import {
  adayGruplari,
  crmDeposu,
  denetimYaz,
  durumYaz,
  hareketEkle,
  kayitBul,
  metin,
  govdeOku,
  sizMi,
  sonrakiKod,
  yazanBaglami,
} from './crm';
import { saatDoluMu, saatGectiMi } from './crmRandevuSaatleri';
import { gunEkle } from './crmTeklifBaglantisi';
import { birKez } from './crmTekrar';
import type { AdayKaydi } from './crmVeri';
import { kol } from './durumGruplari';
import type { Sema } from './tipler';
import { meta } from './veri';
import hazirNotlar from './veri/hazirNotlar.json';
import { API, baglamAl, bosYanit, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

const gecersiz = (mesaj: string) => hata(400, 'alan-gecersiz', mesaj);
const SAAT = /^([01]\d|2[0-3]):[0-5]\d$/;
const DURUMLAR = { arama: 'tekrar-aranacak', tanisma: 'planlandi' } as const;
const BASLIKLAR = { arama: 'Müşteriyi arayın.', ziyaret: 'Müşteriyi ziyaret edin.' } as const;

function randevuTurleri(proje: string): Sema<'CrmRandevuTuru'>[] {
  const tanisma =
    kol(proje) === 'segika'
      ? { ad: 'Demo', is: 'demo' }
      : { ad: 'Kurulum', is: 'kurulum görüşmesi' };
  return [
    { kod: 'arama', ad: 'Arama', is: 'arama' },
    { kod: 'ziyaret', ad: 'Ziyaret', is: 'ziyaret' },
    { kod: 'tanisma', ...tanisma },
  ];
}

const gecerliGun = (tarih: string) =>
  !Number.isNaN(Date.parse(`${tarih}T00:00:00Z`)) && gunEkle(tarih, 0) === tarih;

/** Durumu değiştirmeyen saatli iş: ziyaret ve fırsata dönüşen müşteriyi arama. */
function isAc(
  b: Baglam,
  a: AdayKaydi,
  tur: 'arama' | 'ziyaret',
  tarih: string,
  saat: string,
): void {
  const depo = crmDeposu();
  const eskiler = depo.randevular.filter(
    (r) => r.aday_kodu === a.kod && r.tur === tur && !saatGectiMi(r.tarih, r.saat),
  );
  depo.gorevler = depo.gorevler.filter((g) => !eskiler.some((r) => r.gorev === g.kod));
  depo.randevular = depo.randevular.filter((r) => !eskiler.includes(r));
  const gorev = sonrakiKod(
    'GRV',
    depo.gorevler.map((g) => g.kod),
  );
  depo.gorevler.push({
    kod: gorev,
    baslik: `${BASLIKLAR[tur]} Saat ${saat}.`,
    bitis_tarihi: tarih,
    durum: 'acik',
    kayit_turu: 'aday',
    kayit_kodu: a.kod,
    hatirlatma: true,
    surum: '1',
  });
  depo.randevular.push({ aday_kodu: a.kod, sahip_kodu: a.sahip_kodu, tarih, saat, tur, gorev });
  hareketEkle(b, 'aday', a.kod, a.sahip_kodu, {
    tur: 'durum',
    ek: `${haftaGunluTarih(tarih)} günü saat ${saat} için ${tur}`,
    randevu: true,
  });
  denetimYaz(b, 'kayit-degisikligi', `“${a.ad}” adlı aday için ${tur} planladı.`, a);
}

export const crmHizliKayitIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/hizli-kayit`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    // Örnek API kaydı açan kişiyi tutmaz. Personel için bütün, ortak için kendi adayları sayılır.
    const son = crmDeposu()
      .adaylar.filter((a) => gorebilir(b, a.sahip_kodu) && a.kayit_tarihi === meta.bugun)
      .at(-1);
    return yanit({
      bugun: meta.bugun,
      hazir_notlar: [...hazirNotlar.ortak, ...hazirNotlar[kol(b.proje)], ...hazirNotlar.son],
      randevu_turleri: randevuTurleri(b.proje),
      kaynak: son?.kaynak ?? 'diger',
      sahip_kodu: b.personel ? (son?.sahip_kodu ?? null) : null,
    } satisfies Sema<'CrmHizliKayitSecenekleri'>);
  }),

  http.delete(`${API}/crm/notlar/:kod`, ({ params }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const n = depo.notlar.find((x) => x.kod === String(params.kod));
    const kayit = n && kayitBul(n.kayit_turu, n.kayit_kodu);
    if (!n || !kayit || !gorebilir(b, kayit.sahip)) return HATALAR.kayitYok();
    if (!sizMi(b, { yapan: n.yazan_kodu, personel_eposta: n.personel_eposta })) {
      return hata(403, 'not-baskasinin', 'Yalnız kendi yazdığınız notu geri alabilirsiniz.');
    }
    if (n.tarih !== meta.bugun) {
      return hata(
        409,
        'not-eski',
        'Bu not bugün yazılmadı. Yalnız bugünkü notu geri alabilirsiniz.',
      );
    }
    depo.notlar = depo.notlar.filter((x) => x !== n);
    denetimYaz(b, 'kayit-degisikligi', `“${kayit.ad}” kaydındaki kendi notunu geri aldı.`, {
      kod: n.kayit_kodu,
      ad: kayit.ad,
    });
    return bosYanit();
  }),

  http.post(
    `${API}/crm/adaylar/:kod/randevu`,
    birKez('randevu', async ({ params, request }) => {
      const b = yazanBaglami();
      if (b instanceof HttpResponse) return b;
      const govde = (await govdeOku(request)) ?? {};
      const tur = randevuTurleri(b.proje).find((t) => t.kod === govde.tur)?.kod;
      const tarih = metin(govde.tarih) ?? '';
      const saat = metin(govde.saat) ?? '';
      if (!tur) return gecersiz('Ne yapacağınızı seçin.');
      if (!gecerliGun(tarih)) return gecersiz('Günü seçin.');
      if (!SAAT.test(saat)) return gecersiz('Saati seçin.');
      const depo = crmDeposu();
      const a = depo.adaylar.find((x) => x.kod === String(params.kod));
      if (!a || !gorebilir(b, a.sahip_kodu)) return HATALAR.kayitYok();
      if (adayGruplari(a).arama === 'aramayin') {
        return hata(
          409,
          'aramayin',
          'Bu müşteri aranmak istemiyor. Önce Arama durumunu değiştirin.',
        );
      }
      if (saatGectiMi(tarih, saat)) {
        return gecersiz('Bu saat geçti. Daha sonraki bir saati seçin.');
      }
      if (saatDoluMu(depo.randevular, a, tarih, saat)) {
        return hata(409, 'saat-dolu', 'Bu saat az önce doldu. Başka bir saat seçin.');
      }
      if (tur === 'ziyaret' || (tur === 'arama' && a.durum === 'donustu')) {
        isAc(b, a, tur, tarih, saat);
      } else {
        const sonuc = durumYaz(b, a, {
          grup: tur,
          durum: DURUMLAR[tur],
          cevaplar: { tarih, saat },
          surum: a.surum,
        });
        if (!sonuc.ok) return sonuc;
      }
      return yanit({ aday_kodu: a.kod, tur, tarih, saat } satisfies Sema<'CrmVerilenRandevu'>, 201);
    }),
  ),
];
