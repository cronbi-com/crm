import { http, HttpResponse, type HttpHandler } from 'msw';
import { ayMetni, tutarMetni } from './bicim';
import { ortakOzeti, yonetimOzeti } from './ozet';
import type { Sema } from './tipler';
import {
  aylikOzetler,
  hakedisSatiri,
  kararlar,
  kuralSetleri,
  meta,
  odemeTalepleri,
  ortakAyi,
  ortakHaritasi,
  ortakSatirlari,
  projeAySatirlari,
  senaryolar,
  turler,
} from './veri';
import { ayKapanisiBul } from './yonetim';
import { ORNEK_VERI_BASLIGI } from '../ornekVeri';
import { ARAMA_EN_AZ, geriBildirimKaydet, kayitAra, onerileriKur } from './asistanOnerileri';
import { API, baglamAl, bosYanit, BU_AY, hata, ONCEKI_AY, yanit, type Baglam } from './yardimci';

/**
 * Örnek asistan çalışma ortamı. Yapay zekâ kullanmaz.
 *
 * Soru sabit kurallarla bir araca yönlendirilir. Araçlar örnek API verisini okur.
 * Her araç çağrısı girdisi ve sonucuyla cevaba yazılır. Cevapta `uretim: 'kural'` yazar.
 * Böylece ekran örnek cevabı canlı yapay zekâ gibi göstermez.
 *
 * Araçlar yalnız dört tanedir: `ozet_getir`, `hakedis_acikla`, `senaryo_calistir`,
 * `kural_taslagi_hazirla`. Yayınlama ve ödeme aracı yoktur.
 *
 * 2. sürüm uçları aynı kurallı cevabı bir çalışma olarak verir. Olaylar zamanla, sıra numarasıyla gelir.
 * Bu zamanlama gerçek bir sunucuyu taklit eder. Cevap yine örnektir ve `uretim: 'kural'` taşır.
 */

type Kip = Sema<'AsistanKipi'>;
type Arac = Sema<'AracAdimi'>['arac'];
type Kaynak = Sema<'AsistanKaynagi'>;
type Kart = Sema<'AsistanKarti'>;
type Cevap = Omit<Sema<'AsistanCevabi'>, 'soru' | 'uretim' | 'zaman' | 'kip'> & {
  /** İnsan kararı gereken nokta. Yalnız akış ucunda gönderilir. */
  karar?: Sema<'AkisKarari'>;
};
type Kapsam = {
  ay: string;
  ortakKodu: string | null;
  /** Ekranda görünen kayıtların sayısı (sözleşme C2). Araç girdisine yazılır. */
  kayitSayisi: number;
  /** Sorunun ilgili olduğu kayıt. Sunucu yetkiyi yeniden denetler. */
  nesne: { tur: string; kimlik: string } | null;
};

/** Örnek verinin bugünü. Kartlardaki zaman budur. */
const ZAMAN = meta.bugun;

const GUN_ADLARI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

/** "2026-11-30" tarihini "30 Kasım 2026 Pazartesi" yapar. */
function gunMetni(tarih: string): string {
  const [yil = 0, ay = 1, gun = 1] = tarih.split('-').map(Number);
  const gunAdi = GUN_ADLARI[new Date(Date.UTC(yil, ay - 1, gun)).getUTCDay()];
  return `${gun} ${ayMetni(`${yil}-${String(ay).padStart(2, '0')}`)} ${gunAdi}`;
}

/** Yalnız yönetim ekibi personeldir. Kodsuz ortak personel sayılmaz. */
function personelMi(b: Baglam): boolean {
  return b.personel;
}

function kucuk(metin: string): string {
  return metin.toLocaleLowerCase('tr-TR');
}

function iceriyor(metin: string, sozler: readonly string[]): boolean {
  return sozler.some((soz) => metin.includes(soz));
}

/** Her cevabın sonunda kaynak kartı durur. Kart cevabın dayandığı kayıtları sayar. */
function kaynakKarti(kaynaklar: Kaynak[]): Kart {
  return {
    katalog_kimligi: 'kaynak',
    baslik: 'Bu cevabın kaynakları',
    kaynak: { baslik: 'Örnek veri', adres: kaynaklar[0]?.adres ?? '/' },
    zaman: ZAMAN,
    veri: { kaynaklar },
  };
}

function cevapKur(
  metin: string,
  adimlar: Sema<'AracAdimi'>[],
  kaynaklar: Kaynak[],
  kartlar: Kart[],
): Cevap {
  return {
    cevap: metin,
    adimlar,
    kaynaklar,
    kartlar: kaynaklar.length > 0 ? [...kartlar, kaynakKarti(kaynaklar)] : kartlar,
  };
}

function adim(
  arac: Arac,
  aciklama: string,
  girdi: Record<string, string>,
  sonuc: string,
  durum: Sema<'AracAdimi'>['durum'] = 'tamamlandi',
): Sema<'AracAdimi'> {
  return { sira: 1, arac, aciklama, durum, girdi, sonuc };
}

// Araç: ozet_getir

