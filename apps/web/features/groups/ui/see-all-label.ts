import type { AppLocale } from '@/i18n/locales';

// Its own file so the home 'past events' row can use the label without loading the whole group directory.
export const seeAllLabel:Record<AppLocale,string>={ko:'전체 보기',get mn() { return this.en; }, en:'View all',ja:'すべて見る','zh-Hans':'查看全部','zh-Hant':'查看全部',es:'Ver todo',id:'Lihat semua',vi:'Xem tất cả',th:'ดูทั้งหมด',pt:'Ver tudo',fr:'Tout voir',ru:'Все страницы'};
