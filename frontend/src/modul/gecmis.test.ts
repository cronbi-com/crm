// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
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
});
