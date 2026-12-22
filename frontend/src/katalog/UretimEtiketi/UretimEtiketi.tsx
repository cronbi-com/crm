import { CalculatorOutlined, ExperimentOutlined, RobotOutlined } from '@ant-design/icons';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { aiOznitelikleri, type AiBaglami, type AiUretim } from '@/katalog/ai';
import { tarih } from '@/uygulama/bicim';
import stiller from './UretimEtiketi.module.css';
import { tanim } from './tanim';

export interface UretimEtiketiOzellikleri {
  /** Bilgiyi kim üretti: kurallar, yapay zekâ ya da örnek veri. */
  uretim: AiUretim;
  /** Verinin zamanı. `2026-11-19` ya da `2026-11-19T02:10:00` biçiminde. */
  veriZamani?: string;
  /** Parçanın AI bağlamı. Etiket bir kayıt göstermez. Genelde boş kalır. */
  ai?: AiBaglami;
}

const IKONLAR: Record<
  AiUretim,
  ComponentType<{ 'aria-hidden'?: boolean | 'true'; className?: string }>
> = {
  kural: CalculatorOutlined,
  'yapay-zeka': RobotOutlined,
  ornek: ExperimentOutlined,
};

/** Çeviri anahtarları düz yazılır. Böylece çeviri denetimi her anahtarı görür. */
function uretimSozu(t: TFunction, uretim: AiUretim): string {
  switch (uretim) {
    case 'kural':
      return t('katalog:uretimEtiketi.kural');
    case 'yapay-zeka':
      return t('katalog:uretimEtiketi.yapayZeka');
    case 'ornek':
      return t('katalog:uretimEtiketi.ornek');
  }
}

const SAAT = /T(\d{2}):(\d{2})/;

/**
 * Verinin zamanını yazar: "19 Kasım 2026 Perşembe 02.10".
 * Saat yoksa yalnız gün yazılır. Zaman okunamazsa `null` döner.
 */
export function veriZamaniMetni(deger: string): string | null {
  try {
    const gun = tarih(deger);
    const saat = SAAT.exec(deger);
    return saat ? `${gun} ${saat[1]}.${saat[2]}` : gun;
  } catch {
    return null;
  }
}

/**
 * Üretim etiketi. Bir bilginin kimden geldiğini ve hangi ana ait olduğunu söyler.
 * Üç biçim vardır: "Kurallar hesapladı", "Yapay zekâ yazdı" ve "Örnek veri".
 * Her biçimin kendi ikonu ve rengi vardır. Söz her zaman yazılır, yalnız renge dayanılmaz.
 */
export function UretimEtiketi({ uretim, veriZamani, ai }: UretimEtiketiOzellikleri) {
  const { t } = useTranslation();
  const Ikon = IKONLAR[uretim];
  const zaman = veriZamani ? veriZamaniMetni(veriZamani) : null;
  return (
    <p
      className={stiller.kok}
      data-uretim={uretim}
      {...aiOznitelikleri('uretim-etiketi', ai, tanim.ai.eylemler)}
    >
      <span className={stiller.uretim}>
        <Ikon aria-hidden className={stiller.ikon} />
        <span>{uretimSozu(t, uretim)}</span>
      </span>
      {zaman ? (
        <span className={stiller.zaman}>{t('katalog:uretimEtiketi.zaman', { zaman })}</span>
      ) : null}
    </p>
  );
}