function kararCevabi(b: Baglam, girdi: Record<string, string>): Cevap {
  const ozet = yonetimOzeti(b);
  const bekleyen = kararlar.filter((k) => k.proje === b.proje && k.durum === 'bekliyor');
  const ilk = bekleyen[0];
  const sonuc = `${ozet.bekleyen_karar_sayisi ?? bekleyen.length} karar onay bekliyor.`;
  if (!ilk) {
    return cevapKur(
      'Bekleyen karar yok.',
      [adim('ozet_getir', 'Yönetim özeti okundu.', girdi, sonuc)],
      [],
      [],
    );
  }
  const veri: Sema<'KararKartVerisi'> = {
    aciklama: ilk.aciklama,
    durum: 'bekliyor',
    adres: ilk.adres,
    eylem_metni: 'Kararı inceleyin',
  };
  if (ilk.etki_tutari !== null) {
    veri.tutar_cumlesi = `Bu kararın etkisi ${tutarMetni(ilk.etki_tutari)}.`;
  }
  if (ilk.son_tarih) veri.son_tarih = ilk.son_tarih;
  const cevap = cevapKur(
    `${bekleyen.length} karar sizi bekliyor. İlki "${ilk.baslik}" kararıdır. Kararı siz verirsiniz.`,
    [adim('ozet_getir', 'Yönetim özeti okundu.', girdi, sonuc)],
    bekleyen.map((k) => ({ tur: 'karar', baslik: k.baslik, adres: k.adres })),
    [
      {
        katalog_kimligi: 'karar',
        baslik: ilk.baslik,
        kaynak: { baslik: 'Kararlarım', adres: '/yonetim/kararlar' },
        zaman: ZAMAN,
        veri,
      },
    ],
  );
  return {
    ...cevap,
    karar: {
      karar_kodu: `karar-${ilk.no}`,
      karar_turu: 'onay',
      ozet: `"${ilk.baslik}" kararını siz verirsiniz. Asistan bu kararı veremez.`,
      adres: ilk.adres,
      eylem_metni: 'Kararı inceleyin',
    },
  };
}

function yonetimOzetCevabi(b: Baglam, ay: string, soru: string): Cevap {
  const girdi = { ay, proje: b.proje };
  if (iceriyor(soru, ['karar'])) return kararCevabi(b, girdi);
  const kayit = aylikOzetler.projeler.find((p) => p.proje === b.proje && p.ay === ay);
  if (!kayit) {
    return cevapKur(
      `${ayMetni(ay)} için örnek veride özet yok.`,
      [adim('ozet_getir', 'Yönetim özeti istendi.', girdi, 'Bu ay için kayıt bulunamadı.', 'hata')],
      [],
      [],
    );
  }
  const odenecek = tutarMetni(kayit.ortaklara_odenecek);
  const kalan = tutarMetni(kayit.sirkete_kalan);
  return cevapKur(
    `${ayMetni(ay)} ayında ortaklara ${odenecek} ödeyeceksiniz. Şirkete ${kalan} katkı payı kalıyor.`,
    [
      adim(
        'ozet_getir',
        'Yönetim özeti okundu.',
        girdi,
        `Ortaklara ${odenecek} ödenecek. Şirkete ${kalan} kalıyor.`,
      ),
    ],
    [{ tur: 'ay', baslik: ayMetni(ay), adres: `/yonetim/ay-kapanisi/${ay}` }],
    [],
  );
}

function ortakOzetCevabi(ortakKodu: string, ay: string, soru: string): Cevap {
  const buAyKaynagi: Kaynak = { tur: 'ay', baslik: ayMetni(BU_AY), adres: `/hakedis/${BU_AY}` };
  if (iceriyor(soru, ['seviye'])) {
    const ozet = ortakOzeti(ortakKodu);
    const metin =
      ozet.sonraki_seviye_kalan === null
        ? 'En üst seviyedesiniz. Bu ay için kalan tutar yok.'
        : `Sonraki seviyeye ${tutarMetni(ozet.sonraki_seviye_kalan)} tahsilat kaldı.`;
    return cevapKur(
      metin,
      [adim('ozet_getir', 'Bu ayın özeti okundu.', { ay: BU_AY, ortak_kodu: ortakKodu }, metin)],
      [buAyKaynagi],
      [],
    );
  }
  if (iceriyor(soru, ['ödeme', 'ne zaman'])) {
    const ozet = ortakOzeti(ortakKodu);
    const metin = `${ayMetni(BU_AY)} hakedişiniz ${gunMetni(ozet.odeme_tarihi)} günü ödenecek.`;
    return cevapKur(
      metin,
      [adim('ozet_getir', 'Bu ayın özeti okundu.', { ay: BU_AY, ortak_kodu: ortakKodu }, metin)],
      [{ tur: 'belge', baslik: 'Ödemelerim', adres: '/odemeler' }],
      [],
    );
  }
  const tutar = ortakAyi(ortakKodu, ay)?.toplam_hakedis ?? 0;
  const metin = `${ayMetni(ay)} ayında ${tutarMetni(tutar)} kazandınız.`;
  return cevapKur(
    metin,
    [adim('ozet_getir', 'Ayın özeti okundu.', { ay, ortak_kodu: ortakKodu }, metin)],
    [{ tur: 'ay', baslik: ayMetni(ay), adres: `/hakedis/${ay}` }],
    [],
  );
}

function ozetGetir(b: Baglam, kapsam: Kapsam, soru: string): Cevap {
  return personelMi(b)
    ? yonetimOzetCevabi(b, kapsam.ay, soru)
    : ortakOzetCevabi(b.ortakKodu ?? '', kapsam.ay, soru);
}

