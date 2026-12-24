import { registerPack } from "../pack-registry";
import pack from "./pt.json";

registerPack("pt", pack);

/** Rendered by LocalePackPreload so the server lists this chunk in the first HTML. */
export default function Pack() {
  return null;
}
