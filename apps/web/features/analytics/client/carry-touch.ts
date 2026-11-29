import { CARRY_COOKIE, CARRY_PARAM } from "../domain/carry-param";

/** Adds this in-app browser's first visit to an address that will open in another browser. Ordinary browsers have no
 * carry cookie, so their addresses stay as they are. */
export function withCarriedTouch(address: string): string {
  const value = document.cookie.split("; ").find((part) => part.startsWith(`${CARRY_COOKIE}=`))?.slice(CARRY_COOKIE.length + 1);
  if (!value) return address;
  const url = new URL(address);
  url.searchParams.set(CARRY_PARAM, value);
  return url.href;
}
