import { describe, expect, it } from 'vitest';
import { ApiHatasi } from '@/baglanti/api';
import i18n from 'i18next';
import {
  adayDurumuCoz,
  alanlardaVarMi,
  aramaMetni,
  asamaEtiketi,
  epostaBaglantisi,
  gecerliKodMu,
  isZamaniCumlesi,
  sayfaDurumu,
  telefonBaglantisi,
} from './model';

const t = i18n.t.bind(i18n);
const bekleyen = { isPending: true, isError: false, error: null };
const hatali = (durum: number) => ({
  isPending: false,
  isError: true,
  error: new ApiHatasi('kod', 'Mesaj.', durum),
});

describe('CRM ortak modeli', () => {
  it('kayıt kodunun biçimini denetler', () => {
    expect(gecerliKodMu('ADY-0001')).toBe(true);
    expect(gecerliKodMu('ady-0001')).toBe(false);
    expect(gecerliKodMu('../etc')).toBe(false);
  });

  it('dokuz bin dokuz yüz doksan dokuzuncu kayıttan sonraki kodu da kabul eder', () => {
    expect(gecerliKodMu('ADY-10000')).toBe(true);
    expect(gecerliKodMu('ADY-46419')).toBe(true);
    expect(gecerliKodMu('ADY-001')).toBe(false);
    expect(gecerliKodMu('ADY-46419/eposta')).toBe(false);
  });

  it('sayfa durumunu sorgudan çıkarır', () => {
    expect(sayfaDurumu(false, bekleyen)).toBe('bulunamadi');
    expect(sayfaDurumu(true, bekleyen)).toBe('yukleniyor');
    expect(sayfaDurumu(true, hatali(403))).toBe('yasak');
    expect(sayfaDurumu(true, hatali(404))).toBe('bulunamadi');
    expect(sayfaDurumu(true, hatali(500))).toBe('hata');
    expect(sayfaDurumu(true, { isPending: false, isError: false, error: null })).toBe('hazir');
    // Arka plandaki yenileme hata verirse önbellekteki kayıt ekranda kalır.
    expect(sayfaDurumu(true, { ...hatali(500), data: {} })).toBe('hazir');
  });

  it('işin gününü cümleyle ve gün adıyla yazar', () => {
    expect(isZamaniCumlesi(t, null, null)).toBe('Bu kayıtta açık görev yok.');
    expect(isZamaniCumlesi(t, 'bugun', '2026-11-18')).toBe('Bu işin günü bugün.');
    expect(isZamaniCumlesi(t, 'gecikti', '2026-11-16')).toBe(
      'Bu iş gecikti. Günü 16 Kasım 2026 Pazartesi idi.',
    );
    expect(isZamaniCumlesi(t, 'sonra', '2026-11-20')).toBe('Bu işin günü 20 Kasım 2026 Cuma.');
  });

  it('tanımadığı aday durumunu yok sayar', () => {
    expect(adayDurumuCoz('uygun')).toBe('uygun');
    expect(adayDurumuCoz('silindi')).toBeNull();
    expect(adayDurumuCoz(undefined)).toBeNull();
  });

  it('aşama etiketini aşamanın sonucuna göre seçer', () => {
    expect(asamaEtiketi({ kod: 'teklif', acik: true })).toBe('acik');
    expect(asamaEtiketi({ kod: 'kazanildi', acik: false })).toBe('onayli');
    expect(asamaEtiketi({ kod: 'kaybedildi', acik: false })).toBe('iptal');
  });

  it('aramayı Türkçe harf kuralıyla yapar', () => {
    expect(aramaMetni('  ')).toBeUndefined();
    expect(aramaMetni(' akın ')).toBe('akın');
    expect(alanlardaVarMi(undefined, 'Akın')).toBe(true);
    expect(alanlardaVarMi('ISTANBUL', 'İstanbul')).toBe(false);
    expect(alanlardaVarMi('İSTANBUL', 'İstanbul')).toBe(true);
    expect(alanlardaVarMi('ışık', null, 'IŞIK Mobilya')).toBe(true);
  });

  it('yalnız biçimi doğru telefona ve e-postaya bağlantı kurar', () => {
    expect(telefonBaglantisi('+90 555 000 01 01')).toBe('tel:+905550000101');
    expect(telefonBaglantisi('javascript:alert(1)')).toBeNull();
    expect(telefonBaglantisi(null)).toBeNull();
    expect(epostaBaglantisi('aday01@ornek.test')).toBe('mailto:aday01@ornek.test');
    expect(epostaBaglantisi('aday01@ornek.test?bcc=x@y.z" onclick="x')).toBeNull();
    expect(epostaBaglantisi('yanlis')).toBeNull();
    // Adrese başlık eklenemez: gizli alıcı ya da hazır gövde taşıyan adres reddedilir.
    expect(epostaBaglantisi('a@b.co?bcc=x%40kotu.test&body=merhaba')).toBeNull();
    expect(epostaBaglantisi('a@b.co,x@kotu.test')).toBeNull();
  });
});

describe('paraMetni', () => {
  it('Türk lirasını uygulamanın ortak biçimiyle yazar', async () => {
    const { paraMetni } = await import('./model');
    expect(paraMetni(103680, 'TRY')).toBe('103.680 ₺');
  });

  it('dövizi kendi simgesiyle ve Türkçe sayı biçimiyle yazar', async () => {
    const { paraMetni } = await import('./model');
    expect(paraMetni(720, 'USD').replace(/\s/g, ' ')).toBe('$720,00');
    expect(paraMetni(1250.5, 'EUR').replace(/\s/g, ' ')).toBe('€1.250,50');
  });
});
