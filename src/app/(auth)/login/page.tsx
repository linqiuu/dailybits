"use client";

import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { startLogin } from "@/lib/client-auth";

export default function LoginPage() {
  return (
    <div className="page-enter flex min-h-[58vh] items-center justify-center">
      <Card className="w-full max-w-sm gap-5 rounded-none border-0 border-t border-border bg-card py-6 shadow-none">
        <CardHeader className="gap-3 px-0">
          <div className="flex items-center text-primary">
            <ShieldCheck className="size-5" aria-hidden />
          </div>
          <div className="space-y-1">
            <h1 className="text-3xl font-bold">
              统一认证入口
            </h1>
            <p className="text-sm leading-6 text-muted-foreground">
              请通过公司 Auth Hub 登录 DailyBits。
            </p>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          <Button className="w-full" onClick={startLogin}>
            重新进入认证
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
