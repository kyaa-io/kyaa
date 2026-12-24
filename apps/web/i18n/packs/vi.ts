import { registerPack } from "../pack-registry";
import pack from "./vi.json";

registerPack("vi", pack);

/** Rendered by LocalePackPreload so the server lists this chunk in the first HTML. */
export default function Pack() {
  return null;
}
