/**
 * CRM izinleri: oturumdaki kullanıcının ne yapabildiğini söyleyen uç.
 *
 * Örnek API sunucu gibi davranır. İzin tablosu `crm.ts` dosyasındadır ve yazma uçlarıyla ortaktır.
 * Ekran düğmeyi bu yanıta göre gösterir. Ön yüz rol adından izin türetmez.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { izinler } from './crm';
import type { Sema } from './tipler';
import { API, baglamAl, yanit } from './yardimci';

export const crmIzinIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/izinler`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(izinler(b) satisfies Sema<'CrmIzinler'>);
  }),
];
