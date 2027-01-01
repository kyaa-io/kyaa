"use client";

import { untypedRouter } from "@/lib/navigation/untyped";
import type { AppLocale } from "@/i18n/locales";
import { withLocalePath } from "./locale-path";
import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import {
  authIntentReturnTo,
  buildAuthLoginHref,
  createAuthIntent,
  legacyIntentForAction,
  persistAuthIntent,
  persistNewTabAuthIntent,
  sweepNewTabAuthIntents,
  type AuthIntent,
  type CreateAuthIntentInput,
} from "./auth-intent";
import { rememberOverlayTrigger } from "./ui/overlay/focus-return";
import { crossTabStorageKeys, getCrossTabStorage, getSessionStorage } from "../features/reliability/client/session-storage";
import { useByUsSession } from "./byus-session-provider";

function fallbackHref(input: CreateAuthIntentInput, locale: AppLocale): string {
  const returnTo = `${input.sourcePath}${input.sourceQuery}${input.returnAnchor ?? ""}`;
  const query = new URLSearchParams({
    returnTo: withLocalePath(returnTo, locale),
    locale,
    intent: legacyIntentForAction(input.actionType),
    entity: input.targetId,
  });
  return `/login?${query.toString()}`;
}

type AuthIntentNavigationState = Readonly<{
  ready: boolean;
  authenticated: boolean;
}>;

function sourceHref(input: CreateAuthIntentInput): string {
  return `${input.sourcePath}${input.sourceQuery}${input.returnAnchor ?? ""}`;
}

export function resolveAuthIntentHref(
  input: CreateAuthIntentInput,
  locale: AppLocale,
  state: AuthIntentNavigationState,
): string | undefined {
  if (!state.ready) return undefined;
  return state.authenticated
    ? withLocalePath(sourceHref(input), locale)
    : fallbackHref(input, locale);
}

export function resolveAuthIntentDestination(
  intent: AuthIntent,
  locale: AppLocale,
  state: AuthIntentNavigationState,
): string | null {
  if (!state.ready) return null;
  return state.authenticated
    ? withLocalePath(authIntentReturnTo(intent), locale)
    : buildAuthLoginHref(intent, locale);
}

const subscribeNever = () => () => {};

export function AuthIntentLink({
  input,
  locale,
  className,
  children,
  ariaLabel,
  ariaDescribedBy,
  emphasis,
  focusKey,
  figmaNode,
  onBegin,
  resumesInNewTab = false,
}: {
  input: CreateAuthIntentInput;
  locale: AppLocale;
  className?: string;
  children: ReactNode;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  emphasis?: "primary";
  focusKey?: string;
  pendingHref?: string;
  /** 시안 대조(design-drift)가 읽는 Figma 노드 번호. */
  figmaNode?: string;
  /** 이 누름이 목적지를 실제로 열 때만 부른다. 새 탭·새 창으로 여는 누름도 센다(세션 확인 중·이동 중 다시 누름은 제외). */
  onBegin?: () => void;
  /** The destination continues this action in a tab opened with Cmd/Ctrl, Shift or the middle button. The sign-in address then names its own intent. */
  resumesInNewTab?: boolean;
}) {
  const router = useRouter();
  const { ready, authenticated } = usePrivy();
  const session = useByUsSession();
  const sessionReady = ready && session.ready;
  const authState = { ready: sessionReady, authenticated };
  const waitingForSession = !sessionReady && (ready || authenticated || !!session.ownerId);
  // The sign-in address a guest can open in a new tab names its own intent. Server HTML has none, so hydration matches.
  const [mountIntentId] = useState(() => crypto.randomUUID());
  const newTabIntentId = useSyncExternalStore(subscribeNever, () => mountIntentId, () => null);
  const newTabIntent = resumesInNewTab && sessionReady && !authenticated && newTabIntentId
    ? { ...input, returnAnchor: input.returnAnchor ?? null, id: newTabIntentId }
    : null;
  const href = !sessionReady && !waitingForSession
    ? fallbackHref(input, locale)
    : newTabIntent ? buildAuthLoginHref(newTabIntent, locale) : resolveAuthIntentHref(input, locale, authState);
  const beginningRef = useRef(false);
  const beginningTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (beginningTimerRef.current !== null) window.clearTimeout(beginningTimerRef.current);
  }, []);

  /** The new tab has its own empty sessionStorage. Leave the intent its address names where that tab can read it. */
  function leaveIntentForNewTab() {
    if (!newTabIntent) return;
    persistNewTabAuthIntent(getCrossTabStorage(), createAuthIntent(input, { id: newTabIntent.id }));
    sweepNewTabAuthIntents(getCrossTabStorage(), crossTabStorageKeys());
  }

  function begin(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented) return;
    if (!sessionReady) {
      if (waitingForSession) event.preventDefault();
      else onBegin?.();
      return;
    }
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      // The browser opens the href itself in a new tab or window. Alt alone downloads it.
      if (event.metaKey || event.ctrlKey || event.shiftKey) {
        leaveIntentForNewTab();
        onBegin?.();
      }
      return;
    }

    event.preventDefault();
    if (beginningRef.current) return;
    beginningRef.current = true;
    beginningTimerRef.current = window.setTimeout(() => {
      beginningRef.current = false;
      beginningTimerRef.current = null;
    }, 1_000);
    const intent = createAuthIntent(input);
    persistAuthIntent(getSessionStorage(), intent);
    rememberOverlayTrigger(
      event.currentTarget,
      focusKey ? `[data-overlay-focus-key="${focusKey}"]` : undefined,
    );
    onBegin?.();
    const destination = resolveAuthIntentDestination(intent, locale, authState);
    if (destination) untypedRouter(router).push(destination as Route);
  }

  /** The middle button opens the href in a new tab without a `click` event. */
  function beginInNewTab(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 1 || !href || event.defaultPrevented) return;
    leaveIntentForNewTab();
    onBegin?.();
  }

  return (
    <a
      className={className}
      href={href}
      role="link"
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      aria-busy={waitingForSession || undefined}
      aria-disabled={waitingForSession || undefined}
      data-fan-action-emphasis={emphasis}
      data-overlay-focus-key={focusKey}
      data-figma-node={figmaNode}
      onClick={begin}
      onAuxClick={beginInNewTab}
    >
      {children}
    </a>
  );
}
