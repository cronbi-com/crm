import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '@testing-library/react';
import * as antd from 'antd';
import { statistic } from 'antd/es/theme/internal';
import { createElement, type ComponentType, type ReactNode } from 'react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ANTDYE_BIRAKILAN, renkTokeniMi } from './antdRenkleri';
import { TasarimSaglayici } from './TasarimSaglayici';
import { koyuTema, sayfaTemasi } from './tema';
import { belge, BOLGELER, durumRenkleri, golgeler, markaliRenkler } from './tokenlar';

/**
 * Kabul cümlesi: Kullandığımız her antd parçasının okuduğu her renk bizim tokenımızdan gelir.
 * antd'nin kendi türettiği renk ekrana çıkmaz. Böylece her renk kontrast denetiminden geçer.
 *
 * Ekran ölçümünün bulgusu (R8): tema `colorTextQuaternary` rengini eşlemiyordu.
 * antd onu kendisi türetti ve her seçim kutusunun oku 1,83:1 kontrastla soluk kaldı.
 *
 * Test iki işi kendisi yapar, elle liste tutulmaz:
 * 1. `src` altında `antd` paketinden alınan parçaları bulur ve her birini çizer.
 * 2. antd'nin kendi sayacından o parçaların okuduğu renk tokenlarını alır.
 * Yeni bir parça ya da antd sürümü eşlenmemiş bir renk okursa test durur.
 */

/** Parçaların çizilmesi için gereken en az özellikler. Parça açık çizilir ki katmanı da ölçülsün. */
const OZELLIKLER: Record<string, Record<string, unknown>> = {
  Drawer: { open: true, title: 'Başlık', children: 'İçerik' },
  Modal: { open: true, title: 'Başlık', children: 'İçerik' },
  Select: { open: true, options: [{ value: 'a', label: 'A' }] },
  Tooltip: { open: true, title: 'İpucu', children: createElement('span', null, 'x') },
  Table: { columns: [{ title: 'A', dataIndex: 'a' }], dataSource: [{ key: 1, a: 1 }] },
  DatePicker: { open: true },
  Tabs: { items: [{ key: 'a', label: 'A', children: 'B' }] },
  Segmented: { options: ['A', 'B'] },
  Collapse: { items: [{ key: 'a', label: 'A', children: 'B' }] },
  Timeline: { items: [{ content: 'A' }] },
  Descriptions: { items: [{ key: 'a', label: 'A', children: 'B' }] },
  Badge: { count: 5 },
  Tag: { children: 'A' },
  Button: { children: 'A' },
  Alert: { title: 'A' },
  Card: { title: 'A', children: 'B' },
  Statistic: { title: 'A', value: 1 },
  Result: { title: 'A' },
  Skeleton: { active: true },
  Checkbox: { children: 'A' },
  Radio: { children: 'A' },
  Avatar: { children: 'A' },
  List: { dataSource: ['A'], renderItem: (oge: string) => oge },
};

/** Parça olmayan dışa aktarımlar: sağlayıcı, kanca ve tipler. */
const PARCA_DEGIL = new Set(['ConfigProvider', 'App', 'theme']);

function kaynakDosyalari(klasor: string): string[] {
  const sonuc: string[] = [];
  for (const oge of readdirSync(klasor, { withFileTypes: true })) {
    const yol = join(klasor, oge.name);
    if (oge.isDirectory()) sonuc.push(...kaynakDosyalari(yol));
    else if (/\.tsx?$/.test(oge.name) && !/\.test\.tsx?$/.test(oge.name)) sonuc.push(yol);
  }
  return sonuc;
}

/** `src` altında `antd` paketinden değer olarak alınan parça adları. */
function kullanilanParcalar(): string[] {
  const adlar = new Set<string>();
  for (const yol of kaynakDosyalari(join(process.cwd(), 'src'))) {
    const metin = readFileSync(yol, 'utf8');
    for (const eslesme of metin.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+'antd'/g)) {
      if (eslesme[1]) continue;
      for (const parca of eslesme[2].split(',')) {
        const ad = parca.trim().split(/\s+as\s+/)[0];
        if (
          !ad ||
          ad.startsWith('type ') ||
          !/^[A-Z]/.test(ad) ||
          /Props$|Config$|Type$/.test(ad)
        ) {
          continue;
        }
        if (!PARCA_DEGIL.has(ad) && !/^(Mapping|Theme)/.test(ad)) adlar.add(ad);
      }
    }
  }
  return [...adlar].sort();
}

