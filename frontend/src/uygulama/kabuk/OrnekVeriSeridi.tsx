import { InfoCircleFilled, UserSwitchOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { Flex } from 'antd';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';
import { ORNEK_ROLLER, ornekRolSec, seciliOrnekRol } from '@/baglanti/api/mock/oturumSecimi';
import {
  ornekSistemYoneticisiMi,
  ornekSistemYoneticisiSec,
} from '@/baglanti/api/mock/oturumYoneticiSecimi';
import { sorguAnahtari } from '@/baglanti/api/sorgular';
import type { Rol } from '@/baglanti/oturum';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { rolAdi } from './gezinme';
import stiller from './OrnekVeriSeridi.module.css';

/**
 * Örnek sistem yöneticisi seçeneği. Sistem yöneticisi bir rol değildir, rolden ayrı bir izindir.
 * Örnek API'de bu seçenek "Sahip" rolünü ve sistem yöneticisi iznini birlikte açar.
 */
const SISTEM_YONETICISI = 'sistem-yoneticisi';

/** Geliştirmede örnek oturumun rolünü değiştirir. Oturum sorgusu yenilenir. */
function OrnekRolSecimi() {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  const [rol, rolAyarla] = useState<Rol>(() => seciliOrnekRol());
  const [yonetici, yoneticiAyarla] = useState<boolean>(() => ornekSistemYoneticisiMi());

  function degistir(deger: string) {
    const yoneticiSecildi = deger === SISTEM_YONETICISI;
    const yeni = yoneticiSecildi ? 'sahip' : ORNEK_ROLLER.find((r) => r === deger);
    if (!yeni) return;
    ornekRolSec(yeni);
    ornekSistemYoneticisiSec(yoneticiSecildi);
    rolAyarla(yeni);
    yoneticiAyarla(yoneticiSecildi);
    void istemci.invalidateQueries({ queryKey: ['oturum'] });
    // Menü "Yapay zekâ" öğesini sunucunun cevabına göre gösterir. Cevap yeniden okunur.
    void istemci.invalidateQueries({ queryKey: sorguAnahtari.yapayZeka() });
  }

  return (
    <div className={stiller.rolSecimi}>
      <MarkaliSecim
        etiket={t('ortak:ornekVeri.rolSecimi')}
        value={yonetici ? SISTEM_YONETICISI : rol}
        onChange={degistir}
        className={stiller.secim}
        prefix={<UserSwitchOutlined aria-hidden />}
        popupMatchSelectWidth={false}
        placement="bottomRight"
        options={[
          ...ORNEK_ROLLER.map((r) => ({ value: r as string, label: rolAdi(r, (a) => t(a)) })),
          { value: SISTEM_YONETICISI, label: t('ortak:ornekVeri.sistemYoneticisi') },
        ]}
      />
    </div>
  );
}

/**
 * Örnek veri şeridi. Sahte API açıkken her ekranda görünür.
 * Bu bir bilgidir, uyarı değildir.
 */
export function OrnekVeriSeridi({ rolSecimi = import.meta.env.DEV }: { rolSecimi?: boolean }) {
  const { t } = useTranslation();
  if (!ORNEK_VERI_ETKIN) {
    return null;
  }
  return (
    <aside className={stiller.kok} aria-label={t('ortak:ornekVeri.etiket')}>
      <Flex
        align="center"
        justify="space-between"
        gap="small"
        className={stiller.ic}
        data-yuva="ornek-veri-seridi"
      >
        <p className={stiller.metin}>
          <InfoCircleFilled aria-hidden className={stiller.ikon} />
          <strong className={stiller.etiket}>{t('ortak:ornekVeri.etiket')}:</strong>{' '}
          {t('ortak:ornekVeri.metin')}
        </p>
        {rolSecimi ? <OrnekRolSecimi /> : null}
      </Flex>
    </aside>
  );
}
