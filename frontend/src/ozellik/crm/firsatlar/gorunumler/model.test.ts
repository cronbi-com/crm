/**
 * Kabul cümlesi: Fırsat listesi yedi görünümle açılır. Görünüm adreste durur.
 * Sayıları, toplamları ve oranları sunucu verir. Ekran yalnız cümleye ve tabloya çevirir.
 */
import i18n from 'i18next';
import { describe, expect, it } from 'vitest';
import {
  GORUNUMLER,
  gorunumOku,
  haftalaraBol,
  huniCumleleri,
  pivotTablosu,
  sureMetni,
  zamanTablosu,
} from './model';

const t = i18n.t.bind(i18n);

describe('görünüm seçimi', () => {
  it('yedi görünüm vardır ve varsayılan panodur', () => {
    expect(GORUNUMLER).toEqual(['pano', 'tablo', 'bolunmus', 'huni', 'pivot', 'takvim', 'zaman']);
    expect(gorunumOku(undefined)).toBe('pano');
    expect(gorunumOku('pivot')).toBe('pivot');
    expect(gorunumOku('olmayan')).toBe('pano');
  });
});

describe('huni cümleleri', () => {
  const huni = {
    adimlar: [
      {
        kod: 'gorusme' as const,
        ad: 'Görüşme',
        ulasan_sayisi: 6,
        ulasan_tutar: 380250.5,
        gecis_orani: null,
      },
      {
        kod: 'teklif' as const,
        ad: 'Teklif',
        ulasan_sayisi: 3,
        ulasan_tutar: 243250.5,
        gecis_orani: 0.5,
      },
      {
        kod: 'kazanildi' as const,
        ad: 'Kazanıldı',
        ulasan_sayisi: 1,
        ulasan_tutar: 18750.5,
        gecis_orani: 0.3333,
      },
    ],
    kaybedilen_sayisi: 1,
    kazanma_orani: 0.1667,
  };

  it('her adımı sayı ve geçiş oranı cümlesiyle verir', () => {
    const m = huniCumleleri(t, huni, false);
    expect(m.adimlar.map((a) => [a.ad, a.ulasanCumlesi, a.gecisCumlesi])).toEqual([
      ['Görüşme', '6 fırsat bu aşamaya ulaştı.', null],
      [
        'Teklif',
        '3 fırsat bu aşamaya ulaştı.',
        'Önceki aşamadaki fırsatların %50 kadarı bu aşamaya geçti.',
      ],
      [
        'Kazanıldı',
        '1 fırsat bu aşamaya ulaştı.',
        'Önceki aşamadaki fırsatların %33,33 kadarı bu aşamaya geçti.',
      ],
    ]);
    expect(m.adimlar[0]?.tutar).toBe(380250.5);
    expect(m.ozet).toEqual([
      'Fırsatlarınızın %16,67 kadarını kazandınız.',
      '1 fırsatı kaybettiniz.',
    ]);
    expect(m.grafikOzeti).toBe('6 fırsat ilk aşamaya ulaştı. 1 fırsat kazanıldı.');
  });

  it('yönetim ekibine projenin cümlelerini verir ve boş huniyi söyler', () => {
    expect(huniCumleleri(t, huni, true).ozet).toEqual([
      'Ortaklar fırsatların %16,67 kadarını kazandı.',
      'Ortaklar 1 fırsat kaybetti.',
    ]);
    const bos = huniCumleleri(t, { adimlar: [], kaybedilen_sayisi: 0, kazanma_orani: null }, false);
    expect(bos.bos).toBe(true);
    expect(bos.grafikOzeti).toBe('Hunide gösterilecek fırsat yok.');
  });
});

