// The waiting line asks about itself alone and draws the page again once, when the numbers are there.
import { render, screen, act, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const ask = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/connect-github/actions", () => ({ githubNoticeNow: () => ask() }));

import { GithubNumbersNotice } from "./github-numbers-notice";

const notice = { repository: "acme/shop", stage: "sending" as const };

describe("the GitHub numbers notice", () => {
  beforeEach(() => { vi.useFakeTimers(); refresh.mockReset(); ask.mockReset(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("leaves the page alone while waiting, then draws it once and stops asking", async () => {
    ask.mockResolvedValueOnce(notice).mockResolvedValue(null);
    render(<GithubNumbersNotice notice={notice} />);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(refresh).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
