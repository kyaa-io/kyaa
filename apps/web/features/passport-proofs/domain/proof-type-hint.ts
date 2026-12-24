import { SNS_POST_PROOF, type ProofType } from "@/features/passport/domain/proof-types";

// Suggests the proof kind that fits what a member wrote, for the admin queue only. It never decides: a reviewer reads the picture and
// picks the outcome, and a wrong suggestion costs nothing. Only text is read (the proof note); no tool in this app reads the picture.
// "share" is the separate SNS share proof (post address, no picture), not a kind of this submit screen.
export type SuggestedProofKind = ProofType | "share";

const PASSPORT_SHARE_LINK = /\bkyaa\.(?:io|app|com)\/s\/[\w-]{6,}/i;
const MEMBERSHIP_WORDS = /멤버십|membership|구독|subscription|가입일|다음\s*결제일|renews?\b/i;
const PAYMENT_WORDS = /주문\s*번호|결제\s*금액|결제\s*완료|영수증|order\s*(?:no|number|#)|receipt|paid\b/i;
const SNS_WORDS = /instagram\.com|twitter\.com|x\.com|threads\.net|tiktok\.com|youtube\.com|youtu\.be|인스타|트위터|스레드|게시물\s*링크|해시태그/i;
const TYPED_PROOF_KINDS: readonly ProofType[] = ["membership", "purchase", "receipt", "ticket", "donation", "funding", "kyaa_payment"];

/** The kind the text points to when it differs from the chosen kind; null when nothing in the text contradicts the choice. */
export function suggestProofKind(chosen: string, text: string | null | undefined): SuggestedProofKind | null {
  const value = (text ?? "").normalize("NFKC");
  if (!value.trim()) return null;
  if (PASSPORT_SHARE_LINK.test(value)) return "share";
  if (chosen === SNS_POST_PROOF) {
    if (MEMBERSHIP_WORDS.test(value) && !SNS_WORDS.test(value)) return "membership";
    if (PAYMENT_WORDS.test(value) && !SNS_WORDS.test(value)) return "purchase";
    return null;
  }
  if (TYPED_PROOF_KINDS.includes(chosen as ProofType) && SNS_WORDS.test(value) && !MEMBERSHIP_WORDS.test(value) && !PAYMENT_WORDS.test(value)) return SNS_POST_PROOF;
  return null;
}
