import { registerPack } from "../pack-registry";
import pack from "./mn.json";

registerPack("mn", pack);

/** Rendered by LocalePackPreload so the server lists this chunk in the first HTML. */
export default function Pack() {
  return null;
}
