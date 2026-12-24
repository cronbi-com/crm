import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AiKarakteri } from '@/katalog/AiKarakteri';
import {
  AI_EYLEMLERI_DURUM_OLAYI,
  aiEylemleriniAc,
  aiOznitelikleri,
  type AiBaglami,
  type AiEylemleriDurumAyrintisi,
} from '@/katalog/ai';
import { ASISTAN_VAR } from '@/uygulama/hooks/useAsistanBaglami';
import { tanim } from './tanim';
import stiller from './AiDugmesi.module.css';

/**
 * Düğmenin durduğu yer. Yerleşimi yalnız bu ana parça verir.
 * - "serbest": düğme kendi başına durur. Dokunma alanının tamamı yer kaplar.
 * - "baslik": düğme bir alanın başlık satırının sağındadır. Satır yalnız sarı daire kadar yükselir.
 *   Dokunma alanı satırın üstüne ve altına taşar. Metnin üstüne binmez.
 * - "satir": düğme bir liste ya da tablo satırının sonundadır. Satır bir metin satırı kadar yükselir.
 */
export type AiDugmesiYerlesimi = 'serbest' | 'baslik' | 'satir';

export interface AiDugmesiOzellikleri {
  /**
   * Kaydın AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.
   * Eylemler verilmezse üç eylemin üçü de açıktır: açıklama, soru ve rapor.
   */
  ai: AiBaglami;
  /** Düğmenin durduğu yer. Varsayılan "serbest". */
  yer?: AiDugmesiYerlesimi;
  className?: string;
}

/**
 * Ana AI düğmesi. Her alandaki yapay zekâ girişi bu tek düğmedir.
 * Sarı daire ve hareketli robot yüzü taşır. Basınca üçlü eylem çubuğu açılır:
 * "Açıklayın", "Asistana sorun" ve "Rapor oluşturun".
 *
 * Düğme işi kendisi yapmaz. Pencerede `sp:ai-eylemleri-ac` olayını yayınlar.
 * Kabuktaki AI katmanı çubuğu açar ve eylemleri çalıştırır.
 * Gerçek bir `button` öğesidir. Enter ve Space çalışır. Dokunma alanı en az token kadardır.
 */
export function AiDugmesi({ ai, yer = 'serbest', className }: AiDugmesiOzellikleri) {
  const { t } = useTranslation();
  const dugme = useRef<HTMLButtonElement>(null);
  const [acik, acikAyarla] = useState(false);

  // Çubuk açılınca ve kapanınca kabuk durumu bildirir. Düğme yalnız kendi durumunu alır.
  useEffect(() => {
    const dinle = (olay: Event) => {
      const ayrinti = (olay as CustomEvent<AiEylemleriDurumAyrintisi>).detail;
      if (ayrinti?.dugme === dugme.current) acikAyarla(ayrinti.acik);
    };
    window.addEventListener(AI_EYLEMLERI_DURUM_OLAYI, dinle);
    return () => window.removeEventListener(AI_EYLEMLERI_DURUM_OLAYI, dinle);
  }, []);

  if (!ASISTAN_VAR || !ai.nesne || ai.kapali) return null;
  const konu = ai.konu ?? ai.nesne.kimlik;

  const bas = (olay: MouseEvent<HTMLButtonElement>) => {
    // Düğme bir satırın içinde olabilir. Satırın kendi tıklaması çalışmaz.
    olay.stopPropagation();
    if (dugme.current) aiEylemleriniAc({ dugme: dugme.current, ai });
  };

  return (
    <button
      ref={dugme}
      type="button"
      className={className ? `${stiller.kok} ${className}` : stiller.kok}
      aria-label={t('katalog:aiDugmesi.etiket', { konu })}
      aria-expanded={acik}
      data-yer={yer}
      onClick={bas}
      {...aiOznitelikleri('ai-dugmesi', ai, tanim.ai.eylemler)}
    >
      <AiKarakteri boyut="kucuk" className={stiller.karakter} />
    </button>
  );
}
