/**
 * Destek talepleri: satış öncesi soru ve satış sonrası teknik destek.
 *
 * Örnek API sunucu gibi davranır. Gerçek sunucu aynı kuralları Frappe Helpdesk kayıtlarıyla uygular:
 * - Sahip, operasyon ve müşteri desteği bütün talepleri görür ve değiştirir. Muhasebe görür ama değiştiremez.
 * - Ortak ve ağ lideri üç tür talebi görür: kendisine atanan, kendi kaydına bağlı olan ve kendi
 *   kişisinin ya da adayının e-postasıyla açılan. Görülemeyen talep 404 döner.
 * - Sırayı, kimin beklediğini, çözüm süresini ve izin verilen durum geçişini burası belirler.
 * - Yanıt müşteriye e-postayla gider. Örnek sunucu e-postayı gerçekten göndermez ve bunu akışa yazar.
 * - Metin düz yazıdır. HTML etiketi temizlenir.
 * - Talepler, hazır yanıtlar ve çözüm süreleri projeye özeldir. Proje oturumdan gelir.
 *   Başka projenin talebi ve hazır yanıtı bilinmeyen kod gibi 404 alır.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { haftaGunluTarih } from './bicim';
import {
  bagiOku,
  bildirimEkle,
  bildirimYaz,
  crmDeposu,
  denetimYaz,
  formAlanlari,
  hareketEkle,
  izinler,
  izinliBaglam,
  kayitBul,
  kullaniciKimligi,
  kurumBul,
  SALT_OKUR,
  secenekler,
  sonrakiKod,
  sonrakiSurum,
  SURUM_ESKI,
  suz,
  talepBulucuyuKaydet,
  talepErisiminiKaydet,
  yazanBaglami,
} from './crm';
import {
  SIMDI,
  type HazirYanitKaydi,
  type TalepKaydi,
  type TalepMesajiKaydi,
} from './crmDestekVeri';
import { fark, formFarklari } from './crmDenetimDegerleri';
import { HAZIR_DEGIL, hazirMi } from './crmEposta';
import {
  formSemasi,
  semaylaDogrula,
  TALEP_DURUM_ADLARI,
  TALEP_KATEGORILERI,
  TALEP_ONCELIKLERI,
  TALEP_TURLERI,
} from './crmSema';
import type { DenetimDegisikligi } from './crmYonetimVeri';
import type { Sema } from './tipler';
import {
  API,
  baglamAl,
  bosYanit,
  gorebilir,
  hata,
  HATALAR,
  yanit,
  type Baglam,
  type OrnekYanit,
} from './yardimci';
import { gonderimSonucu } from './crmEpostaGonderimleri';
import { aramaOku, satirUyar, sayfala, sayfaOku } from './crmSayfalama';

type Durum = Sema<'CrmTalepDurumu'>;
type Oncelik = Sema<'CrmTalepOnceligi'>;
type KayitTuru = Sema<'CrmKayitTuru'>;

const SIMDI_MS = Date.parse(SIMDI);
const DAKIKA = 60_000;
const UC_SAAT = 3 * 60 * DAKIKA;
const METIN_EN_UZUN = 5000;
/** Önceliğe göre çözüm süresi, dakika. Süreler projeye özeldir. Süre talebin açıldığı andan sayılır. */
const cozumDakikasi = (oncelik: Oncelik) => crmDeposu().cozumSureleri[oncelik];
/** İzin verilen durum geçişleri. "Yanıtlandı" durumu yalnız yanıtla oluşur. */
const GECISLER: Record<Durum, readonly Durum[]> = {
  acik: ['beklemede', 'cozuldu'],
  yanitlandi: ['beklemede', 'cozuldu'],
  beklemede: ['acik', 'cozuldu'],
  cozuldu: ['kapali', 'acik'],
  kapali: ['acik'],
};
const adBul = (liste: readonly { kod: string; ad: string }[], kod: string) =>
  liste.find((s) => s.kod === kod)?.ad ?? kod;
const kucuk = (metin: string | null | undefined) => (metin ?? '').toLocaleLowerCase('tr');
const acikMi = (t: TalepKaydi) => t.durum !== 'cozuldu' && t.durum !== 'kapali';

/** Zamanı Türkiye saatiyle yazar: `2026-11-18T10:00:00+03:00`. */
function zamanYaz(ms: number): string {
  return `${new Date(ms + UC_SAAT).toISOString().slice(0, 19)}+03:00`;
}

/** Yeni satırın zamanı. Örnek sunucuda saat ilerlemez. Her yeni satır bir dakika sonraya yazılır. */
function yeniZaman(): string {
  const sonrakiler = crmDeposu().talepMesajlari.filter((m) => Date.parse(m.zaman) > SIMDI_MS);
  return zamanYaz(SIMDI_MS + (sonrakiler.length + 1) * DAKIKA);
}

/** Saatten sonra gelen bulunma eki. Örnek: 14:00’te, 16:30’da. Ek, son okunan sayıya uyar. */
function saatEki(saat: number, dakika: number): string {
  const sayi = dakika === 0 ? saat : dakika;
  const birler: Record<number, string> = {
    1: 'de',
    2: 'de',
    3: 'te',
    4: 'te',
    5: 'te',
    6: 'da',
    7: 'de',
    8: 'de',
    9: 'da',
  };
  const onlar: Record<number, string> = {
    0: 'da',
    10: 'da',
    20: 'de',
    30: 'da',
    40: 'ta',
    50: 'de',
  };
  return birler[sayi % 10] ?? onlar[sayi] ?? 'da';
}

/** Saati ekiyle yazar. Örnek: 16:30’da. */
function ekliSaat(ms: number): string {
  const yerel = new Date(ms + UC_SAAT);
  const saat = yerel.getUTCHours();
  const dakika = yerel.getUTCMinutes();
  return `${String(saat).padStart(2, '0')}:${String(dakika).padStart(2, '0')}’${saatEki(saat, dakika)}`;
}

/** Çözüm süresinin bittiği an, milisaniye. Çözülen ve kapanan talepte `null` döner. */
export function cozumBitisi(t: TalepKaydi): number | null {
  if (!acikMi(t)) return null;
  return Date.parse(t.acilis_zamani) + cozumDakikasi(t.oncelik) * DAKIKA;
}

function sla(
  t: TalepKaydi,
): Pick<Sema<'CrmTalep'>, 'sla_durumu' | 'sla_cumlesi' | 'cozum_bitis_zamani'> {
  const bitis = cozumBitisi(t);
  if (bitis === null) {
    return {
      sla_durumu: 'yok',
      sla_cumlesi: t.durum === 'cozuldu' ? 'Bu talep çözüldü.' : 'Bu talep kapandı.',
      cozum_bitis_zamani: null,
    };
  }
  const cozum_bitis_zamani = zamanYaz(bitis);
  const sure = cozumDakikasi(t.oncelik) * DAKIKA;
  const kalan = bitis - SIMDI_MS;
  if (kalan < 0) {
    return { sla_durumu: 'gecti', sla_cumlesi: 'Çözüm süresi geçti.', cozum_bitis_zamani };
  }
  return {
    sla_durumu: kalan < sure * 0.2 || kalan < 120 * DAKIKA ? 'yaklasiyor' : 'zamaninda',
    sla_cumlesi: `Çözüm süresi ${haftaGunluTarih(cozum_bitis_zamani.slice(0, 10))} günü saat ${ekliSaat(bitis)} doluyor.`,
    cozum_bitis_zamani,
  };
}

