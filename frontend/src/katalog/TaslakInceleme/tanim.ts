import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'taslak-inceleme',
  ad: 'TaslakInceleme',
  amac: 'Asistan taslağını önce ve sonra hâliyle gösterir. İnsan inceler, sonra onaylar ya da reddeder.',
  ozellikler: {
    taslak: 'Sunucunun Taslak yanıtı. Boşsa iskelet görünür.',
    onayla: 'Onay adımındaki "Evet, onaylayın" düğmesi çağırır.',
    reddet: 'Reddedin düğmesi çağırır.',
    onaySuruyor: 'Onay gönderilirken doğrudur.',
    retSuruyor: 'Ret gönderilirken doğrudur.',
    uyari: 'İncelemedeki sorun, örneğin taslağın değiştiği.',
    ornek: 'Taslak örnek asistandan geliyorsa "Örnek veri" etiketi görünür.',
    uretim: 'Taslağı kim üretti. Varsayılan kural. UretimEtiketi ile yazılır.',
    veriZamani: 'Taslağın oluşturulma zamanı. Üretim etiketinin yanında yazılır.',
    kaynakBaglantisi: 'Kaynak bağlantısını çizen işlev.',
    seviye: 'Başlık seviyesi, 2 ya da 3.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
    aiDugmesi:
      'Yanlışsa parça AI düğmesini çizmez. Özellik aynı alana kendi düğmesini koyduysa kullanılır. Varsayılan doğru.',
  },
  telefon:
    'Önce ve sonra sütunları alt alta durur. Çekmece alttan açılır. Düğmeler tam genişliktedir.',
  masaustu: 'Önce ve sonra sütunları yan yana durur. Çekmece sağdan açılır.',
  erisilebilirlik: [
    'Parça article öğesidir. Adını başlığından alır.',
    'Değişen değer mark öğesidir. Yanında görünür "Değişti" sözü durur.',
    'Onay iki adımdır. Onay adımı para ya da kural etkisini yazıyla söyler.',
    'Yüklenirken meşgul durum bölgesi ve görünür yazı vardır.',
    'Adım değişince içerik Gecis parçasıyla girer. Az hareket tercihinde hemen değişir.',
    'Renkli kenar çizgisi ve kutu içinde kutu kullanılmaz.',
    'Kayıt varsa AI düğmesi üst alanın ilk satırının sağındadır.',
  ],
  ai: {
    anlam: 'Asistan taslağının önce ve sonra hâlini insan onayı için gösteren inceleme.',
    eylemler: ['acikla', 'sor', 'rapor'],
    uretilebilir: true,
    veriSemasi: {
      type: 'object',
      additionalProperties: false,
      properties: {
        taslak: {
          type: 'object',
          description: 'Sunucunun Taslak şeması. Tutarlar ve farklar sunucudan gelir.',
          required: ['tur', 'surum', 'durum', 'baslik', 'once', 'sonra', 'farklar'],
        },
        ornek: {
          type: 'boolean',
        },
      },
      required: ['taslak'],
    },
    akis: true,
    dugme: 'alan',
  },
};
