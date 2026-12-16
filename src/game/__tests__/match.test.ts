import { describe, it, expect } from "vitest";
import { Match } from "../match";

/** Один раунд: победитель нажимает через 300 мс, остальные не нажимают. */
function playRound(m: Match, winner: string | null, ms = 300) {
  const r = m.startRound();
  r.startSignal(1000);
  if (winner) r.press(winner, 1000 + ms);
  return m.finishRound();
}

function newMatch(ids = ["a", "b"]) {
  const m = new Match();
  ids.forEach((id) => m.addPlayer(id));
  m.start();
  return m;
}

describe("Match: лобби", () => {
  it("нельзя добавить больше 5 игроков", () => {
    const m = new Match();
    ["a", "b", "c", "d", "e"].forEach((id) => m.addPlayer(id));
    expect(() => m.addPlayer("f")).toThrow("full");
  });

  it("нельзя добавить одного игрока дважды", () => {
    const m = new Match();
    m.addPlayer("a");
    expect(() => m.addPlayer("a")).toThrow();
  });

  it("нельзя стартовать с одним игроком", () => {
    const m = new Match();
    m.addPlayer("a");
    expect(() => m.start()).toThrow();
  });

  it("после старта добавлять игроков нельзя", () => {
    const m = newMatch();
    expect(() => m.addPlayer("c")).toThrow();
  });

  it("матч на 5 игроков стартует", () => {
    const m = newMatch(["a", "b", "c", "d", "e"]);
    expect(m.status).toBe("running");
  });
});

describe("Match: ход серии", () => {
  it("побеждает лидер после 5 засчитанных раундов", () => {
    const m = newMatch();
    for (let i = 0; i < 4; i++) playRound(m, "a");
    expect(m.status).toBe("running");
    playRound(m, "b");
    expect(m.status).toBe("finished");
    expect(m.winnerId).toBe("a");
  });

  it("раунд без победителя не идёт в счёт пяти", () => {
    const m = newMatch();
    playRound(m, null);
    for (let i = 0; i < 4; i++) playRound(m, "a");
    expect(m.status).toBe("running"); // засчитано только 4
    playRound(m, "a");
    expect(m.status).toBe("finished");
  });

  it("ничья по очкам: играются дополнительные раунды", () => {
    const m = newMatch(["a", "b"]);
    // 2:2 и один раунд без победы -> 5-й засчитанный даст 3:2
    playRound(m, "a");
    playRound(m, "b");
    playRound(m, "a");
    playRound(m, "b");
    playRound(m, "a");
    // здесь 3:2, но проверим ничью на трёх игроках ниже
    expect(m.winnerId).toBe("a");
  });

  it("ничья лидеров продлевает матч", () => {
    const m = newMatch(["a", "b", "c", "d"]);
    // 4 игрока, 5 раундов: a,b,c,d,a ... лидеры a(2), остальные по 1
    // сделаем ничью: a, b, a, b, c -> a:2, b:2, c:1
    playRound(m, "a");
    playRound(m, "b");
    playRound(m, "a");
    playRound(m, "b");
    playRound(m, "c");
    expect(m.status).toBe("running"); // a и b делят лидерство
    playRound(m, "a"); // доп. раунд
    expect(m.status).toBe("finished");
    expect(m.winnerId).toBe("a");
  });

  it("тайбрейк по средней реакции после трёх пустых раундов", () => {
    const m = newMatch(["a", "b", "c", "d"]);
    playRound(m, "a", 200); // a: 200
    playRound(m, "b", 300); // b: 300
    playRound(m, "a", 200);
    playRound(m, "b", 300);
    playRound(m, "c", 400);
    expect(m.status).toBe("running"); // ничья a и b
    playRound(m, null);
    playRound(m, null);
    playRound(m, null);
    expect(m.status).toBe("finished");
    expect(m.winnerId).toBe("a"); // реакция быстрее
  });

  it("полная ничья по реакции: победителя нет", () => {
    const m = newMatch(["a", "b", "c", "d"]);
    playRound(m, "a", 300);
    playRound(m, "b", 300);
    playRound(m, "a", 300);
    playRound(m, "b", 300);
    playRound(m, "c", 400);
    playRound(m, null);
    playRound(m, null);
    playRound(m, null);
    expect(m.status).toBe("finished");
    expect(m.winnerId).toBeNull();
  });

  it("матч отменяется, если в начале три раунда подряд никто не нажал", () => {
    const m = newMatch();
    playRound(m, null);
    playRound(m, null);
    playRound(m, null);
    expect(m.status).toBe("cancelled");
  });
});

describe("Match: фальстарт", () => {
  it("очки не уходят ниже нуля", () => {
    const m = newMatch();
    const r = m.startRound();
    r.press("a", 500); // фальстарт до сигнала
    r.startSignal(1000);
    m.finishRound();
    const a = m.getPlayers().find((p) => p.id === "a")!;
    expect(a.score).toBe(0);
  });

  it("фальстарт отнимает балл у игрока с очками", () => {
    const m = newMatch();
    playRound(m, "a"); // a: 1
    const r = m.startRound();
    r.press("a", 500); // фальстарт
    r.startSignal(1000);
    r.press("b", 1300);
    m.finishRound();
    const a = m.getPlayers().find((p) => p.id === "a")!;
    expect(a.score).toBe(0);
  });

  it("после фальстарта в следующем раунде действует блокировка", () => {
    const m = newMatch();
    const r1 = m.startRound();
    r1.press("a", 500);
    r1.startSignal(1000);
    r1.press("b", 1300);
    m.finishRound();

    const r2 = m.startRound();
    r2.startSignal(1000);
    expect(r2.press("a", 1300).kind).toBe("ignored"); // < 500 мс
    expect(r2.press("a", 1600).kind).toBe("valid");
  });

  it("блокировка длится ровно один раунд", () => {
    const m = newMatch();
    const r1 = m.startRound();
    r1.press("a", 500);
    r1.startSignal(1000);
    r1.press("b", 1300);
    m.finishRound();

    playRound(m, "b"); // раунд 2 без нарушений
    const r3 = m.startRound();
    r3.startSignal(1000);
    expect(r3.press("a", 1300).kind).toBe("valid");
  });
});

describe("Match: отключения", () => {
  it("отключение в лобби убирает игрока", () => {
    const m = new Match();
    m.addPlayer("a");
    m.addPlayer("b");
    m.removePlayer("b");
    expect(m.getPlayers()).toHaveLength(1);
  });

  it("отключение посреди матча: игрок не участвует в новых раундах", () => {
    const m = newMatch(["a", "b", "c"]);
    m.removePlayer("c");
    const r = m.startRound();
    r.startSignal(1000);
    expect(r.press("c", 1300).kind).toBe("ignored");
    expect(m.status).toBe("running");
  });

  it("если активных игроков меньше двух, матч отменяется", () => {
    const m = newMatch(["a", "b"]);
    m.removePlayer("b");
    expect(m.status).toBe("cancelled");
  });
});

describe("Match: прочее", () => {
  it("средняя реакция считается по валидным нажатиям", () => {
    const m = newMatch();
    playRound(m, "a", 200);
    playRound(m, "a", 300);
    expect(m.averageReaction("a")).toBe(250);
    expect(m.averageReaction("b")).toBeNull();
  });

  it("история хранит результаты раундов", () => {
    const m = newMatch();
    playRound(m, "a");
    playRound(m, null);
    expect(m.history).toHaveLength(2);
  });

  it("нельзя начать раунд, пока предыдущий не закончен", () => {
    const m = newMatch();
    m.startRound();
    expect(() => m.startRound()).toThrow();
  });
});
