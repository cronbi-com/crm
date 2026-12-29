/**
 * Kabul cümlesi: İşletme sahibi kullanıcıların rolünü ve hesabını yönetir. Denetim kaydını süzer
 * ve sayfalar. Süzgeç ve sayfa adreste durur. Kuralları sunucu uygular.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useDenetimKaydi } from './useDenetimKaydi';
import { useKullanicilar } from './useKullanicilar';

type RolAdi = Parameters<typeof hookCiz>[1];
const KULLANICILAR = '/crm/ayarlar/kullanicilar';
const DENETIM = '/crm/ayarlar/denetim-kaydi';
const kullanicilar = (rol: RolAdi = 'sahip') =>
  hookCiz(useKullanicilar, rol, KULLANICILAR, KULLANICILAR);
const denetim = (yol = DENETIM, rol: RolAdi = 'sahip') =>
  hookCiz(useDenetimKaydi, rol, DENETIM, yol);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useKullanicilar', () => {
  it('kullanıcıları rolü, rol seçenekleri ve hesap durumuyla verir', async () => {
    const m = await bekle(kullanicilar(), (x) => x.durum === 'hazir');
    expect(m.cumle).toBe('Projede 8 kullanıcı var. 1 kullanıcının hesabı kapalı.');
    expect(m.kullanicilar).toHaveLength(8);
    expect(m.kullanicilar[3]).toMatchObject({
      ad: 'Murat Bey',
      rol: 'sahip',
      siz: true,
      etkin: true,
      durumAdi: 'Etkin',
      rolEtiketi: 'Murat Bey adlı kullanıcının rolü',
    });
    expect(m.kullanicilar[3]?.rolSecenekleri).toEqual([
      { value: 'sahip', label: 'Sahip' },
      { value: 'muhasebe', label: 'Muhasebe' },
      { value: 'operasyon', label: 'Operasyon' },
      { value: 'destek', label: 'Müşteri desteği' },
    ]);
    expect(m.kullanicilar[6]).toMatchObject({ ad: 'Sinan Koç', etkin: false, durumAdi: 'Kapalı' });
  });

  it('rolü değiştirir, hesabı kapatır ve sonucu söyler', async () => {
    const kayit = kullanicilar();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.rolDegistir('KLN-0002', 'operasyon'));
    const rol = await bekle(kayit, (x) => x.kullanicilar[1]?.rol === 'operasyon');
    expect(rol.sonuc).toBe('Elif Aksoy adlı kullanıcının rolünü değiştirdiniz.');
    act(() => rol.durumDegistir('KLN-0002'));
    const kapali = await bekle(kayit, (x) => x.kullanicilar[1]?.etkin === false);
    expect(kapali.sonuc).toBe('Elif Aksoy adlı kullanıcının hesabını kapattınız.');
    act(() => kapali.durumDegistir('KLN-0002'));
    const acik = await bekle(kayit, (x) => x.kullanicilar[1]?.etkin === true);
    expect(acik.sonuc).toBe('Elif Aksoy adlı kullanıcının hesabını açtınız.');
  });

  it('son sahibi koruyan sunucu cümlesini gösterir', async () => {
    const kayit = kullanicilar();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.rolDegistir('KLN-0001', 'muhasebe'));
    const sonra = await bekle(kayit, (x) => x.hata !== null);
    expect(sonra.hata).toBe(
      'Projede en az bir etkin sahip kalmalı. Önce başka bir kullanıcıyı sahip yapın.',
    );
    expect(sonra.kullanicilar[3]?.rol).toBe('sahip');
  });

  it('muhasebe bu ekranı göremez', async () => {
    const m = await bekle(kullanicilar('muhasebe'), (x) => x.durum !== 'yukleniyor');
    expect(m.durum).toBe('yasak');
  });

  it('kullanıcı davet eder, davet bekleyen kullanıcıyı ve kalan yeri gösterir', async () => {
    const kayit = kullanicilar();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(ilk.davetEdilebilir).toBe(true);
    expect(ilk.sinirCumlesi).toBe(
      'Planınız 10 kullanıcıya izin verir. 3 kullanıcı daha davet edebilirsiniz.',
    );
    await act(() =>
      ilk.davetEt({ ad: 'Deniz Yurt', eposta: 'deniz@ornek.test', rol: 'operasyon' }),
    );
    const sonra = await bekle(kayit, (x) => x.kullanicilar.length === 9);
    expect(sonra.sonuc).toBe('Deniz Yurt adlı kullanıcıyı davet ettiniz.');
    expect(sonra.kullanicilar[0]).toMatchObject({
      ad: 'Deniz Yurt',
      durumAdi: 'Davet bekliyor',
      etiketDurumu: 'bekliyor',
      etkin: false,
      davetBekliyor: true,
    });
    expect(sonra.sinirCumlesi).toBe(
      'Planınız 10 kullanıcıya izin verir. 2 kullanıcı daha davet edebilirsiniz.',
    );
  });

  it('sınır dolunca davet düğmesini kapatır, sunucunun ret cümlesini fırlatır', async () => {
    const kayit = kullanicilar();
    let m = await bekle(kayit, (x) => x.durum === 'hazir');
    for (const no of [1, 2, 3]) {
      const model = m;
      await act(() =>
        model.davetEt({ ad: `Kişi ${no}`, eposta: `kisi${no}@ornek.test`, rol: 'muhasebe' }),
      );
      m = await bekle(kayit, (x) => x.kullanicilar.length === 8 + no);
    }
    expect(m.davetEdilebilir).toBe(false);
    expect(m.sinirCumlesi).toBe(
      'Planınız 10 kullanıcıya izin verir. Sınır doldu. Yeni kullanıcı davet edemezsiniz.',
    );
    const dolu = m;
    // Çekmecedeki form bu hatayı yakalar ve cümleyi formun altına yazar.
    await expect(
      act(() => dolu.davetEt({ ad: 'Fazla', eposta: 'fazla@ornek.test', rol: 'muhasebe' })),
    ).rejects.toMatchObject({
      mesaj:
        'Planınız 10 kullanıcıya izin verir. Sınır doldu. Önce bir hesabı kapatın ya da planınızı büyütün.',
    });
  });
});

describe('useDenetimKaydi', () => {
  it('ilk sayfayı cümlesi, zamanı ve kaydıyla verir', async () => {
    const m = await bekle(denetim(), (x) => x.durum === 'hazir');
    expect(m.cumle).toBe('30 kayıt bulundu. 3 sayfanın 1. sayfasındasınız.');
    expect(m.satirlar).toHaveLength(10);
    expect(m.satirlar[0]).toMatchObject({
      cumle: 'Kerem Polat “Gül Aydın” adlı adayı Seda Özdemir adlı sorumluya atadı.',
      eylemAdi: 'Kayıt değişikliği',
      zamanCumlesi: '17 Kasım 2026 Salı, saat 16:40',
      kayitCumlesi: 'İşlem “Gül Aydın” kaydında yapıldı. Kayıt kodu ADY-0005.',
      kayitBaglantisi: { adres: '/crm/adaylar/ADY-0005', metin: '“Gül Aydın” kaydını açın' },
      degisiklikler: [{ alan: 'Satış temsilcisi', eski: 'Zeynep Doğan', yeni: 'Seda Özdemir' }],
    });
    expect(m.eylemSecenekleri[0]).toEqual({ value: 'hepsi', label: 'Bütün işlemler' });
    expect(m.eylemSecenekleri).toHaveLength(12);
    expect(m.kullaniciSecenekleri.map((s) => s.label)).toEqual([
      'Bütün kullanıcılar',
      'Kerem Polat',
      'Murat Bey',
      'Seda Özdemir',
      'Sibel Şahin',
      'Zeynep Doğan',
    ]);
    expect(m.oncekiSayfa).toBeNull();
    expect(m.sonrakiSayfa).toEqual({ sayfa: 2 });
  });

  it('süzgeç adrese yazılır ve sayfayı başa alır', async () => {
    const kayit = denetim(`${DENETIM}?sayfa=2`);
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir' && x.satirlar.length === 10);
    expect(ilk.oncekiSayfa).toEqual({});
    expect(ilk.sonrakiSayfa).toEqual({ sayfa: 3 });
    act(() => ilk.kullaniciSec('istoc-cozum-03'));
    const suzuldu = await bekle(kayit, (x) => x.satirlar.length === 2);
    expect(kayit.yol()).toBe(`${DENETIM}?kullanici=istoc-cozum-03`);
    expect(suzuldu.secili).toMatchObject({ eylem: 'hepsi', kullanici: 'istoc-cozum-03' });
    expect(suzuldu.sonrakiSayfa).toBeNull();
    act(() => suzuldu.eylemSec('ayar'));
    const bos = await bekle(kayit, (x) => x.durum === 'hazir' && x.satirlar.length === 0);
    expect(kayit.yol()).toBe(`${DENETIM}?eylem=ayar&kullanici=istoc-cozum-03`);
    expect(bos.cumle).toBe('Bu süzgece uyan kayıt yok.');
    act(() => bos.temizle());
    await bekle(kayit, (x) => x.satirlar.length === 10);
    expect(kayit.yol()).toBe(DENETIM);
  });

  it('gün süzgeci adrese yazılır ve öteki süzgeçlerle birlikte çalışır', async () => {
    const kayit = denetim(`${DENETIM}?eylem=kayit-degisikligi&sayfa=2`);
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.ilkGunSec('2026-11-17'));
    const suzuldu = await bekle(
      kayit,
      (x) => x.secili.ilkGun === '2026-11-17' && x.satirlar.length > 0 && x.satirlar.length < 10,
    );
    expect(kayit.yol()).toBe(`${DENETIM}?eylem=kayit-degisikligi&ilk=2026-11-17`);
    expect(suzuldu.satirlar.every((s) => s.zamanCumlesi.startsWith('17 Kasım 2026'))).toBe(true);
    // Son gün ilk günden önceyse aralık ters kalmaz. İlk gün de o güne taşınır.
    act(() => suzuldu.sonGunSec('2026-11-10'));
    const tasindi = await bekle(kayit, (x) => x.secili.sonGun === '2026-11-10');
    expect(tasindi.secili.ilkGun).toBe('2026-11-10');
    act(() => tasindi.temizle());
    await bekle(kayit, (x) => !x.suzgecVar);
    expect(kayit.yol()).toBe(DENETIM);
  });

  it('adresteki bozuk günü sunucunun cümlesiyle söyler', async () => {
    const m = await bekle(denetim(`${DENETIM}?ilk=dun`), (x) => x.durum === 'hata');
    expect(m.hataMesaji).toBe('Tarihi takvimden yeniden seçin.');
  });

  it('ortak denetim kaydını göremez', async () => {
    const m = await bekle(denetim(DENETIM, 'ortak'), (x) => x.durum !== 'yukleniyor');
    expect(m.durum).toBe('yasak');
  });
});
