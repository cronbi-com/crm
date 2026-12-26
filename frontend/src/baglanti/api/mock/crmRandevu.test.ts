/** Örnek API'nin randevu saatleri. Aynı kurallar backend'de `crm/test_randevu_temsilci.py` dosyasındadır. */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api, ApiHatasi } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const KOD = 'ADY-0001';
const YARIN = '2026-11-19';

const bos = async (tarih = YARIN, kod = KOD) =>
  (
    await api.GET('/crm/adaylar/{kod}/bos-saatler', {
      params: { path: { kod }, query: { tarih } },
    })
  ).data;
const bilgi = async (kod = KOD) =>
  (await api.GET('/crm/adaylar/{kod}/randevu', { params: { path: { kod } } })).data;
const planla = (saat: string, kod = KOD, tarih = YARIN) =>
  api.POST('/crm/adaylar/{kod}/durum', {
    params: { path: { kod } },
    body: {
      grup: 'tanisma',
      durum: 'planlandi',
      cevaplar: { tarih, saat },
      surum: crmDeposu().adaylar.find((a) => a.kod === kod)?.surum ?? '',
    },
  });
const reddi = (istek: Promise<unknown>) =>
  istek.then(
    () => null,
    (h: unknown) => (h instanceof ApiHatasi ? [h.durum, h.kod] : h),
  );

/** Aynı temsilcinin açık olan ikinci adayı. */
function oteki(): string {
  const ilk = crmDeposu().adaylar.find((a) => a.kod === KOD);
  const a = crmDeposu().adaylar.find(
    (x) => x.kod !== KOD && x.sahip_kodu === ilk?.sahip_kodu && x.durum === 'yeni',
  );
  if (!a) throw new Error('İkinci aday yok.');
  return a.kod;
}

describe('randevu saatleri', () => {
  it('sorumlunun öbür adayına verilen saat listeden çıkar ve ikinci kez yazılmaz', async () => {
    ornekRolSec('ortak');
    expect((await bos())?.saatler).toContain('14:30');
    await planla('14:30', oteki());
    expect((await bos())?.saatler).not.toContain('14:30');
    expect(await reddi(planla('14:30'))).toEqual([409, 'saat-dolu']);
    await planla('15:00');
    expect((await bilgi())?.randevu).toEqual({
      tarih: YARIN,
      saat: '15:00',
      cumle: 'Randevu 19 Kasım 2026 Perşembe günü saat 15:00 için alındı.',
    });
  });

  it('geçmiş saat ve takvimde olmayan gün reddedilir', async () => {
    ornekRolSec('ortak');
    expect((await bos('2026-11-18'))?.saatler[0]).toBe('10:00');
    expect(await reddi(bos('2026-02-31'))).toEqual([400, 'alan-gecersiz']);
    expect(await reddi(bos('2026-11-17'))).toEqual([400, 'alan-gecersiz']);
    expect(await reddi(planla('09:00', KOD, '2026-11-18'))).toEqual([400, 'alan-gecersiz']);
  });

  it('yönetim sorumlunun adını görür, yazamayan rol bağlantıyı görmez', async () => {
    expect((await bos())?.cumle).toMatch(/^Bu saatlerde .+ adlı satış temsilcisi boş\.$/);
    await api.POST('/crm/adaylar/{kod}/randevu-baglantisi', { params: { path: { kod: KOD } } });
    expect((await bilgi())?.baglanti?.adres).toContain('/randevu/');
    ornekRolSec('muhasebe');
    expect((await bilgi())?.baglanti).toBeNull();
    expect(await reddi(bos())).toEqual([403, 'salt-okur']);
  });
});
