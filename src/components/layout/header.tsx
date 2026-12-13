"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  BarChart3,
  Compass, Brain, Layers, Newspaper, Plus, ListChecks, UploadCloud, ChevronDown,
  Github,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { signOut, startLogin, useSession } from "@/lib/client-auth";
import { cn } from "@/lib/utils";
import { GroupEntryDialog } from "@/components/group/group-entry-dialog";

const navLinks = [
  { href: "/", label: "精选", icon: Compass },
  { href: "/?channel=banks", label: "题库", icon: ListChecks },
  { href: "/?channel=knowledge", label: "知识卡", icon: Brain },
  { href: "/?channel=digests", label: "资讯", icon: Newspaper },
  { href: "/dashboard", label: "我的学习", icon: LayoutDashboard },
];

function userInitial(name?: string | null, uid?: string | null): string {
  return (name?.trim() || uid?.trim() || "D").slice(0, 1).toUpperCase();
}

export function Header() {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const channel = useSearchParams().get("channel");
  const current = pathname === "/" && channel ? "/?channel=" + channel : pathname;
  const user = session?.user;
  const visibleNavLinks = user?.isAdmin
    ? [...navLinks, { href: "/admin", label: "总览", icon: BarChart3 }]
    : navLinks;

  return (
    <header className="nav-chrome sticky top-0 z-50">
      <div className="nav-shell mx-auto flex w-full max-w-[1320px] min-w-0 items-center justify-between px-5 sm:px-7 lg:px-10">
        <Link href="/" className="brand-card flex min-w-0 items-center gap-2">
          <Layers className="size-7 text-[var(--signal)]" strokeWidth={2.6} aria-hidden />
          <span className="wordmark" aria-label="DailyBits">Daily<em>Bits</em></span>
        </Link>

        <nav aria-label="主导航" className="nav-pill ml-8 hidden flex-1 items-center gap-1 lg:flex">
          {visibleNavLinks.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={current === href ? "page" : undefined}
              data-active={current === href}
              className="route-tab inline-flex h-9 items-center rounded-md px-3 text-[15px] transition-colors">
              {label}
            </Link>
          ))}
          <GroupEntryDialog active={pathname.startsWith("/group/")} className="route-tab ml-auto h-9 gap-2 px-3 text-sm font-medium" />
          <Link
            href="https://github.com/linqiuu/dailybits"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="GitHub"
            title="GitHub"
          >
            <Github className="size-4" aria-hidden />
          </Link>

          <DropdownMenu>
            <DropdownMenuTrigger render={<Button className="mx-2 h-9" />}>
              <Plus aria-hidden /> 创建 <ChevronDown className="size-3.5" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem render={<Link href="/bank/new" />}><UploadCloud />创建题库</DropdownMenuItem>
              <DropdownMenuItem render={<Link href="/knowledge/new" />}><Brain />创建知识库</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link href="/digest-preview" />}><Newspaper />卡片预览</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger aria-label="账户菜单">
                <Avatar className="ml-2 size-9 cursor-pointer border border-border">
                  <AvatarImage src={user.image || ""} alt={user.name || ""} />
                  <AvatarFallback className="bg-secondary text-xs font-medium text-primary">
                    {userInitial(user.name, user.uid)}
                  </AvatarFallback>
                </Avatar>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="px-2 py-1.5">
                  <div className="truncate text-sm font-medium">
                    {user.name || user.uid || user.id}
                  </div>
                  {user.department ? (
                    <div className="truncate text-xs text-muted-foreground">
                      {user.department}
                    </div>
                  ) : null}
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem>
                  <Link href="/dashboard" className="flex w-full items-center gap-2">
                    <LayoutDashboard className="size-4" aria-hidden />
                    我的订阅
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={signOut}>
                  <LogOut className="size-4" aria-hidden />
                  退出登录
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="ml-2 bg-card"
              onClick={startLogin}
            >
              <ShieldCheck className="size-3.5" aria-hidden />
              登录
            </Button>
          )}
        </nav>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            render={
              <Button
                variant="default"
                size="icon-lg"
                className="ml-auto bg-[color:var(--surface-ink)] text-primary-foreground lg:hidden"
              />
            }
          >
            <Menu className="size-5 text-primary-foreground" aria-hidden />
            <span className="sr-only">打开导航</span>
          </SheetTrigger>
          <SheetContent side="right" className="w-72">
            <SheetTitle className="text-base font-semibold">DailyBits</SheetTitle>
            <nav className="mt-6 flex flex-col gap-2">
              {[...visibleNavLinks, { href: "/bank/new", label: "创建题库", icon: UploadCloud },
                { href: "/knowledge/new", label: "创建知识库", icon: Brain },
                { href: "/digest-preview", label: "卡片预览", icon: Newspaper }].map((link) => {
                const Icon = link.icon;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "inline-flex h-10 items-center gap-2 rounded-md px-3 text-sm font-medium",
                      current === link.href
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon className="size-4" aria-hidden />
                    {link.label}
                  </Link>
                );
              })}
              <GroupEntryDialog active={pathname.startsWith("/group/")} className="h-10 justify-start px-3" onEntered={() => setOpen(false)} />
              <div className="my-3 border-t border-border" />
              {user ? (
                <>
                  <div className="flex items-center gap-3 px-3 py-2">
                    <Avatar className="size-9 border border-border">
                      <AvatarImage src={user.image || ""} alt={user.name || ""} />
                      <AvatarFallback className="bg-secondary text-xs text-primary">
                        {userInitial(user.name, user.uid)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">
                        {user.name || user.uid || user.id}
                      </div>
                      {user.department ? (
                        <div className="truncate text-xs text-muted-foreground">
                          {user.department}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      signOut();
                    }}
                    className="inline-flex h-10 items-center gap-2 rounded-md px-3 text-left text-sm font-medium text-destructive hover:bg-destructive/10"
                  >
                    <LogOut className="size-4" aria-hidden />
                    退出登录
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    startLogin();
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-md px-3 text-left text-sm font-medium text-primary hover:bg-primary/10"
                >
                  <ShieldCheck className="size-4" aria-hidden />
                  登录
                </button>
              )}
              <Link
                href="https://github.com/linqiuu/dailybits"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className="inline-flex h-10 items-center gap-2 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Github className="size-4" aria-hidden />
                GitHub
              </Link>
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
