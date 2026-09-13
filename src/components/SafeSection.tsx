import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
}

/**
 * Lightweight error boundary that isolates interactive widgets
 * (comments, reactions, share, lightbox) from the server-rendered article.
 *
 * Without this, a single client-side render error bubbles up to the root
 * ErrorComponent and replaces the entire page with the "This page didn't
 * load" screen. Crawlers then classify the 200 response as a soft 404 and
 * refuse to index the article — even though the article HTML was served fine.
 *
 * Wrapping the crash-prone sections means the article body always stays in the
 * rendered DOM for users and for Googlebot.
 */
export class SafeSection extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    if (typeof console !== "undefined") {
      console.error("SafeSection caught an error:", error);
    }
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}
