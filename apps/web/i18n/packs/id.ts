import { registerPack } from "../pack-registry";
import pack from "./id.json";

registerPack("id", pack);

/** Rendered by LocalePackPreload so the server lists this chunk in the first HTML. */
export default function Pack() {
  return null;
}
