import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/baglanti/api';
import { jsonSemaMi, type SemaFormOnerileri } from '@/katalog/semaForm';
import { dolu } from '../sorgular';
import { bolgeOnerileri } from './bolgeOnerisi';

/** Kullanıcı yazarken her harfte istek gitmez. */
const BEKLEME_MS = 200;
const EN_AZ_HARF = 2;
const EN_COK_ONERI = 10;
const BOLGE_KAYNAKLARI = ['sehir', 'ilce', 'is_merkezi'] as const;

/**
 * Formdaki `x-oneri` alanlarının önerileri. Kaynak "kurum" ise kullanıcının gördüğü kurumlar aranır.
 * Aramayı sunucu yapar. Bu yüzden binlerce kurum ekrana inmez. Şemada böyle alan yoksa istek gitmez.
 * Şehir, ilçe ve iş merkezi listesi sabittir. Bir kez iner, ekranda süzülür. İnmezse alan düz metin kalır.
 */
export function useFormOnerileri(sema: unknown): SemaFormOnerileri {
  const [ara, setAra] = useState('');
  const [gonderilen, setGonderilen] = useState('');
  useEffect(() => {
    const zamanlayici = setTimeout(() => setGonderilen(ara.trim()), BEKLEME_MS);
    return () => clearTimeout(zamanlayici);
  }, [ara]);
  const kaynaklar = jsonSemaMi(sema)
    ? Object.values(sema.properties ?? {}).map((alan) => alan['x-oneri'])
    : [];
  const kurumSorulur = kaynaklar.includes('kurum');
  const etkin = kurumSorulur && gonderilen.length >= EN_AZ_HARF;
  const { data } = useQuery({
    queryKey: ['crm', 'kurum-onerileri', gonderilen],
    enabled: etkin,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const { data: yanit } = await api.GET('/crm/kurumlar', {
        params: { query: { ara: gonderilen, sayfa: 1, sayfa_boyutu: EN_COK_ONERI } },
        signal,
      });
      return [...new Set(dolu(yanit).kurumlar.map((kurum) => kurum.ad))];
    },
  });
  const { data: bolgeler } = useQuery({
    queryKey: ['crm', 'bolgeler'],
    enabled: BOLGE_KAYNAKLARI.some((kaynak) => kaynaklar.includes(kaynak)),
    staleTime: Infinity,
    queryFn: async ({ signal }) => dolu((await api.GET('/crm/bolgeler', { signal })).data),
  });
  const bolge = useMemo(() => {
    if (!bolgeler) return {};
    const yerel = bolgeOnerileri(bolgeler);
    return Object.fromEntries(
      BOLGE_KAYNAKLARI.map((kaynak) => [kaynak, { yerel: yerel[kaynak], bagli: 'sehir' }]),
    );
  }, [bolgeler]);
  return useMemo(
    () => ({
      ...bolge,
      // Metin silinince eski öneriler kalmaz.
      kurum: { secenekler: ara.trim().length >= EN_AZ_HARF ? (data ?? []) : [], ara: setAra },
    }),
    [ara, data, bolge],
  );
}
