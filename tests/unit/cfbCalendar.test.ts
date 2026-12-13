import { describe, expect, it } from "vitest";
import {
  filterCfbPostseasonGames,
  formatCfbCalendarRange,
  formatCfbGameDate,
  formatCfbGameHeaderTime,
  getAdjacentCfbWeek,
  getCfbCalendar,
  getCfbDefaultWeek,
  getCfbDisplaySeasonType,
  getCfbPostseasonCategory,
  getCfbPostseasonGameName,
  getCfbSeasonTypeValue,
  getCfbWeeks,
} from "../../src/domain/cfbCalendar";

const calendarPayload = {
  leagues: [
    {
      slug: "college-football",
      calendar: [
        {
          label: "Regular Season",
          value: "2",
          startDate: "2026-08-22T07:00Z",
          endDate: "2026-12-13T07:59Z",
          entries: [
            {
              label: "Week 1",
              value: "1",
              detail: "Aug 22-Sep 7",
            },
            {
              label: "Week 15",
              value: "15",
              detail: "Dec 7-12",
            },
          ],
        },
        {
          label: "Postseason",
          value: "3",
          startDate: "2026-12-13T08:00Z",
          endDate: "2027-01-28T07:59Z",
          entries: [
            {
              label: "Bowls",
              value: "1",
              detail: "Dec 13-Jan 27",
            },
            {
              label: "CFP",
              value: "999",
              detail: "Dec 18-Jan 28",
            },
          ],
        },
        {
          label: "Off Season",
          value: "4",
          entries: [{ label: "All-Star", value: "1" }],
        },
      ],
    },
  ],
};

const bowlGame = {
  competitions: [
    {
      type: { abbreviation: "Bowl Game" },
      notes: [{ headline: "Myrtle Beach Bowl" }],
    },
  ],
};

const cfpGame = {
  competitions: [
    {
      type: { abbreviation: "Major Bowl" },
      notes: [
        {
          headline:
            "College Football Playoff Quarterfinal at the Vrbo Fiesta Bowl",
        },
      ],
    },
  ],
};

describe("CFB calendar helpers", () => {
  it("normalizes ESPN calendar values and nested week entries", () => {
    const calendar = getCfbCalendar(calendarPayload);

    expect(getCfbSeasonTypeValue(calendar, "regular", 0)).toBe(2);
    expect(getCfbSeasonTypeValue(calendar, "postseason", 0)).toBe(3);
    expect(getCfbWeeks(calendar, 2).map(({ value }) => value)).toEqual([
      1, 15,
    ]);
    expect(getCfbDefaultWeek(calendar, 3)).toBe(1);
    expect(getCfbWeeks(calendar, 3)).toEqual([]);
    expect(formatCfbCalendarRange(calendar[0]?.entries[1])).toBe(
      "Dec 7 – 12",
    );
    expect(formatCfbCalendarRange(calendar[1])).toMatch(/Dec 13.*Jan 28/);
    expect(formatCfbCalendarRange(undefined)).toBe("");
  });

  it("maps ESPN preseason and offseason types to the supported CFB phases", () => {
    const calendar = getCfbCalendar(calendarPayload);

    expect(getCfbDisplaySeasonType(2, calendar)).toBe(2);
    expect(getCfbDisplaySeasonType(3, calendar)).toBe(3);
    expect(getCfbDisplaySeasonType(4, calendar)).toBe(3);
    expect(getCfbDisplaySeasonType("invalid", calendar)).toBeUndefined();
  });

  it("only returns adjacent valid regular-season weeks", () => {
    const weeks = getCfbWeeks(getCfbCalendar(calendarPayload), 2);

    expect(getAdjacentCfbWeek(weeks, 1, -1)).toBeUndefined();
    expect(getAdjacentCfbWeek(weeks, 1, 1)).toBe(15);
    expect(getAdjacentCfbWeek(weeks, 15, 1)).toBeUndefined();
    expect(getAdjacentCfbWeek(weeks, 2, -1)).toBeUndefined();
    expect(getAdjacentCfbWeek(weeks, 8, 0)).toBeUndefined();
  });

  it("classifies CFP events by playoff notes, not the generic bowl type", () => {
    expect(getCfbPostseasonCategory(bowlGame)).toBe("bowl");
    expect(getCfbPostseasonCategory(cfpGame)).toBe("cfp");
    expect(getCfbPostseasonGameName(cfpGame)).toContain("College Football Playoff");
    expect(filterCfbPostseasonGames([bowlGame, cfpGame], "all")).toHaveLength(
      2,
    );
    expect(filterCfbPostseasonGames([bowlGame, cfpGame], "bowls")).toEqual([
      bowlGame,
    ]);
    expect(filterCfbPostseasonGames([bowlGame, cfpGame], "cfp")).toEqual([
      cfpGame,
    ]);
    expect(getCfbPostseasonCategory({ competitions: [] })).toBe("other");
  });

  it("formats valid event dates and falls back for missing or invalid dates", () => {
    expect(formatCfbGameDate("2026-12-18T16:00:00Z", "en-US")).toMatch(
      /Dec 18|Dec 19/,
    );
    expect(formatCfbGameDate("invalid-date")).toBe("Date TBD");
    expect(formatCfbGameDate(null)).toBe("Date TBD");
  });

  it("adds a numeric date to postseason header times only after the current week", () => {
    const now = new Date(2026, 11, 13, 12);

    expect(
      formatCfbGameHeaderTime(
        new Date(2026, 11, 15, 16, 30),
        "Tue 4:30 PM",
        now,
      ),
    ).toBe("Tue 4:30 PM");
    expect(
      formatCfbGameHeaderTime(
        new Date(2026, 11, 20, 16, 30),
        "Sun 4:30 PM",
        now,
      ),
    ).toBe("Sun 12/20 4:30 PM");
    expect(formatCfbGameHeaderTime("invalid-date", "TBD", now)).toBe("TBD");
  });

  it("ignores malformed calendar entries", () => {
    expect(
      getCfbCalendar({
        leagues: [
          {
            slug: "college-football",
            calendar: [
              { label: "Regular Season", value: "2", entries: [null, {}] },
              { label: "Invalid value", value: "2.5" },
            ],
          },
        ],
      }),
    ).toEqual([
      {
        label: "Regular Season",
        value: 2,
        entries: [],
      },
    ]);
    expect(getCfbCalendar({ leagues: [] })).toEqual([]);
  });
});
