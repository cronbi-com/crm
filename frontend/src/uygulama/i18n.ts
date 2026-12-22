import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

/**
 * Çeviri kurulumu.
 *
 * `src/ceviri/tr/*.json` dosyaları kendiliğinden yüklenir.
 * Dosya adı ad alanı (namespace) olur. Örneğin `hakedis.json` için `hakedis:`.
 * Yeni özellik yalnız kendi dosyasını ekler. Bu dosya düzenlenmez.
 *
 * Kural: Anahtarlar her zaman ad alanıyla yazılır, örneğin `t('hakedis:rotalar.hakedis-ay.baslik')`.
 * Çeviri denetim betiği bu biçimi arar.
 */

type CeviriAgaci = { [anahtar: string]: string | CeviriAgaci };

const dosyalar = import.meta.glob<CeviriAgaci>('../ceviri/tr/*.json', {
  eager: true,
  import: 'default',
});

export const kaynaklar: Record<string, CeviriAgaci> = {};
for (const [yol, icerik] of Object.entries(dosyalar)) {
  const ad = yol
    .split('/')
    .pop()
    ?.replace(/\.json$/, '');
  if (ad) {
    kaynaklar[ad] = icerik;
  }
}

export const AD_ALANLARI = Object.keys(kaynaklar);

void i18n.use(initReactI18next).init({
  lng: 'tr',
  fallbackLng: 'tr',
  supportedLngs: ['tr'],
  ns: AD_ALANLARI,
  defaultNS: 'ortak',
  resources: { tr: kaynaklar },
  interpolation: { escapeValue: false },
  returnNull: false,
  initAsync: false,
});

export default i18n;
