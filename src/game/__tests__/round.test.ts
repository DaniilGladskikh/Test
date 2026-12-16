import { describe, it, expect } from "vitest";
import { Round } from "../round";

const p = (id: string, rttMs = 0, lockedOut = false) => ({
  id,
  rttMs,
  lockedOut,
});

function startedRound(players: ReturnType<typeof p>[]) {
  const r = new Round(1, players);
  r.startSignal(1000); // сигнал в t=1000
  return r;
}

describe("Round", () => {
  it("побеждает игрок с наименьшей реакцией", () => {
    const r = startedRound([p("a"), p("b")]);
    r.press("a", 1250);
    r.press("b", 1300);
    const res = r.finish();
    expect(res.winnerId).toBe("a");
    expect(res.perPlayer.a.pointsDelta).toBe(1);
    expect(res.perPlayer.b.pointsDelta).toBe(0);
  });

  it("фальстарт: минус балл и попадание в falseStarters", () => {
    const r = new Round(1, [p("a"), p("b")]);
    expect(r.press("a", 500)).toEqual({ kind: "false_start" });
    r.startSignal(1000);
    r.press("b", 1300);
    const res = r.finish();
    expect(res.perPlayer.a.pointsDelta).toBe(-1);
    expect(res.falseStarters).toEqual(["a"]);
    expect(res.winnerId).toBe("b");
  });

  it("повторное нажатие игнорируется", () => {
    const r = startedRound([p("a")]);
    r.press("a", 1300);
    expect(r.press("a", 1200)).toEqual({ kind: "ignored" });
  });

  it("нажатие после завершения раунда игнорируется", () => {
    const r = startedRound([p("a")]);
    r.finish();
    expect(r.press("a", 1300)).toEqual({ kind: "ignored" });
  });

  it("неизвестный игрок игнорируется", () => {
    const r = startedRound([p("a")]);
    expect(r.press("ghost", 1300)).toEqual({ kind: "ignored" });
  });

  it("пинг компенсируется: у игрока с большим RTT вычитается RTT/2", () => {
    const r = startedRound([p("slow", 100), p("fast", 0)]);
    r.press("slow", 1300); // 300 - 50 = 250
    r.press("fast", 1280); // 280
    expect(r.finish().winnerId).toBe("slow");
  });

  it("компенсация пинга ограничена сверху", () => {
    const r = startedRound([p("a", 1000)]); // RTT/2 = 500, но максимум 150
    const out = r.press("a", 1400); // 400 - 150 = 250
    expect(out).toEqual({ kind: "valid", reactionMs: 250 });
  });

  it("нереалистично быстрая реакция не выигрывает раунд", () => {
    const r = startedRound([p("bot"), p("human")]);
    expect(r.press("bot", 1005).kind).toBe("too_fast");
    r.press("human", 1300);
    const res = r.finish();
    expect(res.winnerId).toBe("human");
    expect(res.perPlayer.bot.pointsDelta).toBe(0);
  });

  it("блокировка после фальстарта: раннее нажатие игнорируется", () => {
    const r = startedRound([p("a", 0, true)]);
    expect(r.press("a", 1300).kind).toBe("ignored"); // 300 мс < 500 мс
    expect(r.press("a", 1600).kind).toBe("valid"); // 600 мс
  });

  it("если никто не нажал, победителя нет", () => {
    const r = startedRound([p("a"), p("b")]);
    const res = r.finish();
    expect(res.winnerId).toBeNull();
    expect(res.perPlayer.a.outcome).toBe("no_press");
  });

  it("isComplete: true, когда ответили все", () => {
    const r = startedRound([p("a"), p("b")]);
    r.press("a", 1300);
    expect(r.isComplete()).toBe(false);
    r.press("b", 1400);
    expect(r.isComplete()).toBe(true);
  });
});
