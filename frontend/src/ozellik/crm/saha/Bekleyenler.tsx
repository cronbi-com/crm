import { useTranslation } from 'react-i18next';
import { isSil, musteriSil, yenidenGonder, type MusteriKaydi, type SahaIsi } from '@/baglanti/saha';
import type { Sema } from '@/baglanti/api';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { randevuCumlesi } from './gunler';
import stiller from './saha.module.css';

/** Sunucuya gitmeyen işler: hangisi, neden ve ne yapılacağı. */
export function Bekleyenler({
  isler,
  musteriler,
  turler,
}: {
  isler: readonly SahaIsi[];
  musteriler: Record<string, MusteriKaydi>;
  turler: readonly Sema<'CrmRandevuTuru'>[];
}) {
  const { t } = useTranslation();
  if (isler.length === 0) return null;
  const hatalar = isler.filter((i) => i.durum === 'hata');
  const bekleyen = new Map<string, number>();
  for (const i of isler)
    if (i.durum === 'bekliyor') bekleyen.set(i.musteri, (bekleyen.get(i.musteri) ?? 0) + 1);
  const adi = (musteri: string) => musteriler[musteri]?.ad || t('saha:bekleyen.adsiz');

  function cumle({ govde }: SahaIsi): string {
    switch (govde.tur) {
      case 'aday':
        return t('saha:bekleyen.is.aday');
      case 'aday-duzelt':
        return t('saha:bekleyen.is.adayDuzelt');
      case 'not':
        return t('saha:bekleyen.is.not', { metin: govde.metin });
      case 'foto':
        return t('saha:bekleyen.is.foto');
      case 'randevu': {
        const { tur, tarih, saat } = govde.randevu;
        const is = turler.find((x) => x.kod === tur)?.is ?? '';
        return t('saha:bekleyen.is.randevu', { cumle: randevuCumlesi(tarih, saat, is) });
      }
    }
  }

  return (
    <section className={stiller.bekleyenler} data-parca="bekleyen-kayitlar">
      <h3 className={stiller.etiket}>{t('saha:bekleyen.baslik')}</h3>
      <ul className={stiller.dikey}>
        {[...bekleyen].map(([musteri, sayi]) => (
          <li key={musteri} className={stiller.yardim}>
            {t('saha:bekleyen.bekliyor', { ad: adi(musteri), sayi })}
          </li>
        ))}
        {hatalar.map((i) => (
          <li key={i.kimlik} className={stiller.dikey}>
            <p className={stiller.vurgu}>{adi(i.musteri)}</p>
            <p className={stiller.hata}>
              {cumle(i)} {i.hata?.mesaj}
            </p>
            <div className={stiller.ikili}>
              <IkincilDugme className={stiller.dugme} onClick={() => yenidenGonder(i.kimlik)}>
                {t('saha:bekleyen.yenidenGonder')}
              </IkincilDugme>
              <IkincilDugme
                className={stiller.dugme}
                onClick={() =>
                  // Müşteri kaydedilmediyse notları ve randevusu da gidemez. Hepsi birlikte silinir.
                  i.govde.tur === 'aday' ? musteriSil(i.musteri) : isSil(i.kimlik)
                }
              >
                {t('saha:bekleyen.sil')}
              </IkincilDugme>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
