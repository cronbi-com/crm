import { useTranslation } from 'react-i18next';
import { isSil, musteriSil, yenidenGonder, type MusteriKaydi, type SahaIsi } from '@/baglanti/saha';
import type { Sema } from '@/baglanti/api';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { ArrowsClockwiseIcon, TrashIcon } from '@/tasarim/simge';
import { KartAcDugmesi } from '../ortak/kartvizit/KartDugmesi';
import { randevuCumlesi } from './gunler';
import stiller from './saha.module.css';

/** Gitmeyen fotoğraf da tek dokunuşla açılır. Kişi neyi sildiğini görür. */
function BekleyenKart({ is, ad }: { is: SahaIsi; ad: string }) {
  if (is.govde.tur !== 'foto') return null;
  const { kart, foto } = is.govde;
  const yuzler = [{ yuz: kart?.yuz ?? 'on', kod: foto, yerel: true }];
  return (
    <KartAcDugmesi
      yer={`bekleyen-${is.kimlik}`}
      ad={ad}
      kartlar={[{ kimlik: is.kimlik, ad: '', yuzler }]}
    />
  );
}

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
      case 'kisi':
        return t('saha:bekleyen.is.kisi', { ad: govde.alanlar.ad });
      case 'ana-kisi':
        return t('saha:bekleyen.is.anaKisi');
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
              {i.govde.tur === 'foto' ? <BekleyenKart is={i} ad={adi(i.musteri)} /> : null}
              <IkincilDugme
                className={stiller.dugme}
                icon={<ArrowsClockwiseIcon aria-hidden size={20} />}
                onClick={() => yenidenGonder(i.kimlik)}
              >
                {t('saha:bekleyen.yenidenGonder')}
              </IkincilDugme>
              <IkincilDugme
                className={stiller.dugme}
                icon={<TrashIcon aria-hidden size={20} />}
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