/**
 * Talep takviminin olayları. Açık talep, çözüm süresinin bittiği günde durur.
 * Takvim ucu bu işlevi kullanır. Kullanıcının göremediği talep listede olmaz.
 */
export function talepTakvimOlaylari(
  b: Baglam,
  ay: string,
): { tarih: string; olay: Sema<'CrmTakvimOlayi'> }[] {
  return crmDeposu().talepler.flatMap((t) => {
    const bitis = cozumBitisi(t);
    if (bitis === null || !gorunur(b, t)) return [];
    const tarih = zamanYaz(bitis).slice(0, 10);
    if (!tarih.startsWith(ay)) return [];
    const olay: Sema<'CrmTakvimOlayi'> = {
      kimlik: t.kod,
      tur: 'talep-bitis',
      baslik: `Çözüm süresi saat ${ekliSaat(bitis)} ${bitis < SIMDI_MS ? 'doldu' : 'doluyor'}.`,
      kayit_turu: 'talep',
      kayit_kodu: t.kod,
      kayit_adi: t.konu,
    };
    return [{ tarih, olay }];
  });
}

/** Kullanıcının kodu: ortağın kodu ya da `personel:` önekiyle e-posta. Atama bu kodu kullanır. */
function kullaniciKodu(k: { ortak_kodu: string | null; eposta: string }): string {
  return k.ortak_kodu ?? `personel:${k.eposta}`;
}

function sorumluAdi(kod: string | null): string | null {
  if (kod === null) return null;
  return crmDeposu().kullanicilar.find((k) => kullaniciKodu(k) === kod)?.ad ?? null;
}

/** Talebin atanabileceği kişiler. Muhasebe ve kapalı hesap listede olmaz. */
function atanabilenler(): Sema<'CrmSecenek'>[] {
  return crmDeposu()
    .kullanicilar.filter(
      (k) =>
        // Kullanıcı listesi projeye özeldir. Başka projenin kullanıcısı atanamaz.
        k.durum === 'etkin' && k.rol !== 'muhasebe',
    )
    .map((k) => ({ kod: kullaniciKodu(k), ad: k.ad }))
    .sort((x, y) => x.ad.localeCompare(y.ad, 'tr'));
}

const atayabilir = (b: Baglam) => ['sahip', 'operasyon', 'destek', 'ag-lideri'].includes(b.rol);

/** Talebin bağlı olduğu kayıtlar. */
function baglar(t: TalepKaydi): [KayitTuru, string][] {
  const liste: [KayitTuru, string | null][] = [
    ['kisi', t.kisi_kodu],
    ['kurum', t.kurum_kodu],
    ['firsat', t.firsat_kodu],
    ['aday', t.aday_kodu],
  ];
  return liste.filter((bag): bag is [KayitTuru, string] => bag[1] !== null);
}

/** Bu e-posta kullanıcının kendi kişisine ya da adayına mı ait? */
function epostaSahibiMi(sahip: string, eposta: string | null): boolean {
  if (!eposta) return false;
  const depo = crmDeposu();
  const aranan = kucuk(eposta);
  return [...depo.kisiler, ...depo.adaylar].some(
    (k) => k.sahip_kodu === sahip && kucuk(k.eposta) === aranan,
  );
}

/** Kullanıcının görebildiği talepler. Görünüm uçları bu listeyi sayar. */
/** Kullanıcının gördüğü bütün taleplerin liste satırları. */
export function talepSatirlari(b: Baglam): Sema<'CrmTalep'>[] {
  return gorunenTalepler(b).map(talepSatiri).sort(sirala);
}

export function gorunenTalepler(b: Baglam): TalepKaydi[] {
  return crmDeposu().talepler.filter((t) => gorunur(b, t));
}

function gorunur(b: Baglam, t: TalepKaydi): boolean {
  if (b.personel) return true;
  const ben = b.ortakKodu;
  if (!ben) return false;
  if (t.sorumlu_kodu === ben) return true;
  if (baglar(t).some(([tur, kod]) => kayitBul(tur, kod)?.sahip === ben)) return true;
  return epostaSahibiMi(ben, t.musteri_eposta);
}

function mesajlar(kod: string): TalepMesajiKaydi[] {
  return crmDeposu()
    .talepMesajlari.filter((m) => m.talep_kodu === kod)
    .sort((x, y) => x.zaman.localeCompare(y.zaman) || x.kod.localeCompare(y.kod));
}

function bekleyen(t: TalepKaydi, akis: readonly TalepMesajiKaydi[]): Sema<'CrmTalep'>['bekleyen'] {
  if (!acikMi(t)) return 'yok';
  if (t.durum !== 'acik') return 'musteri';
  // Açık talepte son yazışma bizim yanıtımızsa sıra müşteridedir.
  const son = akis.filter((m) => m.tur === 'musteri' || m.tur === 'yanit').at(-1);
  return son?.tur === 'yanit' ? 'musteri' : 'biz';
}

function talepSatiri(t: TalepKaydi): Sema<'CrmTalep'> {
  const akis = mesajlar(t.kod);
  // Çözüm anı sözleşmede yoktur. Yalnız rapor hesabında kullanılır.
  const alanlar: Omit<TalepKaydi, 'cozum_zamani'> & { cozum_zamani?: string | null } = { ...t };
  delete alanlar.cozum_zamani;
  return {
    ...alanlar,
    durum_adi: TALEP_DURUM_ADLARI[t.durum],
    oncelik_adi: adBul(TALEP_ONCELIKLERI, t.oncelik),
    kategori_adi: adBul(TALEP_KATEGORILERI, t.kategori),
    kurum_adi: kurumBul(t.kurum_kodu)?.ad ?? null,
    sorumlu_adi: sorumluAdi(t.sorumlu_kodu),
    son_hareket_zamani: akis.at(-1)?.zaman ?? t.acilis_zamani,
    bekleyen: bekleyen(t, akis),
    ...sla(t),
    acik: acikMi(t),
  };
}

/** Talebin bağları. Kullanıcının göremediği kaydın adı boştur. */
function gorunenBaglar(b: Baglam, t: TalepKaydi) {
  const s = secenekler(b);
  const ad = (liste: readonly { kod: string; ad: string }[], kod: string | null) =>
    liste.find((x) => x.kod === kod)?.ad ?? null;
  return {
    kisi_kodu: ad(s.kisiler, t.kisi_kodu),
    kurum_kodu: ad(s.kurumlar, t.kurum_kodu),
    firsat_kodu: ad(s.firsatlar, t.firsat_kodu),
    aday_kodu: ad(s.adaylar, t.aday_kodu),
  };
}

