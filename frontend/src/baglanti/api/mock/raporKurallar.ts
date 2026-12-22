/**
 * Kural ve ortak türü raporları: senaryo, kural sürümü, ortak türü, tür matrisi ve
 * iki türün karşılaştırması. Yalnız yönetim ekibi açar.
 *
 * Tutarlar örnek veri dosyalarından ve var olan örnek sunucu işlevlerinden gelir.
 * Taslak kuralın tutarını yalnız senaryo hesaplar. Senaryo yoksa rapor şimdiki tutarları gösterir.
 */
import { ayMetni, haftaGunluTarih, kurus, tutarMetni } from './bicim';
import { ortakAyiOzeti } from './hakedis';
import { kuralBul, kuralDurumu, yururluktekiKural } from './kurallar';
import {
  aralik,
  kuralKaynagi,
  rapor,
  sutun,
  type Cift,
  type Grafik,
  type Kaynak,
  type Rapor,
  type Satir,
} from './raporOrtak';
import { senaryoKaydi } from './senaryolar';
import type { OrtakTuruKaydi, Proje, Sema } from './tipler';
import { karlilik, meta, ortaklar } from './veri';
import { BU_AY, type Baglam } from './yardimci';

// ---------------------------------------------------------------------------
// Senaryo
// ---------------------------------------------------------------------------

export function senaryoRaporu(b: Baglam, nesne: string, kimlik: string, no: string): Rapor | null {
  const s = senaryoKaydi(b.proje, no);
  if (!s || s.durum !== 'tamamlandi' || s.aylar.length === 0) return null;
  const aylar = s.aylar.slice(-12);
  const yon = (fark: number) => (fark < 0 ? 'daha az' : 'daha fazla');
  const ciftler: Cift[] = [];
  if (s.toplam.fark !== 0) {
    ciftler.push({
      neden: s.yeni_kural,
      sonuc: `Bu dönemde toplam ${tutarMetni(Math.abs(s.toplam.fark))} ${yon(s.toplam.fark)} ödenirdi.`,
    });
  }
  for (const d of s.en_buyuk_degisiklikler.slice(0, 3)) {
    if (d.fark === 0) continue;
    ciftler.push({
      neden: `Taslak kural ${d.etiket} için de geçerli olurdu.`,
      sonuc: `${d.etiket} ${tutarMetni(Math.abs(d.fark))} ${yon(d.fark)} alırdı.`,
    });
  }
  const tur = kuralDurumu().turler.find((t) => t.kod === s.tur);
  return rapor(nesne, kimlik, {
    baslik: `Son ${aylar.length} ayda iki kuralın tutarı`,
    ozet_cumlesi: s.ozet_cumlesi,
    grafik: {
      tur: 'cizgi',
      ozet: `Grafik son ${aylar.length} ayda şimdiki kuralla ve taslak kuralla ödenecek tutarı gösterir.`,
      etiketler: aylar.map((a) => ayMetni(a.ay)),
      seriler: [
        { ad: 'Şimdiki kural', degerler: aylar.map((a) => a.eski_tutar) },
        { ad: 'Taslak kural', degerler: aylar.map((a) => a.yeni_tutar) },
      ],
      birim: 'tl',
    },
    tablo: {
      sutunlar: [
        sutun('ay', 'Ay', 'ay'),
        sutun('eski', 'Şimdiki kural', 'tutar'),
        sutun('yeni', 'Taslak kural', 'tutar'),
        sutun('fark', 'Fark', 'tutar'),
      ],
      satirlar: aylar.map((a) => ({
        ay: a.ay,
        eski: a.eski_tutar,
        yeni: a.yeni_tutar,
        fark: a.fark,
      })),
    },
    neden_sonuc: ciftler,
    kaynaklar: [
      {
        tur: 'kural-seti',
        kimlik: `${s.tur}-${s.kural_surumu ?? meta.kural_surumu}`,
        surum: s.kural_surumu,
        baslik: tur ? `${tur.ad} kural seti` : 'Kural seti',
        adres:
          s.kural_surumu === null ? null : `/yonetim/turler/${s.tur}/kurallar/${s.kural_surumu}`,
      },
    ],
  });
}

// ---------------------------------------------------------------------------
// Türün ayları: tür, kural sürümü ve karar raporlarının ortak gövdesi
// ---------------------------------------------------------------------------

function turBul(kod: string): OrtakTuruKaydi | undefined {
  return kuralDurumu().turler.find((t) => t.kod === kod);
}

