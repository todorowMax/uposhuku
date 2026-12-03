"use client";

import dynamic from "next/dynamic";

export const FirstSteps = dynamic(
  () => import("./first-steps").then((module) => module.FirstSteps),
  { ssr: false },
);

export const FirstStepsHub = dynamic(
  () => import("./first-steps-hub").then((module) => module.FirstStepsHub),
  { ssr: false },
);
