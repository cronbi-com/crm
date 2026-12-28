import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { ay as ayAdi, sayi, tarihGunu, yuzde } from '@/uygulama/bicim';
import { ayBittiMi } from '@/uygulama/hooks/useKapsam';
import type { AiBaglami } from '@/katalog/ai';
import { AyDurumuEtiketi } from '../parcalar/AyDurumuEtiketi';
import { hakedisAyiAi, VERI_URETIMI } from '../parcalar/ai';
import { ayDurumuCumlesi } from '../parcalar/sozler';
import type { HazirAy } from './useAy';
import stiller from './AySayfasi.module.css';

/** TutarCumlesi kalıbındaki tutar yeri. Çeviri bu yeri olduğu gibi bırakır. */
const TUTAR = '{{tutar}}';

/**
 * Ayın durumu. Koyu bölümün hemen altında açık zeminde durur.
 * Böylece durum etiketi her zaman okunur kontrastta kalır.
 */
function AyDurumu({
  ay,
  durum,
  odemeBicimi,
  ai,
}: {
  ay: string;
  durum: Sema<'AyDurumu'>;
  odemeBicimi: Sema<'OdemeBicimi'>;
  ai: AiBaglami;
}) {
  const { t } = useTranslation();
  return (
    <p className={stiller.durum} data-bolum="ay-durumu">
      <AyDurumuEtiketi durum={durum} odemeBicimi={odemeBicimi} ai={ai} />
      <span>{ayDurumuCumlesi(t, durum, odemeBicimi, ayBittiMi(ay))}</span>
    </p>
  );
}

/**
 * Ayın koyu cevap bölümü. Ekrandaki tek koyu bölümdür.
 * Bölüm ayın AI bağlamını taşır. Başlık satırındaki AI düğmesi ayın üçlü eylemlerini açar.
 */
export function AyOzeti({
  model,
  ortak,
}: {
  model: HazirAy;
  /** Yönetim ekibinin adresteki ortak süzgeci. */
  ortak: string | null;
}) {
  const { t } = useTranslation();
  const { ozet, personel, ortakAdi, seviye } = model;
  const ad = ayAdi(model.ay);
  const ayOrtagi = personel && ortak && ortakAdi ? { kod: ortak, ad: ortakAdi } : null;
  const ayAi = hakedisAyiAi(t, model.ay, ad, ayOrtagi);
  const tarih = tarihGunu(ozet.odeme_tarihi);
  const odendi = ozet.durum === 'odendi';

  if (ozet.odeme_bicimi === 'ucretsiz_kullanim') {
    const adet = ozet.ucretsiz_ay ?? 0;
    const ortak = ortakAdi ?? '';
    return (
      <>
        <CevapBolumu baslik={ad} ai={ayAi}>
          <p>
            {personel
              ? adet > 0
                ? t('hakedis:ay.ucretsiz.personelOzet', { ay: ad, ortak, adet: sayi(adet) })
                : t('hakedis:ay.ucretsiz.personelOzetYok', { ay: ad, ortak })
              : adet > 0
                ? t('hakedis:ay.ucretsiz.ozet', { ay: ad, adet: sayi(adet) })
                : t('hakedis:ay.ucretsiz.ozetYok', { ay: ad })}
          </p>
          <p>
            {personel
              ? t('hakedis:ay.ucretsiz.personelAciklama')
              : t('hakedis:ay.ucretsiz.aciklama')}
          </p>
        </CevapBolumu>
        <AyDurumu ay={model.ay} durum={ozet.durum} odemeBicimi={ozet.odeme_bicimi} ai={ayAi} />
      </>
    );
  }

  let ilkCumle: string;
  if (ozet.odeme_bicimi === 'bordro') {
    ilkCumle = personel
      ? t('hakedis:ay.bordro.personelOzet', { ay: ad, ortak: ortakAdi ?? '', tutar: TUTAR })
      : t('hakedis:ay.bordro.ozet', { ay: ad, tutar: TUTAR });
  } else if (personel) {
    ilkCumle = ortakAdi
      ? t('hakedis:ay.ozet.personelOrtak', { ay: ad, ortak: ortakAdi, tutar: TUTAR })
      : t('hakedis:ay.ozet.personel', { ay: ad, tutar: TUTAR });
  } else {
    ilkCumle = t('hakedis:ay.ozet.nakit', { ay: ad, tutar: TUTAR });
  }

  return (
    <>
      <CevapBolumu baslik={ad} ai={ayAi}>
        <p>
          <TutarCumlesi deger={ozet.toplam_hakedis} kalip={ilkCumle} />
        </p>
        <p>
          {personel
            ? odendi
              ? t('hakedis:ay.ozet.personelOdemeYapildi', { tarih })
              : t('hakedis:ay.ozet.personelOdemeYapilacak', { tarih })
            : odendi
              ? t('hakedis:ay.ozet.odemeYapildi', { tarih })
              : t('hakedis:ay.ozet.odemeYapilacak', { tarih })}
        </p>
        {ozet.odeme_bicimi === 'nakit' ? (
          <p>{t('hakedis:ay.ozet.satirSayisi', { adet: sayi(ozet.satir_sayisi) })}</p>
        ) : null}
        {seviye ? (
          <>
            <p>
              <TutarCumlesi
                deger={seviye.tahsilat}
                vurgu={false}
                ai={{
                  nesne: {
                    tur: 'seviye',
                    kimlik: ayOrtagi ? `${ayOrtagi.kod}-${model.ay}` : model.ay,
                  },
                  konu: t('hakedis:ai.seviyeKonusu', { ay: ad }),
                  uretim: VERI_URETIMI,
                  // Açıklama ucu seviyenin eşiğini, tahsilatı ve oranı anlatır.
                  eylemler: ['acikla', 'sor', 'rapor'],
                }}
                kalip={
                  personel
                    ? t('hakedis:ay.seviye.personelTahsilat', { tutar: TUTAR })
                    : t('hakedis:ay.seviye.tahsilat', { tutar: TUTAR })
                }
              />
            </p>
            <p>
              {personel
                ? t('hakedis:ay.seviye.personelSeviye', { seviye: seviye.seviye })
                : t('hakedis:ay.seviye.seviye', { seviye: seviye.seviye })}
            </p>
            <p>
              {personel
                ? t('hakedis:ay.seviye.personelOran', { oran: yuzde(seviye.oran) })
                : t('hakedis:ay.seviye.oran', { oran: yuzde(seviye.oran) })}
            </p>
          </>
        ) : null}
      </CevapBolumu>
      <AyDurumu ay={model.ay} durum={ozet.durum} odemeBicimi={ozet.odeme_bicimi} ai={ayAi} />
    </>
  );
}
