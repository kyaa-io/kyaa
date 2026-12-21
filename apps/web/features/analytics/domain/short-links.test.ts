import { describe, expect, it } from "vitest";
import { SHORT_LINKS, shortLink, shortLinkDestination } from "./short-links";

// Where every code opened before wave2 was added (production 4e6a5de85). A new code must not move these.
const BEFORE_WAVE2: [string, string][] = [
  ["vtuber", "https://kyaa.io/?utm_source=x&utm_medium=dm&utm_campaign=streamer_outreach"],
  ["idol", "https://kyaa.io/?utm_source=x&utm_medium=dm&utm_campaign=idol_outreach_kr"],
  ["idol-jp", "https://kyaa.io/?utm_source=x&utm_medium=dm&utm_campaign=idol_outreach_jp"],
  ["news", "https://kyaa.io/?utm_source=x&utm_medium=dm&utm_campaign=newstip"],
  ["ig", "https://kyaa.io/?utm_source=x&utm_medium=dm&utm_campaign=instagram_dm"],
  ["mail-raffle", "https://kyaa.io/s/raffle?utm_source=email&utm_medium=email&utm_campaign=raffle_mail"],
  ["newstip", "https://kyaa.io/?utm_source=newstip&utm_medium=email&utm_campaign=newstip"],
  ["ig-dm", "https://kyaa.io/?utm_source=instagram&utm_medium=dm&utm_campaign=dm_outreach"],
  ["x-dm", "https://kyaa.io/?utm_source=x&utm_medium=dm&utm_campaign=dm_outreach"],
  ["tiktok-dm", "https://kyaa.io/?utm_source=tiktok&utm_medium=dm&utm_campaign=dm_outreach"],
  ["supertoday", "https://kyaa.io/s/raffle?utm_source=supertoday&utm_medium=referral&utm_campaign=sweeps_listing"],
  ["soompi", "https://kyaa.io/?utm_source=soompi&utm_medium=referral&utm_campaign=media"],
  ["ig-dm-raffle", "https://kyaa.io/s/raffle?utm_source=instagram&utm_medium=dm&utm_campaign=raffle-1125&utm_content=ig-dm-raffle"],
  ["newstip-raffle", "https://kyaa.io/s/raffle?utm_source=newstip&utm_medium=email&utm_campaign=raffle-1125&utm_content=newstip-raffle"],
  ["x-dm-raffle", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=dm&utm_campaign=raffle-1125&utm_content=x-dm-raffle"],
  ["tg-raffle", "https://kyaa.io/s/raffle?utm_source=telegram&utm_medium=channel&utm_campaign=raffle-1125&utm_content=tg-raffle"],
  ["kol-alina", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=alina&utm_content=kol-alina"],
  ["kol-luna", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=luna&utm_content=kol-luna"],
  ["kol-chae", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=chae&utm_content=kol-chae"],
  ["kol-robin", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=robin&utm_content=kol-robin"],
  ["kol-cj", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=cj&utm_content=kol-cj"],
  ["kol-cgaa", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=cgaa&utm_content=kol-cgaa"],
  ["kol-enzo", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=enzo&utm_content=kol-enzo"],
  ["kol-poelzem", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=poelzem&utm_content=kol-poelzem"],
  ["kol-dafren", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=dafren&utm_content=kol-dafren"],
  ["kol-nisa", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=nisa&utm_content=kol-nisa"],
  ["kol-yuna", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=yuna&utm_content=kol-yuna"],
  ["kol-lailology", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=lailology&utm_content=kol-lailology"],
  ["kol-ayo", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=ayo&utm_content=kol-ayo"],
  ["kol-lyxx", "https://kyaa.io/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=lyxx&utm_content=kol-lyxx"],
  ["qr-run-music", "https://kyaa.io/?utm_source=qr&utm_medium=offline&utm_campaign=run_music"],
  ["sweeps-giveaway-frenzy", "https://kyaa.io/s/raffle?utm_source=giveaway_frenzy&utm_medium=referral&utm_campaign=sweeps_listing"],
];

describe("short link destinations", () => {
  it.each(BEFORE_WAVE2)("keeps %s on the same address", (code, href) => {
    expect(shortLinkDestination(shortLink(code)!, "https://kyaa.io").href).toBe(href);
  });

  it("lists no fixed code that is missing from the table except wave2", () => {
    const pinned = new Set(BEFORE_WAVE2.map(([code]) => code));
    expect(SHORT_LINKS.map((link) => link.code).filter((code) => !pinned.has(code))).toEqual(["wave2"]);
  });

  it("opens wave2 on the round-2 meeting page and keeps its round", () => {
    expect(shortLinkDestination(shortLink("wave2")!, "https://kyaa.io").href).toBe(
      "https://kyaa.io/kyaa-wave-fanpage?round=2&utm_source=x&utm_medium=kol&utm_campaign=kyaa-wave-2&utm_content=wave2-guide",
    );
  });
});