/** `destek-talep-duzenle` formunun ilk değerleri. Değeri olmayan alanın anahtarı yoktur. */
function talepFormDegerleri(b: Baglam, t: TalepKaydi): Record<string, string> {
  const degerler: Record<string, string> = { kategori: t.kategori, oncelik: t.oncelik };
  const tur = TALEP_TURLERI.find((x) => x.ad === t.tur_adi);
  if (tur) degerler.tur = tur.kod;
  const adlar = gorunenBaglar(b, t);
  for (const { alan } of BAGLAR) {
    const kod = t[alan];
    if (kod && adlar[alan] !== null) degerler[alan] = kod;
  }
  return degerler;
}

const BAGLAR = [
  { alan: 'firsat_kodu', olay: 'fırsatı' },
  { alan: 'aday_kodu', olay: 'adayı' },
  { alan: 'kurum_kodu', olay: 'kurumu' },
  { alan: 'kisi_kodu', olay: 'kişiyi' },
] as const;

/** Bağlı kaydın adı. Denetim satırında kod değil ad yazar. */
function bagliKaydinAdi(alan: (typeof BAGLAR)[number]['alan'], kod: string | null) {
  const { firsatlar, adaylar, kurumlar, kisiler } = crmDeposu();
  const listeler = {
    firsat_kodu: firsatlar,
    aday_kodu: adaylar,
    kurum_kodu: kurumlar,
    kisi_kodu: kisiler,
  };
  return kod === null ? null : adBul(listeler[alan], kod);
}

/** Müşterinin yazdığı bilgi ve adresi değişmez. Aynı değer gelirse hata yoktur. */
function degismezAlan(t: TalepKaydi, gelen: Record<string, unknown>) {
  if ('konu' in gelen && gelen.konu !== t.konu) {
    return hata(
      409,
      'alan-degismez',
      'Konuyu ve mesajı müşteri yazdığı için bu bilgiler değişmez.',
    );
  }
  if ('musteri_eposta' in gelen && kodOku(gelen.musteri_eposta) !== t.musteri_eposta) {
    return hata(
      409,
      'alan-degismez',
      'Yazışma bu adresle eşlendiği için müşterinin e-posta adresi değişmez.',
    );
  }
  return null;
}

/**
 * Formdaki değerleri talebe yazar. Önce bütün kurallar denetlenir, sonra yazılır.
 * Hata varsa hata yanıtını, yoksa akışa yazılacak olayları döner.
 */
function formuTalebeYaz(b: Baglam, t: TalepKaydi, a: Record<string, unknown>, turGeldi: boolean) {
  const depo = crmDeposu();
  const adlar = gorunenBaglar(b, t);
  const degisen = BAGLAR.flatMap(({ alan, olay }) => {
    const yeni = bagiOku(a[alan], t[alan], adlar[alan]);
    return yeni === t[alan] ? [] : [{ alan, olay, yeni }];
  });
  const yeniBag = (alan: (typeof BAGLAR)[number]['alan']) => {
    const degisiklik = degisen.find((x) => x.alan === alan);
    return degisiklik ? degisiklik.yeni : t[alan];
  };
  for (const { alan, yeni } of degisen) {
    if (yeni !== null) continue;
    const kayitlar = alan === 'kisi_kodu' ? depo.kisiler : alan === 'aday_kodu' ? depo.adaylar : [];
    if (kayitlar.some((k) => k.eposta && k.eposta === t.musteri_eposta)) {
      const kime = alan === 'kisi_kodu' ? 'kişiye' : 'adaya';
      return hata(
        409,
        'bag-kaldirilamaz',
        `Bu müşterinin e-posta adresi kayıtlı bir ${kime} ait olduğu için alan boş kalamaz.`,
      );
    }
    const kisi = depo.kisiler.find((k) => k.kod === yeniBag('kisi_kodu'));
    if (alan === 'kurum_kodu' && kisi?.kurum_kodu) {
      return hata(409, 'bag-kaldirilamaz', 'Bağlı kişinin kurumu olduğu için bu alan boş kalamaz.');
    }
  }
  /** Akışa yazılacak cümle ve denetim satırındaki eski ve yeni değer. */
  const olaylar: { olay: string; farklar: DenetimDegisikligi[] }[] = [];
  const formu = formAlanlari(b, 'destek-talep-duzenle');
  if (a.kategori !== t.kategori) {
    const farklar = formFarklari(formu, { kategori: t.kategori }, { kategori: a.kategori });
    t.kategori = a.kategori as TalepKaydi['kategori'];
    olaylar.push({
      olay: `kategoriyi “${adBul(TALEP_KATEGORILERI, t.kategori)}” yaptı.`,
      farklar,
    });
  }
  for (const { alan, olay, yeni } of degisen) {
    const farklar = formFarklari(
      formu,
      { [alan]: bagliKaydinAdi(alan, t[alan]) },
      { [alan]: bagliKaydinAdi(alan, yeni) },
    );
    t[alan] = yeni;
    olaylar.push({ olay: `bağlı ${olay} ${yeni ? 'değiştirdi' : 'kaldırdı'}.`, farklar });
  }
  // `null` türü kaldırır. Anahtar hiç gelmezse talebin türü yerinde kalır.
  const turKodu = kodOku(a.tur);
  const turAdi = turKodu ? adBul(TALEP_TURLERI, turKodu) : null;
  if (turGeldi && turAdi !== t.tur_adi) {
    const farklar = formFarklari(formu, { tur: t.tur_adi }, { tur: turAdi });
    t.tur_adi = turAdi;
    olaylar.push({
      olay: `talebin türünü ${turAdi ? `“${turAdi}” yaptı` : 'kaldırdı'}.`,
      farklar,
    });
  }
  return olaylar;
}

function ayrinti(b: Baglam, t: TalepKaydi): Sema<'CrmTalepAyrintisi'> {
  const ben = kullaniciKimligi(b);
  const akis = mesajlar(t.kod);
  const yazabilir = izinler(b).kayit_yazabilir;
  // Yanıtın e-postasının gerçek sonucu. Örnek verinin eski yanıtlarında gönderim yoktur.
  const gonderimi = (mesaj: string) => {
    const g = crmDeposu().eposta.gonderimler.find((x) => x.mesaj === mesaj);
    return g ? gonderimSonucu(g) : null;
  };
  return {
    talep: talepSatiri(t),
    aciklama: akis.find((m) => m.tur === 'musteri')?.metin ?? '',
    form_degerleri: talepFormDegerleri(b, t),
    akis: akis.map((m) => ({
      kod: m.kod,
      tur: m.tur,
      yazan_adi: m.yazan_adi,
      siz: m.yazan !== null && m.yazan === ben,
      zaman: m.zaman,
      metin: m.metin,
      ekler: [...(m.ekler ?? [])],
      gonderim: gonderimi(m.kod),
    })),
    sonraki_durumlar: yazabilir ? [...GECISLER[t.durum]] : [],
    yanitlanabilir: yazabilir,
    ustlenilebilir: yazabilir && t.sorumlu_kodu === null && t.durum !== 'kapali',
    sorumlular: atayabilir(b) ? atanabilenler() : [],
  };
}

