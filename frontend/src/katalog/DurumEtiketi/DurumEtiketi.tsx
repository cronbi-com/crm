import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  DisconnectOutlined,
  EditOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  HourglassOutlined,
  LockOutlined,
  MinusCircleOutlined,
  SafetyCertificateOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { Tag } from 'antd';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import stiller from './DurumEtiketi.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

export type EtiketDurumu =
  | 'bekliyor'
  | 'odendi'
  | 'iptal'
  | 'taslak'
  | 'onayli'
  | 'on-kapanis'
  | 'acik'
  | 'kapandi'
  | 'uyari'
  | 'bagli-degil'
  | 'kurulmadi'
  | 'kayit';

export interface DurumEtiketiOzellikleri {
  durum: EtiketDurumu;
  /** Varsayılan söz yerine kullanılır. */
  metin?: string;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

type Ton = 'uyari' | 'bilgi' | 'basari' | 'hata' | 'notr';

const DURUMLAR: Record<
  EtiketDurumu,
  { ikon: ComponentType<{ 'aria-hidden'?: boolean | 'true'; className?: string }>; ton: Ton }
> = {
  bekliyor: { ikon: ClockCircleOutlined, ton: 'uyari' },
  odendi: { ikon: CheckCircleOutlined, ton: 'basari' },
  iptal: { ikon: CloseCircleOutlined, ton: 'hata' },
  taslak: { ikon: EditOutlined, ton: 'notr' },
  onayli: { ikon: SafetyCertificateOutlined, ton: 'basari' },
  'on-kapanis': { ikon: HourglassOutlined, ton: 'uyari' },
  acik: { ikon: FolderOpenOutlined, ton: 'bilgi' },
  kapandi: { ikon: LockOutlined, ton: 'notr' },
  uyari: { ikon: WarningOutlined, ton: 'uyari' },
  'bagli-degil': { ikon: DisconnectOutlined, ton: 'notr' },
  kurulmadi: { ikon: MinusCircleOutlined, ton: 'notr' },
  kayit: { ikon: FileTextOutlined, ton: 'notr' },
};

/** Çeviri anahtarları düz yazılır. Böylece çeviri denetimi her anahtarı görür. */
function durumSozu(t: TFunction, durum: EtiketDurumu): string {
  switch (durum) {
    case 'bekliyor':
      return t('katalog:durum.bekliyor');
    case 'odendi':
      return t('katalog:durum.odendi');
    case 'iptal':
      return t('katalog:durum.iptal');
    case 'taslak':
      return t('katalog:durum.taslak');
    case 'onayli':
      return t('katalog:durum.onayli');
    case 'on-kapanis':
      return t('katalog:durum.onKapanis');
    case 'acik':
      return t('katalog:durum.acik');
    case 'kapandi':
      return t('katalog:durum.kapandi');
    case 'uyari':
      return t('katalog:durum.uyari');
    case 'bagli-degil':
      return t('katalog:durum.bagliDegil');
    case 'kurulmadi':
      return t('katalog:durum.kurulmadi');
    case 'kayit':
      return t('katalog:durum.kayit');
  }
}

/**
 * Durumu antd Tag ile hap biçiminde gösterir. İkon ve söz birlikte durur. Yalnız renge dayanmaz.
 * Koyu bölümde ayrı ayar gerekmez. Renkler `--sp-durum-*` tokenlarıdır ve koyu bölümde koyu değeri alır.
 */
export function DurumEtiketi({ durum, metin, ai }: DurumEtiketiOzellikleri) {
  const { t } = useTranslation();
  const { ikon: Ikon, ton } = DURUMLAR[durum];
  return (
    <Tag
      variant="filled"
      className={stiller.etiket}
      classNames={{ content: stiller.icerik }}
      icon={<Ikon aria-hidden="true" className={stiller.ikon} />}
      data-durum={durum}
      data-ton={ton}
      {...aiOznitelikleri('durum-etiketi', ai, tanim.ai.eylemler, true)}
    >
      {metin ?? durumSozu(t, durum)}
    </Tag>
  );
}
