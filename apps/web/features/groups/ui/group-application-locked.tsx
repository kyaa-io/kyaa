import type {ReactNode} from 'react';
import {FanAction} from '@/components/fan-ui/fan-action';
import type {AppLocale} from '@/i18n/locales';
import {groupApplyText} from './group-apply-copy';
import styles from './group-application-guest.module.css';

/** 비로그인 신청: 같은 신청 칸을 잠가서 먼저 보이고, 할 일은 로그인 버튼 하나다. 양식 요소가 아니라서 보낼 수 없다.
 * `columns`는 칸이 많은 브랜드 신청 화면이 넓은 폭에서 두 열을 쓴다. */
export function GroupApplicationLocked({locale,loginHref,fieldsClassName,columns=false,children}:{locale:AppLocale;loginHref:string;fieldsClassName:string;columns?:boolean;children:ReactNode}){
 return <>
  <FanAction variant='primary' className={styles.login} href={loginHref}>{groupApplyText(locale,'loginToApply')}</FanAction>
  <fieldset disabled className={`${fieldsClassName} ${styles.locked} ${columns?styles.columns:''}`}>{children}</fieldset>
 </>;
}
