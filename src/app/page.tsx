"use client";
import { GameScreen } from "./game-screen";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import Link from "next/link";

export default function Home() {
  const { data: session, isPending } = authClient.useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function register() {
    setError(null);
    const { error } = await authClient.signUp.email({
      // почта в Better-auth обязательна, подставляем служебную
      email: `${username.toLowerCase()}@players.local`,
      password,
      name: username,
      username,
    });
    if (error) setError(error.message ?? "Ошибка регистрации");
  }

  async function login() {
    setError(null);
    const { error } = await authClient.signIn.username({ username, password });
    if (error) setError(error.message ?? "Неверный логин или пароль");
  }

  async function guest() {
    setError(null);
    const { error } = await authClient.signIn.anonymous();
    if (error) setError(error.message ?? "Не удалось войти как гость");
  }

  if (isPending) return <main className="p-8">Загрузка...</main>;

  if (session) {
    return (
      <main className="mx-auto max-w-md p-8 space-y-4">
        <h1 className="text-2xl font-bold">Тренажёр реакции</h1>
        <p>
          Вы вошли как{" "}
          <b>{session.user.isAnonymous ? "гость" : session.user.name}</b>
        </p>
        <button
          className="rounded bg-gray-700 px-4 py-2 text-white"
          onClick={() => authClient.signOut()}
        >
          Выйти
        </button>
        <Link href="/history" className="block text-blue-400 underline">
          История дуэлей
        </Link>
        <Link href="/leaderboard" className="block text-blue-400 underline">
          Таблица лидеров
        </Link>
        <GameScreen />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-sm p-8 space-y-4">
      <h1 className="text-2xl font-bold">Тренажёр реакции</h1>

      <input
        className="w-full rounded border bg-white p-2 text-black"
        placeholder="Логин"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
      />
      <input
        className="w-full rounded border bg-white p-2 text-black"
        type="password"
        placeholder="Пароль (от 6 символов)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />

      {error && <p className="text-red-500">{error}</p>}

      <div className="flex gap-2">
        <button
          className="rounded bg-blue-600 px-4 py-2 text-white"
          onClick={login}
        >
          Войти
        </button>
        <button
          className="rounded bg-green-600 px-4 py-2 text-white"
          onClick={register}
        >
          Регистрация
        </button>
      </div>

      <button
        className="w-full rounded bg-gray-600 px-4 py-2 text-white"
        onClick={guest}
      >
        Играть как гость
      </button>
    </main>
  );
}
