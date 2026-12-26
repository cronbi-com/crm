import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  calismaIsleriniGetir,
  type CalismaIsi,
  type CalismaIsiDurumu,
  type CalismaIsiTuru,
} from '@/baglanti/asistan';
import { sorguAnahtari } from '@/baglanti/api';
import { hakedisGorurMu, useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import type { AiBaglami } from '@/katalog/ai';
import { tarihGunu } from '@/uygulama/bicim';
import { kayitAi, veriZamani } from '@/uygulama/hooks/useAsistanBaglami';

export interface CalismaOgesi {
  kod: string;
  tur: CalismaIsiTuru;
  turEtiketi: string;
  baslik: string;
  durum: CalismaIsiDurumu;
  durumEtiketi: string;
  durumCumlesi: string;
  /** "Başladı: 1 Kasım 2026 Pazar" gibi tarih cümleleri. */
  tarihler: string[];
  adres: string;
  /** İşin AI bağlamı. İşin AI düğmesi bunu kullanır. */
  ai: AiBaglami;
}

/**
 * İşin kaydını kurar. Sunucu iş kodunu tür önekiyle verir: `ay-kapanisi-2026-11`, `senaryo-S-0001`.
 * Ay kapanışı ve senaryo kendi kayıtlarıdır. Bu kayıtlar açıklanır ve raporlanır.
 * Aktarımın açıklama izi yoktur. Bu yüzden aktarımın eylemleri soru ve rapordur.
 * Konu işin başlığıdır. Başlıkta tutar yoktur.
 */
function isAi(is: CalismaIsi, zaman: string | undefined): AiBaglami {
  const onekSiz = (onek: string) => (is.kod.startsWith(onek) ? is.kod.slice(onek.length) : is.kod);
  switch (is.tur) {
    case 'ay_kapanisi':
      return kayitAi('ay-kapanisi', onekSiz('ay-kapanisi-'), is.baslik, { veriZamani: zaman });
    case 'senaryo':
      return kayitAi('senaryo', onekSiz('senaryo-'), is.baslik, { veriZamani: zaman });
    case 'aktarim':
      return kayitAi('aktarim', onekSiz('aktarim-'), is.baslik, {
        veriZamani: zaman,
        eylemler: ['sor', 'rapor'],
      });
  }
}

export interface CalismaSeridiModeli {
  gorunur: boolean;
  yukleniyor: boolean;
  hata: boolean;
  ogeler: CalismaOgesi[];
}

/** Bir iş çalışırken şerit bu aralıkla yenilenir. Yalnız açık oturumda çalışır. */
const CALISIRKEN_YENILEME = 15_000;

/** Süren işler şeridinin görünüm modeli. Durumları sunucu verir. Ekran ilerleme uydurmaz. */
export function useCalismaSeridi(): CalismaSeridiModeli {
  const { t } = useTranslation();
  const { oturum } = useOturum();
  // Süren işler ay kapanışı ve prim senaryosudur. Hakedişi göremeyen rol bu işleri de görmez.
  const personel = oturum
    ? yonetimRoluMu(oturum.aktifRol) && hakedisGorurMu(oturum.aktifRol)
    : false;
  const sorgu = useQuery({
    queryKey: sorguAnahtari.asistanIsleri(oturum?.aktifRol),
    queryFn: () => calismaIsleriniGetir(),
    enabled: personel,
    refetchInterval: (q) =>
      q.state.data?.some((i) => i.durum === 'calisiyor') ? CALISIRKEN_YENILEME : false,
  });

  const turler: Record<CalismaIsiTuru, string> = {
    ay_kapanisi: t('asistan:seridi.tur.ay_kapanisi'),
    senaryo: t('asistan:seridi.tur.senaryo'),
    aktarim: t('asistan:seridi.tur.aktarim'),
  };
  const durumlar: Record<CalismaIsiDurumu, string> = {
    sirada: t('asistan:seridi.durum.sirada'),
    calisiyor: t('asistan:seridi.durum.calisiyor'),
    tamamlandi: t('asistan:seridi.durum.tamamlandi'),
    hata: t('asistan:seridi.durum.hata'),
  };

  const zaman = veriZamani(sorgu.dataUpdatedAt);
  const ogeler = (personel ? (sorgu.data ?? []) : []).map((is: CalismaIsi): CalismaOgesi => ({
    kod: is.kod,
    tur: is.tur,
    turEtiketi: turler[is.tur],
    baslik: is.baslik,
    durum: is.durum,
    durumEtiketi: durumlar[is.durum],
    durumCumlesi: is.durum_cumlesi,
    tarihler: [
      ...(is.baslangic ? [t('asistan:seridi.baslangic', { tarih: tarihGunu(is.baslangic) })] : []),
      ...(is.bitis ? [t('asistan:seridi.bitis', { tarih: tarihGunu(is.bitis) })] : []),
    ],
    adres: is.adres,
    ai: isAi(is, zaman),
  }));

  return {
    gorunur: personel && (ogeler.length > 0 || sorgu.isError),
    yukleniyor: personel && sorgu.isPending,
    hata: sorgu.isError,
    ogeler,
  };
}
