/**
 * Kabul cümlesi: Kullanıcı e-postanın yalnız işaretli metinlerini e-postanın üstünde değiştirir.
 */
import { describe, expect, it, vi } from 'vitest';
import { baglantilariKapat, duzenlenebilirYap, metniOku, yazmayiKilitle } from './metinDuzenleme';

const belgeKur = (govde: string) => {
  const belge = document.implementation.createHTMLDocument('');
  belge.body.innerHTML = govde;
  return belge;
};
const GOVDE = `<p id="sabit">Adres</p>
  <p data-metin="selam">Merhaba,</p>
  <p data-metin="kitle:a:giris">Bir</p><p data-metin="kitle:a:giris">İki<br>Üç</p>
  <a href="https://ornek.test"><b data-metin="imza:unvan" data-ipucu="Unvanınızı yazın"></b></a>`;
const bul = (belge: Document, secici: string) => {
  const oge = belge.querySelector<HTMLElement>(secici);
  if (!oge) throw new Error(secici);
  return oge;
};
const olay = (ad: string) => new Event(ad, { bubbles: true, cancelable: true });
const tus = (key: string) => new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });

function kur() {
  const belge = belgeKur(GOVDE);
  const yaz = vi.fn();
  const odak = vi.fn();
  duzenlenebilirYap(belge, { yaz, odak, adVer: (a) => `Ad: ${a}` });
  return { belge, yaz, odak };
}

describe('duzenlenebilirYap', () => {
  it('yalnız işaretli metni yazılabilir yapar ve adını söyler', () => {
    const { belge } = kur();
    const selam = bul(belge, '[data-metin="selam"]');
    expect(selam.hasAttribute('contenteditable')).toBe(true);
    expect(selam.getAttribute('role')).toBe('textbox');
    expect(selam.getAttribute('aria-label')).toBe('Ad: selam');
    expect(bul(belge, '#sabit').hasAttribute('contenteditable')).toBe(false);
  });

  it('paragrafları tek metin olarak bildirir', () => {
    const { belge, yaz } = kur();
    const ilk = bul(belge, '[data-metin="kitle:a:giris"]');
    ilk.textContent = 'Yeni';
    ilk.dispatchEvent(olay('input'));
    expect(yaz).toHaveBeenLastCalledWith('kitle:a:giris', 'Yeni\nİki\nÜç', false);
    ilk.dispatchEvent(olay('focusout'));
    expect(yaz).toHaveBeenLastCalledWith('kitle:a:giris', 'Yeni\nİki\nÜç', true);
  });

  it('değişmeyen metni kaydettirmez, odağı bildirir', () => {
    const { belge, yaz, odak } = kur();
    const selam = bul(belge, '[data-metin="selam"]');
    const durus = selam.style.textDecoration;
    selam.dispatchEvent(olay('focusin'));
    // Odak çizgisi yalnız alttadır. Metnin çevresinde halka olmaz.
    expect(selam.style.boxShadow).toBe('inset 0 -3px 0 0 currentColor');
    expect(selam.style.outline).toBe('none');
    selam.dispatchEvent(olay('focusout'));
    expect([selam.style.boxShadow, selam.style.textDecoration]).toEqual(['', durus]);
    expect(odak.mock.calls).toEqual([[true], [false]]);
    expect(yaz).not.toHaveBeenCalled();
  });

  it('tek satırlık metinde Enter yeni satır açmaz, paragrafta açar', () => {
    const { belge } = kur();
    const [tek, cok] = [tus('Enter'), tus('Enter')];
    bul(belge, '[data-metin="selam"]').dispatchEvent(tek);
    bul(belge, '[data-metin="kitle:a:giris"]').dispatchEvent(cok);
    expect([tek.defaultPrevented, cok.defaultPrevented]).toEqual([true, false]);
  });

  it('imzanın boş satırında ipucu durur, ipucu metin sayılmaz', () => {
    const { belge, yaz } = kur();
    const unvan = bul(belge, '[data-metin="imza:unvan"]');
    expect(unvan.textContent).toBe('Unvanınızı yazın');
    unvan.dispatchEvent(olay('focusin'));
    expect(unvan.textContent).toBe('');
    unvan.dispatchEvent(olay('focusout'));
    expect(unvan.textContent).toBe('Unvanınızı yazın');
    expect(yaz).not.toHaveBeenCalled();
  });

  it('kapalı metne dokunmaz', () => {
    const belge = belgeKur(GOVDE);
    duzenlenebilirYap(belge, {
      yaz: vi.fn(),
      odak: vi.fn(),
      adVer: (a) => a,
      acikMi: (a) => !a.startsWith('imza:'),
    });
    expect(bul(belge, '[data-metin="imza:unvan"]').hasAttribute('contenteditable')).toBe(false);
    expect(metniOku(belge, 'imza:unvan')).toBe('');
  });
});

it('belgedeki bağlantı açılmaz ve klavyeyle gezilmez', () => {
  const belge = belgeKur(GOVDE);
  baglantilariKapat(belge);
  expect(belge.querySelectorAll('a[href]')).toHaveLength(0);
  expect(belge.querySelectorAll('a')).toHaveLength(1);
});

it('kilitlenen metin değişmez, kilit açılınca yine değişir ve yazılan metin yerinde kalır', () => {
  const { belge } = kur();
  const selam = bul(belge, '[data-metin="selam"]');
  selam.textContent = 'Yazılan';
  yazmayiKilitle(belge, true);
  expect(selam.getAttribute('contenteditable')).toBe('false');
  expect(selam.getAttribute('aria-readonly')).toBe('true');
  yazmayiKilitle(belge, false);
  expect(selam.getAttribute('contenteditable')).not.toBe('false');
  expect(selam.textContent).toBe('Yazılan');
});
