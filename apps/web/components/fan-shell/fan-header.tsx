import type { ReactNode } from "react";
import type { Route } from "next";

import { FanWordmarkLink } from "./fan-wordmark-link";
import { FanContentContainer } from "./fan-content-container";

type FanHeaderProps = {
  brandAriaLabel?: string;
  brandClassName?: string;
  brandHref?: Route;
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  /** 시안 대조(design-drift)가 읽는 Figma 노드 번호. */
  figmaNode?: string;
};

export function FanHeader({
  brandAriaLabel,
  brandClassName,
  brandHref,
  children,
  className,
  innerClassName,
  figmaNode,
}: FanHeaderProps) {
  return (
    <header className={className} data-fan-site-header="" data-figma-node={figmaNode}>
      <FanContentContainer className={innerClassName}>
        <FanWordmarkLink
          ariaLabel={brandAriaLabel}
          className={brandClassName}
          href={brandHref}
        />
        {children}
      </FanContentContainer>
    </header>
  );
}