function turunOrtaklari(proje: Proje, turKodu: string): Sema<'Ortak'>[] {
  return ortaklar.filter((o) => o.proje === proje && o.tur === turKodu);
}

/** Ödeme biçimine göre kazancın adı. Ücretsiz kullanımda kazanç ay sayısıdır. */
function kazancAdi(bicim: Sema<'OdemeBicimi'>): string {
  if (bicim === 'bordro') return 'Prim';
  if (bicim === 'ucretsiz_kullanim') return 'Ücretsiz ay';
  return 'Hakediş';
}

/** Kazancı yazar: tutar ya da ücretsiz kullanım ayı. */
function kazancMetni(bicim: Sema<'OdemeBicimi'>, deger: number): string {
  if (bicim === 'ucretsiz_kullanim') return `${deger} ay ücretsiz kullanım`;
  return `${tutarMetni(deger)} ${bicim === 'bordro' ? 'prim' : 'hakediş'}`;
}

interface TurAylari {
  bicim: Sema<'OdemeBicimi'>;
  grafik: Grafik;
  tablo: Rapor['tablo'];
  /** Aylardaki toplam kazanç. Ücretsiz kullanımda ay sayısıdır. */
  toplam: number;
  /** En az bir ay kazanç alan ortak sayısı. */
  kazanan: number;
}

/**
 * Bir türdeki ortakların aylık toplam kazancı. Her ortağın ayı hakediş ayı işlevinden gelir.
 * Kazanan ortak, o ay kazancı sıfır olmayan ortaktır.
 */
function turAylari(proje: Proje, tur: OrtakTuruKaydi, aylar: string[]): TurAylari {
  const kodlar = turunOrtaklari(proje, tur.kod).map((o) => o.kod);
  const bicim = tur.odeme_bicimi;
  const kazananlar = new Set<string>();
  const satirlar = aylar.map((ay) => {
    let toplam = 0;
    let kazanan = 0;
    for (const kod of kodlar) {
      const o = ortakAyiOzeti(kod, ay);
      const deger = bicim === 'ucretsiz_kullanim' ? (o.ucretsiz_ay ?? 0) : o.toplam_hakedis;
      if (deger === 0) continue;
      kazanan += 1;
      kazananlar.add(kod);
      toplam += deger;
    }
    return { ay, kazanan, toplam: bicim === 'ucretsiz_kullanim' ? toplam : kurus(toplam) };
  });
  const toplam = satirlar.reduce((t, s) => t + s.toplam, 0);
  const ad = kazancAdi(bicim);
  return {
    bicim,
    toplam: bicim === 'ucretsiz_kullanim' ? toplam : kurus(toplam),
    kazanan: kazananlar.size,
    grafik: {
      tur: 'cubuk',
      ozet: `Grafik “${tur.ad}” türündeki ortakların son ${aylar.length} aydaki toplam kazancını gösterir.`,
      etiketler: aylar.map(ayMetni),
      seriler: [{ ad, degerler: satirlar.map((s) => s.toplam) }],
      birim: bicim === 'ucretsiz_kullanim' ? 'adet' : 'tl',
    },
    tablo: {
      sutunlar: [
        sutun('ay', 'Ay', 'ay'),
        sutun('ortak', 'Kazanan ortak', 'metin'),
        sutun('toplam', ad, bicim === 'ucretsiz_kullanim' ? 'metin' : 'tutar'),
      ],
      satirlar: satirlar.map((s): Satir => ({
        ay: s.ay,
        ortak: `${s.kazanan} ortak`,
        toplam: bicim === 'ucretsiz_kullanim' ? `${s.toplam} ay` : s.toplam,
      })),
    },
  };
}

/** Türün yürürlükteki kural setinin kaynağı. Yürürlükte sürüm yoksa örnek verinin sürümü. */
function turKaynagi(b: Baglam, turKodu: string): Kaynak {
  return kuralKaynagi(b, turKodu, yururluktekiKural(b.proje, turKodu)?.surum);
}

// ---------------------------------------------------------------------------
// Ortak türü
// ---------------------------------------------------------------------------

/**
 * Türün raporu: son 12 ayda türdeki ortakların kazancı, ortak sayısı ve kârlılık.
 * Karar raporu da bunu kullanır. O zaman özet kararın cümlesidir.
 */
