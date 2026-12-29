/**
 * TanStack Query anahtarları.
 *
 * Her uç noktanın anahtarı burada bir kez tanımlanır. Ekranlar anahtarı elle yazmaz.
 * Oturum anahtarı `['oturum']` oturum bağlantı noktasındadır.
 */
export const sorguAnahtari = {
  ozet: () => ['ozet'] as const,
  hakedisAylari: () => ['hakedis', 'aylar'] as const,
  hakedisAyi: (ay: string, ortak?: string) => ['hakedis', 'ay', ay, ortak ?? null] as const,
  hakedisAciklamasi: (id: string) => ['hakedis', 'aciklama', id] as const,
  aciklama: (nesne: string, kimlik: string, ortak?: string | null) =>
    ['aciklama', nesne, kimlik, ortak ?? null] as const,
  rapor: (nesne: string, kimlik: string, ortak?: string | null) =>
    ['rapor', nesne, kimlik, ortak ?? null] as const,
  kadroluPrimleri: (ay?: string) => ['hakedis', 'prim', ay ?? null] as const,
  oduller: () => ['hakedis', 'oduller'] as const,
  ag: () => ['ag'] as const,
  agOrtagi: (ortakKodu: string) => ['ag', ortakKodu] as const,
  musteriler: (durum?: string) => ['musteriler', durum ?? null] as const,
  musteri: (kod: string) => ['musteriler', 'kayit', kod] as const,
  musteriOdemeleri: (kod: string) => ['musteriler', kod, 'odemeler'] as const,
  musteriKurumu: (kod: string) => ['musteriler', kod, 'kurum'] as const,
  baglantilar: () => ['baglantilar'] as const,
  odemeler: () => ['odemeler'] as const,
  belgeler: () => ['belgeler'] as const,
  hesabim: () => ['hesabim'] as const,
  profil: () => ['profil'] as const,
  yardimKisileri: () => ['yardim', 'kisiler'] as const,
  kararlar: () => ['yonetim', 'kararlar'] as const,
  ayKapanisi: (ay: string) => ['yonetim', 'ay-kapanisi', ay] as const,
  odemeTalepleri: (ay?: string) => ['yonetim', 'odemeler', ay ?? null] as const,
  ortaklar: (tur?: string, durum?: string) => ['ortaklar', tur ?? null, durum ?? null] as const,
  ortak: (kod: string) => ['ortaklar', kod] as const,
  ortakOdemeleri: (kod: string) => ['ortaklar', kod, 'odemeler'] as const,
  turler: () => ['turler'] as const,
  tur: (tur: string) => ['turler', tur] as const,
  kuralSeti: (tur: string, surum: number) => ['turler', tur, 'kurallar', surum] as const,
  kuralBloklari: () => ['kural-bloklari'] as const,
  senaryolar: () => ['senaryolar'] as const,
  senaryo: (no: string) => ['senaryolar', no] as const,
  karlilik: () => ['karlilik'] as const,
  vergiProfilleri: () => ['vergi', 'profiller'] as const,
  /** Süren işler. Liste role göre değişir. Bu yüzden rol anahtardadır. */
  asistanIsleri: (rol?: string | null) => ['asistan', 'isler', rol ?? null] as const,
  asistanOnerileri: (adres?: string) => ['asistan', 'oneriler', adres ?? null] as const,
  /** Süzgeç kutusunun örnek cümleleri. Ekrana göre değişir. */
  suzgecOnerileri: (ekran: string) => ['suzgec', 'oneriler', ekran] as const,
  ortakTuruSemasi: (tur: string) => ['sema', 'ortak-turu', tur] as const,
  kuralBloguSemasi: (tur: string) => ['sema', 'kural-blogu', tur] as const,
  /** Asistan taslağı. Sürüm yanıtın içindedir. */
  taslak: (kimlik: string) => ['taslaklar', kimlik] as const,
  /** CRM anahtarlarının hepsi 'crm' ile başlar. Yazma sonrası bu önek yenilenir. */
  crm: () => ['crm'] as const,
  crmAdaylar: (durum?: string) => ['crm', 'adaylar', durum ?? null] as const,
  crmAday: (kod: string) => ['crm', 'aday', kod] as const,
  /** `crm` ile başlamaz: kayıt değişince sıradaki aday yeniden aranmaz. */
  crmKayitKomsulari: (tur: string, kod: string, sorgu: object) =>
    ['crm-kayit-komsulari', tur, kod, sorgu] as const,
  /** Dosya aktarımları. Kayıt listeleri yenilenince yeniden okunmaz. */
  crmAktarimIsleri: (liste: string) => ['crm-aktarim-isleri', liste] as const,
  crmAktarimIsi: (kod: string) => ['crm-aktarim-isi', kod] as const,
  crmAdayRandevusu: (kod: string) => ['crm', 'aday', kod, 'randevu'] as const,
  crmBosSaatler: (kod: string, tarih: string) =>
    ['crm', 'aday', kod, 'bos-saatler', tarih] as const,
  crmFirsatlar: () => ['crm', 'firsatlar'] as const,
  crmFirsat: (kod: string) => ['crm', 'firsat', kod] as const,
  crmKisiler: () => ['crm', 'kisiler'] as const,
  crmKisi: (kod: string) => ['crm', 'kisi', kod] as const,
  crmKurumlar: () => ['crm', 'kurumlar'] as const,
  crmKurum: (kod: string) => ['crm', 'kurum', kod] as const,
  crmKurumMusterileri: (kod: string) => ['crm', 'kurum', kod, 'musteriler'] as const,
  crmGorevler: (durum?: string) => ['crm', 'gorevler', durum ?? null] as const,
  crmHuni: () => ['crm', 'huni'] as const,
  crmPivot: (satir: string) => ['crm', 'pivot', satir] as const,
  crmTakvim: (ay?: string, tur?: string, kapsam?: string, olay?: string) =>
    ['crm', 'takvim', ay ?? null, tur ?? null, kapsam ?? null, olay ?? null] as const,
  crmGruplar: (liste: string) => ['crm', 'gruplar', liste] as const,
  crmAdayHunisi: () => ['crm', 'aday-hunisi'] as const,
  crmSayim: (liste: string) => ['crm', 'sayim', liste] as const,
  crmZamanCizelgesi: (hafta?: string, tur?: string) =>
    ['crm', 'zaman-cizelgesi', hafta ?? null, tur ?? null] as const,
  crmIsCizelgesi: (liste: string, hafta?: string) =>
    ['crm', 'is-cizelgesi', liste, hafta ?? null] as const,
  crmTalepHunisi: () => ['crm', 'destek', 'huni'] as const,
  crmListeHunisi: (liste: string) => ['crm', 'liste-hunisi', liste] as const,
  crmSema: (form: string) => ['crm', 'sema', form] as const,
  crmSorumlular: () => ['crm', 'sorumlular'] as const,
  crmMukerrerler: () => ['crm', 'mukerrerler'] as const,
  /** CRM önekini taşımaz. Birleştirmeden sonra silinen kayıt yeniden istenmez. */
  crmKarsilastirma: (tur: string, bir: string, iki: string) =>
    ['crm-karsilastirma', tur, bir, iki] as const,
  /** CRM önekini taşımaz. Birleşen kayıt yeniden istenmez. */
  crmBenzerKarsilastirma: (istek: object) => ['crm-benzer-karsilastirma', istek] as const,
  crmRapor: (suzgec: object = {}) => ['crm', 'rapor', suzgec] as const,
  crmRaporTemsilcileri: (suzgec: object = {}) => ['crm', 'rapor', 'temsilciler', suzgec] as const,
  crmRaporTemsilciKayitlari: (suzgec: object) => ['crm', 'rapor', 'kayitlar', suzgec] as const,
  crmTeklifler: (firsat: string) => ['crm', 'teklifler', firsat] as const,
  /** Yeni teklife başlangıç olabilecek teklifler. Boş arama en yeni teklifleri getirir. */
  crmTeklifBaslangiclari: (ara: string) => ['crm', 'teklif-baslangiclari', ara] as const,
  crmTeklif: (kod: string) => ['crm', 'teklif', kod] as const,
  /** Teklif hesabı. Anahtar formun değerlerini taşır. Böylece eski hesap yeni değeri ezmez. */
  crmTeklifOnizleme: (firsat: string, alanlar: string) =>
    ['crm', 'teklif-onizleme', firsat, alanlar] as const,
  crmEpostaSecenekleri: () => ['crm', 'eposta-secenekleri'] as const,
  /** E-posta önizlemesi. Anahtar isteğin kendisini taşır. Böylece eski önizleme yenisini ezmez. */
  crmEpostaOnizleme: (istek: string) => ['crm', 'eposta-onizleme', istek] as const,
  crmEpostaTaslagi: (hedef: string) => ['crm', 'eposta-taslagi', hedef] as const,
  crmEpostaAyarlari: () => ['crm', 'eposta-ayarlari'] as const,
  crmArama: (q: string, tur?: string) => ['crm', 'arama', q, ...(tur ? [tur] : [])] as const,
  crmSonBakilanlar: () => ['crm', 'son-bakilanlar'] as const,
  crmEkler: (tur: string, kod: string) => ['crm', 'ekler', tur, kod] as const,
  /** `crm` ile başlamaz: fotoğraf değişmez, kayıt yenilenince yeniden inmez. */
  crmKartFotografi: (kod: string) => ['crm-kart-fotografi', kod] as const,
  crmOzelAlanlar: () => ['crm', 'ozel-alanlar'] as const,
  crmUrunler: () => ['crm', 'urunler'] as const,
  /** Oturumsuz açılan teklif. CRM önekini taşımaz, çünkü oturumdaki yazma işlemleriyle yenilenmez. */
  acikTeklif: (belirtec: string) => ['acik-teklif', belirtec] as const,
  crmBildirimler: () => ['crm', 'bildirimler'] as const,
  crmBildirimTercihleri: () => ['crm', 'bildirim-tercihleri'] as const,
  /** Projenin otomatik kuralları. */
  crmOtomatikKurallar: () => ['crm', 'otomatik-kurallar'] as const,
  /** Menüdeki okunmamış bildirim sayısı. CRM yazmaları bu anahtarı da yeniler. */
  crmBildirimSayisi: () => ['crm', 'bildirim-sayisi'] as const,
  /** Kullanıcının telefon alt menüsü. */
  crmMenuTercihi: () => ['crm-menu-tercihi'] as const,
  /** Kullanıcının CRM izinleri. Oturum değişince yeniden okunur. */
  crmIzinler: () => ['crm', 'izinler'] as const,
  crmKullanicilar: () => ['crm', 'kullanicilar'] as const,
  crmAbonelik: () => ['crm', 'abonelik'] as const,
  crmTalepler: (suzgec: string) => ['crm', 'destek', 'talepler', suzgec] as const,
  crmTalep: (kod: string) => ['crm', 'destek', 'talep', kod] as const,
  crmHazirYanitlar: () => ['crm', 'destek', 'hazir-yanitlar'] as const,
  crmDestekRaporu: () => ['crm', 'destek', 'rapor'] as const,
  crmSilinenler: (tur: string | null, sayfa: number) => ['crm', 'silinenler', tur, sayfa] as const,
  crmSilmeOnizleme: (tur: string, kod: string) => ['crm', 'silme-onizleme', tur, kod] as const,
  crmDenetimKaydi: (suzgec: object) => ['crm', 'denetim-kaydi', suzgec] as const,
  /** Kullanıcının e-posta ve takvim bağlantıları. */
  crmBaglantilar: () => ['crm', 'baglantilar'] as const,
  /** Şirket posta kutusu: kullanıcının kendi kutusu ve projenin ortak kutusu. */
  crmPostaKutulari: () => ['crm', 'posta-kutulari'] as const,
  crmRehber: (tur: string) => ['crm', 'rehber', tur] as const,
  crmAnlikBildirim: () => ['crm', 'anlik-bildirim'] as const,
  crmAnlikBuCihaz: () => ['crm', 'anlik-bu-cihaz'] as const,
  crmTelefonTakvimi: () => ['crm', 'telefon-takvimi'] as const,
  /** Yapay zekâ ayar ekranının bütün anahtarları bu önekle başlar. Yazma sonrası bu önek yenilenir. */
  yapayZeka: () => ['yapay-zeka'] as const,
  /** Ayar ekranının verisi. Menü de aynı anahtarı kullanır: 403 gelirse menü öğesi görünmez. */
  yapayZekaAyarlari: () => ['yapay-zeka', 'ayarlar'] as const,
  yapayZekaKullanimi: (gunSayisi: number) => ['yapay-zeka', 'kullanim', gunSayisi] as const,
  yapayZekaGecisleri: (sayfa: number) => ['yapay-zeka', 'gecisler', sayfa] as const,
};
