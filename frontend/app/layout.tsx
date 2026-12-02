import "./globals.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import SiteShell from "@/components/SiteShell";
import { Toaster } from "react-hot-toast";
import { ThemeProvider, themeInitScript } from "@/lib/theme";
import { DialogProvider } from "@/lib/dialog";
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
  // The theme attribute is set by the inline script before React hydrates.
  return (<html lang="en" suppressHydrationWarning>
    <head>
      <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
    </head>
    <body>
      <ThemeProvider>
        <DialogProvider>
          <SiteShell>{children}</SiteShell>
        </DialogProvider>
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              background: "rgb(var(--bg-white))",
              color: "rgb(var(--tx-slate-900))",
              border: "1px solid rgb(var(--bd-slate-200))",
            },
          }}
        />
      </ThemeProvider>
    </body>
  </html>);
}
