// @vitest-environment node
/**
 * Kabul cümlesi: Kullanıcı tek aramayla adayı, fırsatı, kişiyi, kurumu ve teklifi bulur.
 * Sonuçlarda yalnız görebildiği kayıtlar olur.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
const ara = async (q: string) => (await api.GET('/crm/ara', { params: { query: { q } } })).data;

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: bütün kayıtlarda arama', () => {
  it('aynı adı taşıyan kurumu, kişiyi, fırsatı ve teklifi birlikte bulur', async () => {
    ornekRolSec('ortak');
    const sonuc = await ara('akın');
    // Akın Mobilya kurumunun iki fırsatı vardır. Sonuçlar türe, sonra ada göre sıralanır.
    expect(sonuc?.sonuclar.map((s) => [s.tur, s.kod])).toEqual([
      ['firsat', 'FRS-0005'],
      ['firsat', 'FRS-0001'],
      ['kisi', 'KSI-0001'],
      ['kurum', 'KRM-0001'],
    ]);
    expect(sonuc?.toplam).toBe(4);
    expect((await ara('TKL-0001'))?.sonuclar[0]).toMatchObject({ tur: 'teklif', kod: 'TKL-0001' });
    expect((await ara('aday01@'))?.sonuclar[0]).toMatchObject({ tur: 'aday', kod: 'ADY-0001' });
  });

  it('büyük ve küçük harfi Türkçe kurala göre eşler, başka ortağın kaydını vermez', async () => {
    ornekRolSec('ortak');
    expect((await ara('İPEK'))?.toplam).toBe(0);
    expect((await ara('TKL-0002'))?.toplam).toBe(0);
    ornekRolSec('sahip');
    expect((await ara('İPEK'))?.sonuclar.map((s) => s.kod)).toContain('ADY-0009');
  });

  it('iki harften kısa aramayı reddeder', async () => {
    let durum: number | undefined;
    try {
      await ara('a');
    } catch (hata) {
      durum = hata instanceof ApiHatasi ? hata.durum : -1;
    }
    expect(durum).toBe(400);
  });
});
