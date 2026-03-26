import Lottie, { type LottieComponentProps } from "lottie-react";
import { type ReactNode, useEffect, useState } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion.js";
import { DOODLE_REGISTRY, type DoodleName } from "../lib/doodle-registry.js";

interface DoodleProps {
  name: DoodleName;
  size?: number;
  loop?: boolean;
  autoplay?: boolean;
  className?: string;
}

export function Doodle({
  name,
  size,
  loop = true,
  autoplay = true,
  className = "",
}: DoodleProps): ReactNode {
  const config = DOODLE_REGISTRY[name];
  const prefersReducedMotion = useReducedMotion();
  const [animationData, setAnimationData] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;

    fetch(config.src)
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) {
          setAnimationData(data);
        }
      })
      .catch(() => {
        // Silently fail - doodle won't render if fetch fails
      });

    return () => {
      cancelled = true;
    };
  }, [config.src]);

  if (!animationData) {
    return (
      <div
        className={`inline-flex items-center justify-center ${className}`}
        aria-hidden="true"
        style={{
          width: size ?? config.width,
          height: size ?? config.height,
        }}
      />
    );
  }

  const lottieProps: LottieComponentProps = {
    animationData,
    loop: prefersReducedMotion ? false : loop,
    autoplay: prefersReducedMotion ? false : autoplay,
    style: {
      width: size ?? config.width,
      height: size ?? config.height,
    },
  };

  return (
    <div className={`inline-flex items-center justify-center ${className}`} aria-hidden="true">
      <Lottie {...lottieProps} />
    </div>
  );
}
