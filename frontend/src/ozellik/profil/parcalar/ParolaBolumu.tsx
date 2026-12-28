import { Form, Input } from 'antd';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../profil.module.css';
import type { Hesap, IsDurumu, ParolaAlanlari } from '../useHesabim';
import { Bolum, IsSonucu } from './Bolum';

const EN_KISA_PAROLA = 8;

/** Parola değiştirme. Form yalnız kişi isteyince açılır. Parolası olmayan hesapta neden yok yazar. */
export function ParolaBolumu({ hesap, kayit }: { hesap: Hesap; kayit: IsDurumu<ParolaAlanlari> }) {
  const { t } = useTranslation();
  const [acik, ac] = useState(false);

  function vazgec() {
    kayit.sifirla();
    ac(false);
  }

  if (!hesap.parola_var) {
    return (
      <Bolum baslik={t('profil:parola.baslik')}>
        <p className={stiller.metin}>{t('profil:parola.yok')}</p>
      </Bolum>
    );
  }
  return (
    <Bolum baslik={t('profil:parola.baslik')}>
      <p className={stiller.metin}>{t('profil:parola.aciklama')}</p>
      {acik ? (
        <Form<ParolaAlanlari>
          className={stiller.form}
          layout="vertical"
          requiredMark={false}
          name="hesabim-parola"
          // Form kapanınca yazılan parolalar da silinir.
          onFinish={(alanlar) => kayit.yap(alanlar, { onSuccess: () => ac(false) })}
        >
          {/* Parola yöneticisi yeni parolayı hangi hesaba yazacağını bu alandan bilir. */}
          <input type="text" autoComplete="username" value={hesap.eposta} readOnly hidden />
          <Form.Item
            label={t('profil:parola.mevcut')}
            name="mevcut"
            rules={[{ required: true, message: t('profil:parola.mevcutGerekli') }]}
          >
            <Input.Password autoComplete="current-password" autoFocus />
          </Form.Item>
          <Form.Item
            label={t('profil:parola.yeni')}
            name="yeni"
            extra={t('profil:parola.kural', { sayi: EN_KISA_PAROLA })}
            rules={[
              { required: true, message: t('profil:parola.yeniGerekli') },
              { min: EN_KISA_PAROLA, message: t('profil:parola.kisa', { sayi: EN_KISA_PAROLA }) },
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <IsSonucu hata={kayit.suruyor ? null : kayit.hata} basari={null} />
          <div className={stiller.dugmeler}>
            <IkincilDugme htmlType="submit" loading={kayit.suruyor}>
              {t('profil:parola.kaydedin')}
            </IkincilDugme>
            <IkincilDugme disabled={kayit.suruyor} onClick={vazgec}>
              {t('profil:parola.vazgecin')}
            </IkincilDugme>
          </div>
        </Form>
      ) : (
        <>
          <IsSonucu hata={null} basari={kayit.oldu ? t('profil:parola.degisti') : null} />
          <IkincilDugme className={stiller.dugme} onClick={() => ac(true)}>
            {t('profil:parola.degistirin')}
          </IkincilDugme>
        </>
      )}
    </Bolum>
  );
}
