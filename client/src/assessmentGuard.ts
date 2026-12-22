import { useEffect, useRef } from "react";
import Swal from "sweetalert2";

type AssessmentStopHandler = () => void;

export async function confirmAssessmentStart() {
  const result = await Swal.fire({
    icon: "warning",
    title: "Before you begin",
    text: "If you exit fullscreen or press Esc, your assessment will be submitted automatically and you will not be able to answer any more questions.",
    showCancelButton: true,
    confirmButtonText: "Start assessment",
    cancelButtonText: "Go back",
    allowOutsideClick: false
  });
  return result.isConfirmed;
}

export function requestAssessmentFullscreen() {
  if (document.fullscreenElement || !document.documentElement.requestFullscreen) return;

  void document.documentElement.requestFullscreen().catch(() => {
    showAssessmentWarning("Fullscreen is unavailable. Tab switching will still be monitored.");
  });
}

export function useAssessmentGuard(active: boolean, onFullscreenExit: AssessmentStopHandler) {
  const lastWarningAt = useRef(0);
  const wasFullscreen = useRef(false);
  const stopHandled = useRef(false);
  const onFullscreenExitRef = useRef(onFullscreenExit);

  useEffect(() => {
    onFullscreenExitRef.current = onFullscreenExit;
  }, [onFullscreenExit]);

  useEffect(() => {
    if (!active) {
      wasFullscreen.current = false;
      stopHandled.current = false;
      return;
    }

    wasFullscreen.current = Boolean(document.fullscreenElement);
    stopHandled.current = false;
    const warn = (message: string) => {
      const now = Date.now();
      if (now - lastWarningAt.current < 2000) return;
      lastWarningAt.current = now;
      showAssessmentWarning(message);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        warn("Switching tabs was detected. Return to your assessment to continue.");
      }
    };
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        wasFullscreen.current = true;
      } else if (wasFullscreen.current) {
        wasFullscreen.current = false;
        if (!stopHandled.current) {
          stopHandled.current = true;
          showAssessmentWarning("Fullscreen was exited. Your assessment is being submitted now.", "Understood");
          onFullscreenExitRef.current();
        }
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, [active]);
}

function showAssessmentWarning(message: string, confirmButtonText = "Return to assessment") {
  void Swal.fire({
    icon: "warning",
    title: "Assessment still in progress",
    text: message,
    confirmButtonText,
    allowOutsideClick: false
  });
}
