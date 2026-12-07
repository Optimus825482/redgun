import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAuthenticated } from "@/lib/security/session";
import { LogoMark } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { LoginForm } from "./login-form";
import { AppFooter } from "@/components/shell/app-footer";

export const metadata: Metadata = { title: "Giriş" };

export default async function LoginPage() {
  if (await isAuthenticated()) redirect("/");
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-12 pt-safe pb-safe">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:linear-gradient(var(--border)_1px,transparent_1px),linear-gradient(90deg,var(--border)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_65%)]"
      />
      <ThemeToggle className="absolute right-4 top-4" />
      <div className="relative w-full max-w-[380px]">
        <div className="rounded-xl border border-border bg-surface p-8 shadow-lg">
          <div className="flex flex-col items-center text-center">
            <LogoMark className="size-12 text-fg" />
            <h1 className="mt-5 text-xl font-semibold tracking-[0.22em] text-fg">REDGUN</h1>
            <p className="mt-2 text-sm leading-6 text-muted">
              Hoş geldin Tamer. Karmed HBYS asistanın hazır — devam etmek için şifreni gir.
            </p>
          </div>
          <LoginForm />
        </div>
        <p className="mt-6 text-center text-xs text-subtle">Hendek Devlet Hastanesi · Bilgi İşlem</p>
        <AppFooter className="mt-3" />
      </div>
    </main>
  );
}