function mesajEkle(
  talepKodu: string,
  tur: TalepMesajiKaydi['tur'],
  yazan: [ad: string, kimlik: string | null],
  metin: string,
  ekler: string[] = [],
): string {
  const depo = crmDeposu();
  const kod = sonrakiKod(
    'MSJ',
    depo.talepMesajlari.map((m) => m.kod),
  );
  depo.talepMesajlari.push({
    kod,
    talep_kodu: talepKodu,
    tur,
    yazan_adi: yazan[0],
    yazan: yazan[1],
    zaman: yeniZaman(),
    metin,
    ekler,
  });
  return kod;
}

/** Müşterinin aranan telefonları. Kullanıcının göremediği kişinin ve adayın telefonu aranmaz. */
function telefonlari(b: Baglam, t: Sema<'CrmTalep'>) {
  const depo = crmDeposu();
  const eposta = kucuk(t.musteri_eposta);
  const bul = <K extends { kod: string; eposta: string | null; sahip_kodu: string }>(
    liste: readonly K[],
    kod: string | null,
  ) =>
    liste.find(
      (k) =>
        gorebilir(b, k.sahip_kodu) &&
        (kod ? k.kod === kod : eposta !== '' && kucuk(k.eposta) === eposta),
    );
  return {
    telefon: bul(depo.kisiler, t.kisi_kodu)?.telefon ?? null,
    iletisim_telefonu: bul(depo.adaylar, t.aday_kodu)?.telefon ?? null,
  };
}

/** Yanıtla giden dosyaların adları. Dosya bu talebin dosyası değilse istek reddedilir. */
function yanitEkleri(talepKodu: string, ham: unknown): string[] | ReturnType<typeof hata> {
  if (ham === undefined || ham === null) return [];
  if (!Array.isArray(ham) || ham.length > 5 || !ham.every((k) => typeof k === 'string')) {
    return hata(400, 'ek-gecersiz', 'Bir yanıta en çok 5 dosya ekleyebilirsiniz.');
  }
  const secilen = [...new Set(ham)].map((k) =>
    crmDeposu().ekler.find(
      (e) => e.kod === k && e.kayit_turu === 'talep' && e.kayit_kodu === talepKodu,
    ),
  );
  const bulunan = secilen.filter((e) => e !== undefined);
  if (bulunan.length !== secilen.length) {
    return hata(400, 'ek-bulunamadi', 'Seçtiğiniz dosya bulunamadı. Dosyayı yeniden ekleyin.');
  }
  if (bulunan.reduce((toplam, e) => toplam + e.icerik.byteLength, 0) > 15 * 1024 * 1024) {
    return hata(400, 'ek-buyuk', 'Dosyalar birlikte en çok 15 MB olabilir.');
  }
  return bulunan.map((e) => e.ad);
}

const oturumdaki = (b: Baglam): [string, string] => [b.oturum.kullanici.ad, kullaniciKimligi(b)];

/** HTML etiketlerini ve betikleri atar. Geriye düz yazı kalır. */
function duzMetin(ham: unknown): string {
  return typeof ham === 'string'
    ? ham
        .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/<[^>]*>/g, '')
        .replace(/[ \t]+/g, ' ')
        .trim()
    : '';
}

/** Bağlı kayıtların geçmişine yazar: talep açıldı ya da çözüldü. */
function gecmiseYaz(b: Baglam, t: TalepKaydi, ek: 'acildi' | 'cozuldu'): void {
  for (const [tur, kod] of baglar(t)) {
    const kayit = kayitBul(tur, kod);
    if (kayit) hareketEkle(b, tur, kod, kayit.sahip, { tur: 'destek', ek, ozet: t.konu });
  }
}

/**
 * Müşterinin e-postayla yazdığı yanıtı talebe ekler. Gerçek sunucuda bu işi gelen e-posta yapar.
 * Talep yeniden açılır, sıra bize geçer ve sorumluya bildirim gider.
 */
export function musteriMesajiEkle(talepKodu: string, metin: string): void {
  const t = crmDeposu().talepler.find((x) => x.kod === talepKodu);
  if (!t) return;
  mesajEkle(t.kod, 'musteri', [t.musteri_adi, null], duzMetin(metin));
  if (t.durum !== 'acik') {
    t.durum = 'acik';
    t.cozum_zamani = null;
    t.surum = sonrakiSurum(t.surum);
  }
  if (t.sorumlu_kodu) {
    // Müşterinin yanıtı kendi türünde bildirilir. Böylece ekran onu öteki talep olaylarından ayırır.
    bildirimYaz(t.sorumlu_kodu, {
      tur: 'musteri-yaniti',
      cumle: `Müşteri “${t.konu}” talebine yanıt yazdı.`,
      kayit_turu: 'talep',
      kayit_kodu: t.kod,
    });
  }
}

/** İstekteki talebi bulur. Kullanıcı talebi göremiyorsa 404 döner. */
function talepBul(b: Baglam, kod: unknown): TalepKaydi | OrnekYanit {
  const t = crmDeposu().talepler.find((x) => x.kod === String(kod));
  return t && gorunur(b, t) ? t : HATALAR.kayitYok();
}

async function govdeOku(request: Request): Promise<Record<string, unknown>> {
  const govde: unknown = await request.json().catch(() => null);
  return typeof govde === 'object' && govde !== null ? (govde as Record<string, unknown>) : {};
}

const nesne = (deger: unknown): Record<string, unknown> =>
  typeof deger === 'object' && deger !== null && !Array.isArray(deger)
    ? (deger as Record<string, unknown>)
    : {};
const kodOku = (deger: unknown): string | null =>
  typeof deger === 'string' && deger !== '' ? deger : null;

const BEKLEYEN_SIRASI = { biz: 0, musteri: 1, yok: 1 } as const;
const SLA_SIRASI = { gecti: 0, yaklasiyor: 1, zamaninda: 2, yok: 2 } as const;

function sirala(x: Sema<'CrmTalep'>, y: Sema<'CrmTalep'>): number {
  return (
    BEKLEYEN_SIRASI[x.bekleyen] - BEKLEYEN_SIRASI[y.bekleyen] ||
    SLA_SIRASI[x.sla_durumu] - SLA_SIRASI[y.sla_durumu] ||
    y.son_hareket_zamani.localeCompare(x.son_hareket_zamani) ||
    x.kod.localeCompare(y.kod)
  );
}

const ortalama = (sayilar: readonly number[], basamak: number): number | null =>
  sayilar.length === 0
    ? null
    : Math.round((sayilar.reduce((a, s) => a + s, 0) / sayilar.length) * basamak) / basamak;

