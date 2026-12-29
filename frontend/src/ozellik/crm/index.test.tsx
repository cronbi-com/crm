/**
 * Kabul cümlesi: CRM ekranı izinler gelmeden çizilmez. Böylece yazma düğmeleri sonradan belirmez.
 * İzinler okunamazsa ekran yine açılır, yazma düğmeleri gizli kalır ve ekran nedenini yazar.
 */
import { screen } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { ornekOturum } from '@/test/sahteOturum';
import CrmSayfasi from './index';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'bypass' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

function ciz(rol: 'ortak' | 'muhasebe') {
  ornekRolSec(rol);
  yonlendiriciIleCiz(<CrmSayfasi adresKimligi="crm-gorevler" />, {
    oturum: ornekOturum(rol),
    yol: '/crm/gorevler',
  });
}

describe('CRM girişi ve izinler', () => {
  it('izinler gelene kadar sayfayı çizmez, yükleniyor durumunu gösterir', async () => {
    let birak: () => void = () => undefined;
    const kapi = new Promise<void>((coz) => {
      birak = coz;
    });
    sunucu.use(
      http.get('*/api/v1/crm/izinler', async () => {
        await kapi;
        await delay(0);
        return HttpResponse.json({
          kayit_yazabilir: true,
          kayit_silebilir: true,
          kendi_kaydini_silebilir: true,
          silinenleri_gorebilir: true,
          kayit_birlestirebilir: true,
          teklif_durumu_degistirebilir: true,
          odeme_onaylayabilir: false,
          ayar_yonetebilir: false,
          hazir_yanit_yonetebilir: false,
          sorumlu_atayabilir: false,
        });
      }),
    );
    ciz('ortak');
    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    birak();
    expect(await screen.findByRole('heading', { level: 1, name: 'Görevlerim' })).toBeVisible();
    expect(
      await screen.findByText(
        'Görevi bitirince kutuyu işaretleyin. Yanlış işaretlediyseniz işareti kaldırın.',
      ),
    ).toBeVisible();
  });

  it('muhasebe görevleri kutusuz görür ve nedenini okur', async () => {
    ciz('muhasebe');
    expect(
      await screen.findByText('Görevleri yalnız görebilirsiniz. Görevi tamamlayamazsınız.'),
    ).toBeVisible();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        'Görevi bitirince kutuyu işaretleyin. Yanlış işaretlediyseniz işareti kaldırın.',
      ),
    ).not.toBeInTheDocument();
  });

  it('izinler okunamazsa sayfa yine açılır ve yazma kutuları gizli kalır', async () => {
    let istek = 0;
    sunucu.use(
      http.get('*/api/v1/crm/izinler', () => {
        istek += 1;
        return HttpResponse.json({ kod: 'sunucu', mesaj: 'Sunucu hata verdi.' }, { status: 500 });
      }),
    );
    ciz('ortak');
    expect(await screen.findByRole('heading', { level: 1 })).toBeVisible();
    expect((await screen.findAllByRole('listitem')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    // Hatalı uç art arda çağrılmaz. Sayfa açılınca istek yeniden başlamaz.
    expect(istek).toBe(1);
  });
});
