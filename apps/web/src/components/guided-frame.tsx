// What the flows that ask one question per screen share (specs 0067, 0068 and 0093; GLOSSARY: First Steps, Pack).
// Both stand inside the app frame; this holds their way out and their button height.

/** A way out of a flow: a plain link, so the page is loaded anew and what the app shows around it is read again. */
export function FullLoadLink({ children, ...props }: React.ComponentProps<"a">) {
  return <a {...props}>{children}</a>;
}

/** A button of a flow: 44 px on a phone. */
export const FRAME_TAP = "h-11 md:h-9";
