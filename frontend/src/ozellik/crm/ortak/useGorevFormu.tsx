import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Gorev } from '../sorgular';
import { FormCekmecesi } from './FormCekmecesi';
import { gorevFormu, useAcilisKaydi } from './useAcilisKaydi';
import type { GorevIslemi } from './useGorevIslemi';

/** Görevin iki formu: var olan görevi düzenleme ve sıradaki takip görevi. */
export interface GorevFormIstegi {
  tur: 'duzenle' | 'takip';
  gorev: Gorev;
}

/**
 * Görev satırlarının tek formu. Listedeki, tablodaki ve panodaki her satır aynı formu açar.
 * Form satırın içinde durmaz. Görev o sırada başka gruba geçse de pencere ve yazılanlar kalır.
 */
export function useGorevFormu(islem: GorevIslemi, gorevler: readonly Gorev[]) {
  const { t } = useTranslation();
  const [istek, setIstek] = useState<GorevFormIstegi | null>(null);
  const [acik, setAcik] = useState(false);
  const takip = istek?.tur === 'takip';
  const acilis = useAcilisKaydi(
    acik && !takip,
    gorevFormu(gorevler.find((g) => g.kod === istek?.gorev.kod)),
  );
  return {
    ac: (yeni: GorevFormIstegi) => {
      setIstek(yeni);
      setAcik(true);
    },
    pencere: (
      <FormCekmecesi
        acik={acik}
        kapat={() => setAcik(false)}
        baslik={t(takip ? 'crm:gorevler.form.takipBaslik' : 'crm:gorevler.form.duzenleBaslik')}
        aciklama={takip ? t('crm:gorevler.form.takipAciklama') : undefined}
        form="gorev"
        acilis={takip ? undefined : acilis}
        gonderEtiketi={t(takip ? 'crm:gorevler.form.ekle' : 'crm:gorevler.form.kaydet')}
        gonder={async (alanlar) => {
          if (!istek) return;
          if (takip) await islem.takipEkle(istek.gorev, alanlar);
          else await islem.duzenle(istek.gorev, alanlar, acilis.surum);
        }}
      />
    ),
  };
}
