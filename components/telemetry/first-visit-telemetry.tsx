"use client";

import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { useEffect } from "react";
import { startFirstVisitRoute, trackFirstVisitWebVital } from "@/lib/telemetry/first-visit";

export const FirstVisitTelemetry = () => {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname) startFirstVisitRoute(pathname);
  }, [pathname]);
  useReportWebVitals(trackFirstVisitWebVital);
  return null;
};
