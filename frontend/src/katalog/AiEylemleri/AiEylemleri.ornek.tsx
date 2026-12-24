import type { JSX } from 'react';
import { AiEylemleri } from './AiEylemleri';

const bos = () => undefined;

export const ornekler: Record<string, () => JSX.Element> = {
  aciklamaVeSoru: () => (
    <AiEylemleri konu="Kasım 2026 hakedişi" aciklayin={bos} asistanaSorun={bos} />
  ),
  kapaliTaslak: () => (
    <AiEylemleri
      konu="Prim kararı"
      aciklayin={bos}
      taslakHazirlayin={bos}
      ai={{ yasakEylemler: [{ eylem: 'taslak', neden: 'Bu karar kapandı.' }] }}
    />
  ),
};