export function ortakTuruRaporu(
  b: Baglam,
  nesne: string,
  kimlik: string,
  turKodu: string,
  ozet?: string,
): Rapor | null {
  const tur = turBul(turKodu);
  if (!tur) return null;
  const aylar = aralik(BU_AY, 12);
  const govde = turAylari(b.proje, tur, aylar);
  const hepsi = turunOrtaklari(b.proje, tur.kod);
  const etkin = hepsi.filter((o) => o.durum === 'etkin').length;
  const kural = yururluktekiKural(b.proje, tur.kod);
  const k = karlilik.find((x) => x.proje === b.proje && x.tur === tur.kod);
  const ciftler: Cift[] = [
    hepsi.length > 0
      ? {
          neden: `“${tur.ad}” türünde ${hepsi.length} ortak var.`,
          sonuc: `Bu ortaklardan ${etkin} ortak şu an etkin.`,
        }
      : { neden: `“${tur.ad}” türünde henüz ortak yok.`, sonuc: 'Bu tür için kazanç doğmadı.' },
  ];
  if (kural && hepsi.length > 0) {
    ciftler.push({
      neden: `Kazanç “${tur.ad}” kural setinin ${kural.surum}. sürümüyle hesaplanır.`,
      sonuc: `Son 12 ayda bu türdeki ${govde.kazanan} ortak toplam ${kazancMetni(govde.bicim, govde.toplam)} kazandı.`,
      kaynak: turKaynagi(b, tur.kod),
    });
  }
  if (k) {
    ciftler.push(
      {
        neden: `Bu türdeki ortaklar ${k.musteri_sayisi} müşteri getirdi.`,
        sonuc: `Bu müşteriler toplam ${tutarMetni(k.ciro)} ödedi.`,
      },
      {
        neden: `Bu ortaklara toplam ${tutarMetni(k.ortak_maliyeti)} ödendi.`,
        sonuc: `Ciroden şirkete ${tutarMetni(k.sirkete_kalan)} kaldı.`,
      },
    );
  }
  const kaynaklar: Kaynak[] = [turKaynagi(b, tur.kod)];
  if (k) {
    kaynaklar.push({
      tur: 'karlilik',
      kimlik: `${b.proje}-${tur.kod}`,
      surum: null,
      baslik: 'Kârlılık raporu',
      adres: '/yonetim/karlilik',
    });
  }
  return rapor(nesne, kimlik, {
    baslik: `“${tur.ad}” türünün son 12 ayı`,
    ozet_cumlesi:
      ozet ??
      `“${tur.ad}” türündeki ortaklar son 12 ayda toplam ${kazancMetni(govde.bicim, govde.toplam)} kazandı.`,
    grafik: govde.grafik,
    tablo: govde.tablo,
    neden_sonuc: ciftler,
    kaynaklar,
  });
}

// ---------------------------------------------------------------------------
// Kural sürümü
// ---------------------------------------------------------------------------

const SURUM_DURUMU: Record<Sema<'KuralSetiDurumu'>, { neden: string; sonuc: string }> = {
  taslak: {
    neden: 'Bu sürüm henüz bir taslak.',
    sonuc: 'Taslak yayınlanana kadar tutarlar değişmez.',
  },
  onayli: {
    neden: 'Bu sürüm onaylandı ama henüz yürürlükte değil.',
    sonuc: 'Yürürlük günü gelince yeni hakedişler bu sürümle hesaplanır.',
  },
  yururlukte: {
    neden: 'Bu sürüm şu an yürürlükte.',
    sonuc: 'Yeni hakedişler bu sürümle hesaplanır.',
  },
  eski: {
    neden: 'Bu sürüm artık yürürlükte değil.',
    sonuc: 'Yeni hakedişler bu sürümle hesaplanmaz.',
  },
};

/**
 * Kural sürümünün raporu. Kimlik `TÜR-SÜRÜM` biçimindedir, örneğin `cozum-ortagi-2`.
 * Taslakla bir senaryo çalıştıysa rapor senaryonun tutarlarını gösterir.
 * Senaryo yoksa rapor türün şimdiki tutarlarını gösterir. Taslağın tutarı uydurulmaz.
 */
