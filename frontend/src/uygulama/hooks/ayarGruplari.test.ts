/**
 * Kabul cümlesi: Bütün CRM ayarları tek "Ayarlar" sayfasındadır. "Yapay zekâ" genel ayarların içindedir.
 * Her rol yalnız açabildiği ayarı görür. Hiçbir ayar kapısız kalmaz.
 */
import { describe, expect, it } from 'vitest';
import { ADRESLER } from '@/uygulama/adresler';
import { AYAR_GRUPLARI, ayarSayfasiMi, gorunenAyarGruplari } from './ayarGruplari';

const kimlikler = (rol: Parameters<typeof gorunenAyarGruplari>[0], yapayZeka = false) =>
  gorunenAyarGruplari(rol, yapayZeka).flatMap((g) => g.ogeler);

describe('ayar grupları', () => {
  it('"Yapay zekâ" genel ayarların içindedir ve yalnız sistem yöneticisine görünür', () => {
    const genel = gorunenAyarGruplari('sahip', true).find((g) => g.kimlik === 'genel');
    expect(genel?.ogeler).toContain('crm-yapay-zeka');
    expect(kimlikler('sahip')).not.toContain('crm-yapay-zeka');
    expect(kimlikler('ortak', true)).toEqual(['crm-yapay-zeka']);
  });

  it('her rol yalnız açabildiği ayarı görür', () => {
    expect(kimlikler('muhasebe')).toEqual(['crm-abonelik']);
    expect(kimlikler('operasyon')).toEqual([
      'crm-urunler',
      'crm-otomatik-kurallar',
      'crm-silinenler',
      'crm-destek-hazir-yanitlar',
    ]);
    expect(kimlikler('ortak')).toEqual([]);
  });

  it('"/crm/ayarlar" altındaki her sayfanın bir kapısı vardır', () => {
    const kisisel = ['crm-ayarlar', 'crm-baglantilar', 'crm-baglanti-ornek-onay'];
    const sayfalar = ADRESLER.filter((a) => a.yol.startsWith('/crm/ayarlar'))
      .map((a) => a.kimlik)
      .filter((k) => !kisisel.includes(k));
    expect(AYAR_GRUPLARI.flatMap((g) => g.ogeler).sort()).toEqual(sayfalar.sort());
    expect(sayfalar.every(ayarSayfasiMi)).toBe(true);
    expect(ayarSayfasiMi('crm-ayarlar')).toBe(false);
  });
});