function rapor(b: Baglam): Sema<'CrmDestekRaporu'> {
  const talepler = crmDeposu().talepler.filter((t) => gorunur(b, t));
  const satirlar = talepler.map(talepSatiri);
  const cozulenler = talepler.filter((t) => t.cozum_zamani !== null);
  const sureler = cozulenler.map(
    (t) => (Date.parse(t.cozum_zamani ?? '') - Date.parse(t.acilis_zamani)) / DAKIKA,
  );
  const ilkYanitlar = talepler.flatMap((t) => {
    const ilk = mesajlar(t.kod).find((m) => m.tur === 'yanit');
    return ilk ? [(Date.parse(ilk.zaman) - Date.parse(t.acilis_zamani)) / DAKIKA] : [];
  });
  const zamaninda = cozulenler.filter(
    (t, sira) => (sureler[sira] ?? 0) <= cozumDakikasi(t.oncelik),
  ).length;
  // Sorumlusu olmayan talepler boş anahtarda toplanır.
  const sorumlular = new Map<string | null, Sema<'CrmDestekSorumluSatiri'>>();
  for (const t of satirlar) {
    const satir = sorumlular.get(t.sorumlu_kodu) ?? {
      kod: t.sorumlu_kodu,
      ad: t.sorumlu_adi ?? t.sorumlu_kodu ?? 'Sorumlusu yok',
      acik_sayisi: 0,
      cozulen_sayisi: 0,
      sla_gecen_sayisi: 0,
    };
    if (t.acik) satir.acik_sayisi += 1;
    else satir.cozulen_sayisi += 1;
    if (t.sla_durumu === 'gecti') satir.sla_gecen_sayisi += 1;
    sorumlular.set(t.sorumlu_kodu, satir);
  }
  return {
    acik_sayisi: satirlar.filter((t) => t.acik).length,
    cozulen_sayisi: satirlar.filter((t) => !t.acik).length,
    ilk_yanit_dakika: ortalama(ilkYanitlar, 10),
    cozum_saat: ortalama(
      sureler.map((dakika) => dakika / 60),
      10,
    ),
    sla_uyum_orani:
      cozulenler.length === 0 ? null : Math.round((zamaninda / cozulenler.length) * 10000) / 10000,
    kategoriler: TALEP_KATEGORILERI.map((k) => ({
      kod: k.kod as Sema<'CrmTalepKategorisi'>,
      ad: k.ad,
      sayi: talepler.filter((t) => t.kategori === k.kod).length,
    })),
    sorumlular: [...sorumlular.values()].sort(
      (x, y) =>
        Number(x.kod === null) - Number(y.kod === null) ||
        y.acik_sayisi - x.acik_sayisi ||
        x.ad.localeCompare(y.ad, 'tr'),
    ),
  };
}

/** Durumların huni sırası. Beklemedeki talep yanıtlanmış sayılır. */
const HUNI_SIRASI: Record<TalepKaydi['durum'], number> = {
  acik: 0,
  yanitlandi: 1,
  beklemede: 1,
  cozuldu: 2,
  kapali: 3,
};
const HUNI_ADIMLARI = [
  { kod: 'acik', ad: 'Açılan' },
  { kod: 'yanitlandi', ad: 'Yanıtlanan' },
  { kod: 'cozuldu', ad: 'Çözülen' },
  { kod: 'kapali', ad: 'Kapanan' },
] as const;

/** Destek taleplerinin durum hunisi. Bir adıma ulaşan talep, o durumda ya da sonrasındadır. */
function talepHunisi(b: Baglam): Sema<'CrmTalepHunisi'> {
  const talepler = gorunenTalepler(b);
  const oran = (pay: number, payda: number) =>
    payda > 0 ? Math.round((pay / payda) * 10000) / 10000 : null;
  let onceki: number | null = null;
  const adimlar = HUNI_ADIMLARI.map((adim, sira) => {
    const ulasan = talepler.filter((t) => HUNI_SIRASI[t.durum] >= sira).length;
    const satir = {
      kod: adim.kod,
      ad: adim.ad,
      ulasan_sayisi: ulasan,
      gecis_orani: onceki === null ? null : oran(ulasan, onceki),
    };
    onceki = ulasan;
    return satir;
  });
  const cozulen = talepler.filter((t) => HUNI_SIRASI[t.durum] >= 2).length;
  return {
    adimlar,
    cozum_orani: oran(cozulen, talepler.length),
    cumle:
      talepler.length === 0
        ? 'Henüz destek talebi yok.'
        : `${talepler.length} talebin ${cozulen} tanesi çözüldü.`,
  };
}

/** Sorumlusu olmayan yeni talebi müşteri desteği hemen öğrenir. Talebi açan kişi haber almaz. */
function yeniTalebiHaberVer(b: Baglam, t: TalepKaydi): void {
  for (const k of crmDeposu().kullanicilar) {
    if (k.rol !== 'destek' || k.durum !== 'etkin') continue;
    bildirimEkle(b, kullaniciKodu(k), {
      tur: 'talep',
      cumle: `Yeni destek talebi geldi: “${t.konu}”. Talebin sorumlusu yok.`,
      kayit_turu: 'talep',
      kayit_kodu: t.kod,
    });
  }
}

/** Hazır yanıtı sahip, operasyon ve müşteri desteği yönetir. */
function yoneticiBaglami(): Baglam | OrnekYanit {
  return izinliBaglam('hazir_yanit_yonetebilir');
}

function hazirYanitAlanlari(govde: Record<string, unknown>) {
  return semaylaDogrula(
    formSemasi('hazir-yanit', { kurumlar: [], kisiler: [] }),
    nesne(govde.alanlar),
  );
}

// Dosya ekleri talebi bu işlevle bulur. Kullanıcı talebi göremiyorsa `null` döner.
talepErisiminiKaydet((b, kod) => {
  const t = crmDeposu().talepler.find((x) => x.kod === kod);
  return t && gorunur(b, t) ? { ad: t.konu, sorumlu: t.sorumlu_kodu } : null;
});

// Kayıt sayfaları bağlı talepleri bu işlevle bulur: kod bağı ya da e-posta eşleşmesi.
talepBulucuyuKaydet((b, tur, kod) => {
  const depo = crmDeposu();
  const eposta =
    tur === 'kisi'
      ? depo.kisiler.find((k) => k.kod === kod)?.eposta
      : tur === 'aday'
        ? depo.adaylar.find((a) => a.kod === kod)?.eposta
        : null;
  return depo.talepler
    .filter(
      (t) =>
        gorunur(b, t) &&
        (baglar(t).some(([bagTuru, bagKodu]) => bagTuru === tur && bagKodu === kod) ||
          (Boolean(eposta) && kucuk(t.musteri_eposta) === kucuk(eposta))),
    )
    .sort((x, y) => y.acilis_zamani.localeCompare(x.acilis_zamani) || y.kod.localeCompare(x.kod))
    .map(talepSatiri);
});