export function kuralSurumuRaporu(
  b: Baglam,
  nesne: string,
  kimlik: string,
  turKodu: string,
  surum: number,
  ozet?: string,
): Rapor | null {
  const kural = kuralBul(b.proje, turKodu, surum);
  const tur = turBul(turKodu);
  if (!kural || !tur) return null;
  if (kural.son_senaryo_no) {
    const senaryo = senaryoRaporu(b, nesne, kimlik, kural.son_senaryo_no);
    if (senaryo) return ozet ? { ...senaryo, ozet_cumlesi: ozet } : senaryo;
  }
  const aylar = aralik(BU_AY, 12);
  const govde = turAylari(b.proje, tur, aylar);
  const durum = SURUM_DURUMU[kural.durum];
  const ciftler: Cift[] = [
    {
      neden:
        kural.durum === 'yururlukte' && kural.yururluk_tarihi
          ? `Bu sürüm ${haftaGunluTarih(kural.yururluk_tarihi)} günü yürürlüğe girdi.`
          : durum.neden,
      sonuc: durum.sonuc,
      kaynak: kuralKaynagi(b, turKodu, surum),
    },
  ];
  for (const degisiklik of kural.degisiklikler.slice(0, 3)) {
    if (degisiklik === 'İlk sürüm.') continue;
    ciftler.push({
      neden: degisiklik,
      sonuc:
        kural.durum === 'taslak'
          ? 'Bu değişiklik taslak yayınlanınca geçerli olur.'
          : 'Bu değişiklik bu sürümle geçerli oldu.',
    });
  }
  // Örnek verideki bütün aylar tek sürümle hesaplandı. Yalnız o sürüm için tutar söylenir.
  if (kural.surum === meta.kural_surumu && kural.durum === 'yururlukte' && govde.kazanan > 0) {
    ciftler.push({
      neden: `Son 12 ayda bu türde ${govde.kazanan} ortak kazanç aldı.`,
      sonuc: `Bu sürümle toplam ${kazancMetni(govde.bicim, govde.toplam)} hesaplandı.`,
    });
  }
  if (kural.durum === 'taslak') {
    ciftler.push({
      neden: 'Bu taslakla henüz senaryo çalışmadı.',
      sonuc: 'Taslağın tutara etkisi henüz bilinmiyor.',
    });
  }
  const yururlukteki = yururluktekiKural(b.proje, turKodu);
  const kaynaklar: Kaynak[] = [kuralKaynagi(b, turKodu, surum)];
  if (yururlukteki && yururlukteki.surum !== surum) {
    kaynaklar.push(kuralKaynagi(b, turKodu, yururlukteki.surum));
  }
  return rapor(nesne, kimlik, {
    baslik: `“${tur.ad}” türünün son 12 ayı`,
    ozet_cumlesi:
      ozet ??
      (kural.durum === 'taslak'
        ? `“${tur.ad}” kural setinin ${surum}. sürümü henüz taslak.`
        : `“${tur.ad}” türündeki ortaklar son 12 ayda toplam ${kazancMetni(govde.bicim, govde.toplam)} kazandı.`),
    grafik: govde.grafik,
    tablo: govde.tablo,
    neden_sonuc: ciftler,
    kaynaklar,
  });
}

// ---------------------------------------------------------------------------
// Tür matrisi ve iki türün karşılaştırması
// ---------------------------------------------------------------------------

/** Bütün türlerin yürürlükteki kural bloklarının sayısı. Rapor sayıya dayanır, tutar içermez. */
export function turMatrisiRaporu(b: Baglam, kimlik: string): Rapor | null {
  const satirlar = kuralDurumu()
    .turler.map((t) => {
      const kural = yururluktekiKural(b.proje, t.kod);
      return {
        tur: t,
        surum: kural?.surum ?? null,
        blok: kural?.bloklar.length ?? 0,
        ortak: turunOrtaklari(b.proje, t.kod).length,
      };
    })
    .filter((s) => s.surum !== null);
  if (satirlar.length === 0) return null;
  const enCok = [...satirlar].sort((x, y) => y.blok - x.blok)[0];
  return rapor('tur-matrisi', kimlik, {
    baslik: 'Türlere göre kural bloğu sayısı',
    ozet_cumlesi: `${satirlar.length} ortak türünden en çok kural bloğu “${enCok?.tur.ad ?? ''}” türünde.`,
    grafik: {
      tur: 'cubuk',
      ozet: 'Grafik her türün yürürlükteki kural setinde kaç blok olduğunu gösterir.',
      etiketler: satirlar.map((s) => s.tur.ad),
      seriler: [{ ad: 'Kural bloğu', degerler: satirlar.map((s) => s.blok) }],
      birim: 'adet',
    },
    tablo: {
      sutunlar: [
        sutun('tur', 'Ortak türü', 'metin'),
        sutun('blok', 'Kural bloğu', 'metin'),
        sutun('ortak', 'Ortak sayısı', 'metin'),
        sutun('surum', 'Yürürlükteki sürüm', 'metin'),
      ],
      satirlar: satirlar.map((s) => ({
        tur: s.tur.ad,
        blok: `${s.blok} blok`,
        ortak: `${s.ortak} ortak`,
        surum: `${s.surum ?? 0}. sürüm`,
      })),
    },
    neden_sonuc: satirlar.slice(0, 4).map((s) => ({
      neden: `“${s.tur.ad}” kural setinde ${s.blok} blok var.`,
      sonuc: `Bu türdeki ${s.ortak} ortağın kazancı bu bloklarla hesaplanır.`,
      kaynak: kuralKaynagi(b, s.tur.kod, s.surum ?? undefined),
    })),
    kaynaklar: satirlar.slice(0, 4).map((s) => kuralKaynagi(b, s.tur.kod, s.surum ?? undefined)),
  });
}

