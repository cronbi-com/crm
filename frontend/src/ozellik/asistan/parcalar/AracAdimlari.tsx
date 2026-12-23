import { ThoughtChain, type ThoughtChainItemType } from '@ant-design/x';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { AracGorunumu } from '@/baglanti/asistan';
import stiller from './parcalar.module.css';

const DURUM: Record<AracGorunumu['durum'], ThoughtChainItemType['status']> = {
  basladi: 'loading',
  bitti: 'success',
  hata: 'error',
};

/**
 * Asistanın çalıştırdığı gerçek araçlar. Ant Design X ThoughtChain ile çizilir.
 * Özel düşünce gösterilmez. Her araç adı, durumu, girdisi ve sonucuyla yazılır.
 */
export function AracAdimlari({ adimlar }: { adimlar: AracGorunumu[] }) {
  const { t } = useTranslation();
  const baslik = useId();
  const adlar: Record<string, string> = {
    ozet_getir: t('asistan:arac.ad.ozet_getir'),
    hakedis_acikla: t('asistan:arac.ad.hakedis_acikla'),
    senaryo_calistir: t('asistan:arac.ad.senaryo_calistir'),
    kural_taslagi_hazirla: t('asistan:arac.ad.kural_taslagi_hazirla'),
    aday_ara: t('asistan:arac.ad.aday_ara'),
    firsat_ara: t('asistan:arac.ad.firsat_ara'),
    gorev_listele: t('asistan:arac.ad.gorev_listele'),
    kayit_oku: t('asistan:arac.ad.kayit_oku'),
    satis_raporu: t('asistan:arac.ad.satis_raporu'),
    hakedis_ozeti: t('asistan:arac.ad.hakedis_ozeti'),
    karar_listele: t('asistan:arac.ad.karar_listele'),
  };
  const durumlar: Record<AracGorunumu['durum'], string> = {
    basladi: t('asistan:arac.durum.basladi'),
    bitti: t('asistan:arac.durum.bitti'),
    hata: t('asistan:arac.durum.hata'),
  };
  const ogeler: ThoughtChainItemType[] = adimlar.map((a) => ({
    key: `${a.sira}-${a.arac}`,
    title: `${a.sira}. ${adlar[a.arac] ?? t('asistan:arac.ad.bilinmeyen')}`,
    description: (
      <span className={stiller.aracAlt}>
        <code className={stiller.kod}>{a.arac}</code>
        <span className={stiller.aracDurumu} data-durum={a.durum}>
          {durumlar[a.durum]}
        </span>
      </span>
    ),
    status: DURUM[a.durum],
    content: (
      <div className={stiller.aracIcerik}>
        <p className={stiller.aracOzet}>{a.ozet}</p>
        {a.girdi.length > 0 ? (
          <dl className={stiller.girdiler}>
            <dt>{t('asistan:arac.girdi')}</dt>
            {a.girdi.map(([ad, deger]) => (
              <dd key={ad}>
                <code className={stiller.kod}>{ad}</code> {deger}
              </dd>
            ))}
          </dl>
        ) : null}
        {a.sonuc ? (
          <dl className={stiller.girdiler}>
            <dt>{t('asistan:arac.sonuc')}</dt>
            <dd>{a.sonuc}</dd>
          </dl>
        ) : null}
      </div>
    ),
    collapsible: false,
  }));
  return (
    <section aria-labelledby={baslik} className={stiller.araclar}>
      <h3 id={baslik} className={stiller.altBaslik}>
        {t('asistan:arac.baslik')}
      </h3>
      <p className={stiller.aciklama}>{t('asistan:arac.aciklama')}</p>
      <ThoughtChain items={ogeler} className={stiller.zincir} />
    </section>
  );
}
