import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import tinyblocksLogo from "../../../tinyblocks-logo.jpg";

export function TinyBlocksLogoMark({ className = "h-12 w-12" }: { className?: string }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!imgFailed) {
    return (
      <img
        src={tinyblocksLogo}
        alt="TinyBlocks"
        onError={() => setImgFailed(true)}
        className={`${className} rounded-2xl object-contain shadow-lg ring-1 ring-white/20`}
      />
    );
  }

  return (
    <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="tbCubeA" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="100%" stopColor="#4f46e5" />
        </linearGradient>
        <linearGradient id="tbCubeB" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
      </defs>
      <rect x="8" y="8" width="22" height="22" rx="6" fill="url(#tbCubeA)" />
      <rect x="34" y="8" width="22" height="22" rx="6" fill="url(#tbCubeB)" opacity="0.9" />
      <rect x="8" y="34" width="22" height="22" rx="6" fill="url(#tbCubeB)" opacity="0.85" />
      <rect x="34" y="34" width="22" height="22" rx="6" fill="url(#tbCubeA)" />
    </svg>
  );
}

export function TinyBlocksPreloader({ onComplete }: { onComplete?: () => void }) {
  const { pathname } = useLocation();
  const [visible, setVisible] = useState(true);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    setVisible(true);
    let timer = 0;
    const rafId = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        setVisible(false);
        onComplete?.();
      }, prefersReduced ? 120 : 520);
    });
    const failsafe = window.setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, 1500);
    return () => {
      cancelAnimationFrame(rafId);
      if (timer) window.clearTimeout(timer);
      window.clearTimeout(failsafe);
    };
  }, [pathname, onComplete, prefersReduced]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-label="Loading NSCT PRO by TinyBlocks"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: "easeOut" }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#060a17] px-6 text-white"
        >
          {/* Ambient radial glow */}
          <div className="pointer-events-none absolute h-80 w-80 rounded-full bg-indigo-600/20 blur-[90px]" />
          <div className="pointer-events-none absolute h-56 w-56 translate-x-16 translate-y-12 rounded-full bg-cyan-500/15 blur-[80px]" />

          {/* 3D Floating TinyBlocks Emblem */}
          <div style={{ perspective: "900px" }} className="relative">
            <motion.div
              animate={
                prefersReduced
                  ? undefined
                  : {
                      y: [0, -10, 0, 8, 0],
                      x: [0, 6, 0, -6, 0],
                      rotateX: [0, 8, 0, -7, 0],
                      rotateY: [0, -10, 0, 10, 0],
                      scale: [1, 1.03, 1, 0.99, 1]
                    }
              }
              transition={{
                duration: 4.5,
                repeat: Infinity,
                ease: "easeInOut"
              }}
              style={{ transformStyle: "preserve-3d" }}
              className="relative grid place-items-center rounded-3xl border border-white/15 bg-white/5 p-4 shadow-[0_25px_60px_-15px_rgba(79,70,229,0.5)] backdrop-blur-md"
            >
              <TinyBlocksLogoMark className="h-16 w-16 sm:h-20 sm:w-20" />
            </motion.div>
          </div>

          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="mt-7 text-center"
          >
            <p className="text-xl font-bold tracking-tight text-white">TinyBlocks</p>
            <p className="mt-1 text-xs font-medium tracking-wide text-cyan-200/80">
              Engineering intelligent experiences...
            </p>

            {/* Minimal progress bar */}
            <div className="mx-auto mt-5 h-1 w-40 overflow-hidden rounded-full bg-white/10">
              <motion.div
                initial={{ x: "-100%" }}
                animate={{ x: "100%" }}
                transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
                className="h-full w-1/2 rounded-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-violet-500"
              />
            </div>

            <p className="mt-6 text-[11px] font-medium tracking-wider text-slate-400">
              Developed by <span className="font-semibold text-white">TinyBlocks</span>
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
