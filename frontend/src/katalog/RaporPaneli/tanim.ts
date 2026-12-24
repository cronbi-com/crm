import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'rapor-paneli',
  ad: 'RaporPaneli',
  amac: 'Bir kaydın raporunu gösterir: özet cümlesi, grafik, aynı verinin tablosu, neden ve sonuç çiftleri, kaynaklar.',
  ozellikler: {
    acik: 'Panel açıksa doğrudur.',
    kapat: 'Paneli kapatır.',
    konu: 'Raporu istenen kaydın yalın adı. Panelin başlığı olur.',
    durum: 'yukleniyor, hata, yok ya da hazir. "yok" bu kayıt için rapor olmadığını söyler.',
    rapor:
      'Sunucunun raporu: başlık, özet cümlesi, grafik, tablo, neden ve sonuç çiftleri, kaynaklar, üretim ve veri zamanı.',
    ornekVeri: 'Doğruysa "Örnek veri" yazar.',
    tekrarDene: 'Hata durumunda "Tekrar deneyin" düğmesi çizer.',
    kaynakSecildi: 'Kaynak bağlantısını uygulama içinde açar.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon:
    'Ekranın tamamını kaplayan alt sayfadır. Sekmeler önce grafiği gösterir. Tablo telefonda satır listesidir.',
  masaustu:
    'Sağdan açılan 720 piksel genişliğinde çekmecedir. Sayfa yerinde kalır. Tablo kendi alanında yana kayar.',
  erisilebilirlik: [
    'Çekmece bir iletişim penceresidir. Escape tuşu paneli kapatır.',
    'Panel kapanınca odak paneli açan düğmeye döner.',
    'Yüklenirken iskelet parıltısının üstünde görünür bir yazı vardır. Alan aria-busy taşır.',
    'Grafiğin özeti ekran okuyucuya okunur. Tablo sekmesi aynı veriyi yazıyla verir.',
    'Neden ve sonuç çiftleri numaralı listedir. Her çiftte neden ve sonuç ayrı satırdır.',
    'İçerik gelince hemen değişir ve kısa bir girişle görünür. Az hareket tercihinde giriş yoktur.',
  ],
  ai: {
    anlam: 'Bir kaydın grafik, tablo ve neden ile sonuç raporu.',
    eylemler: ['sor'],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
