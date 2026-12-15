"use client";

import { Analytics } from "@vercel/analytics/next";

export function PortfolioAnalytics() {
  return (
    <Analytics
      scriptSrc="/_vercel/insights/script.js"
      viewEndpoint="/_vercel/insights/view"
      beforeSend={(event) => {
        const url = new URL(event.url);

        if (url.pathname === "/login") {
          return null;
        }

        url.search = "";
        url.hash = "";
        return { ...event, url: url.toString() };
      }}
    />
  );
}
