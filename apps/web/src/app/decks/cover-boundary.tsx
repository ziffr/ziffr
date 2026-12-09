"use client";
// The small picture on a deck's card (GLOSSARY: Deck, Slide): if drawing the slide fails, the card shows the quiet box
// and the Decks page goes on, instead of one bad cover taking the whole page down.
import { Component, type ReactNode } from "react";

/** Shows `children`, or the quiet box if they throw while rendering. */
export class CoverBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <div className="desk aspect-video" aria-hidden /> : this.props.children;
  }
}
