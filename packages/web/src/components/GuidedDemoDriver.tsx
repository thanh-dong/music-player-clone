import { useRouter } from "@tanstack/react-router";
import type { Config, Driver, PopoverDOM } from "driver.js";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { useGuidedDemo } from "../lib/guided-demo-context.js";

const POLL_INTERVAL_MS = 100;
const POLL_TIMEOUT_MS = 5000;

/** Wait for a DOM element to appear, polling until found or timeout. */
function waitForElement(selector: string, signal: AbortSignal): Promise<Element | null> {
  return new Promise((resolve) => {
    const existing = document.querySelector(selector);
    if (existing) {
      resolve(existing);
      return;
    }

    let elapsed = 0;
    const interval = setInterval(() => {
      if (signal.aborted) {
        clearInterval(interval);
        resolve(null);
        return;
      }
      elapsed += POLL_INTERVAL_MS;
      const el = document.querySelector(selector);
      if (el || elapsed >= POLL_TIMEOUT_MS) {
        clearInterval(interval);
        resolve(el);
      }
    }, POLL_INTERVAL_MS);
  });
}

/** Wait until the browser pathname matches `route`, polling until matched or timeout. */
function waitForRoute(route: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (window.location.pathname === route) {
      resolve();
      return;
    }

    let elapsed = 0;
    const interval = setInterval(() => {
      if (signal.aborted) {
        clearInterval(interval);
        resolve();
        return;
      }
      elapsed += POLL_INTERVAL_MS;
      if (window.location.pathname === route || elapsed >= POLL_TIMEOUT_MS) {
        clearInterval(interval);
        resolve();
      }
    }, POLL_INTERVAL_MS);
  });
}

export function GuidedDemoDriver(): ReactNode {
  const { state, currentStep, totalSteps, nextStep, prevStep, exit } = useGuidedDemo();
  const driverRef = useRef<Driver | null>(null);
  const router = useRouter();

  // Drive the highlight for the current step
  useEffect(() => {
    if (!state.isActive || !currentStep) {
      // Clean up any existing driver
      if (driverRef.current) {
        driverRef.current.destroy();
        driverRef.current = null;
      }
      return;
    }

    const abortController = new AbortController();

    // If the step requires a specific route, navigate there and wait for it
    // to render before running onActivate (which may query the new page's DOM).
    const navigateAndActivate = async (): Promise<void> => {
      if (currentStep.route && window.location.pathname !== currentStep.route) {
        router.navigate({ to: currentStep.route });
        await waitForRoute(currentStep.route, abortController.signal);
      }
      if (currentStep.onActivate) {
        await currentStep.onActivate();
      }
    };

    void navigateAndActivate()
      .then(() => waitForElement(currentStep.target, abortController.signal))
      .then(async (el) => {
        if (abortController.signal.aborted || !el) return;

        const [{ driver }, _css] = await Promise.all([
          import("driver.js"),
          import("driver.js/dist/driver.css"),
        ]);

        if (abortController.signal.aborted) return;

        // Destroy previous driver instance
        if (driverRef.current) {
          driverRef.current.destroy();
          driverRef.current = null;
        }

        // Run onActivate again after element is found — handles cases where
        // the callback needs the target DOM to exist (e.g., filling a modal textarea)
        if (currentStep.onActivate) {
          currentStep.onActivate();
        }

        // Scroll the target element into view before driver.js calculates positions.
        // Use "instant" so the scroll completes synchronously — "smooth" is async
        // and causes driver.js to read stale getBoundingClientRect() values.
        el.scrollIntoView({ behavior: "instant", block: "center" });

        const isFirstStep = state.stepIndex === 0;
        const isLastStep = state.stepIndex === totalSteps - 1;

        const config: Config = {
          animate: true,
          smoothScroll: false,
          overlayColor: "rgba(0, 0, 0, 0.75)",
          stagePadding: 12,
          stageRadius: 14,
          allowClose: true,
          disableActiveInteraction: !currentStep.allowInteraction,
          popoverClass: "guided-demo-popover",
          onCloseClick: () => {
            exit();
          },
          steps: [
            {
              element: currentStep.target,
              popover: {
                title: currentStep.title,
                description: `${currentStep.description}\n\n<div class="guided-demo-progress">Step ${state.stepIndex + 1} of ${totalSteps}</div>`,
                side: currentStep.side ?? "bottom",
                align: "center",
                showButtons: [],
                onPopoverRender: (popover: PopoverDOM) => {
                  // Inject custom navigation buttons
                  const footer = document.createElement("div");
                  footer.className = "guided-demo-footer";

                  if (!isFirstStep) {
                    const prevBtn = document.createElement("button");
                    prevBtn.textContent = "Back";
                    prevBtn.className = "guided-demo-btn guided-demo-btn-secondary";
                    prevBtn.addEventListener("click", () => {
                      prevStep();
                    });
                    footer.appendChild(prevBtn);
                  }

                  const spacer = document.createElement("div");
                  spacer.className = "guided-demo-spacer";
                  footer.appendChild(spacer);

                  const exitBtn = document.createElement("button");
                  exitBtn.textContent = "Exit Tour";
                  exitBtn.className = "guided-demo-btn guided-demo-btn-exit";
                  exitBtn.addEventListener("click", () => {
                    exit();
                  });
                  footer.appendChild(exitBtn);

                  const nextBtn = document.createElement("button");
                  nextBtn.textContent = isLastStep ? "Finish" : "Next";
                  nextBtn.className = "guided-demo-btn guided-demo-btn-primary";
                  nextBtn.addEventListener("click", () => {
                    nextStep();
                  });
                  footer.appendChild(nextBtn);

                  popover.wrapper.appendChild(footer);
                },
              },
            },
          ],
        };

        const d = driver(config);
        driverRef.current = d;
        d.drive();

        // Watch for layout shifts (e.g., async preview loading changes container height)
        // and refresh driver.js highlight position automatically.
        const resizeObserver = new ResizeObserver(() => {
          driverRef.current?.refresh();
        });
        // Observe the element itself and its parent — covers cases where the
        // highlighted element resizes or its container grows from new content.
        resizeObserver.observe(el);
        if (el.parentElement) {
          resizeObserver.observe(el.parentElement);
        }

        // When autoAdvance is enabled, watch for the target element being removed
        // from the DOM (e.g., modal closes after clicking "Flag Song") and
        // automatically advance to the next step.
        if (currentStep.autoAdvance) {
          const mutationObserver = new MutationObserver(() => {
            if (!document.querySelector(currentStep.target)) {
              mutationObserver.disconnect();
              nextStep();
            }
          });
          mutationObserver.observe(document.body, { childList: true, subtree: true });
          abortController.signal.addEventListener("abort", () => {
            mutationObserver.disconnect();
          });
        }

        abortController.signal.addEventListener("abort", () => {
          resizeObserver.disconnect();
        });
      });

    return () => {
      abortController.abort();
    };
  }, [state.isActive, state.stepIndex, currentStep, totalSteps, nextStep, prevStep, exit, router]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (driverRef.current) {
        driverRef.current.destroy();
        driverRef.current = null;
      }
    };
  }, []);

  return null;
}