// Araç: hakedis_acikla

function hakedisAcikla(b: Baglam, kapsam: Kapsam): Cevap {
  const ay = kapsam.ay;
  const satirlar = personelMi(b)
    ? (projeAySatirlari.get(`${b.proje}|${ay}`) ?? []).filter(
        (s) => !kapsam.ortakKodu || s.ortak_kodu === kapsam.ortakKodu,
      )
    : (ortakSatirlari.get(b.ortakKodu ?? '') ?? []).filter((s) => s.ay === ay);
  const son = [...satirlar].sort((x, y) =>
    x.tarih === y.tarih ? y.id.localeCompare(x.id) : y.tarih.localeCompare(x.tarih),
  )[0];
  const girdi: Record<string, string> = { ay };
  if (kapsam.ortakKodu) girdi.ortak_kodu = kapsam.ortakKodu;
  if (!son) {
    return cevapKur(
      `${ayMetni(ay)} ayında açıklanacak hakediş satırı yok.`,
      [adim('hakedis_acikla', 'Hakediş satırı arandı.', girdi, 'Satır bulunamadı.', 'hata')],
      [],
      [],
    );
  }
  const satir = hakedisSatiri(son);
  girdi.satir = satir.id;
  const ozetCumlesi = satir.iz.at(-1)?.aciklama ?? '';
  const adres = `/hakedis/${satir.ay}/satir/${satir.id}`;
  const ortakAdi = ortakHaritasi.get(satir.ortak_kodu)?.ad ?? satir.ortak_kodu;
  const baslik = personelMi(b)
    ? `${ortakAdi} için ${tutarMetni(satir.hakedis)} hakediş`
    : `${tutarMetni(satir.hakedis)} hakedişinizin açıklaması`;
  return cevapKur(
    `En son tutar ${tutarMetni(satir.hakedis)}. ${ozetCumlesi} Adımlar aşağıdaki kartta.`,
    [
      adim(
        'hakedis_acikla',
        'Hakediş satırının hesap izi okundu.',
        girdi,
        `${satir.iz.length} adımlık iz bulundu.`,
      ),
    ],
    [{ tur: 'hakedis_satiri', baslik: `Hakediş satırı ${satir.id}`, adres }],
    [
      {
        katalog_kimligi: 'hakedis-aciklama',
        baslik,
        kaynak: { baslik: `Hakediş satırı ${satir.id}`, adres },
        zaman: ZAMAN,
        veri: {
          ozet_cumlesi: ozetCumlesi,
          tutar: satir.hakedis,
          iz: satir.iz.map((a) =>
            a.kural_surumu === null
              ? { blok: a.blok, aciklama: a.aciklama }
              : { blok: a.blok, aciklama: a.aciklama, kural_surumu: String(a.kural_surumu) },
          ),
        },
      },
    ],
  );
}

// Araç: senaryo_calistir

function senaryoCalistir(b: Baglam): Cevap {
  const senaryo = senaryolar.find((s) => s.proje === b.proje);
  const girdi: Record<string, string> = { proje: b.proje };
  if (!senaryo) {
    return cevapKur(
      'Bu projede hazır senaryo yok.',
      [adim('senaryo_calistir', 'Senaryo arandı.', girdi, 'Senaryo bulunamadı.', 'hata')],
      [],
      [],
    );
  }
  girdi.senaryo_no = senaryo.no;
  const adres = `/yonetim/senaryolar/${senaryo.no}`;
  const enCokEtkilenen = [...senaryo.satirlar]
    .sort((x, y) => Math.abs(y.fark) - Math.abs(x.fark))
    .slice(0, 3);
  return cevapKur(
    `${senaryo.ozet_cumlesi} Örnek veride senaryo yeniden hesaplanmaz. Kayıtlı sonuç gösterildi.`,
    [
      adim(
        'senaryo_calistir',
        'Senaryonun kayıtlı sonucu okundu. Örnek veride yeni hesap yapılmaz.',
        girdi,
        senaryo.ozet_cumlesi,
      ),
    ],
    [{ tur: 'senaryo', baslik: senaryo.baslik, adres }],
    [
      {
        katalog_kimligi: 'senaryo-karsilastirma',
        baslik: senaryo.baslik,
        kaynak: { baslik: `Senaryo ${senaryo.no}`, adres },
        zaman: ZAMAN,
        veri: {
          senaryo_no: senaryo.no,
          eski_kural: senaryo.eski_kural,
          yeni_kural: senaryo.yeni_kural,
          toplam: senaryo.toplam,
          ozet_cumlesi: senaryo.ozet_cumlesi,
          satirlar: enCokEtkilenen,
        },
      },
    ],
  );
}

// Araç: kural_taslagi_hazirla

