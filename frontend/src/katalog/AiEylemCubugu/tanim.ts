import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'ai-eylem-cubugu',
  ad: 'AiEylemCubugu',
  amac: 'Bir kayıt için yapay zekâ eylemlerini sunar. AI düğmesinin açtığı üçlü çubuk açıklama, soru ve rapordur.',
  ozellikler: {
    eylemler: 'İzin verilen eylemler.',
    yasakEylemler:
      'İzin verilmeyen eylemler ve nedenleri. Kapalı düğme olarak görünür. Neden telefonda yazı, masaüstünde ipucudur.',
    uclu: 'Doğruysa üç eylem her zaman yan yana görünür. Kayıt açıklamayı ya da soruyu sunmuyorsa o düğme kapalıdır ve nedenini söyler. Rapor yasaklanmadıkça açıktır.',
    konu: 'Kaydın yalın adı.',
    sec: 'Bir eylem seçilince çağrılır.',
    bicim:
      '"yuzen" masaüstü hap çubuğu, "sayfa" telefonda yan yana üç düğme, "liste" alt alta satırlar, "satir" içerikle akan düğme sırası.',
    hareket: 'Yüzen çubuğun hareketi: giriyor, yerinde ya da cikiyor.',
    yon: 'Yüzen çubuk düğmenin altındaysa "alt", üstündeyse "ust". Açılış bu yönden gelir.',
    etiket: 'Grubun erişilebilir adı.',
    parca: 'Kalıtan parçanın katalog kimliği. Örneğin "ai-eylemleri".',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon:
    'Alttan açılan sayfada üç eşit düğme yan yana durur. Simge yazının üstündedir. Düğmeler en az 48 CSS pikseldir.',
  masaustu:
    'AI düğmesinin yanında yüzen koyu hap çubuk. Hap ve içindeki düğmeler eş merkezlidir. "satir" biçimi içerikte bağlantı düğmeleri sırasıdır.',
  erisilebilirlik: [
    'Her eylem gerçek bir düğmedir. Tab, Enter ve Space çalışır.',
    'Araç çubuğunda ok tuşları, Home ve End odağı düğmeler arasında taşır.',
    'Yüzen çubukta Tab çubuktan çıkar. Çubuk kapanır ve odak AI düğmesinden sonra devam eder.',
    'Escape vazgeçer ve odağı AI düğmesine geri verir.',
    'Ekran okuyucu her düğmede kaydın adını da okur.',
    'Kapalı eylem odak alır ama bir şey yapmaz. Ekran okuyucu nedeni düğmenin adıyla okur.',
  ],
  ai: {
    anlam: 'Bir kaydın yapay zekâ eylemlerinin ana çubuğu.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
