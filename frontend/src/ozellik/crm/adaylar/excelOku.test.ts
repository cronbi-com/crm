/**
 * Kabul cümlesi: Tarayıcı Excel dosyasının ilk sayfasını satır listesine çevirir. Başka iş yapmaz.
 */
import { describe, expect, it } from 'vitest';
import { EXCEL_TURU, ORNEK_KURUM_SATIRLARI, ornekExcelBaytlari } from '../test/ornekExcel';
import { eskiExcelDosyasiMi, excelDosyasiMi, excelSatirlari, hucreMetni } from './excelOku';

describe('excelSatirlari', () => {
  it('ilk sayfayı satır satır metne çevirir, ikinci sayfayı okumaz', async () => {
    const dosya = new Blob([ornekExcelBaytlari()], { type: EXCEL_TURU });
    expect(await excelSatirlari(dosya)).toEqual(ORNEK_KURUM_SATIRLARI);
  });

  it('Excel olmayan dosyada hata fırlatır', async () => {
    await expect(excelSatirlari(new Blob(['Ad;Kurum\r\nA;B']))).rejects.toThrow();
  });
});

describe('hucreMetni', () => {
  it('sayıyı, tarihi ve boş hücreyi metne çevirir', () => {
    expect(hucreMetni(12)).toBe('12');
    expect(hucreMetni(3.5)).toBe('3.5');
    expect(hucreMetni(null)).toBe('');
    expect(hucreMetni('  Akın  ')).toBe('Akın');
    expect(hucreMetni(true)).toBe('true');
    expect(hucreMetni(new Date(Date.UTC(2026, 11, 22)))).toBe('2026-12-22');
  });
});

describe('dosya adı', () => {
  it('yalnız .xlsx dosyasını Excel sayar', () => {
    expect(excelDosyasiMi('Kurumlar.XLSX')).toBe(true);
    expect(excelDosyasiMi('kurumlar.csv')).toBe(false);
    expect(excelDosyasiMi('kurumlar.xls')).toBe(false);
    expect(eskiExcelDosyasiMi('kurumlar.xls')).toBe(true);
    expect(eskiExcelDosyasiMi('kurumlar.xlsx')).toBe(false);
  });
});
