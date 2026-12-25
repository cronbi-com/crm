import { asilTur, type JsonSema } from './sema';

/**
 * Alan türü ile onaylı antd kontrolü arasındaki eşleme.
 *
 * Bu eşleme bileşen kataloğunun form parçasıdır.
 * Şemadaki her alan buradaki türlerden birine düşer.
 * Bilinmeyen alan çizilmez. Yerine görünür bir uyarı çıkar.
 */
export type AlanTuru =
  | 'metin'
  | 'eposta'
  | 'adres'
  | 'tarih'
  | 'parola'
  | 'cokSatir'
  | 'telefon'
  | 'secim'
  | 'sayi'
  | 'tamSayi'
  | 'evetHayir'
  | 'cokluSecim'
  | 'liste'
  | 'nesne'
  | 'bilinmeyen';

/** Her alan türünün çizildiği antd kontrolü. */
export const KONTROL_ESLEMESI: Readonly<Record<AlanTuru, string>> = {
  metin: 'Input',
  eposta: 'Input type="email"',
  adres: 'Input type="url"',
  tarih: 'DatePicker',
  parola: 'Input.Password',
  cokSatir: 'Input.TextArea',
  telefon: 'TelefonGirisi',
  secim: 'Select',
  sayi: 'InputNumber',
  tamSayi: 'InputNumber precision={0}',
  evetHayir: 'Switch',
  cokluSecim: 'Select mode="multiple"',
  liste: 'Form.List',
  nesne: 'fieldset',
  bilinmeyen: 'uyarı',
};

function secenekliMi(sema: JsonSema | undefined): boolean {
  return Boolean(sema?.enum && sema.enum.length > 0);
}

export function alanTuruBelirle(sema: JsonSema): AlanTuru {
  const tur = asilTur(sema);
  switch (tur) {
    case 'string':
      if (secenekliMi(sema)) {
        return 'secim';
      }
      if (sema.format === 'email') {
        return 'eposta';
      }
      if (sema.format === 'uri') {
        return 'adres';
      }
      if (sema.format === 'date') {
        return 'tarih';
      }
      // Gizli değer yazılırken görünmez. Örneğin API anahtarı.
      if (sema.format === 'password') {
        return 'parola';
      }
      // Uzun metin birkaç satırlık kutuda yazılır. Örneğin e-posta metni.
      if (sema.format === 'cok-satir') {
        return 'cokSatir';
      }
      // Ülke bayraklı listeden seçilir. Değer ülke koduyla yazılır.
      if (sema.format === 'telefon') {
        return 'telefon';
      }
      return 'metin';
    case 'number':
      return secenekliMi(sema) ? 'secim' : 'sayi';
    case 'integer':
      return secenekliMi(sema) ? 'secim' : 'tamSayi';
    case 'boolean':
      return 'evetHayir';
    case 'array':
      if (!sema.items) {
        return 'bilinmeyen';
      }
      return secenekliMi(sema.items) ? 'cokluSecim' : 'liste';
    case 'object':
      return 'nesne';
    default:
      return 'bilinmeyen';
  }
}
