import { describe, expect, it } from "vitest";
import { axisHours, blockPos, categoriesOf, groupByDay, hourBounds } from "../src/lib/timeline";
import type { SessionRow } from "../src/lib/types";

let nextId = 1;
function row(day: string, start: string, end: string, category = "Development", endDay = day): SessionRow {
  return {
    id: nextId++, appName: "App", exeName: "app.exe", category, color: "#8B8CFF", day,
    start: `${day} ${start}:00`, end: `${endDay} ${end}:00`, secs: 60,
  };
}

describe("groupByDay", () => {
  it("puts the newest day first and each day's sessions newest first", () => {
    const rows = [
      row("2026-12-03", "09:00", "10:00"),
      row("2026-12-05", "08:00", "09:00"),
      row("2026-12-05", "14:00", "15:00"),
      row("2026-12-04", "11:00", "12:00"),
    ];
    const days = groupByDay(rows);
    expect(days.map(([d]) => d)).toEqual(["2026-12-05", "2026-12-04", "2026-12-03"]);
    expect(days[0][1].map((r) => r.start.slice(11, 16))).toEqual(["14:00", "08:00"]);
  });

  it("is empty for no rows", () => {
    expect(groupByDay([])).toEqual([]);
  });
});

describe("hourBounds", () => {
  it("defaults to 8–24 when there are no rows", () => {
    expect(hourBounds([])).toEqual({ start: 8, end: 24 });
  });

  it("floors the earliest start and ceils the latest end", () => {
    const rows = [row("2026-12-05", "09:40", "10:15"), row("2026-12-04", "13:00", "21:10")];
    expect(hourBounds(rows)).toEqual({ start: 9, end: 22 });
  });

  it("clips a session that ends after midnight at 24", () => {
    const rows = [row("2026-12-05", "22:30", "01:15", "Games", "2026-12-06")];
    expect(hourBounds(rows)).toEqual({ start: 22, end: 24 });
  });

  it("stays within 0–24", () => {
    const rows = [row("2026-12-05", "00:05", "23:59")];
    expect(hourBounds(rows)).toEqual({ start: 0, end: 24 });
  });
});

describe("blockPos", () => {
  const bounds = { start: 8, end: 24 };

  it("places a block by its start and end on the axis", () => {
    const pos = blockPos(row("2026-12-05", "12:00", "16:00"), bounds);
    expect(pos.left).toBeCloseTo(25);
    expect(pos.width).toBeCloseTo(25);
  });

  it("gives a very short session the minimum width", () => {
    const pos = blockPos(row("2026-12-05", "12:00", "12:00"), bounds);
    expect(pos.width).toBe(0.6);
  });

  it("clips a session past midnight at the end of the track", () => {
    const pos = blockPos(row("2026-12-05", "20:00", "02:00", "Games", "2026-12-06"), bounds);
    expect(pos.left).toBeCloseTo(75);
    expect(pos.width).toBeCloseTo(25);
  });
});

describe("categoriesOf", () => {
  it("lists each category once, sorted", () => {
    const rows = [row("2026-12-05", "09:00", "10:00", "Games"), row("2026-12-05", "10:00", "11:00", "Development"), row("2026-12-04", "09:00", "10:00", "Games")];
    expect(categoriesOf(rows)).toEqual(["Development", "Games"]);
  });
});

describe("axisHours", () => {
  it("gives five evenly spaced hours from start to end", () => {
    expect(axisHours({ start: 8, end: 24 })).toEqual([8, 12, 16, 20, 24]);
    const hours = axisHours({ start: 9, end: 22 });
    expect(hours).toHaveLength(5);
    expect(hours[0]).toBe(9);
    expect(hours[4]).toBe(22);
  });
});
