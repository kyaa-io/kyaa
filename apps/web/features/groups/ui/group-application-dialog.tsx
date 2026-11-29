"use client";
import type {AppLocale} from "@/i18n/locales";
import {GroupApplication} from "./group-application";
import {useGroupRequest} from "./use-group-resource";
export function GroupApplicationDialog({locale,initialKind="brand",initialName,onClose}:{locale:AppLocale;initialKind?:"fan"|"brand";initialName?:string;onClose:()=>void}){
 const {ownerKey}=useGroupRequest();
 return <GroupApplication key={ownerKey} locale={locale} initialKind={initialKind} initialName={initialName} modal={{onClose}}/>;
}
