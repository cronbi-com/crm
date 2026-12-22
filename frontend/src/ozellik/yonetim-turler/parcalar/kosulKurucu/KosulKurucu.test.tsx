/**
 * Kabul cümlesi: Yönetici "Eğer … ise … olsun" kuralını kod yazmadan kurar.
 * Her değişiklik JSONLogic olarak bildirilir. Önizleme cümlesi hemen güncellenir.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { KosulKurucu } from './KosulKurucu';
import { ORNEK_DEGISKENLER, ORNEK_SONUC_SEMASI, TOHUM_KOSUL } from './testVerisi';

type Kullanici = ReturnType<typeof userEvent.setup>;

function grup(sira: number): HTMLElement {
  return screen.getByRole('group', { name: `${sira}. koşul` });
}

/** Markalı seçim kutusunu açar ve görünen yazısı verilen seçeneği seçer. */
async function sec(kullanici: Kullanici, kutu: HTMLElement, yazi: string) {
  fireEvent.keyDown(kutu, { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, which: 40 });
  const listeKimligi = kutu.getAttribute('aria-controls') ?? kutu.getAttribute('aria-owns');
  const acikListeler = Array.from(
    document.querySelectorAll<HTMLElement>('.ant-select-dropdown:not(.ant-select-dropdown-hidden)'),
  );
  const liste =
    acikListeler.find((l) =>
      listeKimligi ? l.querySelector(`#${CSS.escape(listeKimligi)}`) : false,
    ) ?? acikListeler[acikListeler.length - 1];
  const secenek = Array.from(
    liste?.querySelectorAll<HTMLElement>('.ant-select-item-option') ?? [],
  ).find((s) => s.textContent === yazi);
  if (!secenek) {
    throw new Error(`Seçenek bulunamadı: ${yazi}`);
  }
  await kullanici.click(secenek);
}

function sonCagri(fn: ReturnType<typeof vi.fn>): unknown {
  return fn.mock.calls[fn.mock.calls.length - 1]?.[0];
}

function ciz(ozellik: Partial<Parameters<typeof KosulKurucu>[0]> = {}) {
  const onDegis = vi.fn();
  render(
    <KosulKurucu
      degiskenler={ORNEK_DEGISKENLER}
      deger={TOHUM_KOSUL}
      onDegis={onDegis}
      sonuc={{ tanistirma_gecerli: true }}
      sonucSemasi={ORNEK_SONUC_SEMASI}
      {...ozellik}
    />,
  );
  return { onDegis, kullanici: userEvent.setup() };
}

