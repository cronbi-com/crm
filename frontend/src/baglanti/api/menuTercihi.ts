/**
 * Telefon alt menüsünün Model katmanı (sözleşme: `api/paths/crmMenu.yaml`).
 *
 * Seçim kullanıcının hesabında durur. Tarayıcıda saklanmaz, bu yüzden her telefonda aynı menü açılır.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CRM_KIPI } from '../kip';
import { api } from './istemci';
import { sorguAnahtari } from './sorgular';
import type { components } from './tipler';

export type MenuTercihi = components['schemas']['CrmMenuTercihi'];
export type MenuEkrani = components['schemas']['CrmMenuEkrani'];

function dolu<T>(veri: T | undefined): T {
  if (veri === undefined) throw new Error('Sunucu boş yanıt döndü.');
  return veri;
}

/**
 * Kullanıcının alt menüsü. Yanıt gelmediyse `null` döner ve ekran hazır sırayı gösterir.
 * Hazır Frappe CRM sitesinde bu kaydın yeri yoktur. O kurulumda istek gitmez ve ayar görünmez.
 */
export function useMenuTercihi(etkin: boolean): MenuTercihi | null {
  const sorgu = useQuery({
    queryKey: sorguAnahtari.crmMenuTercihi(),
    queryFn: async ({ signal }) => dolu((await api.GET('/crm/menu-tercihi', { signal })).data),
    enabled: etkin && !CRM_KIPI,
    retry: false,
  });
  return sorgu.data ?? null;
}

/** Seçimi kaydeder. Hata gelirse güncel seçim yeniden okunur. Kullanıcı bir daha deneyebilir. */
export function useMenuTercihiYaz() {
  const istemci = useQueryClient();
  return useMutation({
    mutationFn: async (govde: { sekmeler: MenuEkrani[]; surum: string }) =>
      dolu((await api.PUT('/crm/menu-tercihi', { body: govde })).data),
    onSuccess: (tercih) => istemci.setQueryData(sorguAnahtari.crmMenuTercihi(), tercih),
    onError: () => istemci.invalidateQueries({ queryKey: sorguAnahtari.crmMenuTercihi() }),
  });
}
