import { describe, expect, it } from 'vitest';
import { acilirYerlesimiHesapla, EN_BUYUK_LISTE, secenekSayisiniSay } from './acilirYerlesimi';

/** İnce işaretçide (fare) seçenek 44, kaba işaretçide (parmak) 48 piksel yüksektir. */
const INCE = 44;
const KABA = 48;

function hesapla(
  kutu: { ust: number; alt: number },
  secenekSayisi: number | null,
  {
    bant = { ust: 60, alt: 416 },
    ekranYuksekligi = 480,
    satirYuksekligi = INCE,
  }: {
    bant?: { ust: number; alt: number };
    ekranYuksekligi?: number;
    satirYuksekligi?: number;
  } = {},
) {
  return acilirYerlesimiHesapla({
    kutu,
    bant,
    ekranYuksekligi,
    icerikYuksekligi: secenekSayisi === null ? null : secenekSayisi * satirYuksekligi,
    satirYuksekligi,
  });
}

describe('acilirYerlesimiHesapla', () => {
  it('yer varsa liste aşağı açılır ve boyu değişmez', () => {
    const sonuc = hesapla({ ust: 200, alt: 244 }, 8, {
      bant: { ust: 78, alt: 900 },
      ekranYuksekligi: 900,
    });
    expect(sonuc).toEqual({ placement: 'bottomLeft', listHeight: EN_BUYUK_LISTE });
  });

  it('az seçenekte liste içeriği kadar olur', () => {
    expect(hesapla({ ust: 100, alt: 144 }, 3)).toEqual({
      placement: 'bottomLeft',
      listHeight: 132,
    });
  });

  it('dokunmatik ekranda satır 48 pikseldir: üç seçenek 144 piksel ister, son seçenek kesilmez', () => {
    // Satır 44 piksel sayılırsa liste 132 piksel olur ve üçüncü seçeneğin 12 pikseli gizlenir.
    expect(hesapla({ ust: 100, alt: 144 }, 3, { satirYuksekligi: KABA })).toEqual({
      placement: 'bottomLeft',
      listHeight: 144,
    });
  });

  it('320 × 480 pikselde bantta yer varsa liste çubukların arasına sığar', () => {
    // Üst satır 60, alt sekmeler 416 pikselde başlar. Kutu bandın üstündedir.
    const kutu = { ust: 100, alt: 144 };
    const sonuc = hesapla(kutu, 8);
    expect(sonuc.placement).toBe('bottomLeft');
    // Liste, dolgusu ve aralığıyla birlikte alt sekmelerin üstünde biter.
    expect(kutu.alt + 4 + 8 + sonuc.listHeight).toBeLessThanOrEqual(416);
    // Yer yeterlidir: liste antd'nin varsayılan boyundadır. Altıncı seçenek kısmen görünür.
    expect(sonuc.listHeight).toBe(EN_BUYUK_LISTE);
  });

  it('liste yere sığmıyorsa son görünen seçenek yarım kalır', () => {
    const sonuc = hesapla({ ust: 160, alt: 204 }, 8);
    expect(sonuc.placement).toBe('bottomLeft');
    // Altta 212 piksel vardır. Üç buçuk seçenek görünür, liste alt sekmelerin üstünde biter.
    expect(sonuc.listHeight).toBe(3.5 * INCE);
    expect(204 + 4 + 8 + sonuc.listHeight).toBeLessThanOrEqual(416);
  });

  it('yarım satır gerçek satır boyuna göre hesaplanır', () => {
    // Aynı yer, 48 piksellik satır: 196 piksele üç buçuk satır (168) sığar.
    const sonuc = hesapla({ ust: 160, alt: 204 }, 8, { satirYuksekligi: KABA });
    expect(sonuc.listHeight).toBe(3.5 * KABA);
  });

  it('bantta dört seçeneklik yer yoksa ekranın tamamını kullanır ve daha çok seçenek gösterir', () => {
    // Kutu bandın ortasındadır. Bantta üstte 158, altta 154 piksel vardır: üç seçenek sığar.
    const kutu = { ust: 218, alt: 262 };
    const sonuc = hesapla(kutu, 6);
    // Ekranın altına kadar 218 piksel vardır. Dört buçuk seçenek görünür.
    expect(sonuc).toEqual({ placement: 'bottomLeft', listHeight: 4.5 * INCE });
    // Liste ekrandan taşmaz ve kutunun altında başlar.
    expect(kutu.alt + 4 + 8 + sonuc.listHeight).toBeLessThanOrEqual(480);
  });

  it('kutu bandın altındaysa liste yukarı açılır ve üst çubuğu örtmez', () => {
    const kutu = { ust: 360, alt: 404 };
    const sonuc = hesapla(kutu, 6);
    expect(sonuc.placement).toBe('topLeft');
    expect(kutu.ust - 4 - 8 - sonuc.listHeight).toBeGreaterThanOrEqual(60);
  });

  it('yatay telefonda ekranın tamamını kullanır, kutuyu yine örtmez', () => {
    // Yatay telefon: 480 × 320. Üst çubuk 44, alt sekmeler 272 pikselde başlar.
    const kutu = { ust: 138, alt: 182 };
    const sonuc = hesapla(kutu, 6, { bant: { ust: 44, alt: 272 }, ekranYuksekligi: 320 });
    if (sonuc.placement === 'topLeft') {
      expect(kutu.ust - 4 - 8 - sonuc.listHeight).toBeGreaterThanOrEqual(0);
    } else {
      expect(kutu.alt + 4 + 8 + sonuc.listHeight).toBeLessThanOrEqual(320);
    }
    expect(sonuc.listHeight).toBeGreaterThanOrEqual(INCE);
  });

  it('yer çok darsa en az bir seçenek gösterir', () => {
    const sonuc = hesapla({ ust: 40, alt: 84 }, 10, {
      bant: { ust: 0, alt: 120 },
      ekranYuksekligi: 120,
    });
    expect(sonuc.listHeight).toBe(INCE);
  });

  it('seçenek sayısı bilinmiyorsa listeyi tek satıra kilitlemez', () => {
    // Seçenekler sonradan gelebilir ya da gruplu olabilir. Liste yerin izin verdiği boyu alır.
    const sonuc = hesapla({ ust: 100, alt: 144 }, null);
    expect(sonuc).toEqual({ placement: 'bottomLeft', listHeight: EN_BUYUK_LISTE });
    const dar = hesapla({ ust: 218, alt: 262 }, null);
    expect(dar.listHeight).toBeGreaterThanOrEqual(3.5 * INCE);
  });
});

describe('secenekSayisiniSay', () => {
  it('düz seçenekleri sayar', () => {
    expect(secenekSayisiniSay([{ value: 'a' }, { value: 'b' }])).toBe(2);
  });

  it('gruplu seçeneklerde grup başlığını ve alt seçenekleri sayar', () => {
    const gruplu = [
      { label: 'Açık', options: [{ value: 'a' }, { value: 'b' }] },
      { label: 'Kapalı', options: [{ value: 'c' }] },
    ];
    expect(secenekSayisiniSay(gruplu)).toBe(5);
  });

  it('seçenek verilmediyse ya da liste boşsa sayı bilinmez', () => {
    // Boş liste sonradan dolabilir. Sıfır ya da bir satır varsayılmaz.
    expect(secenekSayisiniSay(undefined)).toBeNull();
    expect(secenekSayisiniSay([])).toBeNull();
  });
});
