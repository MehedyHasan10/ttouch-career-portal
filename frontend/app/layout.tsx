import "./globals.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import SiteShell from "@/components/SiteShell";
import { Toaster } from "react-hot-toast";
export const metadata: Metadata = {
  title: "TTouch Career Portal",
  description: "Build your career with TTouch",
  icons: {
    icon: "/icon.png",
  },
};
export default function RootLayout({ children }: {
  children: ReactNode;
}) {
  return (<html lang="en">
    <body>
      <SiteShell>{children}</SiteShell>
      <Toaster position="top-right" />
    </body>
  </html>);
}

