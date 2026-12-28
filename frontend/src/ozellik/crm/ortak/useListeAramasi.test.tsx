/**
 * Kabul cümlesi: Her listede arama kutusu vardır. Kutu ad, telefon, e-posta ve kayıt kodu bulur.
 * `?gorunum=liste` ve `?gorunum=tablo` her listede açılır. Eski adresler çalışır.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { useFirsatPanosu } from '../firsatlar/useFirsatPanosu';
import { gorunumOku } from '../firsatlar/gorunumler/model';
import { useGorevler } from '../gorevler/useGorevler';
import { useKisiListesi } from '../kisiler/useKisiler';
import { useKurumListesi } from '../kurumlar/useKurumlar';
import { bekle, hookCiz } from '../test/hookCiz';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

/** Kullanıcı numarayı böyle yazar: ülke kodu ve boşluklar kayıttakinden farklıdır. */
const baskaYazim = (telefon: string) => {
  const r = telefon.replace(/\D/g, '').slice(-10);
  return `+90 (${r.slice(0, 3)}) ${r.slice(3, 6)}-${r.slice(6)}`;
};

describe('Listelerin arama kutusu', () => {
  it('kişiyi telefonla, e-postayla ve kodla bulur', async () => {
    const kisi = crmDeposu().kisiler.find((k) => k.kod === 'KSI-0001');
    if (!kisi?.telefon || !kisi.eposta) throw new Error('Örnek kişinin iletişim bilgisi yok');
    for (const metin of [baskaYazim(kisi.telefon), kisi.eposta, 'ksi-0001']) {
      const yol = `/crm/kisiler?ara=${encodeURIComponent(metin)}`;
      const m = await bekle(
        hookCiz(useKisiListesi, 'ortak', '/crm/kisiler', yol),
        (x) => !x.yukleniyor && x.kartlar.length === 1,
      );
      expect(m.kartlar[0]?.kod, metin).toBe('KSI-0001');
    }
  });

  it('kurumu kodla bulur ve bulamayınca aramada yok der', async () => {
    const ciz = (ara: string) =>
      hookCiz(useKurumListesi, 'ortak', '/crm/kurumlar', `/crm/kurumlar?ara=${ara}`);
    const bulunan = await bekle(ciz('krm-0004'), (x) => x.kartlar.length === 1);
    expect(bulunan.kartlar[0]?.kod).toBe('KRM-0004');
    const yok = await bekle(ciz('qqqq'), (x) => x.aramadaYok);
    expect([yok.bos, yok.filtredeYok]).toEqual([false, false]);
  });

  it('fırsatı arar, görünümü adreste korur ve aşama sayısını aramaya göre verir', async () => {
    const kayit = hookCiz(
      useFirsatPanosu,
      'ortak',
      '/crm/firsatlar',
      '/crm/firsatlar?gorunum=tablo',
    );
    const ilk = await bekle(kayit, (x) => !x.yukleniyor && x.asamalar.length > 0);
    const kod = ilk.asamalar.flatMap((a) => a.kartlar)[0]?.kod;
    if (!kod) throw new Error('Örnek fırsat yok');
    act(() => ilk.aramaYap(kod.toLowerCase()));
    const sonra = await bekle(kayit, (x) => x.aramaSonucu !== null);
    expect(kayit.yol()).toBe(`/crm/firsatlar?ara=${kod.toLowerCase()}&gorunum=tablo`);
    expect(sonra.asamalar.flatMap((a) => a.kartlar).map((f) => f.kod)).toEqual([kod]);
    expect(sonra.aramaSonucu).toBe(`“${kod.toLowerCase()}” için 1 fırsat bulundu.`);
    act(() => sonra.aramaYap('qqqq'));
    const yok = await bekle(kayit, (x) => x.aramadaYok);
    expect(yok.bos).toBe(false);
  });

  it('görevi bağlı kaydın koduyla bulur ve durum seçimini korur', async () => {
    const kayit = hookCiz(useGorevler, 'ortak', '/crm/gorevler', '/crm/gorevler?durum=tamamlandi');
    const ilk = await bekle(kayit, (x) => !x.yukleniyor && x.gruplar.length > 0);
    const gorev = ilk.gruplar[0]?.gorevler[0];
    if (!gorev) throw new Error('Örnek görev yok');
    act(() => ilk.aramaYap(gorev.kayit_kodu));
    const sonra = await bekle(kayit, (x) => x.aramaSonucu !== null);
    expect(kayit.yol()).toBe(`/crm/gorevler?durum=tamamlandi&ara=${gorev.kayit_kodu}`);
    expect(sonra.gruplar[0]?.gorevler.map((g) => g.kod)).toContain(gorev.kod);
    act(() => sonra.secimDegistir('acik'));
    await bekle(kayit, (x) => x.secim === 'acik');
    expect(kayit.yol()).toBe(`/crm/gorevler?ara=${gorev.kayit_kodu}`);
  });

  it('liste adı fırsatlarda tabloyu açar, eski görünüm adları değişmez', () => {
    expect(gorunumOku('liste')).toBe('tablo');
    expect(['tablo', 'pano', 'huni', 'takvim'].map(gorunumOku)).toEqual([
      'tablo',
      'pano',
      'huni',
      'takvim',
    ]);
    expect(gorunumOku('bilinmeyen')).toBe('pano');
  });
});