/** İki türün kârlılığı yan yana. Kimlik `SOL--SAĞ` biçimindedir. */
export function turKarsilastirmasiRaporu(b: Baglam, kimlik: string): Rapor | null {
  const [solKod, sagKod] = kimlik.split('--');
  const sol = solKod ? turBul(solKod) : undefined;
  const sag = sagKod ? turBul(sagKod) : undefined;
  if (!sol || !sag) return null;
  const turlar = [sol, sag].map((t) => {
    const k = karlilik.find((x) => x.proje === b.proje && x.tur === t.kod);
    return {
      tur: t,
      ortak: turunOrtaklari(b.proje, t.kod).length,
      musteri: k?.musteri_sayisi ?? 0,
      ciro: k?.ciro ?? 0,
      maliyet: k?.ortak_maliyeti ?? 0,
      kalan: k?.sirkete_kalan ?? 0,
    };
  });
  const ciftler: Cift[] = turlar.flatMap((x) => [
    {
      neden: `“${x.tur.ad}” türündeki ortaklar ${x.musteri} müşteri getirdi.`,
      sonuc: `Bu müşteriler toplam ${tutarMetni(x.ciro)} ödedi.`,
    },
    {
      neden: `“${x.tur.ad}” türündeki ortaklara ${tutarMetni(x.maliyet)} ödendi.`,
      sonuc: `Bu türden şirkete ${tutarMetni(x.kalan)} kaldı.`,
    },
  ]);
  return rapor('tur-karsilastirmasi', kimlik, {
    baslik: `“${sol.ad}” ve “${sag.ad}” türlerinin kârlılığı`,
    ozet_cumlesi: `“${sol.ad}” türünden şirkete ${tutarMetni(turlar[0]?.kalan ?? 0)}, “${sag.ad}” türünden ${tutarMetni(turlar[1]?.kalan ?? 0)} kaldı.`,
    grafik: {
      tur: 'cubuk',
      ozet: 'Grafik iki türde ortaklara ödenen tutarı ve şirkete kalan tutarı gösterir.',
      etiketler: turlar.map((x) => x.tur.ad),
      seriler: [
        { ad: 'Ortaklara ödenen', degerler: turlar.map((x) => x.maliyet) },
        { ad: 'Şirkete kalan', degerler: turlar.map((x) => x.kalan) },
      ],
      birim: 'tl',
    },
    tablo: {
      sutunlar: [
        sutun('tur', 'Ortak türü', 'metin'),
        sutun('ortak', 'Ortak sayısı', 'metin'),
        sutun('musteri', 'Müşteri', 'metin'),
        sutun('ciro', 'Ciro', 'tutar'),
        sutun('maliyet', 'Ortaklara ödenen', 'tutar'),
        sutun('kalan', 'Şirkete kalan', 'tutar'),
      ],
      satirlar: turlar.map((x) => ({
        tur: x.tur.ad,
        ortak: `${x.ortak} ortak`,
        musteri: `${x.musteri} müşteri`,
        ciro: x.ciro,
        maliyet: x.maliyet,
        kalan: x.kalan,
      })),
    },
    neden_sonuc: ciftler,
    kaynaklar: [
      turKaynagi(b, sol.kod),
      turKaynagi(b, sag.kod),
      {
        tur: 'karlilik',
        kimlik: `${b.proje}-${sol.kod}--${sag.kod}`,
        surum: null,
        baslik: 'Kârlılık raporu',
        adres: '/yonetim/karlilik',
      },
    ],
  });
}
