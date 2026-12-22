import { theme } from 'antd';
import { describe, expect, it } from 'vitest';
import { acikTema, koyuTema } from './tema';
import { odakTemaAyarlari } from './odak';
import {
  acikDurumRenkleri,
  dokunma,
  hareket,
  koyuDurumRenkleri,
  markaliRenkler,
  yaricap,
  yazi,
} from './tokenlar';

describe('acikTema', () => {
  const tema = acikTema('istoc');
  const acik = markaliRenkler('istoc').acik;

  it('renkleri açık setten alır', () => {
    expect(tema.algorithm).toContain(theme.defaultAlgorithm);
    expect(tema.token?.colorText).toBe(acik.metin);
    expect(tema.token?.colorTextSecondary).toBe(acik.metinIkincil);
    expect(tema.token?.colorTextHeading).toBe(acik.baslik);
    expect(tema.token?.colorBgLayout).toBe(acik.zemin);
    expect(tema.token?.colorBgContainer).toBe(acik.yuzey);
    expect(tema.token?.colorPrimary).toBe(acik.birincil);
    expect(tema.token?.colorTextLightSolid).toBe(acik.birincilUstuMetin);
    expect(tema.token?.colorBorder).toBe(acik.kenar);
    expect(tema.token?.colorLink).toBe(acik.baglanti);
    expect(tema.token?.colorTextDisabled).toBe(acik.devreDisiMetin);
  });

  it('durum renklerini açık durum setinden alır', () => {
    expect(tema.token?.colorInfo).toBe(acikDurumRenkleri.bilgi.ikon);
    expect(tema.token?.colorWarning).toBe(acikDurumRenkleri.uyari.ikon);
    expect(tema.token?.colorSuccess).toBe(acikDurumRenkleri.basari.ikon);
    expect(tema.token?.colorError).toBe(acikDurumRenkleri.hata.ikon);
    expect(tema.token?.colorWarningBg).toBe(acikDurumRenkleri.uyari.zemin);
    expect(tema.token?.colorErrorText).toBe(acikDurumRenkleri.hata.metin);
  });

  it('yazı, yarıçap ve yüksekliği tokenlardan alır', () => {
    expect(tema.token?.fontFamily).toBe(yazi.aile);
    expect(tema.token?.fontFamily?.startsWith("'Roboto'")).toBe(true);
    expect(tema.token?.fontSize).toBe(16);
    expect(tema.token?.borderRadius).toBe(yaricap.orta);
    expect(tema.token?.controlHeight).toBe(dokunma.kontrolYuksekligi);
    expect(tema.token?.controlHeight).toBe(44);
  });

  it('hiçbir yazı boyutu 14 pikselin altına inmez', () => {
    const boyutlar = Object.entries(tema.token ?? {}).filter(([ad]) => ad.startsWith('fontSize'));
    expect(boyutlar.length).toBeGreaterThan(3);
    for (const [, deger] of boyutlar) {
      expect(Number(deger)).toBeGreaterThanOrEqual(14);
    }
  });

  it('bütün eğrileri ve süreleri hareket tokenlarından alır', () => {
    const egriler = Object.entries(tema.token ?? {}).filter(([ad]) => ad.startsWith('motionEase'));
    expect(egriler.length).toBeGreaterThanOrEqual(8);
    for (const [, deger] of egriler) {
      expect([hareket.egri.varsayilan, hareket.egri.guclu]).toContain(deger);
    }
    expect(tema.token?.motionEaseInOut).toBe(hareket.egri.varsayilan);
    expect(tema.token?.motionDurationFast).toBe(`${hareket.sure.kisaAcilis}ms`);
    expect(tema.token?.motionDurationMid).toBe(`${hareket.sure.ortaAcilis}ms`);
    expect(tema.token?.motionDurationSlow).toBe(`${hareket.sure.uzunAcilis}ms`);
  });

  it('odak ayarlarını birleştirir', () => {
    expect(tema.token?.focusOutline).toBe(odakTemaAyarlari.token?.focusOutline);
    expect(tema.token?.lineWidthFocus).toBe(0);
    expect(tema.components?.Input).toMatchObject(odakTemaAyarlari.components?.Input ?? {});
    expect(tema.components?.Button).toMatchObject(odakTemaAyarlari.components?.Button ?? {});
  });

  it('birleştirme kaynak nesneleri değiştirmez', () => {
    const once = JSON.stringify(odakTemaAyarlari);
    acikTema('segika');
    expect(JSON.stringify(odakTemaAyarlari)).toBe(once);
  });
});

describe('koyuTema', () => {
  it('koyu algoritmayı ve koyu seti kullanır', () => {
    const tema = koyuTema('istoc');
    const koyu = markaliRenkler('istoc').koyu;
    expect(tema.algorithm).toContain(theme.darkAlgorithm);
    expect(tema.token?.colorText).toBe(koyu.metin);
    expect(tema.token?.colorBgLayout).toBe(koyu.zemin);
    expect(tema.token?.colorBgContainer).toBe(koyu.yuzey);
    expect(tema.token?.colorPrimary).toBe(koyu.birincil);
    expect(tema.token?.colorTextLightSolid).toBe(koyu.birincilUstuMetin);
    expect(tema.token?.colorLink).toBe(koyu.baglanti);
    expect(tema.token?.colorInfo).toBe(koyuDurumRenkleri.bilgi.ikon);
    expect(tema.token?.lineWidthFocus).toBe(0);
  });

  it('markaya göre ana rengi değiştirir', () => {
    expect(koyuTema('segika').token?.colorPrimary).toBe(markaliRenkler('segika').koyu.birincil);
    expect(koyuTema('segika').token?.colorPrimary).not.toBe(koyuTema('istoc').token?.colorPrimary);
  });
});

describe('hesaplanan antd tokenları', () => {
  const durumAnahtarlari = [
    ['colorInfo', 'bilgi'],
    ['colorWarning', 'uyari'],
    ['colorSuccess', 'basari'],
    ['colorError', 'hata'],
  ] as const;

  for (const marka of ['istoc', 'segika'] as const) {
    for (const [ad, kur, set, durumlar] of [
      ['açık', acikTema, 'acik', acikDurumRenkleri],
      ['koyu', koyuTema, 'koyu', koyuDurumRenkleri],
    ] as const) {
      it(`${marka} ${ad} temada algoritma token renklerini değiştirmez`, () => {
        const renkler = markaliRenkler(marka)[set];
        const hesap = theme.getDesignToken(kur(marka));
        expect(hesap.colorPrimary.toLowerCase()).toBe(renkler.birincil.toLowerCase());
        expect(hesap.colorPrimaryHover.toLowerCase()).toBe(renkler.birincilUzerinde.toLowerCase());
        expect(hesap.colorLink.toLowerCase()).toBe(renkler.baglanti.toLowerCase());
        expect(hesap.colorText.toLowerCase()).toBe(renkler.metin.toLowerCase());
        expect(hesap.colorBgContainer.toLowerCase()).toBe(renkler.yuzey.toLowerCase());
        expect(hesap.colorTextLightSolid.toLowerCase()).toBe(
          renkler.birincilUstuMetin.toLowerCase(),
        );
        for (const [anahtar, durum] of durumAnahtarlari) {
          expect(hesap[anahtar].toLowerCase()).toBe(durumlar[durum].ikon.toLowerCase());
        }
        expect(hesap.fontSize).toBe(16);
        expect(hesap.controlHeight).toBe(44);
        expect(hesap.motionEaseInOut).toBe(hareket.egri.varsayilan);
      });
    }
  }
});
