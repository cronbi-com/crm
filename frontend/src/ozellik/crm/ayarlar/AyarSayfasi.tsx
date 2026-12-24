import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import type { SayfaDurumu } from '../ortak/model';

export interface AyarSayfasiOzellikleri {
  /** Ekranın adı. Tek `<h1>` budur. */
  baslik: string;
  /** Ekranın cevapladığı soru. */
  soru: string;
  durum: SayfaDurumu;
  hataMesaji?: string;
  tekrarDene: () => void;
  /** Sayfanın tek ana düğmesi. Geniş ekranda başlığın sağında durur. Veri hazırken çizilir. */
  eylem?: ReactNode;
  /** Sayfanın sonundaki açıklama. Veri hazırken çizilir. */
  altBilgi?: ReactNode;
  /** Veri hazırken çizilen içerik. */
  children: ReactNode;
}

/**
 * Yönetim ekranlarının ortak iskeleti: başlık ve veri durumları.
 * Yetkisi olmayan kullanıcı ekranın yerine yalın bir bilgi cümlesi görür. Yetkiyi sunucu denetler.
 */
export function AyarSayfasi({
  baslik,
  soru,
  durum,
  hataMesaji,
  tekrarDene,
  eylem,
  altBilgi,
  children,
}: AyarSayfasiOzellikleri) {
  const { t } = useTranslation();
  let govde: ReactNode;
  if (durum === 'yukleniyor')
    govde = <YukleniyorDurumu bicim="satirlar" metin={t('crm:durum.yukleniyor')} />;
  else if (durum === 'yasak') govde = <BilgiKutusu>{t('crm:durum.yetkiYok')}</BilgiKutusu>;
  else if (durum === 'hazir') govde = children;
  else {
    govde = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={hataMesaji}
        tekrarDene={tekrarDene}
      />
    );
  }
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi baslik={baslik} aciklama={soru} eylem={durum === 'hazir' ? eylem : null} />
      {govde}
      {durum === 'hazir' && altBilgi ? <BilgiKutusu>{altBilgi}</BilgiKutusu> : null}
    </div>
  );
}
