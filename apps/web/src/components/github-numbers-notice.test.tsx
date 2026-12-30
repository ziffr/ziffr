// @vitest-environment happy-dom
// The waiting line asks about itself alone and draws the page again once, when the numbers are there.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const ask = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/connect-github/actions", () => ({ githubNoticeNow: () => ask() }));

import { GithubNumbersNotice } from "./github-numbers-notice";

const notice = { repository: "acme/shop", stage: "sending" as const };

describe("the GitHub numbers notice", () => {
  beforeEach(() => { vi.useFakeTimers(); refresh.mockReset(); ask.mockReset(); });
  afterEach(() => { vi.useRealTimers(); });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

  it("leaves the page alone while waiting, then draws it once and stops asking", async () => {
    ask.mockResolvedValueOnce(notice).mockResolvedValue(null);
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<GithubNumbersNotice notice={notice} />));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(refresh).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(host.textContent).toBe("");
    await act(async () => root.unmount());
  });
});
