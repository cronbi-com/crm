import { useEffect } from 'react';
import { api } from '@/baglanti/api';
import { useCrmKoku } from './crmKoku';
import { gercekTarayici, type AnlikTarayici } from './tarayici';

const CIKIS_BEKLEMESI_MS = 2000;

/**
 * Bildirimi açık olan tarayıcıyı oturumdaki kullanıcıya bağlar. Uygulama açılınca bir kez çalışır.
 *
 * Kullanıcı çıkınca backend cihazı siler. Aynı tarayıcıda yeniden girince cihaz bu işle geri gelir.
 * Tarayıcıya başkası girdiyse cihaz ona geçer. İzin istenmez ve hata ekrana yazılmaz.
 */
export function useCihazEsitleme(tarayici: AnlikTarayici = gercekTarayici): void {
  const kok = useCrmKoku();
  useEffect(() => {
    let birakildi = false;
    void cihaziEsitle(kok, tarayici, () => birakildi);
    return () => {
      birakildi = true;
    };
  }, [kok, tarayici]);
}

/** Tek eşitleme. Kişi öteki cihazlardan çıkınca da çağrılır: sunucu o işte bütün cihazları siler. */
export async function cihaziEsitle(
  kok: string,
  tarayici: AnlikTarayici = gercekTarayici,
  birakildi: () => boolean = () => false,
): Promise<void> {
  try {
    if ((await tarayici.kod()) === null || birakildi()) return;
    const { data } = await api.GET('/crm/anlik-bildirim');
    if (!data?.acik_anahtar || birakildi()) return;
    const bilgi = await tarayici.yenile(data.acik_anahtar, kok);
    if (bilgi && !birakildi()) await api.POST('/crm/anlik-bildirim/cihazlar', { body: bilgi });
  } catch {
    // Bildirim yan iştir. Hata ekrana yazılmaz, uygulama açılınca yeniden denenir.
  }
}

/**
 * Çıkıştan hemen önce çağrılır. Bu tarayıcıya artık bildirim gelmez.
 * Çıkışı bekletmez: iki saniyede bitmezse çıkış sürer.
 */
export async function cihaziBirak(tarayici: AnlikTarayici = gercekTarayici): Promise<void> {
  const is = async () => {
    const kod = await tarayici.kod();
    if (kod) await api.DELETE('/crm/anlik-bildirim/cihazlar/{kod}', { params: { path: { kod } } });
  };
  await Promise.race([
    is().catch(() => undefined),
    new Promise((coz) => setTimeout(coz, CIKIS_BEKLEMESI_MS)),
  ]);
}
