/** Read at request time so the layout and benefits route use the same menu. */
export function goodsMenuEnabled() {
  return process.env.KYAA_GOODS_MENU === "true";
}
