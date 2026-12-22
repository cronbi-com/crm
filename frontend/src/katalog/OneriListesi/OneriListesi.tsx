import {
  ArrowRightOutlined,
  EditOutlined,
  QuestionCircleOutlined,
  SearchOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { Prompts } from '@ant-design/x';
import type { ReactNode } from 'react';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';
import stiller from './OneriListesi.module.css';

/**
 * Önerinin türü. İkonu bu tür seçer.
 * `git` bir ekrana gider. Diğerleri asistana sorulur: `sor`, `taslak`, `islem`, `ara`.
 */
export type OneriTuru = 'git' | 'sor' | 'taslak' | 'islem' | 'ara';

export interface OneriOgesi {
  kimlik: string;
  /** Önerinin metni. Fiille biter ya da bir sorudur. Tutar içermez. */
  metin: string;
  /** Önerinin neden gösterildiğini anlatan tek yalın cümle. */
  neden?: string;
  /** Verilmezse `sor` sayılır. */
  tur?: OneriTuru;
}

export interface OneriListesiOzellikleri {
  oneriler: readonly OneriOgesi[];
  /** Bir öneri seçilince çağrılır. Parça işi kendisi yapmaz. */
  sec: (oneri: OneriOgesi) => void;
  /** Listenin erişilebilir adı. Örneğin "Sonraki adımlar". */
  etiket: string;
  /** "yatay" öğeleri yan yana sarar. "dikey" öğeleri alt alta dizer. Varsayılan: yatay. */
  yon?: 'yatay' | 'dikey';
  /** Doğruysa öneriler geçici olarak seçilemez. Örneğin cevap gelirken. */
  bekliyor?: boolean;
  /** Parçanın AI bağlamı. */
  ai?: AiBaglami;
}

const IKONLAR: Record<OneriTuru, ReactNode> = {
  git: <ArrowRightOutlined aria-hidden />,
  sor: <QuestionCircleOutlined aria-hidden />,
  taslak: <EditOutlined aria-hidden />,
  islem: <ThunderboltOutlined aria-hidden />,
  ara: <SearchOutlined aria-hidden />,
};

/**
 * Ana öneri listesi. Hazır sorular ve sonraki en iyi adımlar bu parçayla gösterilir.
 * Ant Design X `Prompts` üzerine kuruludur. Her öğe gerçek bir `button` öğesidir.
 * Tab her öneriye gider. Enter ve Space öneriyi seçer.
 * Her önerinin altında nedeni yazar. Böylece kullanıcı önerinin neden geldiğini bilir.
 */
export function OneriListesi({
  oneriler,
  sec,
  etiket,
  yon = 'yatay',
  bekliyor = false,
  ai,
}: OneriListesiOzellikleri) {
  if (oneriler.length === 0) return null;
  return (
    <Prompts
      role="group"
      aria-label={etiket}
      aria-busy={bekliyor || undefined}
      data-yon={yon}
      {...aiOznitelikleri('oneri-listesi', ai, tanim.ai.eylemler)}
      items={oneriler.map((o) => ({
        key: o.kimlik,
        icon: IKONLAR[o.tur ?? 'sor'],
        label: o.metin,
        ...(o.neden ? { description: o.neden } : {}),
        disabled: bekliyor,
      }))}
      onItemClick={({ data }) => {
        const oneri = oneriler.find((o) => o.kimlik === data.key);
        if (oneri && !bekliyor) sec(oneri);
      }}
      vertical={yon === 'dikey'}
      wrap={yon === 'yatay'}
      rootClassName={stiller.kok}
      classNames={{ list: stiller.liste, item: stiller.oge, itemContent: stiller.icerik }}
    />
  );
}
