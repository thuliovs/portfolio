"use client";

import { SpeedInsights } from "@vercel/speed-insights/next";

export function PortfolioSpeedInsights() {
  return (
    <SpeedInsights
      // Fixed official endpoints allow the auth proxy to exempt only these two paths.
      scriptSrc="/_vercel/speed-insights/script.js"
      endpoint="/_vercel/speed-insights/vitals"
      beforeSend={(event) => {
        const url = new URL(event.url);

        if (url.pathname === "/login" || url.pathname.startsWith("/signatures/")) {
          return null;
        }

        url.search = "";
        url.hash = "";
        return { ...event, url: url.toString() };
      }}
    />
  );
}
