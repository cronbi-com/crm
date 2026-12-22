import { describe, expect, it } from 'vitest';
import { apiAdresiniCevir, disYol, icYol, kapaliDisYol, tabanYoluDuzenle } from './adresDonusumu';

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

describe('iki köklü sayfa yolu', () => {
  const KOKLER = { crm: '/panel/crm', ortaklik: '/panel/ortaklik' };

  it('satış takibi kökü eskisi gibi çalışır', () => {
    expect(icYol('/panel/crm', KOKLER)).toBe('/crm');
    expect(icYol('/panel/crm/adaylar/ADY-0001', KOKLER)).toBe('/crm/adaylar/ADY-0001');
    expect(disYol('/crm', KOKLER)).toBe('/panel/crm');
    expect(disYol('/crm/firsatlar/FRS-0001/teklif', KOKLER)).toBe(
      '/panel/crm/firsatlar/FRS-0001/teklif',
    );
  });

  it('ortaklık kökünü uygulamanın kök adreslerine çevirir', () => {
    expect(icYol('/panel/ortaklik', KOKLER)).toBe('/');
    expect(icYol('/panel/ortaklik/', KOKLER)).toBe('/');
    expect(icYol('/panel/ortaklik/hakedis/2026-11', KOKLER)).toBe('/hakedis/2026-11');
    expect(icYol('/panel/ortaklik/yonetim/odemeler', KOKLER)).toBe('/yonetim/odemeler');
  });

  it('uygulamanın kök adreslerini ortaklık köküne çevirir', () => {
    expect(disYol('/', KOKLER)).toBe('/panel/ortaklik');
    expect(disYol('/hakedis/2026-11', KOKLER)).toBe('/panel/ortaklik/hakedis/2026-11');
    expect(disYol('/yonetim/ay-kapanisi/2026-11', KOKLER)).toBe(
      '/panel/ortaklik/yonetim/ay-kapanisi/2026-11',
    );
  });

  it('iki yönde çevrilince aynı yolu verir', () => {
    for (const yol of ['/', '/hakedis', '/ag/istoc-cozum-02', '/yonetim', '/crm', '/crm/ara']) {
      expect(icYol(disYol(yol, KOKLER) ?? '', KOKLER)).toBe(yol);
    }
  });

  it('satış takibi adresini ortaklık kökünün altında kabul etmez', () => {
    // Aynı ekranın iki adresi olmaz. Satış takibinin kendi kökü vardır.
    expect(icYol('/panel/ortaklik/crm', KOKLER)).toBeNull();
    expect(icYol('/panel/ortaklik/crm/adaylar', KOKLER)).toBeNull();
    // Adı benzeyen başka bir yol satış takibi sayılmaz.
    expect(icYol('/panel/ortaklik/crm-eski', KOKLER)).toBe('/crm-eski');
  });

  it('iki kökün de dışındaki yolu çevirmez', () => {
    expect(icYol('/panel/dashboard', KOKLER)).toBeNull();
    expect(icYol('/panel/ortaklik-eski', KOKLER)).toBeNull();
    expect(icYol('/hakedis', KOKLER)).toBeNull();
  });

  it('panel kök adreste sunulunca da iki kökü ayırır', () => {
    const kokte = { crm: '/crm', ortaklik: '/ortaklik' };
    expect(icYol('/ortaklik/hakedis', kokte)).toBe('/hakedis');
    expect(icYol('/crm/adaylar', kokte)).toBe('/crm/adaylar');
    expect(disYol('/', kokte)).toBe('/ortaklik');
    expect(disYol('/crm/adaylar', kokte)).toBe('/crm/adaylar');
  });

  it('ortaklık kökü verilmezse yalnız satış takibi adresini çevirir', () => {
    expect(disYol('/hakedis', { crm: '/panel/crm' })).toBeNull();
    expect(icYol('/panel/ortaklik/hakedis', { crm: '/panel/crm' })).toBeNull();
  });
});

describe('kapaliDisYol', () => {
  const KOKLER = { crm: '/panel/crm', ortaklik: '/panel/ortaklik' };

  it('kökün altındaki yolu değiştirmez', () => {
    expect(kapaliDisYol('/panel/crm/adaylar', KOKLER)).toBe('/panel/crm/adaylar');
    expect(kapaliDisYol('/panel/ortaklik', KOKLER)).toBe('/panel/ortaklik');
    expect(kapaliDisYol('/panel/ortaklik/hakedis', KOKLER)).toBe('/panel/ortaklik/hakedis');
  });

  it('uygulamanın iç yolunu doğru kökün altına alır', () => {
    // Sunucunun verdiği kaynak adresi iç yoldur. Panel bu adresi tanımaz.
    expect(kapaliDisYol('/hakedis/2026-11', KOKLER)).toBe('/panel/ortaklik/hakedis/2026-11');
    expect(kapaliDisYol('/crm/adaylar/ADY-0001', KOKLER)).toBe('/panel/crm/adaylar/ADY-0001');
    expect(kapaliDisYol('/', KOKLER)).toBe('/panel/ortaklik');
  });

  it('modülün bilmediği yol da bir kökün altında kalır', () => {
    expect(kapaliDisYol('/giris', KOKLER)).toBe('/panel/ortaklik/giris');
    expect(kapaliDisYol('/panel/dashboard', KOKLER)).toBe('/panel/ortaklik/panel/dashboard');
  });

  it('ortaklık kökü yoksa satış takibi dışındaki yol satış takibi kökünün altında kalır', () => {
    expect(kapaliDisYol('/hakedis', '/panel/crm')).toBe('/panel/crm/hakedis');
    expect(kapaliDisYol('/', '/panel/crm')).toBe('/panel/crm');
    expect(kapaliDisYol('/crm/adaylar', '/panel/crm')).toBe('/panel/crm/adaylar');
  });
});
