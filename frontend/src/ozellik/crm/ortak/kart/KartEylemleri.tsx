import { PhoneOutlined } from '@ant-design/icons';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SecimDugmesi } from '@/katalog/SecimDugmesi';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { SatirKartDugmesi } from '../kartvizit/KartDugmesi';
import { telefonBaglantisi } from '../model';
import { SatirIslemleri, type SatirIslemleriOzellikleri } from '../silme/SatirIslemleri';
import stiller from './kart.module.css';

/** Kartın durumunu, aşamasını ya da sütununu değiştiren düğme. */
export interface KartDegisimi {
  /** Düğmenin yazısı. Örneğin "Durum". Liste açılacağını ok söyler. */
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
  /** Kaydı karttan düzenleme ve silme. Her kartta sağ alttadır. */
  yonetim?: SatirIslemleriOzellikleri | undefined;
}

/** Karttan arama bağlantısı. Yalnız telefonda ve aranabilir numara varken çizilir. */
export function KartAraDugmesi({ ad, telefon }: { ad: string; telefon: string | null }) {
  const { t } = useTranslation();
  const telefonda = useYerlesim() === 'telefon';
  const numara = telefonda ? telefonBaglantisi(telefon) : null;
  if (!numara) return null;
  return (
    <IkincilDugme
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
    <SecimDugmesi
      aria-label={t('crm:kart.degistirAdi', { eylem: degistir.etiket, ad })}
      data-eylem="degistir"
      onClick={() => degistir.ac(ad)}
    >
      {degistir.etiket}
    </SecimDugmesi>
  );
}

/**
 * Kartın altındaki eylemler. Arama solda, seçim sağdadır. Sıra bütün kartlarda aynıdır.
 * Eylemler kart bağlantısının kardeşidir. Kartın geri kalanı yine kaydı açar.
 */
export function KartEylemleri({
  ad,
  telefon,
  degistir,
  kartvizitler,
  yonetim,
}: KartEylemleriOzellikleri) {
  const telefonda = useYerlesim() === 'telefon';
  const aranir = telefonda && telefonBaglantisi(telefon) !== null;
  const baskaEylem = aranir || degistir !== undefined || Boolean(kartvizitler?.kartlar?.length);
  if (!baskaEylem && !yonetim) return null;
  return (
    <div className={stiller.eylemler}>
      {baskaEylem ? (
        <EylemSatiri>
          {aranir ? <KartAraDugmesi ad={ad} telefon={telefon} /> : null}
          {degistir ? <KartDegistirDugmesi ad={ad} degistir={degistir} /> : null}
          {kartvizitler?.kartlar?.length ? <SatirKartDugmesi ad={ad} {...kartvizitler} /> : null}
        </EylemSatiri>
      ) : null}
      {yonetim ? <SatirIslemleri {...yonetim} /> : null}
    </div>
  );
}
