/**
 * Takvim ucunun örnek API işleyicisi.
 *
 * Olaylar üretilmiş veri dosyalarından türetilir. Yeni tutar uydurulmaz:
 * - Ödeme günü: bir ayın hakedişi sonraki ayın son günü ödenir.
 *   Tutar ve ortak sayısı o ayın kapanış kaydından gelir.
 * - Ay sonu: ayın son günü. Kapanış ertesi gün başlayabilir.
 * - Kapanış adımı: önceki ayın kapanış geçmişinde bu aya düşen adımlar.
 * - Kapanış bekliyor: önceki ay açık ve kapatılabilirse bugün görünür.
 * - Bağlantı bitişi: oluşturma tarihine takip süresi eklenir.
 *
 * Uç şimdilik yalnız yönetim ekibine açıktır.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Proje, Sema } from './tipler';
import { baglantilar, meta, projesi } from './veri';
import { ayEkle, ayinSonGunu, odemeTarihi, AY_DESENI } from './bicim';
import { ortaginTakipSuresi, sureEkle } from './baglantilar';
import { ayKapanisiBul } from './yonetim';
import { API, BU_AY, HATALAR, personelBaglami, yanit } from './yardimci';

type Olay = Sema<'TakvimOlayi'>;

const BOS: Omit<Olay, 'kimlik' | 'tarih' | 'tur' | 'zaman'> = {
  ilgili_ay: null,
  tutar: null,
  ortak_sayisi: null,
  kapanis_durumu: null,
  kisi: null,
  ortak_kodu: null,
  baglanti_kodu: null,
  takip_suresi: null,
};

function zaman(tarih: string): Sema<'TakvimOlayZamani'> {
  if (tarih === meta.bugun) return 'bugun';
  return tarih < meta.bugun ? 'gecti' : 'gelecek';
}

function olay(
  kimlik: string,
  tarih: string,
  tur: Sema<'TakvimOlayTuru'>,
  alanlar: Partial<Olay> = {},
): Olay {
  return { ...BOS, ...alanlar, kimlik, tarih, tur, zaman: zaman(tarih) };
}

/** Bir projenin bir aydaki bütün olayları. Tarihe göre sıralıdır. */
export function takvimOlaylari(proje: Proje, ay: string): Olay[] {
  const olaylar: Olay[] = [];
  const oncekiAy = ayEkle(ay, -1);
  const onceki = ayKapanisiBul(proje, oncekiAy);

  if (onceki && odemeTarihi(oncekiAy).startsWith(ay)) {
    olaylar.push(
      olay(`odeme-${oncekiAy}`, odemeTarihi(oncekiAy), 'odeme_gunu', {
        ilgili_ay: oncekiAy,
        tutar: onceki.toplam_hakedis,
        ortak_sayisi: onceki.ortak_sayisi,
      }),
    );
  }

  if (onceki) {
    for (const adim of onceki.gecmis) {
      if (adim.durum === 'acik' || !adim.tarih.startsWith(ay)) continue;
      olaylar.push(
        olay(`kapanis-${oncekiAy}-${adim.durum}`, adim.tarih, 'kapanis_adimi', {
          ilgili_ay: oncekiAy,
          kapanis_durumu: adim.durum,
          kisi: adim.kisi,
        }),
      );
    }
    if (onceki.durum === 'acik' && onceki.kapatilabilir && meta.bugun.startsWith(ay)) {
      olaylar.push(
        olay(`kapanis-${oncekiAy}-bekliyor`, meta.bugun, 'kapanis_bekliyor', {
          ilgili_ay: oncekiAy,
        }),
      );
    }
  }

  if (ayKapanisiBul(proje, ay)) {
    olaylar.push(olay(`ay-sonu-${ay}`, ayinSonGunu(ay), 'ay_sonu', { ilgili_ay: ay }));
  }

  for (const b of baglantilar) {
    if (projesi(b.ortak_kodu) !== proje) continue;
    const sure = ortaginTakipSuresi(b.ortak_kodu);
    const bitis = sureEkle(b.olusturma_tarihi, sure);
    if (!bitis.startsWith(ay)) continue;
    olaylar.push(
      olay(`baglanti-${b.kod}`, bitis, 'baglanti_bitisi', {
        ortak_kodu: b.ortak_kodu,
        baglanti_kodu: b.kod,
        takip_suresi: sure,
      }),
    );
  }

  // Sıralama kararlıdır. Aynı gündeki kapanış adımları yapıldıkları sırada kalır.
  return olaylar.sort((x, y) => x.tarih.localeCompare(y.tarih));
}

export const takvimIsleyicileri: HttpHandler[] = [
  http.get(`${API}/takvim`, ({ request }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const ay = new URL(request.url).searchParams.get('ay') ?? BU_AY;
    if (!AY_DESENI.test(ay)) return HATALAR.ayGecersiz();
    return yanit({
      ay,
      bugun: meta.bugun,
      olaylar: takvimOlaylari(b.proje, ay),
    } satisfies Sema<'TakvimAyi'>);
  }),
];
