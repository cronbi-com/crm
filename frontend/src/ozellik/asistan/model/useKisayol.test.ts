import { describe, expect, it } from 'vitest';
import { kisayolMu } from './useKisayol';

/** Kabul cümlesi: Ctrl+K ve Cmd+K niyet yüzeyini açar. Başka tuş açmaz. */
describe('kisayolMu', () => {
  const tus = (k: Partial<KeyboardEvent>) => ({
    key: 'k',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...k,
  });
  it('Ctrl+K ve Cmd+K kısayoldur', () => {
    expect(kisayolMu(tus({ ctrlKey: true }))).toBe(true);
    expect(kisayolMu(tus({ metaKey: true, key: 'K' }))).toBe(true);
  });
  it('yalnız K ya da Alt ile basış kısayol değildir', () => {
    expect(kisayolMu(tus({}))).toBe(false);
    expect(kisayolMu(tus({ ctrlKey: true, altKey: true }))).toBe(false);
    expect(kisayolMu(tus({ ctrlKey: true, key: 'j' }))).toBe(false);
  });
});
