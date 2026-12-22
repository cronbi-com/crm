/**
 * Yardım ekranının alanlarına verilen AI bağlamı.
 * Yardım metni sabittir. Sunucuda açıklama izi ve rapor yoktur.
 * Bu yüzden açık eylem yalnız sorudur. Rapor kapalıdır ve nedeni çubukta görünür.
 * Konu yalnız sorunun ya da konunun kendisidir.
 */
import type { TFunction } from 'i18next';
import type { AiBaglami, AiEylemTuru, AiYasakEylem } from '@/katalog/ai';
import { kayitAi } from '@/uygulama/hooks/useAsistanBaglami';

const EYLEMLER: readonly AiEylemTuru[] = ['sor'];

function kapaliEylemler(t: TFunction): AiYasakEylem[] {
  return [{ eylem: 'rapor', neden: t('yardim:ai.raporYok') }];
}

function yardimKaydi(t: TFunction, tur: string, kimlik: string, konu: string): AiBaglami {
  return {
    ...kayitAi(tur, kimlik, konu, { eylemler: EYLEMLER }),
    yasakEylemler: kapaliEylemler(t),
  };
}

/** Yardım sayfasının özeti. Koyu cevap bölümü bunu taşır. */
export function yardimAi(t: TFunction, konu: string): AiBaglami {
  return yardimKaydi(t, 'yardim', 'sayfa', konu);
}

/** Kime sorulacağını anlatan bir konu. Örneğin "Ödeme ve belge soruları". */
export function iletisimAi(t: TFunction, kimlik: string, konu: string): AiBaglami {
  return yardimKaydi(t, 'yardim-konusu', kimlik, konu);
}

/** Sık sorulan bir soru. Konu sorunun kendisidir. */
export function soruAi(t: TFunction, kimlik: string, soru: string): AiBaglami {
  return yardimKaydi(t, 'yardim-sorusu', kimlik, soru);
}
