// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { kapaliDisYol } from './adresDonusumu';
import { kopruGecmisiOlustur } from './gecmis';
import { sahteKopru } from './test/sahteKopru';

describe('kopruGecmisiOlustur', () => {
  it('ilk adresi ev sahibinden okur', () => {
    const s = sahteKopru('/panel/crm/adaylar?durum=yeni#ust');
    const gecmis = kopruGecmisiOlustur(s.kopru);
    expect(gecmis.location).toMatchObject({
      pathname: '/panel/crm/adaylar',
      search: '?durum=yeni',
      hash: '#ust',
    });
  });

  it('yeni adresi köprüden ister ve tarayıcı geçmişine kendisi yazmaz', () => {
    const s = sahteKopru('/panel/crm/adaylar');
    const gecmis = kopruGecmisiOlustur(s.kopru);
    const bildirim = vi.fn();
    gecmis.subscribe(bildirim);

    gecmis.push('/panel/crm/adaylar/ADY-0001');
    expect(s.istekler).toEqual([{ adres: '/panel/crm/adaylar/ADY-0001', degistir: false }]);
    // Ev sahibi henüz yazmadı. Yönlendirici istenen adresi görür.
    expect(gecmis.location.pathname).toBe('/panel/crm/adaylar/ADY-0001');
    expect(bildirim).toHaveBeenCalledTimes(1);

    s.yaz('/panel/crm/adaylar/ADY-0001');
    // İstenen adres yazıldı. Yönlendirici ikinci kez yüklenmez.
    expect(bildirim).toHaveBeenCalledTimes(1);
    expect(gecmis.location.pathname).toBe('/panel/crm/adaylar/ADY-0001');
  });

  it('geçmişe kayıt eklemeden değiştirme isteğini köprüye iletir', () => {
    const s = sahteKopru('/panel/crm');
    const gecmis = kopruGecmisiOlustur(s.kopru);
    gecmis.replace('/panel/crm/adaylar');
    expect(s.istekler).toEqual([{ adres: '/panel/crm/adaylar', degistir: true }]);
  });

  it('geri düğmesinde ev sahibinin yazdığı adresi yeniden okur', () => {
    const s = sahteKopru('/panel/crm/adaylar');
    const gecmis = kopruGecmisiOlustur(s.kopru);
    const ilkAnahtar = gecmis.location.state.key;
    gecmis.push('/panel/crm/adaylar/ADY-0001');
    s.yaz('/panel/crm/adaylar/ADY-0001');
    const bildirim = vi.fn();
    gecmis.subscribe(bildirim);

    gecmis.back();
    expect(s.adimlar).toEqual([-1]);
    s.yaz('/panel/crm/adaylar');

    expect(bildirim).toHaveBeenCalledTimes(1);
    expect(gecmis.location.pathname).toBe('/panel/crm/adaylar');
    // Aynı adrese dönünce yönlendirici aynı kaydın durumunu görür.
    expect(gecmis.location.state.key).toBe(ilkAnahtar);
  });

  it('ev sahibi gezinmeyi iptal ederse eski adrese döner', () => {
    const s = sahteKopru('/panel/crm/adaylar');
    const gecmis = kopruGecmisiOlustur(s.kopru);
    gecmis.push('/panel/crm/firsatlar');
    expect(gecmis.location.pathname).toBe('/panel/crm/firsatlar');
    const bildirim = vi.fn();
    gecmis.subscribe(bildirim);

    s.iptal();
    expect(gecmis.location.pathname).toBe('/panel/crm/adaylar');
    expect(bildirim).toHaveBeenCalledTimes(1);
  });

  it('ev sahibi başka adrese yönlendirirse o adresi okur', () => {
    const s = sahteKopru('/panel/crm/adaylar');
    const gecmis = kopruGecmisiOlustur(s.kopru);
    gecmis.push('/panel/crm/raporlar');
    s.yaz('/panel/crm/gorevler');
    expect(gecmis.location.pathname).toBe('/panel/crm/gorevler');
  });

  it('art arda iki istekte ilkinin iptal bildirimi ikinci isteği düşürmez', async () => {
    const s = sahteKopru('/panel/crm/adaylar', { sozlu: true });
    const gecmis = kopruGecmisiOlustur(s.kopru);
    gecmis.push('/panel/crm/firsatlar');
    gecmis.push('/panel/crm/gorevler');
    const bildirim = vi.fn();
    gecmis.subscribe(bildirim);

    // Ev sahibi ilk gezinmeyi iptal eder ve haber verir. Adres henüz değişmedi.
    s.iptal();
    await s.sozuCoz(0);
    expect(gecmis.location.pathname).toBe('/panel/crm/gorevler');
    expect(bildirim).not.toHaveBeenCalled();

    s.yaz('/panel/crm/gorevler');
    await s.sozuCoz(1);
    expect(gecmis.location.pathname).toBe('/panel/crm/gorevler');
    expect(bildirim).not.toHaveBeenCalled();
  });

  it('ev sahibi haber vermeden gezinmeyi reddederse söz bitince eski adrese döner', async () => {
    const s = sahteKopru('/panel/crm/adaylar', { sozlu: true });
    const gecmis = kopruGecmisiOlustur(s.kopru);
    gecmis.push('/panel/crm/raporlar');
    expect(gecmis.location.pathname).toBe('/panel/crm/raporlar');
    const bildirim = vi.fn();
    gecmis.subscribe(bildirim);

    // Kapı hata fırlattı: bildirim gelmez, yalnız söz biter.
    await s.sozuCoz(0);
    expect(gecmis.location.pathname).toBe('/panel/crm/adaylar');
    expect(bildirim).toHaveBeenCalledTimes(1);
  });

  it('kapatılınca ev sahibini dinlemeyi bırakır', () => {
    const s = sahteKopru('/panel/crm/adaylar');
    const gecmis = kopruGecmisiOlustur(s.kopru);
    expect(s.dinleyiciSayisi()).toBe(1);
    gecmis.destroy();
    expect(s.dinleyiciSayisi()).toBe(0);
  });

  it('kökün dışındaki isteği köprüye vermeden önce kökün altına alır', () => {
    const kokler = { crm: '/panel/crm', ortaklik: '/panel/ortaklik' };
    const s = sahteKopru('/panel/ortaklik/hakedis');
    const gecmis = kopruGecmisiOlustur(s.kopru, {
      yoluKapat: (yol) => kapaliDisYol(yol, kokler),
    });

    // Bir ekran sunucunun verdiği iç adresi doğrudan geçmişe yazar.
    gecmis.push('/hakedis/2026-11?satir=3#ust');
    gecmis.push('/crm/adaylar/ADY-0001');
    gecmis.replace('/panel/dashboard');

    expect(s.istekler).toEqual([
      { adres: '/panel/ortaklik/hakedis/2026-11?satir=3#ust', degistir: false },
      { adres: '/panel/crm/adaylar/ADY-0001', degistir: false },
      { adres: '/panel/ortaklik/panel/dashboard', degistir: true },
    ]);
  });

  it('kökün altına alınan istek yazılınca yönlendirici yeniden yüklenmez', () => {
    const kokler = { crm: '/panel/crm', ortaklik: '/panel/ortaklik' };
    const s = sahteKopru('/panel/ortaklik/hakedis');
    const gecmis = kopruGecmisiOlustur(s.kopru, {
      yoluKapat: (yol) => kapaliDisYol(yol, kokler),
    });
    const bildirim = vi.fn();
    gecmis.subscribe(bildirim);

    gecmis.push('/hakedis/2026-11');
    expect(gecmis.location.pathname).toBe('/panel/ortaklik/hakedis/2026-11');
    s.yaz('/panel/ortaklik/hakedis/2026-11');
    expect(bildirim).toHaveBeenCalledTimes(1);
  });

  describe('yarım kalan iş varken', () => {
    const kur = (kalsin: boolean) => {
      const s = sahteKopru('/panel/crm/adaylar/ADY-0001');
      const gecmis = kopruGecmisiOlustur(s.kopru);
      const sorulan: string[] = [];
      const birak = gecmis.block({
        enableBeforeUnload: false,
        blockerFn: ({ nextLocation }) => {
          sorulan.push(nextLocation.pathname);
          return Promise.resolve(kalsin);
        },
      });
      const bildirim = vi.fn();
      gecmis.subscribe(bildirim);
      return { s, gecmis, sorulan, birak, bildirim };
    };
    const bekle = () => new Promise((bitti) => setTimeout(bitti, 0));

    it('kişi kalmak isterse köprüden adres istenmez', async () => {
      vi.stubGlobal('document', {});
      const { s, gecmis, sorulan } = kur(true);
      gecmis.push('/panel/crm/adaylar');
      await bekle();
      expect(sorulan).toEqual(['/panel/crm/adaylar']);
      expect(s.istekler).toEqual([]);
      vi.unstubAllGlobals();
    });

    it('ev sahibi geri gidince kişi kalmak isterse eski adres geri istenir', async () => {
      const { s, gecmis, sorulan, bildirim } = kur(true);
      s.yaz('/panel/crm/adaylar');
      await bekle();
      expect(sorulan).toEqual(['/panel/crm/adaylar']);
      expect(bildirim).not.toHaveBeenCalled();
      expect(s.istekler).toEqual([{ adres: '/panel/crm/adaylar/ADY-0001', degistir: false }]);
      s.yaz('/panel/crm/adaylar/ADY-0001');
      await bekle();
      expect(sorulan).toHaveLength(1);
      expect(gecmis.location.pathname).toBe('/panel/crm/adaylar/ADY-0001');
    });

    it('ev sahibi geri gidince kişi çıkarsa yeni adres okunur', async () => {
      const { s, gecmis, bildirim } = kur(false);
      s.yaz('/panel/crm/adaylar');
      await bekle();
      expect(bildirim).toHaveBeenCalledTimes(1);
      expect(gecmis.location.pathname).toBe('/panel/crm/adaylar');
    });
  });
});
