/** Hosts a visitor passes through while signing in. Coming back from one is not a new visit from outside. */
export const SIGN_IN_HOST = /^(?:accounts\.google\.[a-z.]+|accounts\.youtube\.com|appleid\.apple\.com|(?:kauth|accounts)\.kakao\.com|(?:[a-z0-9-]+\.)*(?:privy\.io|amazoncognito\.com))$/;
