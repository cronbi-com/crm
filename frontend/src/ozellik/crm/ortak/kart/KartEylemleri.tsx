import { PhoneOutlined } from '@ant-design/icons';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { SatirKartDugmesi } from '../kartvizit/KartDugmesi';
import { telefonBaglantisi } from '../model';
import stiller from './kart.module.css';

/** Kartın durumunu, aşamasını ya da sütununu değiştiren düğme. */
export interface KartDegisimi {
  /** Düğmenin yazısı. Örneğin "Durum seçin". */
  etiket: string;
  /** Seçim penceresini açar. Pencerenin başlığında kaydın adı yazar. */
  ac: (ad: string) => void;
}

export interface KartEylemleriOzellikleri {
  /** Kaydın adı. Ekran okuyucu düğmenin hangi karta ait olduğunu bu adla söyler. */
  ad: string;
  /** Aranacak numara. Kuralı sunucu uygular: müşteri "Aramayın" dediyse numara boştur. */
  telefon: string | null;
  degistir?: KartDegisimi | undefined;
  /** Kaydın kartvizitleri. Satırla gelir, ayrı istek atılmaz. */
  kartvizitler?: Pick<ComponentProps<typeof SatirKartDugmesi>, 'kod' | 'kartlar'>;
}

/** Karttan arama bağlantısı. Yalnız telefonda ve aranabilir numara varken çizilir. */
export function KartAraDugmesi({ ad, telefon }: { ad: string; telefon: string | null }) {
  const { t } = useTranslation();
  const telefonda = useYerlesim() === 'telefon';
  const numara = telefonda ? telefonBaglantisi(telefon) : null;
  if (!numara) return null;
  return (
    <IkincilDugme
      className={`${stiller.dugme} ${stiller.ara}`}
      href={numara}
      icon={<PhoneOutlined aria-hidden="true" />}
      aria-label={t('crm:kart.eylemAdi', { eylem: t('crm:kart.arayin'), ad })}
      data-eylem="ara"
    >
      {t('crm:kart.arayin')}
    </IkincilDugme>
  );
}

/** Kartın durumunu, aşamasını ya da sütununu değiştiren düğme. */
export function KartDegistirDugmesi({ ad, degistir }: { ad: string; degistir: KartDegisimi }) {
  const { t } = useTranslation();
  return (
    <IkincilDugme
      className={stiller.dugme}
      aria-label={t('crm:kart.eylemAdi', { eylem: degistir.etiket, ad })}
      aria-haspopup="dialog"
      data-eylem="degistir"
      onClick={() => degistir.ac(ad)}
    >
      {degistir.etiket}
    </IkincilDugme>
  );
}

/**
 * Kartın altındaki eylemler. Arama düğmesi telefonda sağda, başparmağın altında durur.
 * Eylemler kart bağlantısının kardeşidir. Kartın geri kalanı yine kaydı açar.
 */
export function KartEylemleri({ ad, telefon, degistir, kartvizitler }: KartEylemleriOzellikleri) {
  const telefonda = useYerlesim() === 'telefon';
  const aranir = telefonda && telefonBaglantisi(telefon) !== null;
  if (!aranir && !degistir && !kartvizitler?.kartlar?.length) return null;
  return (
    <div className={stiller.eylemler}>
      {degistir ? <KartDegistirDugmesi ad={ad} degistir={degistir} /> : null}
      {kartvizitler ? <SatirKartDugmesi ad={ad} {...kartvizitler} /> : null}
      <KartAraDugmesi ad={ad} telefon={telefon} />
    </div>
  );
}