function kuralTaslagiHazirla(b: Baglam, soru: string): Cevap {
  const tur =
    turler.find((t) => soru.includes(kucuk(t.ad))) ??
    turler.find((t) => soru.includes(t.kod.replace('-', ' '))) ??
    turler[0];
  const turKodu = tur?.kod ?? 'cozum-ortagi';
  const turAdi = tur?.ad ?? turKodu;
  const yururlukte = kuralSetleri
    .filter((k) => k.proje === b.proje && k.tur === turKodu && k.durum === 'yururlukte')
    .sort((x, y) => y.surum - x.surum)[0];
  const surum = yururlukte?.surum ?? 1;
  const girdi = { proje: b.proje, tur: turKodu, temel_surum: String(surum) };
  const adres = `/yonetim/turler/${turKodu}/kurallar/${surum}`;
  const cevap = cevapKur(
    `${turAdi} türü için bir taslak önerisi hazırladım. Taslak kaydedilmedi. Kuralı yayınlamak için siz onay verirsiniz.`,
    [
      adim(
        'kural_taslagi_hazirla',
        'Yürürlükteki kural okundu ve taslak önerisi yazıldı.',
        girdi,
        `${turAdi} türü için sürüm ${surum} temel alınarak taslak önerisi yazıldı.`,
      ),
    ],
    [{ tur: 'kural_seti', baslik: `${turAdi} kuralları sürüm ${surum}`, adres }],
    [
      {
        katalog_kimligi: 'karar',
        baslik: `${turAdi} için kural taslağı`,
        kaynak: { baslik: `${turAdi} kuralları sürüm ${surum}`, adres },
        zaman: ZAMAN,
        veri: {
          aciklama: `Taslak sürüm ${surum} kurallarından başlar. İsteğiniz taslağa not olarak eklendi. Değişikliği kural ekranında siz yaparsınız.`,
          durum: 'taslak',
          adres,
          eylem_metni: 'Kuralı inceleyin',
        },
      },
    ],
  );
  return {
    ...cevap,
    karar: {
      karar_kodu: `kural-taslagi-${turKodu}-${surum}`,
      karar_turu: 'onay',
      ozet: 'Kuralı yayınlamak için kural ekranında sizin onayınız gerekir.',
      adres,
      eylem_metni: 'Kuralı inceleyin',
    },
  };
}

// Yönlendirme

/**
 * Asistanın yapamayacağı işlerin emir kipleri. Tam kelime olarak aranır.
 * Böylece "kesildi" ya da "onaylandı mı" gibi sorular yanlışlıkla reddedilmez.
 */
const YASAK_EMIRLER = new Set([
  'öde',
  'ödeyin',
  'ödesin',
  'yayınla',
  'yayınlayın',
  'onayla',
  'onaylayın',
  'gönder',
  'gönderin',
  'sil',
  'silin',
  'kapat',
  'kapatın',
]);
const ODEME_SORULARI = ['ödeme', 'ödeyeceğim', 'ne zaman', 'ödendi'];

function kelimeler(metin: string): string[] {
  return metin.split(/[^\p{L}]+/u).filter(Boolean);
}

const HAKEDIS_KAPALI =
  'Hakediş ve ödeme bilgisini görme izniniz yok. Destek taleplerini, müşterileri ve görevleri sorabilirsiniz.';

function reddet(metin: string): Cevap {
  return cevapKur(metin, [], [], []);
}

function cevapla(b: Baglam, soru: string, kip: Kip, kapsam: Kapsam): Cevap {
  const s = kucuk(soru);
  if (kelimeler(s).some((k) => YASAK_EMIRLER.has(k))) {
    return reddet(
      'Asistan ödeme yapamaz, kural yayınlayamaz ve onay veremez. Bu işleri ilgili ekranda siz yaparsınız.',
    );
  }
  if (kip === 'taslak') {
    if (!personelMi(b)) {
      return reddet(
        'Kural taslağını yönetim ekibi hazırlar. Sorunuzu "Sor" kipinde yazabilirsiniz.',
      );
    }
    return kuralTaslagiHazirla(b, s);
  }
  if (kip === 'islem') {
    if (!personelMi(b)) {
      return reddet('Bu işi yönetim ekibi başlatır. Sorunuzu "Sor" kipinde yazabilirsiniz.');
    }
    if (iceriyor(s, ['senaryo', 'karşılaştır', 'prim'])) return senaryoCalistir(b);
    return reddet(
      'Örnek asistan yalnız senaryo karşılaştırması başlatabilir. Örneğin "Prim senaryosunu karşılaştırın." yazın.',
    );
  }
  if (!personelMi(b) && !b.ortakKodu) {
    return reddet('Bu oturumda ortak kodu yok. Bu yüzden cevap verilemez.');
  }
  if (iceriyor(s, ['neden', 'açıkla', 'nereden', 'nasıl hesap', 'nasil hesap'])) {
    return hakedisAcikla(b, kapsam);
  }
  if (personelMi(b) && iceriyor(s, ['senaryo', 'karşılaştır'])) return senaryoCalistir(b);
  if (iceriyor(s, ['kazan', 'seviye', 'özet', 'ne kadar', 'karar', ...ODEME_SORULARI])) {
    return ozetGetir(b, kapsam, s);
  }
  return reddet('Örnek veride bu sorunun hazır cevabı yok. Lütfen hazır sorulardan birini seçin.');
}

// Süren işler

type Is = {
  kod: string;
  tur: 'ay_kapanisi' | 'senaryo' | 'aktarim';
  baslik: string;
  durum: 'sirada' | 'calisiyor' | 'tamamlandi' | 'hata';
  durum_cumlesi: string;
  baslangic: string | null;
  bitis: string | null;
  adres: string;
};

