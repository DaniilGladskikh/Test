"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/lib/trpc";

export default function LeaderboardPage() {
  const trpc = useTRPC();
  const { data, isPending } = useQuery(trpc.leaderboard.top.queryOptions());

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-8">
      <Link href="/" className="text-blue-400 underline">
        ← К игре
      </Link>
      <h1 className="text-2xl font-bold">Таблица лидеров</h1>
      <p className="text-sm text-gray-400">
        Только зарегистрированные игроки, минимум 3 сыгранных матча. Сортировка:
        победы, затем средняя реакция.
      </p>

      {isPending && <p>Загрузка...</p>}
      {data?.length === 0 && (
        <p className="text-gray-400">Пока никто не набрал 3 матча</p>
      )}

      {data && data.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="text-gray-400">
            <tr>
              <th className="py-1">#</th>
              <th>Игрок</th>
              <th>Матчи</th>
              <th>Победы</th>
              <th>Очки</th>
              <th>Средняя, мс</th>
              <th>Лучшая, мс</th>
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.rank} className="border-t border-gray-800">
                <td className="py-1">{r.rank}</td>
                <td>{r.name}</td>
                <td>{r.matches}</td>
                <td>{r.wins}</td>
                <td>{r.points}</td>
                <td>{r.avgMs ?? "-"}</td>
                <td>{r.bestMs ?? "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
