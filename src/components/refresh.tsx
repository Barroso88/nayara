"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * An installed app is rarely reloaded, so it reads the data again when it comes back to the front.
 * What is half written in a form stays.
 */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [router]);
  return null;
}