describe('KosulKurucu', () => {
  it('tohum değerini iki koşul olarak ve önizleme cümlesiyle gösterir', () => {
    ciz();
    expect(grup(1)).toBeInTheDocument();
    expect(grup(2)).toBeInTheDocument();
    expect(within(grup(1)).getByRole('combobox', { name: 'Alan' })).toBeInTheDocument();
    expect(within(grup(2)).getByRole('spinbutton', { name: 'Değer' })).toHaveValue('120');
    expect(screen.getByRole('note')).toHaveTextContent(
      'Eğer ortak türü Marka elçisi ise ve bağlantıya tıklamadan satışa geçen gün en çok 120 gün ise, tanıştırma geçerli olsun.',
    );
    expect(screen.getByRole('radio', { name: 'Hepsi doğru olsun (ve)' })).toBeChecked();
  });

  it('koşul ekler ve yeni JSONLogic bildirir', async () => {
    const { onDegis, kullanici } = ciz();
    await kullanici.click(screen.getByRole('button', { name: 'Koşul ekleyin' }));
    expect(grup(3)).toBeInTheDocument();
    expect(sonCagri(onDegis)).toEqual({
      and: [...TOHUM_KOSUL.and, { '==': [{ var: 'ortak_turu' }, null] }],
    });
    expect(screen.getByText('3. koşulun değerini girin.')).toBeInTheDocument();
  });

  it('koşulu çıkarır ve tek koşulu sarmalsız bildirir', async () => {
    const { onDegis, kullanici } = ciz();
    await kullanici.click(within(grup(1)).getByRole('button', { name: 'Koşulu çıkarın' }));
    expect(sonCagri(onDegis)).toEqual({ '<=': [{ var: 'tiklamadan_satisa_gun' }, 120] });
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByRole('note')).toHaveTextContent(
      'Eğer bağlantıya tıklamadan satışa geçen gün en çok 120 gün ise, tanıştırma geçerli olsun.',
    );
  });

  it('karşılaştırmayı ve sayı değerini değiştirir, önizleme güncellenir', async () => {
    const { onDegis, kullanici } = ciz();
    await sec(kullanici, within(grup(2)).getByRole('combobox', { name: 'Karşılaştırma' }), 'en az');
    expect(sonCagri(onDegis)).toEqual({
      and: [TOHUM_KOSUL.and[0], { '>=': [{ var: 'tiklamadan_satisa_gun' }, 120] }],
    });
    const deger = within(grup(2)).getByRole('spinbutton', { name: 'Değer' });
    await kullanici.clear(deger);
    await kullanici.type(deger, '90');
    expect(sonCagri(onDegis)).toEqual({
      and: [TOHUM_KOSUL.and[0], { '>=': [{ var: 'tiklamadan_satisa_gun' }, 90] }],
    });
    expect(screen.getByRole('note')).toHaveTextContent(
      'bağlantıya tıklamadan satışa geçen gün en az 90 gün ise',
    );
  });

  it('seçim alanında yalnız iki karşılaştırma sunar', async () => {
    const { kullanici } = ciz();
    const kutu = within(grup(1)).getByRole('combobox', { name: 'Karşılaştırma' });
    await expect(sec(kullanici, kutu, 'en çok')).rejects.toThrow('Seçenek bulunamadı');
    await sec(kullanici, kutu, 'eşit değil');
  });

  it('alanı değiştirince değeri temizler ve hatayı gösterir, yine de bildirir', async () => {
    const { onDegis, kullanici } = ciz();
    await sec(kullanici, within(grup(1)).getByRole('combobox', { name: 'Alan' }), 'Katkı');
    expect(sonCagri(onDegis)).toEqual({
      and: [{ '==': [{ var: 'katki' }, null] }, TOHUM_KOSUL.and[1]],
    });
    const durum = screen.getByText('1. koşulun değerini girin.');
    expect(durum.closest('[role="status"]')).not.toBeNull();
    await sec(
      kullanici,
      within(grup(1)).getByRole('combobox', { name: 'Değer' }),
      'Satışı kapatma',
    );
    expect(sonCagri(onDegis)).toEqual({
      and: [{ '==': [{ var: 'katki' }, 'kapatir'] }, TOHUM_KOSUL.and[1]],
    });
    expect(screen.queryByText('1. koşulun değerini girin.')).toBeNull();
  });

  it('bağlacı veya yapar', async () => {
    const { onDegis, kullanici } = ciz();
    // antd radyo girdisi görünmez. Kullanıcı görünen yazıya dokunur.
    await kullanici.click(screen.getByText('Biri doğru olsun (veya)'));
    expect(screen.getByRole('radio', { name: 'Biri doğru olsun (veya)' })).toBeChecked();
    expect(sonCagri(onDegis)).toEqual({ or: TOHUM_KOSUL.and });
    expect(screen.getByRole('note')).toHaveTextContent('Marka elçisi ise veya bağlantıya');
  });

  it('sonuç verilmezse yalnız koşul cümlesini gösterir', () => {
    ciz({ sonuc: undefined, sonucSemasi: undefined });
    expect(screen.getByRole('note')).toHaveTextContent(
      'Bu kural yalnız ortak türü Marka elçisi ise ve bağlantıya tıklamadan satışa geçen gün en çok 120 gün ise çalışır.',
    );
  });

  it('koşulu örnek değerlerle dener', async () => {
    const { kullanici } = ciz();
    const dugme = screen.getByRole('button', { name: 'Koşulu deneyin' });
    expect(dugme).toHaveAttribute('aria-expanded', 'false');
    await kullanici.click(dugme);
    expect(dugme).toHaveAttribute('aria-expanded', 'true');
    const bolum = screen.getByRole('region', { name: 'Koşulu deneyin' });
    expect(within(bolum).getByText('Sonucu görmek için bütün değerleri girin.')).toBeVisible();
    await sec(
      kullanici,
      within(bolum).getByRole('combobox', { name: 'Ortak türü' }),
      'Marka elçisi',
    );
    const gun = within(bolum).getByRole('spinbutton', {
      name: 'Bağlantıya tıklamadan satışa geçen gün',
    });
    await kullanici.type(gun, '90');
    expect(within(bolum).getByText('Bu örnekte koşul doğru olur.')).toBeVisible();
    await kullanici.clear(gun);
    await kullanici.type(gun, '200');
    expect(within(bolum).getByText('Bu örnekte koşul yanlış olur.')).toBeVisible();
  });

  it('devre dışıyken yalnız önizleme cümlesini gösterir', () => {
    ciz({ devreDisi: true });
    expect(screen.getByRole('note')).toHaveTextContent('tanıştırma geçerli olsun.');
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('desteklenmeyen JSONLogic için uyarı ve salt okunur JSON gösterir', () => {
    const ic = { and: [{ or: [{ '==': [{ var: 'katki' }, 'kapatir'] }] }] };
    const { onDegis } = ciz({ deger: ic });
    expect(screen.getByRole('status')).toHaveTextContent('Bu koşul bu ekranda düzenlenemez.');
    expect(screen.getByLabelText('Koşulun JSON metni').textContent).toBe(
      JSON.stringify(ic, null, 2),
    );
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Koşul ekleyin' })).toBeNull();
    expect(onDegis).not.toHaveBeenCalled();
  });

  it('boş değerle başlarsa koşul eklenmesini ister', async () => {
    const { onDegis, kullanici } = ciz({ deger: undefined });
    expect(screen.getByText('En az bir koşul ekleyin.')).toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Koşul ekleyin' }));
    expect(sonCagri(onDegis)).toEqual({ '==': [{ var: 'ortak_turu' }, null] });
  });

  it('dışarıdan gelen yeni değeri gösterir', () => {
    const onDegis = vi.fn();
    const { rerender } = render(
      <KosulKurucu degiskenler={ORNEK_DEGISKENLER} deger={TOHUM_KOSUL} onDegis={onDegis} />,
    );
    act(() => {
      rerender(
        <KosulKurucu
          degiskenler={ORNEK_DEGISKENLER}
          deger={{ '>': [{ var: 'aylik_tahsilat' }, 1000] }}
          onDegis={onDegis}
        />,
      );
    });
    expect(screen.queryByRole('group', { name: '2. koşul' })).toBeNull();
    expect(screen.getByRole('note')).toHaveTextContent(
      'ortağın aylık tahsilatı 1.000 ₺ değerinden fazlaysa',
    );
  });
});
