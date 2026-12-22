import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'kayit-arama',
  ad: 'KayitArama',
  amac: 'Yazarken kullanıcının görebildiği gerçek kayıtları önerir. Enter kaydı açar.',
  ozellikler: {
    sonuclar: 'Sunucunun bulduğu kayıtlar: tür, kimlik, başlık, açıklama ve adres.',
    acik: 'Liste açık mı?',
    acikDegisti: 'Liste açılınca ya da kapanınca çağrılır.',
    sec: 'Bir kayıt seçilince çağrılır. Ekran kaydı açar.',
    turAdi: 'Türün ekranda görünen adı.',
    children: 'Arama alanını çizer. Alanın onKeyDown işleyicisi "tusBasildi" olur.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Liste alanın altında tam genişlikte açılır. Satırlar dokunma alanı kadar yüksektir.',
  masaustu: 'Aynı görünüm kullanılır. Liste alanın genişliğini alır.',
  erisilebilirlik: [
    'Ana parça Ant Design X Suggestion parçasıdır. Özellikler Suggestion parçasını doğrudan almaz.',
    'Aşağı ve yukarı ok kayıt değiştirir. Enter etkin kaydı açar. Escape listeyi kapatır.',
    'Tab alandan çıkar ve listeyi kapatır.',
    'Her satırda kaydın türü yazıyla da görünür. İkon süstür.',
  ],
  ai: {
    anlam: 'Kullanıcının görebildiği kayıtları arayan alan.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
