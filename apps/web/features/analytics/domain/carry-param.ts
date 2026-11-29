/**
 * Names shared by the server (first-touch.ts) and the browser helper (client/carry-touch.ts). An in-app browser gets
 * a script-readable cookie with its first visit; hand-off and copy-link addresses take it to the next browser as a query.
 */
export const CARRY_PARAM = "kyaa_t";
export const CARRY_COOKIE = "kyaa_carry";
/** An address is only trusted this long after its cookie was written, so a link shared later is not credited. */
export const CARRY_TTL_SECONDS = 60 * 60;
