import { describe, expect, it } from 'vitest';
import { apiAdresiniCevir, disYol, icYol, tabanYoluDuzenle } from './adresDonusumu';

const KOKEN = 'https://ornek.test';

describe('apiAdresiniCevir', () => {
  it('Frappe biçiminde yolu ve aramayı tek yönteme taşır', () => {
    expect(
      apiAdresiniCevir(`${KOKEN}/api/v1/crm/adaylar?durum=yeni&sayfa=2`, { tur: 'frappe' }),
    ).toBe(
      `${KOKEN}/api/method/sales_partner_core.rest.yonlendir?yol=crm/adaylar&durum=yeni&sayfa=2`,
    );
  });

  it('Frappe biçiminde arama yoksa yalnız yolu yazar', () => {
    expect(apiAdresiniCevir(`${KOKEN}/api/v1/oturum`, { tur: 'frappe' })).toBe(
      `${KOKEN}/api/method/sales_partner_core.rest.yonlendir?yol=oturum`,
    );
  });

  it('yol parçasını tek kez kodlar, sunucu bir kez çözünce asıl değeri görür', () => {
    const cevrilen = apiAdresiniCevir(`${KOKEN}/api/v1/crm/kisiler/%C5%9Eule%20A%26B`, {
      tur: 'frappe',
    });
    expect(cevrilen).toBe(
      `${KOKEN}/api/method/sales_partner_core.rest.yonlendir?yol=crm/kisiler/%C5%9Eule%20A%26B`,
    );
    expect(new URL(cevrilen).searchParams.get('yol')).toBe('crm/kisiler/Şule A&B');
  });

  it('bozuk kodlanmış yol parçasında hata vermez', () => {
    expect(apiAdresiniCevir(`${KOKEN}/api/v1/crm/adaylar/%E0%A4%A`, { tur: 'frappe' })).toContain(
      'yol=crm/adaylar/%25E0%25A4%25A',
    );
  });

  it('başka bir Frappe yöntemi verilirse onu kullanır', () => {
    expect(
      apiAdresiniCevir(`${KOKEN}/api/v1/crm/gorevler`, {
        tur: 'frappe',
        yontem: 'uygulama.api.cagir',
      }),
    ).toBe(`${KOKEN}/api/method/uygulama.api.cagir?yol=crm/gorevler`);
  });

  it('REST biçiminde varsayılan kökte adresi değiştirmez', () => {
    const adres = `${KOKEN}/api/v1/crm/adaylar?durum=yeni`;
    expect(apiAdresiniCevir(adres, { tur: 'rest' })).toBe(adres);
    expect(apiAdresiniCevir(adres, { tur: 'rest', taban: '/api/v1/' })).toBe(adres);
  });

  it('REST biçiminde başka kökü yazar', () => {
    expect(
      apiAdresiniCevir(`${KOKEN}/api/v1/crm/adaylar?durum=yeni`, {
        tur: 'rest',
        taban: '/ortak/api',
      }),
    ).toBe(`${KOKEN}/ortak/api/crm/adaylar?durum=yeni`);
    expect(
      apiAdresiniCevir(`${KOKEN}/api/v1/oturum`, {
        tur: 'rest',
        taban: 'https://api.ornek.test/v2',
      }),
    ).toBe('https://api.ornek.test/v2/oturum');
  });

  it('API kökünde olmayan adresi değiştirmez', () => {
    const adres = `${KOKEN}/api/v10/crm/adaylar`;
    expect(apiAdresiniCevir(adres, { tur: 'frappe' })).toBe(adres);
    expect(apiAdresiniCevir(`${KOKEN}/dosya/a.pdf`, { tur: 'frappe' })).toBe(
      `${KOKEN}/dosya/a.pdf`,
    );
  });
});

describe('sayfa yolu', () => {
  it('taban yolu tek biçime getirir', () => {
    expect(tabanYoluDuzenle('panel/crm/')).toBe('/panel/crm');
    expect(tabanYoluDuzenle('/')).toBe('');
  });

  it('tarayıcı yolunu modülün iç yoluna çevirir', () => {
    expect(icYol('/panel/crm', '/panel/crm')).toBe('/crm');
    expect(icYol('/panel/crm/', '/panel/crm')).toBe('/crm');
    expect(icYol('/panel/crm/adaylar/ADY-0001', '/panel/crm')).toBe('/crm/adaylar/ADY-0001');
    expect(icYol('/satis/firsatlar', '/satis')).toBe('/crm/firsatlar');
  });

  it('tabanın altında olmayan yolu çevirmez', () => {
    expect(icYol('/panel/crm-eski/leads', '/panel/crm')).toBeNull();
    expect(icYol('/panel/dashboard', '/panel/crm')).toBeNull();
  });

  it('iç yolu tarayıcı yoluna çevirir ve geri çevrilince aynı yolu verir', () => {
    expect(disYol('/crm/adaylar', '/panel/crm')).toBe('/panel/crm/adaylar');
    expect(disYol('/crm', '/panel/crm')).toBe('/panel/crm');
    expect(disYol('/hakedis', '/panel/crm')).toBeNull();
    for (const yol of ['/crm', '/crm/adaylar', '/crm/firsatlar/FRS-0001/teklif']) {
      expect(icYol(disYol(yol, '/panel/crm') ?? '', '/panel/crm')).toBe(yol);
    }
  });
});
