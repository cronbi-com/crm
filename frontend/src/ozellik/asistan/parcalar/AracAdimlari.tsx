import { ThoughtChain, type ThoughtChainItemType } from '@ant-design/x';
import { useTranslation } from 'react-i18next';
import type { AracGorunumu } from '@/baglanti/asistan';
import stiller from './parcalar.module.css';

const DURUM: Record<AracGorunumu['durum'], ThoughtChainItemType['status']> = {
  basladi: 'loading',
  bitti: 'success',
  hata: 'error',
};

/**
 * Asistanın baktığı gerçek veriler. Ant Design X ThoughtChain ile çizilir. Özel düşünce gösterilmez.
 * Cevap hazırlanırken liste açıktır: kullanıcı o anda neye bakıldığını görür.
 * Cevap gelince liste cevabın altında kapalı durur. Kullanıcı isterse açar.
 */
export function AracAdimlari({ adimlar, surer }: { adimlar: AracGorunumu[]; surer: boolean }) {
  const { t } = useTranslation();
  const adlar: Record<string, string> = {
    ozet_getir: t('asistan:arac.ad.ozet_getir'),
    hakedis_acikla: t('asistan:arac.ad.hakedis_acikla'),
    senaryo_calistir: t('asistan:arac.ad.senaryo_calistir'),
    kural_taslagi_hazirla: t('asistan:arac.ad.kural_taslagi_hazirla'),
    donem_rakamlari: t('asistan:arac.ad.donem_rakamlari'),
    grafik_oku: t('asistan:arac.ad.grafik_oku'),
    bugunun_isleri: t('asistan:arac.ad.bugunun_isleri'),
    crm_listele: t('asistan:arac.ad.crm_listele'),
    crm_ara: t('asistan:arac.ad.crm_ara'),
    crm_kayit_oku: t('asistan:arac.ad.crm_kayit_oku'),
    hakedis_ozeti: t('asistan:arac.ad.hakedis_ozeti'),
    bekleyen_kararlar: t('asistan:arac.ad.bekleyen_kararlar'),
    prim_senaryosu: t('asistan:arac.ad.prim_senaryosu'),
    aday_ara: t('asistan:arac.ad.aday_ara'),
    firsat_ara: t('asistan:arac.ad.firsat_ara'),
    gorev_listele: t('asistan:arac.ad.gorev_listele'),
    kayit_oku: t('asistan:arac.ad.kayit_oku'),
    satis_raporu: t('asistan:arac.ad.satis_raporu'),
    hesap_acikla: t('asistan:arac.ad.hesap_acikla'),
    karar_listele: t('asistan:arac.ad.karar_listele'),
  };
  const durumlar: Record<AracGorunumu['durum'], string> = {
    basladi: t('asistan:arac.durum.basladi'),
    bitti: t('asistan:arac.durum.bitti'),
    hata: t('asistan:arac.durum.hata'),
  };
  const ogeler: ThoughtChainItemType[] = adimlar.map((a) => ({
    key: `${a.sira}-${a.arac}`,
    title: adlar[a.arac] ?? t('asistan:arac.ad.bilinmeyen'),
    description: (
      <span className={stiller.aracAlt} data-durum={a.durum}>
        {a.sonuc ? a.sonuc : durumlar[a.durum]}
      </span>
    ),
    status: DURUM[a.durum],
    collapsible: false,
  }));
  const zincir = <ThoughtChain items={ogeler} className={stiller.zincir} />;
  if (surer) {
    return (
      <section aria-label={t('asistan:arac.baslik')} className={stiller.araclar}>
        {zincir}
      </section>
    );
  }
  return (
    <details className={stiller.araclar}>
      <summary className={stiller.aracOzeti}>
        {t('asistan:arac.ozet', { sayi: adimlar.length })}
      </summary>
      {zincir}
    </details>
  );
}
