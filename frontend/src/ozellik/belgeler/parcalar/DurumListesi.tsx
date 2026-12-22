import { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { VeriGorunumu, type VeriModeli, type VeriSutunu } from '@/katalog/VeriGorunumu';
import type { DurumSatiri } from '../useBelgeler';
import stiller from './DurumListesi.module.css';

export interface DurumListesiOzellikleri {
  satirlar: DurumSatiri[];
  ortakSutunu: boolean;
  sayiCumlesi: string;
  dahaFazlaVar: boolean;
  dahaFazlaGoster: () => void;
}

/** Bütün belgelerin eşleşme durumunu gösterir. Telefonda satır listesi, masaüstünde tablodur. */
export function DurumListesi({
  satirlar,
  ortakSutunu,
  sayiCumlesi,
  dahaFazlaVar,
  dahaFazlaGoster,
}: DurumListesiOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const baslik = t('belgeler:liste.baslik');

  const model = useMemo<VeriModeli<DurumSatiri>>(() => {
    const sutunlar: VeriSutunu<DurumSatiri>[] = [
      { anahtar: 'ay', baslik: t('belgeler:liste.sutun.ay'), deger: (s) => s.ay, birincil: true },
      ...(ortakSutunu
        ? [
            {
              anahtar: 'ortak',
              baslik: t('belgeler:liste.sutun.ortak'),
              deger: (s: DurumSatiri) => s.ortak,
            },
          ]
        : []),
      { anahtar: 'tur', baslik: t('belgeler:liste.sutun.tur'), deger: (s) => s.belgeTuru },
      {
        anahtar: 'tutar',
        baslik: t('belgeler:liste.sutun.tutar'),
        deger: (s) => s.toplam,
        tur: 'tutar',
      },
      {
        anahtar: 'sonGun',
        baslik: t('belgeler:liste.sutun.sonGun'),
        deger: (s) => s.sonGun,
        tur: 'tarih',
      },
      {
        anahtar: 'durum',
        baslik: t('belgeler:liste.sutun.durum'),
        deger: (s) => <DurumEtiketi durum={s.etiket.durum} metin={s.etiket.metin} />,
        tur: 'durum',
        enAzGenislik: 12,
      },
      {
        anahtar: 'dosya',
        baslik: t('belgeler:liste.sutun.dosya'),
        deger: (s) => <span className={stiller.dosya}>{s.dosya}</span>,
      },
    ];
    return { sutunlar, satirlar, satirAnahtari: (s) => s.kimlik };
  }, [ortakSutunu, satirlar, t]);

  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {baslik}
      </h2>
      {satirlar.length === 0 ? (
        <BosDurum baslik={t('belgeler:liste.bos')} aciklama={t('belgeler:liste.bosAciklama')} />
      ) : (
        <>
          <VeriGorunumu model={model} baslik={baslik} satirAi={(s) => s.ai} />
          <p className={stiller.sayi}>{sayiCumlesi}</p>
          {dahaFazlaVar ? (
            <div>
              <IkincilDugme onClick={dahaFazlaGoster}>{t('belgeler:liste.dahaFazla')}</IkincilDugme>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
