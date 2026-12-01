import {FanHeading} from '@/components/fan-ui/fan-heading';
import {FanIcon} from '@/components/fan-ui/fan-icon';
import {LayoutGrid} from '@/components/fan-ui/fan-icons';
import {FanText} from '@/components/fan-ui/fan-text';
import {raffleCopy} from '@/features/group-raffle/copy';
import type {AppLocale} from '@/i18n/locales';
import {groupsCopy} from './copy';
import {usesFanPageNavigation} from './fan-page-navigation';
import {groupApplyText} from './group-apply-copy';
import {operatorCopy} from './group-operator-copy';
import {groupTabItems} from './group-tab-links';
import {manageText} from './manage-copy';
import {managementCopy} from './management-copy';
import {pageManagementCopy} from './management-members-copy';
import {operatorToolsCopy} from './operator-tools-copy';
import styles from './group-application-guest.module.css';

/** What an approved page really has: its tab names, and the owner's management menu under the same names as that screen. */
export function GroupApplicationOutcome({locale,kind}:{locale:AppLocale;kind:'fan'|'brand'}){
 const fan=usesFanPageNavigation(kind),operator=operatorCopy(locale);
 const rows=[
  {label:groupApplyText(locale,'pageMenu'),values:groupTabItems(locale,!fan,fan).map(item=>item.label)},
  {label:managementCopy(locale).manage,values:[operatorToolsCopy(locale).tab,pageManagementCopy(locale).missions,operator.noticesTitle,groupsCopy(locale).events,manageText(locale,'giftsTab'),raffleCopy(locale).title,operator.statsTitle]},
 ];
 return <section className={styles.outcome}>
  <FanHeading><FanIcon icon={LayoutGrid}/>{groupApplyText(locale,'afterApproval')}</FanHeading>
  <dl>{rows.map((row,index)=><div key={index}>
   <dt><FanText role="meta">{row.label}</FanText></dt>
   <dd><ul>{row.values.map((value,position)=><li key={position} data-row><FanText role='body'>{value}</FanText></li>)}</ul></dd>
  </div>)}</dl>
 </section>;
}