export const crmDestekIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/destek/talepler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const durum = sorgu.get('durum');
    const kapsam = sorgu.get('kapsam') ?? 'hepsi';
    const oncelik = sorgu.get('oncelik');
    if (durum !== null && !Object.hasOwn(TALEP_DURUM_ADLARI, durum)) {
      return hata(400, 'durum-gecersiz', 'Durum listedeki durumlardan biri olmalı.');
    }
    if (!['hepsi', 'benim', 'atanmamis'].includes(kapsam)) {
      return hata(400, 'kapsam-gecersiz', 'Kapsam hepsi, benim ya da atanmamis olmalı.');
    }
    if (oncelik !== null && !Object.hasOwn(crmDeposu().cozumSureleri, oncelik)) {
      return hata(400, 'oncelik-gecersiz', 'Öncelik listedeki önceliklerden biri olmalı.');
    }
    const istek = sayfaOku(sorgu);
    if (istek instanceof HttpResponse) return istek;
    const ara = aramaOku(sorgu);
    const ben = kullaniciKimligi(b);
    const gorunen = crmDeposu()
      .talepler.filter((t) => gorunur(b, t))
      .map(talepSatiri);
    const aranan = gorunen.filter(
      (t) =>
        (kapsam === 'hepsi' ||
          (kapsam === 'benim' ? t.sorumlu_kodu === ben : t.sorumlu_kodu === null)) &&
        (oncelik === null || t.oncelik === oncelik) &&
        // Kural öteki listelerdeki kuraldır: konu, müşteri adı, e-posta, kod ve telefon.
        satirUyar(ara, 'talep', { ...t, ...telefonlari(b, t) }),
    );
    const suzulen = suz('talep', sorgu, aranan.sort(sirala));
    if (suzulen instanceof HttpResponse) return suzulen;
    const sayfa = sayfala(
      'talep',
      suzulen.filter((t) => durum === null || t.durum === durum),
      istek,
    );
    return yanit({
      talepler: sayfa.kayitlar,
      ozet: {
        acik_sayisi: gorunen.filter((t) => t.acik).length,
        bana_atanan_sayisi: gorunen.filter((t) => t.acik && t.sorumlu_kodu === ben).length,
        yanit_bekleyen_sayisi: gorunen.filter((t) => t.bekleyen === 'biz').length,
        sla_gecen_sayisi: gorunen.filter((t) => t.sla_durumu === 'gecti').length,
      },
      durumlar: (Object.keys(TALEP_DURUM_ADLARI) as Durum[]).map((kod) => ({
        kod,
        ad: TALEP_DURUM_ADLARI[kod],
        sayi: suzulen.filter((t) => t.durum === kod).length,
      })),
      sorumlular: atayabilir(b) ? atanabilenler() : [],
      ...(sayfa.sayfalama ? { sayfalama: sayfa.sayfalama } : {}),
    } satisfies Sema<'CrmTalepListesi'>);
  }),

  http.post(`${API}/crm/destek/talepler`, async ({ request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const sonuc = semaylaDogrula(formSemasi('destek-talep', secenekler(b)), nesne(govde.alanlar));
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const a = sonuc.alanlar;
    const depo = crmDeposu();
    const kisi = depo.kisiler.find((k) => k.kod === a.kisi_kodu);
    const aday = depo.adaylar.find((x) => x.kod === a.aday_kodu);
    const firsat = depo.firsatlar.find((f) => f.kod === a.firsat_kodu);
    const eposta = kodOku(a.musteri_eposta) ?? kisi?.eposta ?? aday?.eposta ?? null;
    if (!eposta) {
      return hata(
        400,
        'eposta-gerekli',
        'Müşterinin e-posta adresini yazın ya da e-postası olan bir kişi seçin.',
      );
    }
    // Kurum seçilmediyse kişinin ya da fırsatın kurumu yazılır. Kullanıcı o kurumu görebilmelidir.
    const kurum = kurumBul(kodOku(a.kurum_kodu) ?? kisi?.kurum_kodu ?? firsat?.kurum_kodu ?? null);
    const tur = kodOku(a.tur);
    const yeni: TalepKaydi = {
      kod: sonrakiKod(
        'TLP',
        depo.talepler.map((t) => t.kod),
      ),
      konu: String(a.konu),
      durum: 'acik',
      oncelik: (kodOku(a.oncelik) ?? 'orta') as Oncelik,
      kategori: a.kategori as TalepKaydi['kategori'],
      tur_adi: tur ? adBul(TALEP_TURLERI, tur) : null,
      musteri_adi: kisi?.ad ?? aday?.ad ?? eposta,
      musteri_eposta: eposta,
      kisi_kodu: kisi?.kod ?? null,
      kurum_kodu: kurum && gorebilir(b, kurum.sahip_kodu) ? kurum.kod : null,
      firsat_kodu: firsat?.kod ?? null,
      aday_kodu: aday?.kod ?? null,
      // Ortağın ve ağ liderinin açtığı talep kendisine atanır. Yönetim ekibinin talebi atanmamış açılır.
      sorumlu_kodu: b.ortakKodu,
      takim_adi: a.kategori === 'satis-oncesi' ? 'Satış' : 'Teknik destek',
      acilis_zamani: yeniZaman(),
      cozum_zamani: null,
      surum: '1',
    };
    depo.talepler.push(yeni);
    mesajEkle(yeni.kod, 'musteri', [yeni.musteri_adi, null], duzMetin(a.aciklama));
    gecmiseYaz(b, yeni, 'acildi');
    if (yeni.sorumlu_kodu === null) yeniTalebiHaberVer(b, yeni);
    denetimYaz(b, 'kayit-ekleme', `“${yeni.konu}” adlı destek talebini açtı.`, {
      kod: yeni.kod,
      ad: yeni.konu,
    });
    return yanit(ayrinti(b, yeni), 201);
  }),

  http.get(`${API}/crm/destek/talepler/:kod`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const t = talepBul(b, params.kod);
    if (t instanceof HttpResponse) return t;
    return yanit(ayrinti(b, t));
  }),

  http.patch(`${API}/crm/destek/talepler/:kod`, async ({ params, request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const t = talepBul(b, params.kod);
    if (t instanceof HttpResponse) return t;
    if (!izinler(b).kayit_yazabilir) return SALT_OKUR();
    const govde = await govdeOku(request);
    const { durum } = govde;
    let form: Record<string, unknown> | null = null;
    if (govde.alanlar !== undefined) {
      const gelen = nesne(govde.alanlar);
      const degismez = degismezAlan(t, gelen);
      if (degismez) return degismez;
      const sonuc = semaylaDogrula(formSemasi('destek-talep-duzenle', secenekler(b)), gelen);
      if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
      form = sonuc.alanlar;
    }
    const oncelik = form ? (form.oncelik ?? t.oncelik) : govde.oncelik;
    const sorumluVar = Object.hasOwn(govde, 'sorumlu_kodu');
    const sorumlu = govde.sorumlu_kodu;
    if (durum === undefined && oncelik === undefined && !sorumluVar) {
      return hata(400, 'alan-eksik', 'Değişecek bilgiyi gönderin.');
    }
    if (durum !== undefined && !Object.hasOwn(TALEP_DURUM_ADLARI, String(durum))) {
      return hata(400, 'durum-gecersiz', 'Durum listedeki durumlardan biri olmalı.');
    }
    if (oncelik !== undefined && !Object.hasOwn(crmDeposu().cozumSureleri, String(oncelik))) {
      return hata(400, 'oncelik-gecersiz', 'Öncelik listedeki önceliklerden biri olmalı.');
    }
    if (sorumluVar) {
      if (!atayabilir(b)) return HATALAR.yetkiYok();
      if (sorumlu !== null && !atanabilenler().some((s) => s.kod === sorumlu)) {
        return hata(400, 'sorumlu-gecersiz', 'Sorumlu listedeki kişilerden biri olmalı.');
      }
    }
    if (govde.surum !== t.surum) return SURUM_ESKI();
    const yeniDurum = durum as Durum | undefined;
    if (
      yeniDurum !== undefined &&
      yeniDurum !== t.durum &&
      !GECISLER[t.durum].includes(yeniDurum)
    ) {
      return hata(409, 'gecis-yok', 'Talep bu duruma geçemez.');
    }
    const ben = oturumdaki(b);
    const kayit = { kod: t.kod, ad: t.konu };
    let degisti = false;
    if (form) {
      const olaylar = formuTalebeYaz(b, t, form, 'tur' in (govde.alanlar as object));
      if (!Array.isArray(olaylar)) return olaylar;
      for (const { olay, farklar } of olaylar) {
        mesajEkle(t.kod, 'olay', ben, `${ben[0]} ${olay}`);
        const ne = `“${t.konu}” adlı destek talebinde ${olay}`;
        denetimYaz(b, 'kayit-degisikligi', ne, kayit, farklar);
        degisti = true;
      }
    }
    if (yeniDurum !== undefined && yeniDurum !== t.durum) {
      const farklar = fark(
        'Talebin durumu',
        TALEP_DURUM_ADLARI[t.durum],
        TALEP_DURUM_ADLARI[yeniDurum],
      );
      t.durum = yeniDurum;
      const olay = `durumu “${TALEP_DURUM_ADLARI[yeniDurum]}” yaptı.`;
      mesajEkle(t.kod, 'olay', ben, `${ben[0]} ${olay}`);
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${t.konu}” adlı destek talebinin ${olay}`,
        kayit,
        farklar,
      );
      if (yeniDurum === 'cozuldu') {
        t.cozum_zamani = yeniZaman();
        gecmiseYaz(b, t, 'cozuldu');
      } else if (yeniDurum === 'acik') t.cozum_zamani = null;
      degisti = true;
    }
    if (oncelik !== undefined && oncelik !== t.oncelik) {
      const farklar = formFarklari(
        formAlanlari(b, 'destek-talep-duzenle'),
        { oncelik: t.oncelik },
        { oncelik },
      );
      t.oncelik = oncelik as Oncelik;
      const olay = `önceliği “${adBul(TALEP_ONCELIKLERI, t.oncelik)}” yaptı.`;
      mesajEkle(t.kod, 'olay', ben, `${ben[0]} ${olay}`);
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${t.konu}” adlı destek talebinin ${olay}`,
        kayit,
        farklar,
      );
      degisti = true;
    }
    if (sorumluVar && sorumlu !== t.sorumlu_kodu) {
      const eskiSorumlu = sorumluAdi(t.sorumlu_kodu);
      t.sorumlu_kodu = sorumlu as string | null;
      const ad = sorumluAdi(t.sorumlu_kodu);
      const olay = ad ? `talebi ${ad} adlı kişiye atadı.` : 'talebin sorumlusunu kaldırdı.';
      mesajEkle(t.kod, 'olay', ben, `${ben[0]} ${olay}`);
      denetimYaz(
        b,
        'kayit-degisikligi',
        ad
          ? `“${t.konu}” adlı destek talebini ${ad} adlı kişiye atadı.`
          : `“${t.konu}” adlı destek talebinin sorumlusunu kaldırdı.`,
        kayit,
        fark('Sorumlu', eskiSorumlu, ad),
      );
      if (t.sorumlu_kodu) {
        bildirimEkle(b, t.sorumlu_kodu, {
          tur: 'talep',
          cumle: `${ben[0]} “${t.konu}” talebini size atadı.`,
          kayit_turu: 'talep',
          kayit_kodu: t.kod,
        });
      }
      degisti = true;
    }
    if (degisti) t.surum = sonrakiSurum(t.surum);
    return yanit(ayrinti(b, t));
  }),

  http.post(`${API}/crm/destek/talepler/:kod/ustlen`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const t = talepBul(b, params.kod);
    if (t instanceof HttpResponse) return t;
    if (!izinler(b).kayit_yazabilir) return SALT_OKUR();
    if (t.durum === 'kapali') {
      return hata(409, 'talep-kapali', 'Bu talep kapalı. Önce talebi yeniden açın.');
    }
    const ben = oturumdaki(b);
    if (t.sorumlu_kodu !== null && t.sorumlu_kodu !== ben[1]) {
      return hata(
        409,
        'talep-ustlenilmis',
        `Bu talebi ${sorumluAdi(t.sorumlu_kodu) ?? ''} üzerine aldı. Sayfayı yenileyin.`,
      );
    }
    if (t.sorumlu_kodu === null) {
      t.sorumlu_kodu = ben[1];
      t.surum = sonrakiSurum(t.surum);
      mesajEkle(t.kod, 'olay', ben, `${ben[0]} talebi üzerine aldı.`);
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${t.konu}” adlı destek talebini üzerine aldı.`,
        { kod: t.kod, ad: t.konu },
        fark('Sorumlu', null, ben[0]),
      );
    }
    return yanit(ayrinti(b, t));
  }),

  http.post(`${API}/crm/destek/talepler/:kod/yanitlar`, async ({ params, request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const t = talepBul(b, params.kod);
    if (t instanceof HttpResponse) return t;
    if (!izinler(b).kayit_yazabilir) return SALT_OKUR();
    const govde = await govdeOku(request);
    const tur = govde.tur;
    if (tur !== 'yanit' && tur !== 'ic-not') {
      return hata(400, 'tur-gecersiz', 'Tür yanit ya da ic-not olmalı.');
    }
    const metin = duzMetin(govde.metin);
    if (metin === '') return hata(400, 'metin-bos', 'Metni yazın.');
    if (metin.length > METIN_EN_UZUN) {
      return hata(400, 'metin-uzun', `Metin en çok ${METIN_EN_UZUN} karakter olabilir.`);
    }
    const coz = govde.coz ?? false;
    if (typeof coz !== 'boolean' || (coz && tur === 'ic-not')) {
      return hata(400, 'coz-gecersiz', 'Talebi yalnız müşteriye yanıt çözüldü yapar.');
    }
    const ekler = yanitEkleri(t.kod, govde.ekler);
    if (ekler instanceof HttpResponse) return ekler;
    if (ekler.length > 0 && tur === 'ic-not') {
      return hata(400, 'ek-ic-notta-yok', 'Dosya yalnız müşteriye yanıta eklenir.');
    }
    const kayit = { kod: t.kod, ad: t.konu };
    if (tur === 'ic-not') {
      mesajEkle(t.kod, 'ic-not', oturumdaki(b), metin);
      denetimYaz(b, 'kayit-degisikligi', `“${t.konu}” adlı destek talebine iç not yazdı.`, kayit);
      return yanit(ayrinti(b, t), 201);
    }
    if (t.durum === 'kapali') {
      return hata(409, 'talep-kapali', 'Kapalı talebe yanıt yazılmaz. Önce talebi yeniden açın.');
    }
    if (!t.musteri_eposta) {
      return hata(
        409,
        'eposta-yok',
        'Müşterinin e-posta adresi kayıtlı değil. Yanıt gönderilemez.',
      );
    }
    if (!hazirMi(crmDeposu().eposta)) return HAZIR_DEGIL();
    // Müşteri bu arada yeni mesaj yazmış olabilir. O mesaj okunmadan talep çözüldü yapılmaz.
    if (coz && govde.surum !== t.surum) return SURUM_ESKI();
    const mesaj = mesajEkle(t.kod, 'yanit', oturumdaki(b), metin, ekler);
    const { gonderimler } = crmDeposu().eposta;
    gonderimler.push({
      kod: sonrakiKod(
        'EPG',
        gonderimler.map((g) => g.kod),
      ),
      durum: 'kuyrukta',
      an: Date.now(),
      tur: 'destek',
      kayit_turu: 'talep',
      kayit_kodu: t.kod,
      mesaj,
      alici_adresi: t.musteri_eposta,
      zaman: yeniZaman(),
      anahtar: null,
    });
    mesajEkle(
      t.kod,
      'olay',
      ['Sistem', null],
      'Yanıt e-posta kuyruğuna alındı. Örnek sunucu e-postayı gerçekten göndermez.',
    );
    const onceki = t.durum;
    t.durum = coz ? 'cozuldu' : 'yanitlandi';
    if (!coz) t.cozum_zamani = null;
    else if (onceki !== 'cozuldu') {
      t.cozum_zamani = yeniZaman();
      const ben = oturumdaki(b);
      mesajEkle(t.kod, 'olay', ben, `${ben[0]} durumu “${TALEP_DURUM_ADLARI.cozuldu}” yaptı.`);
      gecmiseYaz(b, t, 'cozuldu');
    }
    t.surum = sonrakiSurum(t.surum);
    denetimYaz(
      b,
      'eposta',
      `“${t.konu}” adlı destek talebine yazdığı yanıtı gönderim sırasına aldı.`,
      kayit,
    );
    return yanit(ayrinti(b, t), 201);
  }),

  http.get(`${API}/crm/destek/hazir-yanitlar`, () => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b.status === 403 ? HATALAR.yetkiYok() : b;
    return yanit({
      hazir_yanitlar: [...crmDeposu().hazirYanitlar].sort((x, y) =>
        x.baslik.localeCompare(y.baslik, 'tr'),
      ),
    } satisfies Sema<'CrmHazirYanitListesi'>);
  }),

  http.post(`${API}/crm/destek/hazir-yanitlar`, async ({ request }) => {
    const b = yoneticiBaglami();
    if (b instanceof HttpResponse) return b;
    const sonuc = hazirYanitAlanlari(await govdeOku(request));
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const depo = crmDeposu();
    const yeni: HazirYanitKaydi = {
      kod: sonrakiKod(
        'HZY',
        depo.hazirYanitlar.map((y) => y.kod),
      ),
      baslik: String(sonuc.alanlar.baslik),
      icerik: duzMetin(sonuc.alanlar.icerik),
      kategori: (kodOku(sonuc.alanlar.kategori) as HazirYanitKaydi['kategori']) ?? null,
      surum: '1',
    };
    depo.hazirYanitlar.push(yeni);
    denetimYaz(b, 'ayar', `“${yeni.baslik}” adlı hazır yanıtı ekledi.`);
    return yanit(yeni, 201);
  }),

  http.patch(`${API}/crm/destek/hazir-yanitlar/:kod`, async ({ params, request }) => {
    const b = yoneticiBaglami();
    if (b instanceof HttpResponse) return b;
    const y = crmDeposu().hazirYanitlar.find((x) => x.kod === String(params.kod));
    if (!y) return HATALAR.kayitYok();
    const govde = await govdeOku(request);
    const sonuc = hazirYanitAlanlari(govde);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    if (govde.surum !== y.surum) return SURUM_ESKI();
    y.baslik = String(sonuc.alanlar.baslik);
    y.icerik = duzMetin(sonuc.alanlar.icerik);
    y.kategori = (kodOku(sonuc.alanlar.kategori) as HazirYanitKaydi['kategori']) ?? null;
    y.surum = sonrakiSurum(y.surum);
    denetimYaz(b, 'ayar', `“${y.baslik}” adlı hazır yanıtı değiştirdi.`);
    return yanit(y);
  }),

  http.delete(`${API}/crm/destek/hazir-yanitlar/:kod`, ({ params }) => {
    const b = yoneticiBaglami();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const y = depo.hazirYanitlar.find((x) => x.kod === String(params.kod));
    if (!y) return HATALAR.kayitYok();
    depo.hazirYanitlar = depo.hazirYanitlar.filter((x) => x !== y);
    denetimYaz(b, 'ayar', `“${y.baslik}” adlı hazır yanıtı sildi.`);
    return bosYanit();
  }),

  http.get(`${API}/crm/destek/hazir-yanitlar/:kod/doldur`, ({ params, request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b.status === 403 ? HATALAR.yetkiYok() : b;
    const y = crmDeposu().hazirYanitlar.find((x) => x.kod === String(params.kod));
    const t = talepBul(b, new URL(request.url).searchParams.get('talep'));
    if (!y) return HATALAR.kayitYok();
    if (t instanceof HttpResponse) return t;
    const degerler: Record<string, string> = {
      musteri_adi: t.musteri_adi,
      talep_kodu: t.kod,
      // Talebin sorumlusu yoksa yanıtı yazan kişinin adı yazılır.
      sorumlu_adi: sorumluAdi(t.sorumlu_kodu) ?? b.oturum.kullanici.ad,
    };
    return yanit({
      metin: y.icerik.replace(/\{(\w+)\}/g, (tam, ad: string) => degerler[ad] ?? tam),
    } satisfies Sema<'CrmHazirYanitMetni'>);
  }),

  http.get(`${API}/crm/destek/huni`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(talepHunisi(b));
  }),

  http.get(`${API}/crm/destek/rapor`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(rapor(b));
  }),
];
