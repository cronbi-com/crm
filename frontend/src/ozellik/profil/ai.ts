/**
 * Profil ekranının alanlarına verilen AI bağlamı.
 * Konu yalnız alanın yalın adıdır. Ad, e-posta ya da oran konuya yazılmaz.
 */
import type { TFunction } from 'i18next';
import type { AiBaglami } from '@/katalog/ai';
import { kayitAi } from '@/uygulama/hooks/useAsistanBaglami';

/**
 * Kişinin kendi profili. Sunucu kişiyi oturumdan tanır. Bu yüzden kimlik "ben" olur.
 * Profil için açıklama izi yoktur. Bu yüzden eylemler soru ve rapordur.
 * Raporun olup olmadığını sunucu söyler. Konu bölümün başlığıdır, örneğin "Kişi bilgileriniz".
 */
export function profilAi(konu: string): AiBaglami {
  return kayitAi('profil', 'ben', konu, { eylemler: ['sor', 'rapor'] });
}

/** Kişinin vergi profili. Sunucu vergi profilini açıklar. Kişi yalnız kendi profilini açar. */
export function vergiAi(t: TFunction, kod: string, ad: string): AiBaglami {
  return kayitAi('vergi-profili', kod, t('profil:ai.vergi', { ad }));
}