function ayKapanisiIsi(b: Baglam, ay: string): Is | null {
  const kapanis = ayKapanisiBul(b.proje, ay);
  if (!kapanis) return null;
  const ortak = {
    kod: `ay-kapanisi-${ay}`,
    tur: 'ay_kapanisi' as const,
    baslik: `${ayMetni(ay)} ay kapanışı`,
    baslangic: kapanis.baslatma_tarihi,
    bitis: null,
    adres: `/yonetim/ay-kapanisi/${ay}`,
  };
  switch (kapanis.durum) {
    case 'acik':
      return {
        ...ortak,
        durum: 'sirada',
        durum_cumlesi: kapanis.engeller[0] ?? 'Kapanış henüz başlamadı.',
      };
    case 'on_kapanis':
      return { ...ortak, durum: 'calisiyor', durum_cumlesi: 'Ön kapanış sürüyor.' };
    case 'onayli':
      return {
        ...ortak,
        durum: 'calisiyor',
        durum_cumlesi: 'Kapanış onaylandı. Ödeme talepleri açılıyor.',
      };
    case 'odeme_talebi_acildi':
      return {
        ...ortak,
        durum: 'tamamlandi',
        durum_cumlesi: 'Kapanış bitti. Ödeme talepleri açıldı.',
      };
  }
}

function aktarimIsi(b: Baglam, ay: string): Is | null {
  const talepler = odemeTalepleri.filter(
    (t) => t.ay === ay && t.ortak_kodu.startsWith(`${b.proje}-`),
  );
  if (talepler.length === 0) return null;
  const ortak = {
    kod: `aktarim-${ay}`,
    tur: 'aktarim' as const,
    baslik: `${ayMetni(ay)} ödeme listesinin bankaya aktarımı`,
    baslangic: null,
    bitis: null,
    adres: `/yonetim/odemeler?ay=${ay}`,
  };
  if (talepler.every((t) => t.durum === 'odendi')) {
    return { ...ortak, durum: 'tamamlandi', durum_cumlesi: 'Liste bankaya aktarıldı.' };
  }
  if (talepler.some((t) => t.durum === 'onaylandi')) {
    return { ...ortak, durum: 'calisiyor', durum_cumlesi: 'Liste bankaya aktarılıyor.' };
  }
  return {
    ...ortak,
    durum: 'sirada',
    durum_cumlesi: `${talepler.length} ödeme talebi onay bekliyor. Onaydan sonra aktarım başlar.`,
  };
}

function senaryoIsleri(b: Baglam): Is[] {
  return senaryolar
    .filter((s) => s.proje === b.proje)
    .map((s) => ({
      kod: `senaryo-${s.no}`,
      tur: 'senaryo',
      baslik: `Senaryo: ${s.baslik}`,
      durum: s.durum,
      durum_cumlesi: s.durum === 'tamamlandi' ? s.ozet_cumlesi : 'Senaryo hesaplanıyor.',
      baslangic: null,
      bitis: null,
      adres: `/yonetim/senaryolar/${s.no}`,
    }));
}

function isler(b: Baglam): Is[] {
  if (!b.personel) return [];
  const liste: Array<Is | null> = [
    ayKapanisiIsi(b, BU_AY),
    ...senaryoIsleri(b),
    aktarimIsi(b, ONCEKI_AY),
    ayKapanisiIsi(b, ONCEKI_AY),
  ];
  return liste.filter((i): i is Is => i !== null);
}

// İşleyiciler

const KIPLER: readonly Kip[] = ['sor', 'taslak', 'islem'];
const AY_BICIMI = /^\d{4}-(0[1-9]|1[0-2])$/;

type SoruGovdesi = Partial<Sema<'AsistanSorusu'>> | null;

function kipAl(govde: SoruGovdesi): Kip {
  return govde?.kip && KIPLER.includes(govde.kip) ? govde.kip : 'sor';
}

/** Kaydın kimliğindeki ayı bulur. `2026-11` ya da `ORTAK-2026-11` biçimini tanır. */
function kimliktekiAy(kimlik: string): string | null {
  const eslesme = /([0-9]{4}-(0[1-9]|1[0-2]))$/.exec(kimlik);
  return eslesme?.[1] ?? null;
}

function soruKapsami(b: Baglam, govde: SoruGovdesi): Kapsam {
  const k = govde?.kapsam;
  // Ekran kaydı sözleşmeye uymuyorsa atılır. Tutar ya da gizli alan zaten gelmez.
  const nesne =
    k?.nesne && typeof k.nesne.tur === 'string' && typeof k.nesne.kimlik === 'string'
      ? { tur: k.nesne.tur, kimlik: k.nesne.kimlik }
      : null;
  const kayitSayisi = Array.isArray(k?.kayitlar)
    ? k.kayitlar.filter((x) => typeof x?.tur === 'string' && typeof x?.kimlik === 'string').length
    : 0;
  const nesneAyi = nesne?.tur === 'hakedis-ayi' ? kimliktekiAy(nesne.kimlik) : null;
  const istenenAy = nesneAyi ?? k?.ay;
  const ay = istenenAy && AY_BICIMI.test(istenenAy) ? istenenAy : BU_AY;
  // Ortak kapsamı yalnız personel için geçerlidir. Ortak yalnız kendi verisini görür.
  const istenenOrtak = k?.ortak_kodu;
  const ortakKodu = personelMi(b) && istenenOrtak?.startsWith(`${b.proje}-`) ? istenenOrtak : null;
  return { ay, ortakKodu, kayitSayisi, nesne };
}

