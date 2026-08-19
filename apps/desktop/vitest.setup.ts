// Runs in BOTH the node and jsdom test environments (vitest runs this before
// every test file). Guards on `typeof window` so it stays a no-op under node.
// The matchMedia polyfill specifically exists because shadcn's SidebarProvider
// -> use-mobile.ts calls window.matchMedia on mount, and jsdom doesn't ship
// one -- without this, every HistorySheet test fails before its first assertion.
if (typeof window !== "undefined" && !window.matchMedia) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

// Radix portals in jsdom also want these -- the Select/DropdownMenu/Sheet
// primitives register Resize/Intersection observers on mount and jsdom
// doesn't have them either. Polyfill to no-op so renders don't crash.
if (typeof window !== "undefined") {
  if (!window.ResizeObserver) {
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
  if (!window.IntersectionObserver) {
    (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
      readonly root: Element | null = null;
      readonly rootMargin = "";
      readonly thresholds: ReadonlyArray<number> = [];
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    };
  }
  // @testing-library/react's act() requires the runtime to declare itself a
  // React act environment, otherwise it warns ("The current testing
  // environment is not configured to support act(...)") and silently
  // returns, which leaves React's microtask queue un-flushed between the
  // store-state change and the component mount -- the useEffect then runs
  // with the previous mock state. Vitest sets this for jsdom automatically
  // in newer versions but the per-file `@vitest-environment jsdom` directive
  // can miss it; we set it explicitly to remove all doubt.
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
}