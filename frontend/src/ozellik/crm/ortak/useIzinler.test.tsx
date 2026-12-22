/**
 * Kabul cümlesi: Ekran, kullanıcının ne yapabildiğini sunucudan öğrenir. İzin gelene kadar yazma
 * düğmeleri gizlidir. Yalnız okuyan kullanıcı "Bu kaydı yalnız görebilirsiniz." cümlesini okur.
 */
import { delay, http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useIzinler } from './useIzinler';

type RolAdi = Parameters<typeof hookCiz>[1];
const ciz = (rol: RolAdi) => hookCiz(useIzinler, rol, '/crm', '/crm');

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useIzinler', () => {
  it('izin gelene kadar hiçbir yazma iznini açmaz ve salt okur demez', async () => {
    // Sunucu cevap vermez. Ekran bekleme süresince izinsiz düğme göstermemelidir.
    sunucu.use(
      http.get('*/api/v1/crm/izinler', async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    const m = await bekle(ciz('sahip'), () => true);
    expect(m).toMatchObject({
      hazir: false,
      yazabilir: false,
      silebilir: false,
      birlestirebilir: false,
      saltOkur: false,
      okunamadi: false,
    });
  });

  it('sahibe bütün izinleri verir', async () => {
    const m = await bekle(ciz('sahip'), (x) => x.hazir);
    expect(m).toMatchObject({
      yazabilir: true,
      silebilir: true,
      birlestirebilir: true,
      teklifDurumuDegistirebilir: true,
      odemeOnaylayabilir: true,
      ayarYonetebilir: true,
      hazirYanitYonetebilir: true,
      sorumluAtayabilir: true,
      saltOkur: false,
    });
  });

  it('muhasebe yalnız okur ama teklif durumunu değiştirir ve ödemeyi onaylar', async () => {
    const m = await bekle(ciz('muhasebe'), (x) => x.hazir);
    expect(m).toMatchObject({
      yazabilir: false,
      silebilir: false,
      birlestirebilir: false,
      teklifDurumuDegistirebilir: true,
      odemeOnaylayabilir: true,
      ayarYonetebilir: false,
      sorumluAtayabilir: false,
      saltOkur: true,
    });
  });

  it('operasyon yazar ama silemez ve birleştiremez, ortak kendi kaydına yazar', async () => {
    const operasyon = await bekle(ciz('operasyon'), (x) => x.hazir);
    expect(operasyon).toMatchObject({
      yazabilir: true,
      silebilir: false,
      birlestirebilir: false,
      sorumluAtayabilir: true,
      saltOkur: false,
    });
  });

  it('izni rol adından türetmez: sunucu ne derse onu gösterir', async () => {
    // Oturum "sahip" rolündedir ama sunucu yazma izni vermez. Ekran sunucuya uyar.
    sunucu.use(
      http.get('*/api/v1/crm/izinler', () =>
        HttpResponse.json({
          kayit_yazabilir: false,
          kayit_silebilir: false,
          kayit_birlestirebilir: false,
          teklif_durumu_degistirebilir: false,
          odeme_onaylayabilir: false,
          ayar_yonetebilir: false,
          hazir_yanit_yonetebilir: false,
          sorumlu_atayabilir: false,
        }),
      ),
    );
    const m = await bekle(ciz('sahip'), (x) => x.hazir);
    expect(m).toMatchObject({ yazabilir: false, saltOkur: true });
  });

  it('izinler okunamazsa yazma düğmelerini açmaz ve bunu söyler', async () => {
    sunucu.use(
      http.get('*/api/v1/crm/izinler', () =>
        HttpResponse.json({ kod: 'sunucu', mesaj: 'Sunucu hata verdi.' }, { status: 500 }),
      ),
    );
    const m = await bekle(ciz('sahip'), (x) => x.okunamadi);
    expect(m).toMatchObject({ hazir: false, yazabilir: false, saltOkur: false });
  });
});