/**
 * Ekran bağlamı araç girdisine yazılır. Böylece kullanıcı asistanın ekranı gördüğünü bilir.
 * Yalnız kayıt sayısı ve kaydın türü yazılır. Kimlik ve tutar yazılmaz.
 */
function baglamiYaz(cevap: Cevap, kapsam: Kapsam): Cevap {
  if (kapsam.kayitSayisi === 0 && !kapsam.nesne) return cevap;
  const ek: Record<string, string> = {};
  if (kapsam.kayitSayisi > 0) ek.ekrandaki_kayit = `${kapsam.kayitSayisi} kayıt`;
  if (kapsam.nesne) ek.secili_kayit = kapsam.nesne.tur;
  return { ...cevap, adimlar: cevap.adimlar.map((a) => ({ ...a, girdi: { ...a.girdi, ...ek } })) };
}

/** Soruyu kapsamıyla cevaplar ve ekran bağlamını araç girdisine yazar. */
function kapsamlaCevapla(b: Baglam, govde: SoruGovdesi, soru: string): Cevap {
  // Örnek asistanın bütün cevapları hakediş, ödeme ve karar bilgisi taşır.
  if (!b.hakedisGorur) return reddet(HAKEDIS_KAPALI);
  const kapsam = soruKapsami(b, govde);
  return baglamiYaz(cevapla(b, soru, kipAl(govde), kapsam), kapsam);
}

// Çalışmalar ve olay akışı (bağlantı noktası 2. sürüm)

type AkisOlayi = Sema<'AsistanAkisOlayi'>;
type PlanliOlay = { zaman: number; olay: Omit<AkisOlayi, 'sira'> };
type Calisma = {
  kod: string;
  sahip: string;
  baslangic: number;
  plan: PlanliOlay[];
};

/**
 * Olayların gecikmesi. Örnek asistan gerçek bir sunucu gibi zamanla cevap verir.
 * Testlerde bekleme yoktur. Böylece birim testleri yavaşlamaz.
 */
const HIZ = import.meta.env.MODE === 'test' ? 0 : 1;
const ADIM_SURESI = 650;
const PARCA_ARASI = 45;

const calismaAnahtarlari = new Map<string, string>();
let calismaSayaci = 0;

/**
 * Örnek sunucunun çalışma deposu. Gerçek sunucu çalışmaları saklar.
 * Örnek sunucu sayfanın içinde çalışır. Bu yüzden çalışmalar sekmenin deposuna da yazılır.
 * Böylece sayfa yenilense de çalışma kaybolmaz ve akış kaldığı yerden sürer.
 */
const DEPO_ANAHTARI = 'sp-ornek-asistan-calismalari';
const calismalar = new Map<string, Calisma>();

