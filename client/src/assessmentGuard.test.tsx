import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Swal from "sweetalert2";
import { confirmAssessmentStart, useAssessmentGuard } from "./assessmentGuard";

vi.mock("sweetalert2", () => ({ default: { fire: vi.fn().mockResolvedValue({ isConfirmed: true }) } }));

function Guard({ active, onFullscreenExit = vi.fn() }: { active: boolean; onFullscreenExit?: () => void }) {
  useAssessmentGuard(active, onFullscreenExit);
  return null;
}

const originalVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
const originalFullscreenElement = Object.getOwnPropertyDescriptor(document, "fullscreenElement");

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  if (originalVisibilityState) Object.defineProperty(document, "visibilityState", originalVisibilityState);
  if (originalFullscreenElement) Object.defineProperty(document, "fullscreenElement", originalFullscreenElement);
});

it("explains fullscreen auto-submission before starting an assessment", async () => {
  await expect(confirmAssessmentStart()).resolves.toBe(true);

  expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({
    icon: "warning",
    title: "Before you begin",
    text: expect.stringContaining("press Esc"),
    showCancelButton: true,
    confirmButtonText: "Start assessment"
  }));
});

it("warns when the student switches away from an active assessment", () => {
  render(<Guard active />);
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });

  act(() => document.dispatchEvent(new Event("visibilitychange")));

  expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({
    icon: "warning",
    title: "Assessment still in progress",
    confirmButtonText: "Return to assessment"
  }));
});

it("submits the assessment when fullscreen is exited", () => {
  const onFullscreenExit = vi.fn();
  Object.defineProperty(document, "fullscreenElement", { configurable: true, value: document.createElement("div") });
  render(<Guard active onFullscreenExit={onFullscreenExit} />);
  Object.defineProperty(document, "fullscreenElement", { configurable: true, value: null });

  act(() => document.dispatchEvent(new Event("fullscreenchange")));

  expect(onFullscreenExit).toHaveBeenCalledOnce();
  expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({
    icon: "warning",
    text: "Fullscreen was exited. Your assessment is being submitted now.",
    confirmButtonText: "Understood"
  }));
});