/** Bir bölgenin bütün token renkleri. antd'ye verilen her renk bunlardan biri olmalıdır. */
function bolgeninRenkleri(bolge: (typeof BOLGELER)[number]): Set<string> {
  const mod = bolge === 'karanlik' || bolge === 'karanlikKoyu' ? 'karanlik' : 'aydinlik';
  const renkler = new Set<string>(['transparent', 'none', belge.kagit, belge.murekkep]);
  for (const deger of Object.values(markaliRenkler('istoc')[bolge])) renkler.add(deger);
  for (const durum of Object.values(durumRenkleri[bolge])) {
    renkler.add(durum.zemin);
    renkler.add(durum.metin);
    renkler.add(durum.ikon);
  }
  for (const deger of Object.values(golgeler[mod])) renkler.add(deger);
  return renkler;
}

describe('antd renk tokenlarının kapsamı', () => {
  const parcalar = kullanilanParcalar();
  let okunanlar: string[] = [];

  beforeAll(() => {
    const kutuphane = antd as unknown as Record<string, ComponentType<Record<string, unknown>>>;
    for (const ad of parcalar) {
      const Parca = kutuphane[ad];
      const icerik: ReactNode = createElement(Parca, OZELLIKLER[ad] ?? {});
      render(createElement(TasarimSaglayici, { marka: 'istoc', children: icerik }));
    }
    const kayitlar = statistic as Record<string, { global: unknown[] }>;
    okunanlar = [...new Set(Object.values(kayitlar).flatMap((kayit) => kayit.global.map(String)))]
      .filter(renkTokeniMi)
      .sort();
  });

  afterAll(() => {
    document.body.replaceChildren();
  });

  it('kullanılan parçalar bulunur ve hepsi çizilir', () => {
    expect(parcalar.length).toBeGreaterThan(20);
    expect(parcalar).toContain('Select');
    expect(parcalar).toContain('Switch');
    // antd her parçanın okuduğu tokenları sayar. Sayaç boşsa test hiçbir şeyi ölçmez.
    expect(okunanlar.length).toBeGreaterThan(60);
    expect(okunanlar).toContain('colorTextQuaternary');
  });

  for (const bolge of BOLGELER) {
    it(`${bolge}: okunan her renk tokenı açıkça eşlenmiştir`, () => {
      const mod = bolge === 'karanlik' || bolge === 'karanlikKoyu' ? 'karanlik' : 'aydinlik';
      const koyuBolum = bolge === 'koyu' || bolge === 'karanlikKoyu';
      const tema = koyuBolum ? koyuTema('istoc', mod) : sayfaTemasi('istoc', mod);
      const eslenen = tema.token as Record<string, unknown>;
      const eksik = okunanlar.filter((ad) => !(ad in eslenen) && !(ad in ANTDYE_BIRAKILAN));
      expect(eksik, 'eşlenmemiş antd renk tokenı').toEqual([]);
    });

    it(`${bolge}: eşlenen her renk bölgenin tokenlarından biridir`, () => {
      const mod = bolge === 'karanlik' || bolge === 'karanlikKoyu' ? 'karanlik' : 'aydinlik';
      const koyuBolum = bolge === 'koyu' || bolge === 'karanlikKoyu';
      const tema = koyuBolum ? koyuTema('istoc', mod) : sayfaTemasi('istoc', mod);
      const izinli = bolgeninRenkleri(bolge);
      const yabanci = Object.entries(tema.token as Record<string, unknown>)
        .filter(([ad]) => renkTokeniMi(ad))
        .filter(([, deger]) => typeof deger !== 'string' || !izinli.has(deger))
        .map(([ad, deger]) => `${ad}: ${String(deger)}`);
      expect(yabanci, 'token dışı renk').toEqual([]);
    });
  }

  it('antd’ye bırakılan her tokenın gerekçesi yazılıdır ve liste kısadır', () => {
    for (const [ad, neden] of Object.entries(ANTDYE_BIRAKILAN)) {
      expect(neden.length, ad).toBeGreaterThan(20);
      // Bırakılan token gerçekten okunuyor olmalıdır. Yoksa liste sessizce büyür.
      expect(okunanlar, ad).toContain(ad);
    }
    expect(Object.keys(ANTDYE_BIRAKILAN).length).toBeLessThanOrEqual(8);
  });
});