function sekmeDeposu(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

function calismaBul(kod: string): Calisma | undefined {
  const bellekte = calismalar.get(kod);
  if (bellekte) return bellekte;
  try {
    const ham = sekmeDeposu()?.getItem(DEPO_ANAHTARI);
    const kayitlar = ham ? (JSON.parse(ham) as Record<string, Calisma>) : {};
    const kayit = kayitlar[kod];
    if (kayit) calismalar.set(kod, kayit);
    return kayit;
  } catch {
    return undefined;
  }
}

/** Yalnız son beş çalışma saklanır. Depo dolmaz. */
function calismaSakla(c: Calisma): void {
  calismalar.set(c.kod, c);
  try {
    const depo = sekmeDeposu();
    if (!depo) return;
    const ham = depo.getItem(DEPO_ANAHTARI);
    const kayitlar = ham ? (JSON.parse(ham) as Record<string, Calisma>) : {};
    kayitlar[c.kod] = c;
    const son = Object.values(kayitlar)
      .sort((x, y) => y.baslangic - x.baslangic)
      .slice(0, 5);
    depo.setItem(DEPO_ANAHTARI, JSON.stringify(Object.fromEntries(son.map((k) => [k.kod, k]))));
  } catch {
    // Depo kapalıysa çalışma yalnız bellekte durur.
  }
}

function sahipKimligi(b: Baglam): string {
  return `${b.oturum.kullanici.eposta}|${b.proje}|${b.rol}`;
}

/** Metni iki üç kelimelik parçalara böler. Parçalar birleşince metin aynen çıkar. */
function metinParcalari(metin: string): string[] {
  const kelimeler = metin.match(/\S+\s*/g) ?? [];
  const parcalar: string[] = [];
  for (let i = 0; i < kelimeler.length; i += 3) parcalar.push(kelimeler.slice(i, i + 3).join(''));
  return parcalar;
}

/**
 * Kurallı cevabı zamanlı olaylara çevirir.
 * Adım önce "başladı" sonra "tamamlandı" olur. Metin parça parça gelir. Sonra kartlar ve kaynaklar gelir.
 * Kaynak kartı akışa girmez. Kaynakları ekran cevabın altında kendisi gösterir.
 */
function olayPlani(kod: string, cevap: Cevap): PlanliOlay[] {
  const plan: PlanliOlay[] = [];
  let t = 0;
  const ekle = (gecikme: number, olay: Omit<AkisOlayi, 'sira'>) => {
    t += gecikme * HIZ;
    plan.push({ zaman: t, olay });
  };
  ekle(0, { tur: 'calisma_basladi', calisma_kodu: kod });
  ekle(0, { tur: 'durum', asama: 'kuyrukta' });
  ekle(250, { tur: 'durum', asama: 'calisiyor' });
  cevap.adimlar.forEach((a, i) => {
    const adimNo = i + 1;
    ekle(150, {
      tur: 'adim',
      adim: {
        adim_no: adimNo,
        arac: a.arac,
        durum: 'basladi',
        aciklama: a.aciklama,
        girdi: a.girdi,
      },
    });
    ekle(ADIM_SURESI, {
      tur: 'adim',
      adim: {
        adim_no: adimNo,
        arac: a.arac,
        durum: a.durum,
        aciklama: a.aciklama,
        girdi: a.girdi,
        sonuc: a.sonuc,
      },
    });
  });
  for (const parca of metinParcalari(cevap.cevap)) ekle(PARCA_ARASI, { tur: 'metin', parca });
  for (const kart of cevap.kartlar) {
    if (kart.katalog_kimligi !== 'kaynak') ekle(120, { tur: 'kart', kart });
  }
  for (const kaynak of cevap.kaynaklar) ekle(60, { tur: 'kaynak', kaynak });
  if (cevap.karar) ekle(80, { tur: 'karar_gerekli', karar: cevap.karar });
  ekle(80, { tur: 'bitti', bitti: { sonuc: 'tamam', uretim: 'kural', zaman: ZAMAN } });
  return plan;
}

function calismaKur(sahip: string, cevap: Cevap): Calisma {
  calismaSayaci += 1;
  // Kod sayfa yenilense de tekrar etmez. Örnek sunucu sayacı her yüklemede sıfırlanır.
  const kod = `calisma-${Date.now().toString(36)}-${calismaSayaci}`;
  const calisma: Calisma = { kod, sahip, baslangic: Date.now(), plan: olayPlani(kod, cevap) };
  calismaSakla(calisma);
  return calisma;
}

/** Şu ana kadar yazılmış olaylar. Sıra numarası plandaki yerdir. */
function yazilanOlaylar(c: Calisma, simdi: number): AkisOlayi[] {
  const gecen = simdi - c.baslangic;
  return c.plan
    .map((p, i): [PlanliOlay, AkisOlayi] => [p, { ...p.olay, sira: i + 1 }])
    .filter(([p]) => p.zaman <= gecen)
    .map(([, o]) => o);
}

function calismaBittiMi(c: Calisma, simdi: number): boolean {
  return (c.plan.at(-1)?.zaman ?? 0) <= simdi - c.baslangic;
}

/** Henüz yazılmamış olayları siler. Sona "durduruldu" sonucu taşıyan bitti olayı ekler. */
function calismayiDurdur(c: Calisma, simdi: number): void {
  if (calismaBittiMi(c, simdi)) return;
  const gecen = simdi - c.baslangic;
  c.plan = [
    ...c.plan.filter((p) => p.zaman <= gecen),
    {
      zaman: gecen,
      olay: { tur: 'bitti', bitti: { sonuc: 'durduruldu', uretim: 'kural', zaman: ZAMAN } },
    },
  ];
  calismaSakla(c);
}

function cerceve(olay: AkisOlayi): string {
  return `id: ${olay.sira}\nevent: ${olay.tur}\ndata: ${JSON.stringify(olay)}\n\n`;
}

function uyu(ms: number): Promise<void> {
  return new Promise((coz) => setTimeout(coz, ms));
}

/** Olayları zamanı gelince SSE çerçevesi olarak gönderir. `bitti` gönderilince akış kapanır. */
function olayAkisi(c: Calisma, sonra: number, sinyal: AbortSignal): ReadableStream<Uint8Array> {
  const kodlayici = new TextEncoder();
  let kapandi = false;
  return new ReadableStream<Uint8Array>({
    async start(denetci) {
      denetci.enqueue(kodlayici.encode('retry: 1000\n\n'));
      let son = sonra;
      while (!kapandi && !sinyal.aborted) {
        const simdi = Date.now();
        const yeni = yazilanOlaylar(c, simdi).filter((o) => o.sira > son);
        for (const olay of yeni) {
          denetci.enqueue(kodlayici.encode(cerceve(olay)));
          son = olay.sira;
        }
        if (yeni.at(-1)?.tur === 'bitti' || (yeni.length === 0 && c.plan.length <= son)) {
          denetci.close();
          return;
        }
        const sonraki = c.plan[son]?.zaman ?? 0;
        // Durdurma isteği planı değiştirebilir. Bu yüzden en çok 150 ms beklenir.
        await uyu(Math.max(0, Math.min(150, c.baslangic + sonraki - Date.now())));
      }
      if (!kapandi) denetci.close();
    },
    cancel() {
      kapandi = true;
    },
  });
}

export const asistanIsleyicileri: HttpHandler[] = [
  // Bu uç `api/paths/asistan.yaml#/oneriler` sözleşmesine uyar (C3).
  http.get(`${API}/asistan/oneriler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    if (!b.hakedisGorur) return yanit({ oneriler: [] } satisfies Sema<'AsistanOneriListesi'>);
    const sorgu = new URL(request.url).searchParams;
    const istenenAy = sorgu.get('ay');
    if (istenenAy !== null && !AY_BICIMI.test(istenenAy)) {
      return hata(400, 'ay-gecersiz', 'Ay YYYY-AA biçiminde olmalı.');
    }
    const nesneTuru = sorgu.get('nesne_turu');
    const nesneKimligi = sorgu.get('nesne_kimligi');
    return yanit({
      oneriler: onerileriKur(b, {
        ekran: sorgu.get('adres'),
        ay: istenenAy ?? BU_AY,
        nesne: nesneTuru && nesneKimligi ? { tur: nesneTuru, kimlik: nesneKimligi } : null,
      }),
    } satisfies Sema<'AsistanOneriListesi'>);
  }),

  // Bu uç `api/paths/asistan.yaml#/geri_bildirim` sözleşmesine uyar (C11).
  http.post(`${API}/asistan/geri-bildirim`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = (await request.json().catch(() => null)) as Partial<
      Sema<'AsistanGeriBildirimi'>
    > | null;
    const mesaj = govde?.mesaj?.trim();
    if (!mesaj || (govde?.deger !== 'iyi' && govde?.deger !== 'kotu')) {
      return hata(400, 'geri-bildirim-gecersiz', 'Geri bildirimde cevap ve değer olmalı.');
    }
    const neden = govde.neden?.trim().slice(0, 280);
    return yanit(
      geriBildirimKaydet(sahipKimligi(b), {
        mesaj,
        deger: govde.deger,
        ...(neden ? { neden } : {}),
      }),
      202,
    );
  }),

  // Bu uç `api/paths/asistan.yaml#/arama` sözleşmesine uyar (C12).
  http.get(`${API}/asistan/arama`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = (new URL(request.url).searchParams.get('q') ?? '').trim();
    if (sorgu.length < ARAMA_EN_AZ) {
      return hata(400, 'arama-kisa', 'Lütfen en az 2 harf yazın.');
    }
    return yanit({ sorgu, sonuclar: kayitAra(b, sorgu) } satisfies Sema<'AsistanAramaListesi'>);
  }),

  http.post(`${API}/asistan/sor`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = (await request.json().catch(() => null)) as Partial<Sema<'AsistanSorusu'>> | null;
    const soru = govde?.soru?.trim();
    if (!soru) return hata(400, 'soru-bos', 'Lütfen bir soru yazın.');
    const kip = kipAl(govde);
    // 1. sürüm cevabı karar noktası taşımaz. Karar kartı aynı bağlantıyı zaten gösterir.
    const cevap = kapsamlaCevapla(b, govde, soru);
    return yanit({
      soru,
      uretim: 'kural',
      kip,
      zaman: ZAMAN,
      cevap: cevap.cevap,
      kaynaklar: cevap.kaynaklar,
      kartlar: cevap.kartlar,
      adimlar: cevap.adimlar.map((a, i) => ({ ...a, sira: i + 1 })),
    } satisfies Sema<'AsistanCevabi'>);
  }),

  http.post(`${API}/asistan/calismalar`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = (await request.json().catch(() => null)) as Partial<Sema<'AsistanSorusu'>> | null;
    const soru = govde?.soru?.trim();
    if (!soru) return hata(400, 'soru-bos', 'Lütfen bir soru yazın.');
    const anahtar = request.headers.get('Idempotency-Key');
    const sahip = sahipKimligi(b);
    const onceki = anahtar ? calismaAnahtarlari.get(`${sahip}|${anahtar}`) : undefined;
    const calisma =
      (onceki ? calismaBul(onceki) : undefined) ??
      calismaKur(sahip, kapsamlaCevapla(b, govde, soru));
    if (anahtar) calismaAnahtarlari.set(`${sahip}|${anahtar}`, calisma.kod);
    return yanit(
      {
        kod: calisma.kod,
        akis_adresi: `/asistan/calismalar/${calisma.kod}/olaylar`,
      } satisfies Sema<'AsistanCalismasi'>,
      202,
    );
  }),

  http.get(`${API}/asistan/calismalar/:kod/olaylar`, ({ request, params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const calisma = calismaBul(String(params.kod));
    if (!calisma || calisma.sahip !== sahipKimligi(b)) {
      return hata(404, 'calisma-yok', 'Bu çalışma bulunamadı.');
    }
    const adres = new URL(request.url);
    const sonra = Math.max(0, Number.parseInt(adres.searchParams.get('sonra') ?? '0', 10) || 0);
    if (request.headers.get('Accept')?.includes('application/json')) {
      const olaylar = yazilanOlaylar(calisma, Date.now()).filter((o) => o.sira > sonra);
      return yanit({
        olaylar,
        bitti: olaylar.at(-1)?.tur === 'bitti' || calismaBittiMi(calisma, Date.now()),
      } satisfies Sema<'AsistanAkisOlayListesi'>);
    }
    return new HttpResponse(olayAkisi(calisma, sonra, request.signal), {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        [ORNEK_VERI_BASLIGI]: '1',
      },
    });
  }),

  http.post(`${API}/asistan/calismalar/:kod/iptal`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const calisma = calismaBul(String(params.kod));
    if (!calisma || calisma.sahip !== sahipKimligi(b)) {
      return hata(404, 'calisma-yok', 'Bu çalışma bulunamadı.');
    }
    calismayiDurdur(calisma, Date.now());
    return bosYanit(204);
  }),

  // Bu uç `api/paths/asistan.yaml#/isler` sözleşmesine uyar.
  http.get(`${API}/asistan/isler`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit({ isler: isler(b) });
  }),
];
