/**
 * "Bu neden böyle?" ucunun ortak, müşteri ve senaryo açıklamaları (C1 sözleşmesi).
 *
 * Örnek API sunucu gibi davranır. Cümleleri var olan örnek sunucu işlevlerinden kurar.
 * Burada yeni tutar uydurulmaz. Her tutar örnek veri dosyalarından gelir.
 * Açıklamayı kural üretir. Kullanıcının göremediği kayıt için `null` döner.
 */
import { HttpResponse } from 'msw';
import { musteriIzi } from './musteriler';
import { ortakIzi } from './ortaklar';
import { senaryoKaydi } from './senaryolar';
import type { Sema } from './tipler';
import { meta, turler } from './veri';
import { baglamAl, personelBaglami, type Baglam, type OrnekYanit } from './yardimci';

type Aciklama = Sema<'Aciklama'>;
type Kaynak = Sema<'AciklamaKaynagi'>;

const NESNELER = ['ortak', 'musteri', 'senaryo'] as const;
type YonetimNesnesi = (typeof NESNELER)[number];

export function yonetimNesnesiMi(nesne: string): nesne is YonetimNesnesi {
  return (NESNELER as readonly string[]).includes(nesne);
}

function cevap(
  nesne: YonetimNesnesi,
  kimlik: string,
  cumleler: Array<{ blok: string; aciklama: string; kural_surumu?: number | null }>,
  kaynaklar: Kaynak[],
  ozet?: string,
): Aciklama {
  return {
    nesne,
    kimlik,
    ozet_cumlesi: ozet ?? cumleler[0]?.aciklama ?? '',
    iz: cumleler.map((c, i) => ({
      sira: i + 1,
      blok: c.blok,
      kural_surumu: c.kural_surumu ?? null,
      girdi: {},
      sonuc: {},
      aciklama: c.aciklama,
    })),
    kaynaklar,
    veri_zamani: meta.bugun,
    uretim: 'kural',
  };
}

function kuralKaynagi(b: Baglam, turKodu: string, surum: number): Kaynak {
  const tur = turler.find((t) => t.kod === turKodu);
  return {
    tur: 'kural-seti',
    kimlik: `${turKodu}-${surum}`,
    surum,
    baslik: tur ? `${tur.ad} kural seti, ${surum}. sürüm` : `Kural seti, ${surum}. sürüm`,
    adres: b.personel ? `/yonetim/turler/${turKodu}/kurallar/${surum}` : null,
  };
}

function ortakAciklamasi(b: Baglam, kod: string): Aciklama | null {
  const iz = ortakIzi(b, kod);
  if (!iz) return null;
  const { ortak, cumleler } = iz;
  const adimlar = [
    {
      blok: 'tur',
      aciklama: `${ortak.ad} “${ortak.tur_adi}” türünde bir çözüm ortağıdır.`,
      kural_surumu: meta.kural_surumu,
    },
    ...cumleler.map((aciklama) => ({ blok: 'performans', aciklama })),
  ];
  const toplam = cumleler.find((c) => c.startsWith('Şimdiye kadar'));
  const ozet = toplam
    ? `${ortak.ad} ${toplam.charAt(0).toLocaleLowerCase('tr')}${toplam.slice(1)}`
    : undefined;
  return cevap(
    'ortak',
    kod,
    adimlar,
    [
      {
        tur: 'ortak',
        kimlik: ortak.kod,
        surum: null,
        baslik: `${ortak.ad} kaydı`,
        adres: `/yonetim/ortaklar/${ortak.kod}`,
      },
      kuralKaynagi(b, ortak.tur, meta.kural_surumu),
    ],
    ozet,
  );
}

function musteriAciklamasi(b: Baglam, kod: string): Aciklama | null {
  const iz = musteriIzi(b, kod);
  if (!iz) return null;
  return cevap(
    'musteri',
    kod,
    iz.cumleler.map((aciklama) => ({ blok: 'musteri', aciklama })),
    [
      {
        tur: 'musteri',
        kimlik: iz.musteri.kod,
        surum: null,
        baslik: `${iz.musteri.ad} kaydı`,
        adres: `/musteriler/${iz.musteri.kod}`,
      },
    ],
    iz.cumleler.find((c) => c.includes('ödedi')),
  );
}

function senaryoAciklamasi(b: Baglam, no: string): Aciklama | null {
  const s = senaryoKaydi(b.proje, no);
  if (!s) return null;
  const adimlar = [
    { blok: 'senaryo', aciklama: s.aciklama },
    { blok: 'eski-kural', aciklama: s.eski_kural },
    { blok: 'yeni-kural', aciklama: s.yeni_kural, kural_surumu: s.kural_surumu },
  ];
  if (s.ozet_cumlesi) adimlar.push({ blok: 'sonuc', aciklama: s.ozet_cumlesi });
  adimlar.push({
    blok: 'benzetim',
    aciklama: 'Bu bir benzetimdir. Kimseye ödeme yapılmadı.',
  });
  const kaynaklar = s.kural_surumu === null ? [] : [kuralKaynagi(b, s.tur, s.kural_surumu)];
  return cevap('senaryo', no, adimlar, kaynaklar, s.ozet_cumlesi ?? undefined);
}

/** Ortak ve senaryo yalnız yönetim ekibine açıktır. Müşteriyi ortak da kendi kapsamında görür. */
export function yonetimAciklamasi(
  nesne: YonetimNesnesi,
  kimlik: string,
): Aciklama | null | OrnekYanit {
  const b = nesne === 'musteri' ? baglamAl() : personelBaglami();
  if (b instanceof HttpResponse) return b;
  if (nesne === 'ortak') return ortakAciklamasi(b, kimlik);
  if (nesne === 'musteri') return musteriAciklamasi(b, kimlik);
  return senaryoAciklamasi(b, kimlik);
}
