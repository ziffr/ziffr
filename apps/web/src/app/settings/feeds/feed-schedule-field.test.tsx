// @vitest-environment node
// "How often it runs" on a Feed (spec 0130; GLOSSARY: Feed): what the page says about the schedule, and that a phone gets
// fields of 16 px, tap targets of 44 px and no sideways scroll (a single column below the sm breakpoint).
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/feed-actions", () => ({ setFeedSchedule: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const { FeedScheduleField } = await import("./feed-schedule-field");

const daily = { schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "Europe/Berlin", isDefault: true } as const;

describe("FeedScheduleField", () => {
  it("says when it runs, that a change means downloading the file again, and offers the download", () => {
    const html = renderToStaticMarkup(<FeedScheduleField feedId="feed-1" setting={daily} onDownloadAgain={() => {}} />);
    expect(html).toContain("How often it runs");
    expect(html).toContain("Every day at 06:00, Europe/Berlin (as shipped)");
    expect(html).toContain("download the file again");
    expect(html).toContain("Download the file again");
  });
  it("shows only what the kind needs", () => {
    const hourly = renderToStaticMarkup(<FeedScheduleField feedId="f" onDownloadAgain={() => {}} setting={{ schedule: { kind: "hourly" }, timeZone: "UTC", isDefault: false }} />);
    expect(hourly).not.toContain('type="time"');
    const weekdays = renderToStaticMarkup(<FeedScheduleField feedId="f" onDownloadAgain={() => {}} setting={{ schedule: { kind: "weekdays", days: [1, 3], hour: 7, minute: 30 }, timeZone: "UTC", isDefault: false }} />);
    expect(weekdays).toContain("Mondays, Wednesdays at 07:30");
    expect(weekdays).toContain('aria-label="Weekdays"');
    const days = renderToStaticMarkup(<FeedScheduleField feedId="f" onDownloadAgain={() => {}} setting={{ schedule: { kind: "days", every: 3, hour: 5, minute: 0 }, timeZone: "UTC", isDefault: false }} />);
    expect(days).toContain("Every 3 days at 05:00");
    expect(days).toContain("Every how many days");
  });
  it("is made for a phone: one column until sm, tap targets of 44 px, a select and inputs that take the shared 16 px field", () => {
    const html = renderToStaticMarkup(<FeedScheduleField feedId="f" onDownloadAgain={() => {}} setting={{ schedule: { kind: "weekdays", days: [1], hour: 6, minute: 0 }, timeZone: "UTC", isDefault: false }} />);
    expect(html).toContain("sm:grid-cols-2");
    expect(html).not.toMatch(/(?<!sm:)grid-cols-[2-9]/);
    expect(html).toContain("max-md:h-11");
    expect(html).toContain("min-h-11");
  });
});
