import { afterEach, describe, expect, it } from 'vitest';
import { ornekOturum } from './oturumDurumu';
import { ORNEK_ORTAK_ANAHTARI } from './oturumOrtakSecimi';
import { ORNEK_ROL_ANAHTARI } from './oturumSecimi';

afterEach(() => {
  window.localStorage.clear();
});

function rolSec(rol: string, ortak?: string): void {
  window.localStorage.setItem(ORNEK_ROL_ANAHTARI, rol);
  if (ortak !== undefined) window.localStorage.setItem(ORNEK_ORTAK_ANAHTARI, ortak);
}

describe('ornekOturum ortak seçimi', () => {
  it('seçim yoksa Ortak rolü cozum-05 kodlu ortağı kullanır', () => {
    rolSec('ortak');
    expect(ornekOturum().ortak_kodu).toBe('istoc-cozum-05');
  });

  it('sp-ornek-ortak anahtarı Ortak rolünün ortağını seçer', () => {
    rolSec('ortak', 'istoc-kadrolu-01');
    const oturum = ornekOturum();
    expect(oturum.ortak_kodu).toBe('istoc-kadrolu-01');
    expect(oturum.aktif_rol).toBe('ortak');
    expect(oturum.roller).toEqual(['ortak']);
    expect(oturum.kullanici.ad).not.toBe('');
  });

  it('marka elçisi de seçilebilir', () => {
    rolSec('ortak', 'istoc-elci-02');
    expect(ornekOturum().ortak_kodu).toBe('istoc-elci-02');
  });

  it('bilinmeyen ya da başka projenin kodunu yok sayar', () => {
    rolSec('ortak', 'istoc-yok-99');
    expect(ornekOturum().ortak_kodu).toBe('istoc-cozum-05');
    rolSec('ortak', 'segika-kadrolu-01');
    expect(ornekOturum().ortak_kodu).toBe('istoc-cozum-05');
  });

  it('anahtar yalnız Ortak rolünü etkiler', () => {
    rolSec('ag-lideri', 'istoc-kadrolu-01');
    expect(ornekOturum().ortak_kodu).toBe('istoc-cozum-03');
    rolSec('sahip', 'istoc-kadrolu-01');
    expect(ornekOturum().ortak_kodu).toBeNull();
  });
});
