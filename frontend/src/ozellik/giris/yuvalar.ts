import { createElement } from 'react';
import { yuvaKaydet } from '@/uygulama/yuvalar';
import { CikisDugmesi } from './CikisDugmesi';

/** "Hesabım" sayfası menüdeki "Çıkış yapın" düğmesinin aynısını çizer. */
yuvaKaydet('cikis', () => createElement(CikisDugmesi));
