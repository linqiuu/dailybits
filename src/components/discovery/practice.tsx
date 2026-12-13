"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CircleCheck, CircleHelp, CircleX, RefreshCw } from "lucide-react";
import { BankCard, type BankCardProps } from "@/components/bank/bank-card";
import { Button } from "@/components/ui/button";
import { startLogin } from "@/lib/client-auth";

type Sample = {
  id: string;
  content: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  bank: BankCardProps;
};

export function Practice({ samples, loggedIn }: { samples: Sample[]; loggedIn: boolean }) {
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState("");
  const [subscribed, setSubscribed] = useState<string[]>([]);
  const question = samples[index] ?? samples[0];
  const bank = question?.bank;
  const correct = choice === question?.correctAnswer;
  return (
    <section>
      <div className="edition-heading">
        <CircleHelp className="edition-icon" />
        <h2>随堂试答</h2>
        {samples.length > 1 ? (
          <Button variant="ghost" size="sm" className="ml-auto text-muted-foreground"
            onClick={() => { setIndex((index + 1) % samples.length); setChoice(""); }}>
            <RefreshCw /> 换一题
          </Button>
        ) : <Link href="/?channel=banks" className="edition-link ml-auto">全部题库 <ArrowRight /></Link>}
      </div>
      {!loggedIn ? <Button onClick={startLogin}>登录后试答</Button> : !question ?
        <p className="text-sm text-muted-foreground">暂无可试答的已发布题目。</p> :
        <div className="min-w-0" key={question.id}>
          <h3 className="mb-4 text-[17px] leading-relaxed font-semibold [overflow-wrap:anywhere]">{question.content}</h3>
          <div className="grid gap-2">
            {question.options.map((option, i) => {
              const key = "ABCD"[i];
              const right = choice && key === question.correctAnswer;
              const wrong = choice === key && !right;
              return (
                <Button key={key} variant="outline" className="practice-choice"
                  data-result={right ? "right" : wrong ? "wrong" : undefined}
                  disabled={!!choice} onClick={() => setChoice(key)}>
                  <span className="font-mono text-sm font-semibold">{key}</span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{option}</span>
                  {right ? <CircleCheck aria-label="正确答案" /> : wrong ? <CircleX aria-label="回答错误" /> : null}
                </Button>
              );
            })}
          </div>
          <div aria-live="polite">
            {choice && <div className="mt-3 animate-in fade-in slide-in-from-top-1 text-sm leading-relaxed motion-reduce:animate-none">
              <div className="flex items-center justify-between">
                <strong>{correct ? "答对了" : "正确答案是 " + question.correctAnswer}</strong>
                <Button variant="link" size="sm" onClick={() => setChoice("")}>再试一次</Button>
              </div>
              <p className="text-muted-foreground [overflow-wrap:anywhere]">{question.explanation}</p>
            </div>}
          </div>
          <div className="edition-source">
            <Link href={"/bank/" + bank.id} className="truncate hover:underline">{bank.title}</Link>
            <BankCard {...bank} isLoggedIn actionOnly
              isSubscribed={bank.isSubscribed || subscribed.includes(bank.id)}
              subscriptionCount={(bank.subscriptionCount ?? 0) + subscribed.length}
              onSubscribed={() => setSubscribed(prev => [...prev, bank.id])} />
          </div>
        </div>}
    </section>
  );
}
