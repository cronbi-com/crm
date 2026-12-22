import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { odakModunuBaslat, useKlavyeModu } from './odakModu';

const kok = () => document.documentElement;
const tus = (key: string, shiftKey = false) =>
  document.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
const isaret = (tur: 'pointerdown' | 'touchstart') =>
  document.dispatchEvent(new Event(tur, { bubbles: true }));

let temizle: (() => void) | null = null;

afterEach(() => {
  temizle?.();
  temizle = null;
  kok().removeAttribute('data-klavye');
});

describe('odakModunuBaslat', () => {
  it('kapalı başlar', () => {
    kok().setAttribute('data-klavye', 'acik');
    temizle = odakModunuBaslat(document);
    expect(kok()).not.toHaveAttribute('data-klavye');
  });

  it('Tab modu açar', () => {
    temizle = odakModunuBaslat(document);
    tus('Tab');
    expect(kok()).toHaveAttribute('data-klavye', 'acik');
  });

  it('Shift+Tab modu açar', () => {
    temizle = odakModunuBaslat(document);
    tus('Tab', true);
    expect(kok()).toHaveAttribute('data-klavye', 'acik');
  });

  it.each(['ArrowDown', 'ArrowUp', 'Escape', 'a', 'Enter', ' '])('%s modu açmaz', (key) => {
    temizle = odakModunuBaslat(document);
    tus(key);
    expect(kok()).not.toHaveAttribute('data-klavye');
  });

  it('ok ve Escape açık modu kapatmaz', () => {
    temizle = odakModunuBaslat(document);
    tus('Tab');
    tus('ArrowDown');
    tus('Escape');
    expect(kok()).toHaveAttribute('data-klavye', 'acik');
  });

  it.each(['pointerdown', 'touchstart'] as const)('%s modu kapatır', (tur) => {
    temizle = odakModunuBaslat(document);
    tus('Tab');
    isaret(tur);
    expect(kok()).not.toHaveAttribute('data-klavye');
  });

  it('iki kez çağrılınca dinleyici çoğalmaz ve son temizlik kaldırır', () => {
    const birinci = odakModunuBaslat(document);
    const ikinci = odakModunuBaslat(document);
    birinci();
    tus('Tab');
    expect(kok()).toHaveAttribute('data-klavye', 'acik');
    ikinci();
    expect(kok()).not.toHaveAttribute('data-klavye');
    tus('Tab');
    expect(kok()).not.toHaveAttribute('data-klavye');
  });

  it('temizlik dinleyicileri kaldırır', () => {
    const kapat = odakModunuBaslat(document);
    kapat();
    tus('Tab');
    expect(kok()).not.toHaveAttribute('data-klavye');
  });

  it('odağı kaldırmaz', () => {
    const girdi = document.createElement('input');
    document.body.append(girdi);
    temizle = odakModunuBaslat(document);
    girdi.focus();
    tus('Tab');
    isaret('pointerdown');
    expect(document.activeElement).toBe(girdi);
    girdi.remove();
  });
});

describe('useKlavyeModu', () => {
  it('mod değişince yeni değeri verir', () => {
    temizle = odakModunuBaslat(document);
    const { result } = renderHook(() => useKlavyeModu());
    expect(result.current).toBe(false);
    act(() => tus('Tab'));
    expect(result.current).toBe(true);
    act(() => isaret('pointerdown'));
    expect(result.current).toBe(false);
  });
});
