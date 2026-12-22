import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'geri-bildirim',
  ad: 'GeriBildirim',
  amac: 'Bir cevap için "Faydalı" ve "Faydalı değil" geri bildirimini alır. İsteğe bağlı kısa neden alır.',
  ozellikler: {
    metinler: 'Düğme, etiket ve durum cümleleri. Ekran kendi çeviri dosyasından verir.',
    gonder: 'Geri bildirimi gönderir. Parça sonucu beklemez.',
    enCokHarf: 'Kısa nedenin en çok harf sayısı. Varsayılan 280.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Düğmeler yan yana durur. Neden alanı ve düğmesi sığmazsa alt alta geçer.',
  masaustu: 'Aynı görünüm kullanılır.',
  erisilebilirlik: [
    'Düğmeler AiEylemCubugu "satir" görünümünü kalıtır. Dokunma alanı en az token kadardır.',
    'Seçili düğme aria-pressed="true" taşır.',
    'Neden alanının görünür bir etiketi vardır.',
    'Sonuç role="status" satırında sessizce okunur. Ekran hiçbir zaman beklemez.',
  ],
  ai: {
    anlam: 'Asistan cevabının kalite geri bildirimi.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
