import { Tag } from 'antd';
import { Link } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { VeriTablosu } from '@/katalog/VeriTablosu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { sayi as sayiYaz } from '@/uygulama/bicim';
import { SenaryoDurumu } from '../parcalar/SenaryoDurumu';
import { SenaryolarAkilliSuzgec, useSenaryoSuzgeci } from '../parcalar/SenaryolarSuzgeci';
import { useSenaryolarSayfasi, type SenaryoListeSatiri } from '../useSenaryolarSayfasi';
import { senaryoAi } from '../ai';
import stiller from './masaustu.module.css';

const BOS: SenaryoListeSatiri[] = [];

/** Denenen senaryolar. Masaüstünde senaryolar bir tabloda alt alta durur. */
export default function SenaryolarMasaustu({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const [suzgec, suzgeciDegistir] = useSenaryoSuzgeci();
  const g = useSenaryolarSayfasi(suzgec);
  const satirlar = g.durum === 'hazir' ? g.satirlar : BOS;

  const model = useMemo<VeriModeli<SenaryoListeSatiri>>(
    () => ({
      satirlar,
      satirAnahtari: (s) => s.no,
      sutunlar: [
        {
          anahtar: 'senaryo',
          baslik: t('yonetim-senaryolar:liste.sutunSenaryo'),
          birincil: true,
          enAzGenislik: 12,
          deger: (s) => (
            <Link to="/yonetim/senaryolar/$no" params={{ no: s.no }} className={stiller.baglanti}>
              {s.baslik}
            </Link>
          ),
        },
        {
          anahtar: 'tur',
          baslik: t('yonetim-senaryolar:liste.sutunTur'),
          deger: (s) => (
            <Tag className={stiller.etiket} data-yon="notr" variant="filled">
              {s.turAdi}
            </Tag>
          ),
        },
        {
          anahtar: 'durum',
          baslik: t('yonetim-senaryolar:liste.sutunDurum'),
          tur: 'durum',
          enAzGenislik: 10,
          deger: (s) => <SenaryoDurumu durum={s.durum} />,
        },
        {
          anahtar: 'sonuc',
          baslik: t('yonetim-senaryolar:liste.sutunSonuc'),
          tur: 'aciklama',
          enAzGenislik: 20,
          deger: (s) => s.ozetCumlesi,
        },
      ],
    }),
    [satirlar, t],
  );

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`yonetim-senaryolar:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-senaryolar:rotalar.${adresKimligi}.soru`)}
      />
      {g.durum === 'yukleniyor' ? <YukleniyorDurumu /> : null}
      {g.durum === 'yasak' ? (
        <HataDurumu baslik={t('yonetim-senaryolar:hata.yasakBaslik')} aciklama={g.mesaj} />
      ) : null}
      {g.durum === 'hata' ? <HataDurumu tekrarDene={g.tekrarDene} /> : null}
      {g.durum === 'bos' ? (
        <BosDurum
          baslik={t('yonetim-senaryolar:liste.bosBaslik')}
          aciklama={t('yonetim-senaryolar:liste.bosAciklama')}
        />
      ) : null}
      {g.durum === 'hazir' ? (
        <SenaryolarAkilliSuzgec suzgec={suzgec} uygula={suzgeciDegistir} />
      ) : null}
      {g.durum === 'hazir' && g.sayi === 0 ? (
        <BosDurum
          baslik={t('yonetim-senaryolar:liste.suzgecBosBaslik')}
          aciklama={t('yonetim-senaryolar:liste.suzgecBosAciklama')}
          eylem={
            <IkincilDugme onClick={() => suzgeciDegistir({})}>
              {t('yonetim-senaryolar:liste.temizle')}
            </IkincilDugme>
          }
        />
      ) : null}
      {g.durum === 'hazir' && g.sayi > 0 ? (
        <section className={stiller.bolum} aria-labelledby="senaryo-tablosu">
          <div className={stiller.bolumUst}>
            <h2 id="senaryo-tablosu" className={stiller.bolumBasligi}>
              {t('yonetim-senaryolar:liste.tabloBasligi')}
            </h2>
            <p className={stiller.ikincilMetin} aria-live="polite">
              {g.suzgecVar
                ? t('yonetim-senaryolar:liste.suzgecSayi', {
                    sayi: sayiYaz(g.sayi),
                    toplam: sayiYaz(g.toplam),
                  })
                : t('yonetim-senaryolar:liste.sayi', { sayi: sayiYaz(g.sayi) })}
            </p>
          </div>
          <VeriTablosu
            model={model}
            baslik={t('yonetim-senaryolar:liste.tabloBasligi')}
            satirAi={(s) => senaryoAi(t, s.no, s.baslik)}
          />
        </section>
      ) : null}
    </div>
  );
}
