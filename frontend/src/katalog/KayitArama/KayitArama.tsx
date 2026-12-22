import {
  AuditOutlined,
  FileTextOutlined,
  TeamOutlined,
  UserOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { Suggestion } from '@ant-design/x';
import { useMemo, useState, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';
import stiller from './KayitArama.module.css';

/** Bulunan bir kayıt. Tutar ya da gizli alan taşımaz. */
export interface KayitAramaSonucu {
  /** Kaydın türü. Örneğin `ortak`, `musteri`, `odeme`, `karar`. */
  tur: string;
  kimlik: string;
  baslik: string;
  aciklama?: string;
  /** Kaydın açıldığı uygulama içi yol. */
  adres: string;
}

/** Arama alanına verilen klavye işleyicisi. `false` dönerse alan Enter ile göndermez. */
export type KayitAramaTusu = (olay: KeyboardEvent) => false | undefined;

export interface KayitAramaOzellikleri {
  sonuclar: readonly KayitAramaSonucu[];
  /** Liste açık mı? Ekran yazı değişince açar, gönderince kapatır. */
  acik: boolean;
  acikDegisti: (acik: boolean) => void;
  /** Bir kayıt seçilince çağrılır. Ekran kaydı açar. */
  sec: (sonuc: KayitAramaSonucu) => void;
  /** Türün ekranda görünen adı. Örneğin "Müşteri". */
  turAdi: (tur: string) => string;
  /**
   * Arama alanını çizer. Alan genelde Ant Design X `Sender` parçasıdır.
   * `tusBasildi` alanın `onKeyDown` işleyicisi olur.
   */
  children: (alan: { tusBasildi: KayitAramaTusu; acik: boolean }) => ReactElement;
  /** Parçanın AI bağlamı. */
  ai?: AiBaglami;
}

const IKONLAR: Record<string, ReactNode> = {
  ortak: <TeamOutlined aria-hidden />,
  musteri: <UserOutlined aria-hidden />,
  odeme: <WalletOutlined aria-hidden />,
  karar: <AuditOutlined aria-hidden />,
};

/**
 * Öneri listesi alanın altında açılır. Ant Design X listeyi her zaman üstte açar.
 * Üstte açılan liste telefonda başlığı örter. Bu yüzden üst yerleşimler alta açılır.
 */
const ALTTA_ACILIM = {
  topLeft: { points: ['tl', 'bl'], offset: [0, 4], overflow: { adjustX: true, adjustY: false } },
  topRight: { points: ['tr', 'br'], offset: [0, 4], overflow: { adjustX: true, adjustY: false } },
};

/**
 * Kayıt araması. Ant Design X `Suggestion` üzerine kuruludur.
 * Kullanıcı yazarken sunucunun bulduğu gerçek kayıtlar alanın altında listelenir.
 * Aşağı ve yukarı ok kayıt değiştirir. Enter etkin kaydı açar. Escape listeyi kapatır.
 * Liste kapalıyken Enter alanın kendi gönderimini yapar.
 */
export function KayitArama({
  sonuclar,
  acik,
  acikDegisti,
  sec,
  turAdi,
  children,
  ai,
}: KayitAramaOzellikleri) {
  const ogeler = useMemo(
    () =>
      sonuclar.map((s) => ({
        value: `${s.tur}:${s.kimlik}`,
        icon: IKONLAR[s.tur] ?? <FileTextOutlined aria-hidden />,
        label: (
          <span className={stiller.metin}>
            <span className={stiller.baslik}>{s.baslik}</span>
            {s.aciklama ? <span className={stiller.aciklama}>{s.aciklama}</span> : null}
          </span>
        ),
        extra: <span className={stiller.tur}>{turAdi(s.tur)}</span>,
      })),
    [sonuclar, turAdi],
  );
  const [etkinDurumu, etkinAyarla] = useState<{ liste: unknown; sira: number }>({
    liste: null,
    sira: 0,
  });
  // Ant Design X liste açılınca ya da öğeler değişince ilk öğeyi etkin yapar. Burada da öyledir.
  const etkin = etkinDurumu.liste === ogeler ? etkinDurumu.sira : 0;
  const gorunur = acik && ogeler.length > 0;

  function deger(value: string): KayitAramaSonucu | undefined {
    return sonuclar.find((s) => `${s.tur}:${s.kimlik}` === value);
  }

  function tusBasildi(olay: KeyboardEvent, xTusu: (olay: KeyboardEvent) => void) {
    if (olay.key === 'Tab') acikDegisti(false);
    if (gorunur && olay.key === 'Enter' && !olay.shiftKey) {
      olay.preventDefault();
      const oge = ogeler[etkin];
      const sonuc = oge ? deger(oge.value) : undefined;
      if (sonuc) {
        acikDegisti(false);
        sec(sonuc);
      }
      return false as const;
    }
    if (gorunur && (olay.key === 'ArrowDown' || olay.key === 'ArrowUp')) {
      const adim = olay.key === 'ArrowDown' ? 1 : -1;
      etkinAyarla({ liste: ogeler, sira: (etkin + adim + ogeler.length) % ogeler.length });
    }
    xTusu(olay);
    return undefined;
  }

  return (
    <div className={stiller.kok} {...aiOznitelikleri('kayit-arama', ai, tanim.ai.eylemler)}>
      <Suggestion<string>
        items={ogeler}
        open={gorunur}
        onOpenChange={acikDegisti}
        onSelect={(value) => {
          const sonuc = deger(value);
          if (sonuc) sec(sonuc);
        }}
        block
        builtinPlacements={ALTTA_ACILIM}
        classNames={{ popup: stiller.acilir }}
      >
        {({ onKeyDown }) =>
          children({ tusBasildi: (olay) => tusBasildi(olay, onKeyDown), acik: gorunur })
        }
      </Suggestion>
    </div>
  );
}