describe('özet tablo', () => {
  const pivot = {
    satir_boyutu: 'kurum' as const,
    sutunlar: [
      { kod: 'gorusme' as const, ad: 'Görüşme' },
      { kod: 'teklif' as const, ad: 'Teklif' },
    ],
    satirlar: [
      {
        kod: 'KRM-0001',
        ad: 'Akın Mobilya',
        hucreler: [
          { sutun: 'gorusme' as const, firsat_sayisi: 0, toplam_tutar: 0 },
          { sutun: 'teklif' as const, firsat_sayisi: 1, toplam_tutar: 96000 },
        ],
        firsat_sayisi: 1,
        toplam_tutar: 96000,
      },
    ],
    sutun_toplamlari: [
      { sutun: 'gorusme' as const, firsat_sayisi: 0, toplam_tutar: 0 },
      { sutun: 'teklif' as const, firsat_sayisi: 1, toplam_tutar: 96000 },
    ],
    firsat_sayisi: 1,
    toplam_tutar: 96000,
  };

  it('hücreleri seçilen ölçüyle yazar ve toplamları sunucudan alır', () => {
    const tutarli = pivotTablosu(t, pivot, 'tutar');
    expect(tutarli.sutunlar).toEqual(['Görüşme', 'Teklif']);
    expect(tutarli.satirBasligi).toBe('Kurum');
    expect(tutarli.satirlar[0]).toEqual({
      kod: 'KRM-0001',
      ad: 'Akın Mobilya',
      hucreler: ['0 ₺', '96.000 ₺'],
      toplam: '96.000 ₺',
    });
    expect(tutarli.toplamlar).toEqual(['0 ₺', '96.000 ₺']);
    expect(tutarli.genelToplam).toBe('96.000 ₺');
    const sayili = pivotTablosu(t, pivot, 'sayi');
    expect(sayili.satirlar[0]?.hucreler).toEqual(['0', '1']);
    expect(sayili.genelToplam).toBe('1');
  });
});

describe('takvim ızgarası', () => {
  it('günleri Pazartesi ile başlayan haftalara böler', () => {
    const gunler = [
      { tarih: '2026-11-01', hafta_gunu: 7, bugun: false, olaylar: [] },
      { tarih: '2026-11-02', hafta_gunu: 1, bugun: false, olaylar: [] },
      { tarih: '2026-11-03', hafta_gunu: 2, bugun: true, olaylar: [] },
    ];
    const haftalar = haftalaraBol(gunler);
    expect(haftalar).toHaveLength(2);
    expect(haftalar[0]?.map((g) => g?.tarih ?? null)).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      '2026-11-01',
    ]);
    expect(haftalar[1]?.slice(0, 2).map((g) => g?.tarih)).toEqual(['2026-11-02', '2026-11-03']);
    expect(haftalar[1]).toHaveLength(7);
  });
});

describe('zaman çizelgesi', () => {
  it('süreyi kısa ve uzun biçimde yazar', () => {
    expect(sureMetni(t, 0, 'kisa')).toBe('0 dk');
    expect(sureMetni(t, 45, 'kisa')).toBe('45 dk');
    expect(sureMetni(t, 120, 'kisa')).toBe('2 sa');
    expect(sureMetni(t, 195, 'kisa')).toBe('3 sa 15 dk');
    expect(sureMetni(t, 45, 'uzun')).toBe('45 dakika');
    expect(sureMetni(t, 120, 'uzun')).toBe('2 saat');
    expect(sureMetni(t, 305, 'uzun')).toBe('5 saat 5 dakika');
  });

  it('haftayı gün başlıkları, satırlar ve toplamlarla verir', () => {
    const m = zamanTablosu(t, {
      hafta_baslangici: '2026-11-16',
      onceki_hafta: '2026-11-09',
      sonraki_hafta: '2026-11-23',
      gunler: [
        { tarih: '2026-11-16', hafta_gunu: 1, bugun: false, toplam_dakika: 125 },
        { tarih: '2026-11-17', hafta_gunu: 2, bugun: true, toplam_dakika: 0 },
      ],
      satirlar: [
        {
          kayit_turu: 'firsat',
          kayit_kodu: 'FRS-0003',
          kayit_adi: 'Yıldız Tekstil mağaza paketi',
          hucreler: [
            { tarih: '2026-11-16', dakika: 125 },
            { tarih: '2026-11-17', dakika: 0 },
          ],
          toplam_dakika: 125,
        },
      ],
      toplam_dakika: 125,
    });
    expect(m.baslik).toBe('16 Kasım 2026 Pazartesi günü başlayan hafta');
    expect(m.ozet).toBe('Bu hafta toplam 2 saat 5 dakika harcandı.');
    expect(m.gunler).toEqual([
      { tarih: '2026-11-16', ad: 'Pazartesi', gun: '16', bugun: false, toplam: '2 sa 5 dk' },
      { tarih: '2026-11-17', ad: 'Salı', gun: '17', bugun: true, toplam: '0 dk' },
    ]);
    expect(m.satirlar[0]).toEqual({
      anahtar: 'firsat:FRS-0003',
      ad: 'Yıldız Tekstil mağaza paketi',
      adres: '/crm/firsatlar/FRS-0003',
      hucreler: ['2 sa 5 dk', '0 dk'],
      toplam: '2 sa 5 dk',
    });
    expect(m.genelToplam).toBe('2 sa 5 dk');
    expect(m.bos).toBe(false);
  });
});
